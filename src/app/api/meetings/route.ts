import { NextResponse } from "next/server";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  leads,
  meetings,
  meetingTypeEnum,
  projects,
  users,
} from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import {
  sanitizeMeetingForVmOps,
  validateVmOpsWriteFields,
  VM_OPS_MEETING_WRITE_ALLOWED_FIELDS,
} from "@/lib/agent-policy";
import { meetingInputSchema } from "@/lib/validators";
import { logActivity } from "@/lib/activity";
import { getMeetingTemplateHtml } from "@/lib/meeting-templates";
import { sanitizeRichHtml } from "@/lib/sanitize-html";
import {
  parseJsonBody,
  validateEnumFilter,
  validateUuidFilter,
} from "@/lib/api-utils";

export async function GET(request: Request) {
  const auth = await requireApiAuth("meetings:read", {
    pathname: "/api/meetings",
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  const meetingType = (searchParams.get("meetingType") ?? "").trim();
  const clientId = (searchParams.get("clientId") ?? "").trim();
  const projectId = (searchParams.get("projectId") ?? "").trim();
  const leadId = auth.isVmOps ? "" : (searchParams.get("leadId") ?? "").trim();

  const conditions = [];
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      auth.isVmOps
        ? or(
            ilike(meetings.title, pattern),
            ilike(meetings.content, pattern),
            ilike(meetings.topicsDiscussed, pattern),
            ilike(meetings.decisions, pattern),
            ilike(meetings.nextActions, pattern),
            ilike(clients.company, pattern),
            ilike(projects.name, pattern)
          )
        : or(
            ilike(meetings.title, pattern),
            ilike(meetings.content, pattern),
            ilike(meetings.topicsDiscussed, pattern),
            ilike(meetings.decisions, pattern),
            ilike(meetings.nextActions, pattern),
            ilike(leads.company, pattern),
            ilike(clients.company, pattern),
            ilike(projects.name, pattern)
          )
    );
  }

  const typeCheck = validateEnumFilter(
    meetingType,
    meetingTypeEnum.enumValues,
    "meetingType"
  );
  if (!typeCheck.ok) return typeCheck.response;
  if (typeCheck.value) {
    conditions.push(eq(meetings.meetingType, typeCheck.value));
  }

  const clientCheck = validateUuidFilter(clientId, "clientId");
  if (!clientCheck.ok) return clientCheck.response;
  if (clientCheck.value) {
    conditions.push(eq(meetings.clientId, clientCheck.value));
  }

  const projectCheck = validateUuidFilter(projectId, "projectId");
  if (!projectCheck.ok) return projectCheck.response;
  if (projectCheck.value) {
    conditions.push(eq(meetings.projectId, projectCheck.value));
  }

  const leadCheck = validateUuidFilter(leadId, "leadId");
  if (!leadCheck.ok) return leadCheck.response;
  if (leadCheck.value) {
    conditions.push(eq(meetings.leadId, leadCheck.value));
  }

  const rows = await db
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
      createdByName: users.name,
      createdAt: meetings.createdAt,
      updatedAt: meetings.updatedAt,
    })
    .from(meetings)
    .leftJoin(leads, eq(meetings.leadId, leads.id))
    .leftJoin(clients, eq(meetings.clientId, clients.id))
    .leftJoin(projects, eq(meetings.projectId, projects.id))
    .leftJoin(users, eq(meetings.createdById, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(meetings.meetingDate), desc(meetings.createdAt));

  return NextResponse.json({
    meetings: auth.isVmOps ? rows.map(sanitizeMeetingForVmOps) : rows,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth("meetings:write", {
    pathname: "/api/meetings",
    method: "POST",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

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
        entityId: auth.ctx.token?.id ?? authUser.id,
        action: "vm_ops_denied",
        description: `Tentativa bloqueada de criar reunião com campo(s) não autorizado(s): ${fieldCheck.disallowedFields.join(", ")}.`,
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
  }

  try {
    const parsed = meetingInputSchema.safeParse(parsedBody.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    let resolvedClientId = d.clientId ?? null;
    if (d.projectId && !resolvedClientId) {
      const [proj] = await db
        .select({ clientId: projects.clientId })
        .from(projects)
        .where(eq(projects.id, d.projectId))
        .limit(1);
      if (proj) resolvedClientId = proj.clientId;
    }

    const meetingDate = new Date(
      d.meetingDate.length === 10 ? `${d.meetingDate}T12:00:00` : d.meetingDate
    );

    const rawContent =
      d.content && d.content.trim().length > 0
        ? d.content
        : getMeetingTemplateHtml(d.template);
    const safeContent = sanitizeRichHtml(rawContent);

    const [created] = await db
      .insert(meetings)
      .values({
        title: d.title,
        meetingDate,
        meetingType: d.meetingType,
        template: d.template ?? "em_branco",
        leadId: d.leadId ?? null,
        clientId: resolvedClientId,
        projectId: d.projectId ?? null,
        participants: d.participants,
        content: safeContent,
        topicsDiscussed: d.topicsDiscussed,
        decisions: d.decisions,
        nextActions: d.nextActions,
        responsibles: d.responsibles,
        dueDate: d.dueDate || null,
        externalUrl: d.externalUrl,
        notes: d.notes,
        createdById: authUser.id,
      })
      .returning();

    await logActivity({
      userId: authUser.id,
      actor: auth.ctx,
      entityType: created.projectId
        ? "project"
        : created.clientId
          ? "client"
          : created.leadId
            ? "lead"
            : "meeting",
      entityId:
        created.projectId ?? created.clientId ?? created.leadId ?? created.id,
      action: "meeting_created",
      description: `Ata de reunião "${created.title}" criada${created.decisions ? " com decisões documentadas" : ""}.`,
      metadata: {
        meetingId: created.id,
        projectId: created.projectId,
        clientId: created.clientId,
      },
    });

    return NextResponse.json(
      { meeting: auth.isVmOps ? sanitizeMeetingForVmOps(created) : created },
      { status: 201 }
    );
  } catch (err) {
    console.error("Erro ao criar reunião:", err);
    return NextResponse.json(
      { error: "Erro ao registrar reunião" },
      { status: 500 }
    );
  }
}
