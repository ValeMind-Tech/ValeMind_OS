import { NextResponse, type NextRequest } from "next/server";
import {
  INTERNAL_METHOD_HEADER,
  INTERNAL_PATH_HEADER,
} from "@/lib/agent-policy";

const SESSION_COOKIE_NAME = "valemind_session";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/cli/auth"];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/icon") ||
    pathname.startsWith("/apple-icon") ||
    pathname.endsWith(".svg") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".ico")
  ) {
    return NextResponse.next();
  }

  const hasSessionCookie = Boolean(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  const authHeader = request.headers.get("authorization") ?? "";
  const hasBearerToken =
    pathname.startsWith("/api/") &&
    /^Bearer\s+vm_[a-zA-Z0-9_-]{16,}$/.test(authHeader.trim());

  const isPublic = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  if (!hasSessionCookie && !hasBearerToken && !isPublic) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Sobrescreve sempre headers internos confiáveis para validação server-side de rota/método
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(INTERNAL_PATH_HEADER, pathname);
  requestHeaders.set(INTERNAL_METHOD_HEADER, request.method.toUpperCase());

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
