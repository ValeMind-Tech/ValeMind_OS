import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  apiTokens,
  sessions,
  users,
  type ApiTokenAccess,
} from "@/db/schema";
import {
  hasPermission,
  type AuthUser,
  type Permission,
} from "@/lib/permissions";
import {
  evaluateVmOpsRouteAccess,
  evaluateVmPmoRouteAccess,
  INTERNAL_METHOD_HEADER,
  INTERNAL_PATH_HEADER,
} from "@/lib/agent-policy";
import { logActivity } from "@/lib/activity";

export const SESSION_COOKIE_NAME = "valemind_session";
const SESSION_DURATION_DAYS = 14;
const AUTH_CACHE_TTL_MS = 30_000;
const AUTH_CACHE_MAX_ENTRIES = 200;
const TOKEN_LAST_USED_THROTTLE_MS = 5 * 60 * 1000;

export interface ActiveTokenMeta {
  id: string;
  name: string;
  prefix: string;
  accessLevel: ApiTokenAccess;
  expiresAt: string | null;
}

export interface AuthContext {
  user: AuthUser;
  authMethod: "session" | "api_token";
  token: ActiveTokenMeta | null;
}

interface CachedAuthEntry {
  ctx: AuthContext | null;
  expiresAt: number;
}

const globalForAuthCache = globalThis as unknown as {
  valemindSessionCache?: Map<string, CachedAuthEntry>;
  valemindSessionInflight?: Map<string, Promise<AuthContext | null>>;
  valemindApiTokenCache?: Map<string, CachedAuthEntry>;
  valemindApiTokenInflight?: Map<string, Promise<AuthContext | null>>;
  valemindTokenLastUsedAt?: Map<string, number>;
};

const sessionCache =
  globalForAuthCache.valemindSessionCache ??
  (globalForAuthCache.valemindSessionCache = new Map());
const sessionInflight =
  globalForAuthCache.valemindSessionInflight ??
  (globalForAuthCache.valemindSessionInflight = new Map());

const apiTokenCache =
  globalForAuthCache.valemindApiTokenCache ??
  (globalForAuthCache.valemindApiTokenCache = new Map());
const apiTokenInflight =
  globalForAuthCache.valemindApiTokenInflight ??
  (globalForAuthCache.valemindApiTokenInflight = new Map());
const tokenLastUsedMap =
  globalForAuthCache.valemindTokenLastUsedAt ??
  (globalForAuthCache.valemindTokenLastUsedAt = new Map());

export function invalidateUserSessionsCache(userId?: string): void {
  if (!userId) {
    sessionCache.clear();
    return;
  }
  for (const [key, entry] of sessionCache.entries()) {
    if (!entry.ctx || entry.ctx.user.id === userId) {
      sessionCache.delete(key);
    }
  }
}

export function invalidateApiTokenCache(tokenIdOrHash?: string): void {
  if (!tokenIdOrHash) {
    apiTokenCache.clear();
    return;
  }
  apiTokenCache.delete(tokenIdOrHash);
  for (const [key, entry] of apiTokenCache.entries()) {
    if (entry.ctx?.token?.id === tokenIdOrHash) {
      apiTokenCache.delete(key);
    }
  }
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("AUTH_SECRET inválida ou não configurada no .env");
  }
  return secret;
}

export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function signToken(rawToken: string): string {
  const sig = createHmac("sha256", getAuthSecret())
    .update(rawToken)
    .digest("hex");
  return `${rawToken}.${sig}`;
}

function verifySignedToken(signedValue: string): string | null {
  const dotIndex = signedValue.lastIndexOf(".");
  if (dotIndex <= 0) return null;

  const rawToken = signedValue.slice(0, dotIndex);
  const sig = signedValue.slice(dotIndex + 1);
  const expectedSig = createHmac("sha256", getAuthSecret())
    .update(rawToken)
    .digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;

  return timingSafeEqual(sigBuf, expectedBuf) ? rawToken : null;
}

