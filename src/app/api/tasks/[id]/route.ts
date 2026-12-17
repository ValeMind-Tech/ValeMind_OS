import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects, tasks } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import {
  validateVmOpsWriteFields,
  VM_OPS_TASK_WRITE_ALLOWED_FIELDS,
} from "@/lib/agent-policy";
import {
  consumeDeletionApproval,
  findActiveDeletionApproval,
} from "@/lib/deletion-approvals";
import { taskPatchSchema } from "@/lib/validators";
import { logActivity } from "@/lib/activity";
import { TASK_STATUS_MAP } from "@/lib/constants";
import {
  invalidIdResponse,
  isValidUuid,
  parseJsonBody,
} from "@/lib/api-utils";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID da tarefa inválido");

  const auth = await requireApiAuth("tasks:write", {
    pathname: `/api/tasks/${id}`,
    method: "PATCH",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  let changedFields: string[] = [];
  if (auth.isVmOps) {
    const fieldCheck = validateVmOpsWriteFields(
      parsedBody.data,
      VM_OPS_TASK_WRITE_ALLOWED_FIELDS
    );
    if (!fieldCheck.allowed) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "task",
        entityId: id,
        action: "vm_ops_denied",
        description: `Tentativa bloqueada de atualizar tarefa com campo(s) não autorizado(s): ${fieldCheck.disallowedFields.join(", ")}.`,
        metadata: { disallowedFields: fieldCheck.disallowedFields },
      });
      return NextResponse.json(
        {
          error: `Campo(s) não autorizado(s) para o perfil vm_ops em tarefas: ${fieldCheck.disallowedFields.join(", ")}.`,
          code: "FORBIDDEN_FIELDS",
          disallowedFields: fieldCheck.disallowedFields,
        },
        { status: 403 }
      );
    }
    changedFields = fieldCheck.allowedFieldsUsed;
  } else if (
    parsedBody.data &&
    typeof parsedBody.data === "object" &&
    !Array.isArray(parsedBody.data)
  ) {
    changedFields = Object.keys(parsedBody.data as Record<string, unknown>);
  }

  try {
    const [existing] = await db
      .select()
      .from(tasks)
      .where(eq(tasks.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Tarefa não encontrada" },
        { status: 404 }
      );
    }

    const parsed = taskPatchSchema.safeParse(parsedBody.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    let resolvedClientId = d.clientId;
    if (d.projectId && resolvedClientId === undefined) {
      const [proj] = await db
        .select({ clientId: projects.clientId })
        .from(projects)
        .where(eq(projects.id, d.projectId))
        .limit(1);
      if (proj) resolvedClientId = proj.clientId;
    }

    let completedAt = existing.completedAt;
    if (d.status !== undefined) {
      if (d.status === "concluido" && existing.status !== "concluido") {
        completedAt = new Date();
      } else if (d.status !== "concluido") {
        completedAt = null;
      }
    }

    const [updated] = await db
      .update(tasks)
      .set({
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.projectId !== undefined ? { projectId: d.projectId } : {}),
        ...(resolvedClientId !== undefined ? { clientId: resolvedClientId } : {}),
        ...(d.assigneeId !== undefined ? { assigneeId: d.assigneeId } : {}),
        ...(d.category !== undefined ? { category: d.category } : {}),
        ...(d.strategicGoalId !== undefined
          ? { strategicGoalId: d.strategicGoalId }
          : {}),
        ...(d.priority !== undefined ? { priority: d.priority } : {}),
        ...(d.dueDate !== undefined ? { dueDate: d.dueDate || null } : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        completedAt,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, id))
      .returning();

    if (d.status && d.status !== existing.status) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: updated.projectId ? "project" : "task",
        entityId: updated.projectId ?? updated.id,
        action: "task_status_changed",
        description: `Tarefa "${updated.title}" movida para ${TASK_STATUS_MAP[updated.status].label}.`,
        metadata: { taskId: updated.id, changedFields },
      });
    } else if (auth.isVmOps || changedFields.length > 0) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: updated.projectId ? "project" : "task",
        entityId: updated.projectId ?? updated.id,
        action: "task_updated",
        description: `Tarefa "${updated.title}" atualizada (${changedFields.join(", ")}).`,
        metadata: { taskId: updated.id, changedFields },
      });
    }

    return NextResponse.json({ task: updated });
  } catch (err) {
    console.error("Erro ao atualizar tarefa:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar tarefa" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID da tarefa inválido");

  const auth = await requireApiAuth("tasks:write", {
    pathname: `/api/tasks/${id}`,
    method: "DELETE",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  let approvalId: string | null = null;
  let approvedById: string | null = null;
  let approvalReason: string | null = null;

  if (auth.isVmOps) {
    const approval = await findActiveDeletionApproval("task", id);
    if (!approval) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "task",
        entityId: id,
        action: "vm_ops_denied",
        description:
          "Tentativa bloqueada de excluir tarefa sem aprovação prévia explícita.",
        metadata: { method: "DELETE", pathname: `/api/tasks/${id}` },
      });
      return NextResponse.json(
        {
          error:
            "Exclusão de tarefa bloqueada para o perfil vm_ops sem aprovação prévia explícita.",
          code: "DELETION_NOT_APPROVED",
        },
        { status: 403 }
      );
    }
    approvalId = approval.id;
    approvedById = approval.approvedById;
    approvalReason = approval.reason;
  }

  const [deleted] = await db
    .delete(tasks)
    .where(eq(tasks.id, id))
    .returning({
      id: tasks.id,
      title: tasks.title,
      projectId: tasks.projectId,
    });

  if (!deleted) {
    return NextResponse.json(
      { error: "Tarefa não encontrada" },
      { status: 404 }
    );
  }

  if (approvalId) {
    await consumeDeletionApproval({
      approvalId,
      tokenId: auth.ctx.token?.id ?? null,
    });
  }

  await logActivity({
    userId: authUser.id,
    actor: auth.ctx,
    entityType: deleted.projectId ? "project" : "task",
    entityId: deleted.projectId ?? deleted.id,
    action: "task_deleted",
    description: `Tarefa "${deleted.title}" excluída${approvalId ? " mediante aprovação prévia" : ""}.`,
    metadata: {
      taskId: deleted.id,
      ...(approvalId
        ? { approvalId, approvedById, approvalReason }
        : {}),
    },
  });

  return NextResponse.json({ ok: true });
}
