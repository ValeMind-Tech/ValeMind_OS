import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, meetings, projects, users } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { meetingPatchSchema } from "@/lib/validators";
import { sanitizeRichHtml } from "@/lib/sanitize-html";
import { logActivity } from "@/lib/activity";
import {
  sanitizeMeetingForVmOps,
  validateVmOpsWriteFields,
  VM_OPS_MEETING_WRITE_ALLOWED_FIELDS,
} from "@/lib/agent-policy";
import { executeApprovedMeetingDeletion } from "@/lib/deletion-approvals";
import {
  invalidIdResponse,
  isValidUuid,
  parseJsonBody,
} from "@/lib/api-utils";

async function loadMeetingById(id: string) {
  const [row] = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      meetingDate: meetings.meetingDate,
      meetingType: meetings.meetingType,
      template: meetings.template,
      leadId: meetings.leadId,
      leadCompany: leads.company,
      clientId: meetings.clientId,
      clientCompany: clients.company,
      projectId: meetings.projectId,
      projectName: projects.name,
      participants: meetings.participants,
      content: meetings.content,
      topicsDiscussed: meetings.topicsDiscussed,
      decisions: meetings.decisions,
      nextActions: meetings.nextActions,
      responsibles: meetings.responsibles,
      dueDate: meetings.dueDate,
      externalUrl: meetings.externalUrl,
      notes: meetings.notes,
      createdById: meetings.createdById,
      createdByName: users.name,
      createdAt: meetings.createdAt,
      updatedAt: meetings.updatedAt,
    })
    .from(meetings)
    .leftJoin(leads, eq(meetings.leadId, leads.id))
    .leftJoin(clients, eq(meetings.clientId, clients.id))
    .leftJoin(projects, eq(meetings.projectId, projects.id))
    .leftJoin(users, eq(meetings.createdById, users.id))
    .where(eq(meetings.id, id))
    .limit(1);

  return row ?? null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID da reunião inválido");

  const auth = await requireApiAuth("meetings:read", {
    pathname: `/api/meetings/${id}`,
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const meeting = await loadMeetingById(id);
  if (!meeting) {
    return NextResponse.json(
      { error: "Reunião não encontrada" },
      { status: 404 }
    );
  }

  return NextResponse.json({
    meeting: auth.isVmOps ? sanitizeMeetingForVmOps(meeting) : meeting,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID da reunião inválido");

  const auth = await requireApiAuth("meetings:write", {
    pathname: `/api/meetings/${id}`,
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
      VM_OPS_MEETING_WRITE_ALLOWED_FIELDS
    );
    if (!fieldCheck.allowed) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "meeting",
        entityId: id,
        action: "vm_ops_denied",
        description: `Tentativa bloqueada de atualizar reunião com campo(s) não autorizado(s): ${fieldCheck.disallowedFields.join(", ")}.`,
        metadata: { disallowedFields: fieldCheck.disallowedFields },
      });
      return NextResponse.json(
        {
          error: `Campo(s) não autorizado(s) para o perfil vm_ops em reuniões: ${fieldCheck.disallowedFields.join(", ")}.`,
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
    const parsed = meetingPatchSchema.safeParse(parsedBody.data);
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

    const [updated] = await db
      .update(meetings)
      .set({
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.meetingDate !== undefined
          ? {
              meetingDate: new Date(
                d.meetingDate.length === 10
                  ? `${d.meetingDate}T12:00:00`
                  : d.meetingDate
              ),
            }
          : {}),
        ...(d.meetingType !== undefined ? { meetingType: d.meetingType } : {}),
        ...(d.template !== undefined ? { template: d.template } : {}),
        ...(d.leadId !== undefined ? { leadId: d.leadId } : {}),
        ...(resolvedClientId !== undefined
          ? { clientId: resolvedClientId }
          : {}),
        ...(d.projectId !== undefined ? { projectId: d.projectId } : {}),
        ...(d.participants !== undefined
          ? { participants: d.participants }
          : {}),
        ...(d.content !== undefined
          ? { content: sanitizeRichHtml(d.content) }
          : {}),
        ...(d.topicsDiscussed !== undefined
          ? { topicsDiscussed: d.topicsDiscussed }
          : {}),
        ...(d.decisions !== undefined ? { decisions: d.decisions } : {}),
        ...(d.nextActions !== undefined ? { nextActions: d.nextActions } : {}),
        ...(d.responsibles !== undefined
          ? { responsibles: d.responsibles }
          : {}),
        ...(d.dueDate !== undefined ? { dueDate: d.dueDate || null } : {}),
        ...(d.externalUrl !== undefined ? { externalUrl: d.externalUrl } : {}),
        ...(d.notes !== undefined ? { notes: d.notes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(meetings.id, id))
      .returning({ id: meetings.id });

    if (!updated) {
      return NextResponse.json(
        { error: "Reunião não encontrada" },
        { status: 404 }
      );
    }

    const enriched = await loadMeetingById(id);

    await logActivity({
      userId: authUser.id,
      actor: auth.ctx,
      entityType: enriched?.projectId ? "project" : "meeting",
      entityId: enriched?.projectId ?? id,
      action: "meeting_updated",
      description: `Ata de reunião "${enriched?.title ?? id}" atualizada${changedFields.length ? ` (${changedFields.join(", ")})` : ""}.`,
      metadata: { meetingId: id, changedFields },
    });

    return NextResponse.json({
      meeting:
        enriched && auth.isVmOps
          ? sanitizeMeetingForVmOps(enriched)
          : enriched,
    });
  } catch (err) {
    console.error("Erro ao atualizar reunião:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar reunião" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID da reunião inválido");

  const auth = await requireApiAuth("meetings:write", {
    pathname: `/api/meetings/${id}`,
    method: "DELETE",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  if (auth.isVmOps) {
    const atomic = await executeApprovedMeetingDeletion({
      meetingId: id,
      tokenId: auth.ctx.token?.id ?? null,
    });

    if (atomic.outcome === "not_approved") {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "meeting",
        entityId: id,
        action: "vm_ops_denied",
        description:
          "Tentativa bloqueada de excluir reunião sem aprovação prévia explícita.",
        metadata: { method: "DELETE", pathname: `/api/meetings/${id}` },
      });
      return NextResponse.json(
        {
          error:
            "Exclusão de reunião bloqueada para o perfil vm_ops sem aprovação prévia explícita.",
          code: "DELETION_NOT_APPROVED",
        },
        { status: 403 }
      );
    }

    if (atomic.outcome === "not_found") {
      return NextResponse.json(
        { error: "Reunião não encontrada" },
        { status: 404 }
      );
    }

    await logActivity({
      userId: authUser.id,
      actor: auth.ctx,
      entityType: atomic.deleted.projectId ? "project" : "meeting",
      entityId: atomic.deleted.projectId ?? atomic.deleted.id,
      action: "meeting_deleted",
      description: `Ata de reunião "${atomic.deleted.title}" excluída mediante aprovação prévia.`,
      metadata: {
        meetingId: atomic.deleted.id,
        approvalId: atomic.approval.id,
        approvedById: atomic.approval.approvedById,
        approvalReason: atomic.approval.reason,
      },
    });

    return NextResponse.json({ ok: true });
  }

  const [deleted] = await db
    .delete(meetings)
    .where(eq(meetings.id, id))
    .returning({
      id: meetings.id,
      title: meetings.title,
      projectId: meetings.projectId,
    });

  if (!deleted) {
    return NextResponse.json(
      { error: "Reunião não encontrada" },
      { status: 404 }
    );
  }

  await logActivity({
    userId: authUser.id,
    actor: auth.ctx,
    entityType: deleted.projectId ? "project" : "meeting",
    entityId: deleted.projectId ?? deleted.id,
    action: "meeting_deleted",
    description: `Ata de reunião "${deleted.title}" excluída.`,
    metadata: { meetingId: deleted.id },
  });

  return NextResponse.json({ ok: true });
}
