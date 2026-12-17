import { NextResponse } from "next/server";
import { desc, eq, gt, isNull, and } from "drizzle-orm";
import { db } from "@/db";
import { deletionApprovals, meetings, tasks } from "@/db/schema";
import { getCurrentAuthContext } from "@/lib/auth";
import { parseJsonBody } from "@/lib/api-utils";
import { deletionApprovalInputSchema } from "@/lib/validators";
import { grantDeletionApproval } from "@/lib/deletion-approvals";
import { logActivity } from "@/lib/activity";

function isHumanOrAdminToken(
  ctx: Awaited<ReturnType<typeof getCurrentAuthContext>>
) {
  if (!ctx) return { ok: false as const, status: 401, error: "Não autenticado" };
  if (
    ctx.authMethod === "api_token" &&
    ctx.token?.accessLevel !== "read_write"
  ) {
    return {
      ok: false as const,
      status: 403,
      error:
        "Apenas sessões humanas ou tokens read_write podem aprovar exclusões.",
    };
  }
  return { ok: true as const, ctx };
}

export async function GET() {
  const auth = isHumanOrAdminToken(await getCurrentAuthContext());
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const now = new Date();
  const rows = await db
    .select()
    .from(deletionApprovals)
    .where(
      and(
        isNull(deletionApprovals.consumedAt),
        gt(deletionApprovals.expiresAt, now)
      )
    )
    .orderBy(desc(deletionApprovals.createdAt))
    .limit(50);

  return NextResponse.json({ approvals: rows });
}

export async function POST(request: Request) {
  const ctx = await getCurrentAuthContext();
  const auth = isHumanOrAdminToken(ctx);
  if (!auth.ok) {
    if (ctx?.token?.accessLevel === "vm_ops") {
      await logActivity({
        userId: ctx.user.id,
        actor: ctx,
        entityType: "system",
        entityId: ctx.token.id,
        action: "vm_ops_denied",
        description:
          "Tentativa bloqueada do agente vm_ops de autoaprovar exclusão.",
      });
    }
    return NextResponse.json(
      { error: auth.error, code: auth.status === 403 ? "FORBIDDEN" : "UNAUTHENTICATED" },
      { status: auth.status }
    );
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = deletionApprovalInputSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }

  const { entityType, entityId, reason, expiresInHours } = parsed.data;

  // Verifica que o alvo existe antes de aprovar
  if (entityType === "task") {
    const [exists] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.id, entityId))
      .limit(1);
    if (!exists) {
      return NextResponse.json(
        { error: "Tarefa não encontrada" },
        { status: 404 }
      );
    }
  } else {
    const [exists] = await db
      .select({ id: meetings.id })
      .from(meetings)
      .where(eq(meetings.id, entityId))
      .limit(1);
    if (!exists) {
      return NextResponse.json(
        { error: "Reunião não encontrada" },
        { status: 404 }
      );
    }
  }

  const approval = await grantDeletionApproval({
    entityType,
    entityId,
    approvedById: auth.ctx.user.id,
    reason,
    expiresInHours,
  });

  await logActivity({
    userId: auth.ctx.user.id,
    actor: auth.ctx,
    entityType,
    entityId,
    action: "deletion_approved",
    description: `Exclusão de ${entityType === "task" ? "tarefa" : "reunião"} aprovada por ${auth.ctx.user.name} (válida até ${approval.expiresAt.toISOString()}).`,
    metadata: { approvalId: approval.id, reason: approval.reason },
  });

  return NextResponse.json({ approval }, { status: 201 });
}