export async function createApiToken(params: {
  userId: string;
  name: string;
  accessLevel?: ApiTokenAccess;
  expiresInDays?: number | null;
}) {
  const secretBytes = randomBytes(24).toString("hex");
  const plainToken = `vm_live_${secretBytes}`;
  const tokenPrefix = plainToken.slice(0, 14);
  const tokenHash = hashToken(plainToken);
  const expiresAt =
    params.expiresInDays && params.expiresInDays > 0
      ? new Date(Date.now() + params.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const [created] = await db
    .insert(apiTokens)
    .values({
      userId: params.userId,
      name: params.name.trim(),
      tokenPrefix,
      tokenHash,
      accessLevel: params.accessLevel ?? "read_write",
      expiresAt,
    })
    .returning({
      id: apiTokens.id,
      name: apiTokens.name,
      tokenPrefix: apiTokens.tokenPrefix,
      accessLevel: apiTokens.accessLevel,
      expiresAt: apiTokens.expiresAt,
      createdAt: apiTokens.createdAt,
    });

  return { tokenRecord: created, plainToken };
}

export async function createSession(userId: string): Promise<void> {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000
  );

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, signToken(rawToken), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const signedCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (signedCookie) {
    const rawToken = verifySignedToken(signedCookie);
    if (rawToken) {
      const tokenHash = hashToken(rawToken);
      sessionCache.delete(tokenHash);
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    }
  }

  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

async function resolveSessionContext(
  tokenHash: string
): Promise<AuthContext | null> {
  const now = Date.now();
  const cached = sessionCache.get(tokenHash);
  if (cached && cached.expiresAt > now) {
    return cached.ctx;
  }

  const inflight = sessionInflight.get(tokenHash);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const rows = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          active: users.active,
        })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(
          and(
            eq(sessions.tokenHash, tokenHash),
            gt(sessions.expiresAt, new Date()),
            eq(users.active, true)
          )
        )
        .limit(1);

      const user = rows[0] ?? null;
      const ctx: AuthContext | null = user
        ? { user, authMethod: "session", token: null }
        : null;

      if (sessionCache.size >= AUTH_CACHE_MAX_ENTRIES) {
        const oldestKey = sessionCache.keys().next().value;
        if (oldestKey) sessionCache.delete(oldestKey);
      }

      if (ctx) {
        sessionCache.set(tokenHash, {
          ctx,
          expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
        });
      } else {
        sessionCache.delete(tokenHash);
      }

      return ctx;
    } finally {
      sessionInflight.delete(tokenHash);
    }
  })();

  sessionInflight.set(tokenHash, promise);
  return promise;
}

function touchApiTokenLastUsed(tokenId: string): void {
  const now = Date.now();
  const lastTouch = tokenLastUsedMap.get(tokenId) ?? 0;
  if (now - lastTouch < TOKEN_LAST_USED_THROTTLE_MS) return;
  tokenLastUsedMap.set(tokenId, now);
  void db
    .update(apiTokens)
    .set({ lastUsedAt: new Date(now) })
    .where(eq(apiTokens.id, tokenId))
    .catch(() => {
      // Atualização assíncrona de telemetria nunca quebra a requisição
    });
}

async function resolveApiTokenContext(
  rawBearerToken: string
): Promise<AuthContext | null> {
  const tokenHash = hashToken(rawBearerToken);
  const now = Date.now();
  const cached = apiTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > now) {
    const tokenExpiresAt = cached.ctx?.token?.expiresAt
      ? new Date(cached.ctx.token.expiresAt).getTime()
      : null;
    if (tokenExpiresAt !== null && tokenExpiresAt <= now) {
      apiTokenCache.delete(tokenHash);
    } else {
      if (cached.ctx?.token?.id) touchApiTokenLastUsed(cached.ctx.token.id);
      return cached.ctx;
    }
  }

  const inflight = apiTokenInflight.get(tokenHash);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const nowDate = new Date();
      const rows = await db
        .select({
          tokenId: apiTokens.id,
          tokenName: apiTokens.name,
          tokenPrefix: apiTokens.tokenPrefix,
          accessLevel: apiTokens.accessLevel,
          expiresAt: apiTokens.expiresAt,
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          active: users.active,
        })
        .from(apiTokens)
        .innerJoin(users, eq(apiTokens.userId, users.id))
        .where(
          and(
            eq(apiTokens.tokenHash, tokenHash),
            isNull(apiTokens.revokedAt),
            or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, nowDate)),
            eq(users.active, true)
          )
        )
        .limit(1);

      const row = rows[0];
      const ctx: AuthContext | null = row
        ? {
            user: {
              id: row.id,
              name: row.name,
              email: row.email,
              role: row.role,
              active: row.active,
            },
            authMethod: "api_token",
            token: {
              id: row.tokenId,
              name: row.tokenName,
              prefix: row.tokenPrefix,
              accessLevel: row.accessLevel,
              expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
            },
          }
        : null;

      if (apiTokenCache.size >= AUTH_CACHE_MAX_ENTRIES) {
        const oldestKey = apiTokenCache.keys().next().value;
        if (oldestKey) apiTokenCache.delete(oldestKey);
      }

      if (ctx) {
        // Tokens restritos de agentes (`vm_ops` e `vm_pmo`) nunca entram no cache em memória
        // para garantir revogação e expiração imediatas entre múltiplas instâncias serverless.
        if (
          ctx.token?.accessLevel !== "vm_ops" &&
          ctx.token?.accessLevel !== "vm_pmo"
        ) {
          apiTokenCache.set(tokenHash, {
            ctx,
            expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
          });
        } else {
          apiTokenCache.delete(tokenHash);
        }
        if (ctx.token?.id) touchApiTokenLastUsed(ctx.token.id);
      } else {
        apiTokenCache.delete(tokenHash);
      }

      return ctx;
    } finally {
      apiTokenInflight.delete(tokenHash);
    }
  })();

  apiTokenInflight.set(tokenHash, promise);
  return promise;
}

