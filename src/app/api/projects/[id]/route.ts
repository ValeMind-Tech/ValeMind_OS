import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  activities,
  clients,
  companySettings,
  contractDocuments,
  financialEntries,
  meetings,
  projectParticipants,
  projects,
  recurringPayments,
  secrets,
  tasks,
  users,
} from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import {
  sanitizeProjectDetailForVmOps,
  sanitizeProjectForVmOps,
  validateVmOpsWriteFields,
  VM_OPS_PROJECT_PATCH_ALLOWED_FIELDS,
  VM_PMO_PROJECT_PATCH_ALLOWED_FIELDS,
} from "@/lib/agent-policy";
import { analyzeContractDiagnostics } from "@/lib/contract-diagnostics";
import { projectPatchSchema } from "@/lib/validators";
import { parseNumericInput } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { PROJECT_STATUS_MAP } from "@/lib/constants";
import {
  invalidIdResponse,
  isValidUuid,
  parseJsonBody,
} from "@/lib/api-utils";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do projeto inválido");

  const auth = await requireApiAuth("projects:read", {
    pathname: `/api/projects/${id}`,
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const [project] = await db
    .select({
      id: projects.id,
      name: projects.name,
      clientId: projects.clientId,
      clientCompany: clients.company,
      clientName: clients.name,
      description: projects.description,
      ownerId: projects.ownerId,
      ownerName: users.name,
      status: projects.status,
      startDate: projects.startDate,
      dueDate: projects.dueDate,
      nextDelivery: projects.nextDelivery,
      soldValue: projects.soldValue,
      monthlyFee: projects.monthlyFee,
      githubUrl: projects.githubUrl,
      productionUrl: projects.productionUrl,
      importantLinks: projects.importantLinks,
      contractTerms: projects.contractTerms,
      notes: projects.notes,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
    })
    .from(projects)
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .leftJoin(users, eq(projects.ownerId, users.id))
    .where(eq(projects.id, id))
    .limit(1);

  if (!project) {
    return NextResponse.json({ error: "Projeto não encontrado" }, { status: 404 });
  }

  const skipSensitive = auth.isVmOps || auth.isVmPmo;

  const [
    participants,
    projectTasks,
    projectContract,
    projectFinancial,
    projectMeetings,
    projectSecrets,
    projectActivities,
    linkedContracts,
    clientFullRows,
    companyRows,
  ] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
      })
      .from(projectParticipants)
      .innerJoin(users, eq(projectParticipants.userId, users.id))
      .where(eq(projectParticipants.projectId, id)),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        projectId: tasks.projectId,
        clientId: tasks.clientId,
        assigneeId: tasks.assigneeId,
        assigneeName: users.name,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        status: tasks.status,
        description: tasks.description,
        completedAt: tasks.completedAt,
      })
      .from(tasks)
      .leftJoin(users, eq(tasks.assigneeId, users.id))
      .where(eq(tasks.projectId, id))
      .orderBy(asc(tasks.dueDate), desc(tasks.updatedAt)),
    skipSensitive
      ? Promise.resolve([])
      : db
          .select()
          .from(recurringPayments)
          .where(eq(recurringPayments.projectId, id))
          .limit(1),
    skipSensitive
      ? Promise.resolve([])
      : db
          .select({
            id: financialEntries.id,
            description: financialEntries.description,
            entryType: financialEntries.entryType,
            amount: financialEntries.amount,
            dueDate: financialEntries.dueDate,
            paidAt: financialEntries.paidAt,
            status: financialEntries.status,
          })
          .from(financialEntries)
          .where(eq(financialEntries.projectId, id))
          .orderBy(asc(financialEntries.dueDate)),
    db
      .select({
        id: meetings.id,
        title: meetings.title,
        meetingDate: meetings.meetingDate,
        decisions: meetings.decisions,
        nextActions: meetings.nextActions,
      })
      .from(meetings)
      .where(eq(meetings.projectId, id))
      .orderBy(desc(meetings.meetingDate))
      .limit(10),
    skipSensitive
      ? Promise.resolve([])
      : db
          .select({
            id: secrets.id,
            name: secrets.name,
            service: secrets.service,
            url: secrets.url,
            login: secrets.login,
            credentialType: secrets.credentialType,
            updatedAt: secrets.updatedAt,
          })
          .from(secrets)
          .where(eq(secrets.projectId, id))
          .orderBy(desc(secrets.updatedAt)),
    db
      .select({
        id: activities.id,
        action: activities.action,
        description: activities.description,
        createdAt: activities.createdAt,
        userName: users.name,
      })
      .from(activities)
      .leftJoin(users, eq(activities.userId, users.id))
      .where(
        and(eq(activities.entityType, "project"), eq(activities.entityId, id))
      )
      .orderBy(desc(activities.createdAt))
      .limit(20),
    auth.isVmOps
      ? Promise.resolve([])
      : db
          .select({
            id: contractDocuments.id,
            contractNumber: contractDocuments.contractNumber,
            title: contractDocuments.title,
            documentKind: contractDocuments.documentKind,
            parentContractId: contractDocuments.parentContractId,
            templateType: contractDocuments.templateType,
            status: contractDocuments.status,
            currentVersion: contractDocuments.currentVersion,
            source: contractDocuments.source,
            totalValue: contractDocuments.totalValue,
            monthlyFee: contractDocuments.monthlyFee,
            signedUrl: contractDocuments.signedUrl,
            signedAt: contractDocuments.signedAt,
            updatedAt: contractDocuments.updatedAt,
          })
          .from(contractDocuments)
          .where(eq(contractDocuments.projectId, id))
          .orderBy(desc(contractDocuments.updatedAt)),
    auth.isVmOps
      ? Promise.resolve([])
      : db
          .select()
          .from(clients)
          .where(eq(clients.id, project.clientId))
          .limit(1),
    auth.isVmOps
      ? Promise.resolve([])
      : db.select().from(companySettings).limit(1),
  ]);

  if (auth.isVmOps) {
    return NextResponse.json(
      sanitizeProjectDetailForVmOps({
        project: {
          ...project,
          participants,
        },
        tasks: projectTasks,
        meetings: projectMeetings,
        activities: projectActivities,
      })
    );
  }

  const contractDiagnostics = analyzeContractDiagnostics({
    company: companyRows[0] ?? null,
    client: clientFullRows[0] ?? null,
    project,
  });

  if (auth.isVmPmo) {
    return NextResponse.json({
      project: {
        ...project,
        participants: participants.map((p) => ({ id: p.id, name: p.name })),
      },
      tasks: projectTasks,
      meetings: projectMeetings,
      contractDocuments: linkedContracts,
      contractDiagnostics,
      activities: projectActivities,
    });
  }

  return NextResponse.json({
    project: {
      ...project,
      participants,
    },
    tasks: projectTasks,
    contract: projectContract[0] ?? null,
    contractDocuments: linkedContracts,
    contractDiagnostics,
    financialEntries: projectFinancial,
    meetings: projectMeetings,
    secrets: projectSecrets,
    activities: projectActivities,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do projeto inválido");

  const auth = await requireApiAuth("projects:write", {
    pathname: `/api/projects/${id}`,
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
      VM_OPS_PROJECT_PATCH_ALLOWED_FIELDS
    );
    if (!fieldCheck.allowed) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "project",
        entityId: id,
        action: "vm_ops_denied",
        description: `Tentativa bloqueada de alterar campo(s) não autorizado(s) no projeto: ${fieldCheck.disallowedFields.join(", ")}.`,
        metadata: { disallowedFields: fieldCheck.disallowedFields },
      });
      return NextResponse.json(
        {
          error: `Campo(s) não autorizado(s) para o perfil vm_ops em projetos: ${fieldCheck.disallowedFields.join(", ")}.`,
          code: "FORBIDDEN_FIELDS",
          disallowedFields: fieldCheck.disallowedFields,
        },
        { status: 403 }
      );
    }
    changedFields = fieldCheck.allowedFieldsUsed;
  } else if (auth.isVmPmo) {
    const fieldCheck = validateVmOpsWriteFields(
      parsedBody.data,
      VM_PMO_PROJECT_PATCH_ALLOWED_FIELDS
    );
    if (!fieldCheck.allowed) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "project",
        entityId: id,
        action: "vm_pmo_denied",
        description: `Tentativa bloqueada do agente vm_pmo de alterar campo(s) não autorizado(s) no projeto: ${fieldCheck.disallowedFields.join(", ")}.`,
        metadata: { disallowedFields: fieldCheck.disallowedFields },
      });
      return NextResponse.json(
        {
          error: `Campo(s) não autorizado(s) para o perfil vm_pmo em projetos: ${fieldCheck.disallowedFields.join(", ")}.`,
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
      .from(projects)
      .where(eq(projects.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Projeto não encontrado" },
        { status: 404 }
      );
    }

    const parsed = projectPatchSchema.safeParse(parsedBody.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const updated = await db.transaction(async (tx) => {
      const [proj] = await tx
        .update(projects)
        .set({
          ...(d.name !== undefined ? { name: d.name } : {}),
          ...(d.clientId !== undefined ? { clientId: d.clientId } : {}),
          ...(d.description !== undefined ? { description: d.description } : {}),
          ...(d.ownerId !== undefined ? { ownerId: d.ownerId } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          ...(d.startDate !== undefined ? { startDate: d.startDate || null } : {}),
          ...(d.dueDate !== undefined ? { dueDate: d.dueDate || null } : {}),
          ...(d.nextDelivery !== undefined ? { nextDelivery: d.nextDelivery } : {}),
          ...(d.soldValue !== undefined
            ? { soldValue: parseNumericInput(d.soldValue) }
            : {}),
          ...(d.monthlyFee !== undefined
            ? { monthlyFee: parseNumericInput(d.monthlyFee) }
            : {}),
          ...(d.githubUrl !== undefined ? { githubUrl: d.githubUrl } : {}),
          ...(d.productionUrl !== undefined
            ? { productionUrl: d.productionUrl }
            : {}),
          ...(d.importantLinks !== undefined
            ? { importantLinks: d.importantLinks }
            : {}),
          ...(d.contractTerms !== undefined
            ? { contractTerms: d.contractTerms }
            : {}),
          ...(d.notes !== undefined ? { notes: d.notes } : {}),
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id))
        .returning();

      if (d.participantIds !== undefined) {
        await tx
          .delete(projectParticipants)
          .where(eq(projectParticipants.projectId, id));

        const uniqueIds = Array.from(new Set(d.participantIds));
        if (uniqueIds.length > 0) {
          await tx
            .insert(projectParticipants)
            .values(uniqueIds.map((userId) => ({ projectId: id, userId })))
            .onConflictDoNothing();
        }
      }

      return proj;
    });

    if (d.status && d.status !== existing.status) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "project",
        entityId: updated.id,
        action: "project_status_changed",
        description: `Status do projeto "${updated.name}" alterado de ${PROJECT_STATUS_MAP[existing.status].label} para ${PROJECT_STATUS_MAP[updated.status].label}.`,
        metadata: { changedFields },
      });
    } else {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "project",
        entityId: updated.id,
        action: "project_updated",
        description: `Projeto "${updated.name}" atualizado${changedFields.length ? ` (${changedFields.join(", ")})` : ""}.`,
        metadata: { changedFields },
      });
    }

    return NextResponse.json({
      project: auth.isVmOps ? sanitizeProjectForVmOps(updated) : updated,
    });
  } catch (err) {
    console.error("Erro ao atualizar projeto:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar projeto" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do projeto inválido");

  const auth = await requireApiAuth("projects:write", {
    pathname: `/api/projects/${id}`,
    method: "DELETE",
  });
  if (!auth.ok) return auth.response;
  const [deleted] = await db
    .delete(projects)
    .where(eq(projects.id, id))
    .returning({ id: projects.id });

  if (!deleted) {
    return NextResponse.json({ error: "Projeto não encontrado" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
