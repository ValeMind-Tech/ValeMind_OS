import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens } from "@/db/schema";
import { getCurrentAuthContext, invalidateApiTokenCache } from "@/lib/auth";
import { invalidIdResponse, isValidUuid } from "@/lib/api-utils";
import { logActivity } from "@/lib/activity";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getCurrentAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (
    ctx.authMethod === "api_token" &&
    ctx.token?.accessLevel !== "read_write"
  ) {
    if (
      ctx.token?.accessLevel === "vm_ops" ||
      ctx.token?.accessLevel === "vm_pmo"
    ) {
      const profile = ctx.token.accessLevel;
      await logActivity({
        userId: ctx.user.id,
        actor: ctx,
        entityType: "system",
        entityId: ctx.token.id,
        action: `${profile}_denied`,
        description: `Tentativa bloqueada do agente ${profile} de revogar token de API.`,
      });
    }
    return NextResponse.json(
      {
        error:
          "Apenas sessões humanas ou tokens read_write podem revogar tokens.",
        code: "FORBIDDEN",
      },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do token inválido");

  const [revoked] = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(apiTokens.id, id),
        eq(apiTokens.userId, ctx.user.id),
        isNull(apiTokens.revokedAt)
      )
    )
    .returning({
      id: apiTokens.id,
      name: apiTokens.name,
      tokenPrefix: apiTokens.tokenPrefix,
      tokenHash: apiTokens.tokenHash,
    });

  if (!revoked) {
    return NextResponse.json(
      { error: "Token não encontrado ou já revogado" },
      { status: 404 }
    );
  }

  invalidateApiTokenCache(revoked.tokenHash);
  invalidateApiTokenCache(revoked.id);

  await logActivity({
    userId: ctx.user.id,
    entityType: "user",
    entityId: ctx.user.id,
    action: "cli_token_revoked",
    description: `Token de API/CLI "${revoked.name}" (${revoked.tokenPrefix}…) revogado.`,
  });

  return NextResponse.json({ ok: true, id: revoked.id });
}
