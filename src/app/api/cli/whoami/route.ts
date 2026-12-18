import { NextResponse } from "next/server";
import { getCurrentAuthContext } from "@/lib/auth";
import { getTokenCapabilitiesSummary } from "@/lib/agent-policy";

export async function GET() {
  const ctx = await getCurrentAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  return NextResponse.json(
    {
      apiVersion: "1.0.0",
      serverTime: new Date().toISOString(),
      authMethod: ctx.authMethod,
      user: {
        id: ctx.user.id,
        name: ctx.user.name,
        email:
          ctx.token?.accessLevel === "vm_ops" ||
          ctx.token?.accessLevel === "vm_pmo"
            ? undefined
            : ctx.user.email,
        role: ctx.user.role,
      },
      token: ctx.token,
      capabilities: ctx.token
        ? getTokenCapabilitiesSummary(ctx.token.accessLevel)
        : null,
    },
    {
      headers: {
        "Cache-Control": "no-store, private",
      },
    }
  );
}