export const getCurrentAuthContext = cache(
  async (): Promise<AuthContext | null> => {
    const reqHeaders = await headers();
    const authHeader = (reqHeaders.get("authorization") ?? "").trim();
    if (authHeader.toLowerCase().startsWith("bearer ")) {
      const rawToken = authHeader.slice(7).trim();
      if (rawToken.startsWith("vm_")) {
        return resolveApiTokenContext(rawToken);
      }
      return null;
    }

    const cookieStore = await cookies();
    const signedCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!signedCookie) return null;

    const rawToken = verifySignedToken(signedCookie);
    if (!rawToken) return null;

    return resolveSessionContext(hashToken(rawToken));
  }
);

export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const ctx = await getCurrentAuthContext();
  return ctx?.user ?? null;
});

export async function requireUser(permission?: Permission): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (permission && !hasPermission(user, permission)) {
    redirect("/");
  }
  return user;
}

export function isVmOpsContext(ctx: AuthContext | null | undefined): boolean {
  return (
    ctx?.authMethod === "api_token" && ctx.token?.accessLevel === "vm_ops"
  );
}

export function isVmPmoContext(ctx: AuthContext | null | undefined): boolean {
  return (
    ctx?.authMethod === "api_token" && ctx.token?.accessLevel === "vm_pmo"
  );
}

export type ApiAuthResult =
  | {
      ok: true;
      user: AuthUser;
      ctx: AuthContext;
      isVmOps: boolean;
      isVmPmo: boolean;
    }
  | {
      ok: false;
      response: NextResponse;
    };

async function resolveRequestMeta(options?: {
  pathname?: string;
  method?: string;
}): Promise<{ pathname: string | null; method: string | null }> {
  if (options?.pathname && options?.method) {
    return { pathname: options.pathname, method: options.method.toUpperCase() };
  }
  const reqHeaders = await headers();
  return {
    pathname: options?.pathname ?? reqHeaders.get(INTERNAL_PATH_HEADER),
    method: (options?.method ?? reqHeaders.get(INTERNAL_METHOD_HEADER))?.toUpperCase() ?? null,
  };
}

export async function requireApiAuth(
  permission?: Permission,
  options?: { pathname?: string; method?: string }
): Promise<ApiAuthResult> {
  const ctx = await getCurrentAuthContext();
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Não autenticado", code: "UNAUTHENTICATED" },
        { status: 401 }
      ),
    };
  }

  if (
    ctx.authMethod === "api_token" &&
    ctx.token?.accessLevel === "read_only" &&
    permission?.endsWith(":write")
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Token somente leitura não possui permissão de escrita.",
          code: "FORBIDDEN",
        },
        { status: 403 }
      ),
    };
  }

  if (isVmOpsContext(ctx)) {
    const meta = await resolveRequestMeta(options);
    const decision = evaluateVmOpsRouteAccess(meta.pathname, meta.method);
    if (!decision.allowed) {
      void logActivity({
        userId: ctx.user.id,
        actor: ctx,
        entityType: "system",
        entityId: ctx.token?.id ?? ctx.user.id,
        action: "vm_ops_denied",
        description: decision.reason ?? "Acesso negado para perfil vm_ops.",
        metadata: {
          pathname: meta.pathname,
          method: meta.method,
        },
      });
      return {
        ok: false,
        response: NextResponse.json(
          {
            error:
              decision.reason ??
              "Operação não autorizada para o perfil vm_ops.",
            code: "FORBIDDEN",
          },
          { status: 403 }
        ),
      };
    }
  }

  if (isVmPmoContext(ctx)) {
    const meta = await resolveRequestMeta(options);
    const decision = evaluateVmPmoRouteAccess(meta.pathname, meta.method);
    if (!decision.allowed) {
      void logActivity({
        userId: ctx.user.id,
        actor: ctx,
        entityType: "system",
        entityId: ctx.token?.id ?? ctx.user.id,
        action: "vm_pmo_denied",
        description: decision.reason ?? "Acesso negado para perfil vm_pmo.",
        metadata: {
          pathname: meta.pathname,
          method: meta.method,
        },
      });
      return {
        ok: false,
        response: NextResponse.json(
          {
            error:
              decision.reason ??
              "Operação não autorizada para o perfil vm_pmo.",
            code: "FORBIDDEN",
          },
          { status: 403 }
        ),
      };
    }
  }

  if (permission && !hasPermission(ctx.user, permission)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Sem permissão para esta operação.", code: "FORBIDDEN" },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    user: ctx.user,
    ctx,
    isVmOps: isVmOpsContext(ctx),
    isVmPmo: isVmPmoContext(ctx),
  };
}

export async function requireApiUser(
  permission?: Permission,
  options?: { pathname?: string; method?: string }
): Promise<AuthUser | null> {
  const auth = await requireApiAuth(permission, options);
  return auth.ok ? auth.user : null;
}
