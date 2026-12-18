import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  activities,
  clients,
  contacts,
  contractDocuments,
  financialEntries,
  leads,
  meetings,
  projects,
  users,
} from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import {
  sanitizeClientDetailForVmOps,
  validateVmOpsWriteFields,
  VM_PMO_CLIENT_PATCH_ALLOWED_FIELDS,
} from "@/lib/agent-policy";
import { clientPatchSchema } from "@/lib/validators";
import { logActivity } from "@/lib/activity";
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
  if (!isValidUuid(id)) return invalidIdResponse("ID do cliente inválido");

  const auth = await requireApiAuth("clients:read", {
    pathname: `/api/clients/${id}`,
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const [client] = await db
    .select({
      id: clients.id,
      name: clients.name,
      company: clients.company,
      email: clients.email,
      phone: clients.phone,
      website: clients.website,
      instagram: clients.instagram,
      personType: clients.personType,
      legalName: clients.legalName,
      tradeName: clients.tradeName,
      document: clients.document,
      address: clients.address,
      representativeName: clients.representativeName,
      representativeRole: clients.representativeRole,
      representativeCpf: clients.representativeCpf,
      representativeDocument: clients.representativeDocument,
      officialEmail: clients.officialEmail,
      registrationStatus: clients.registrationStatus,
      registrationCheckedAt: clients.registrationCheckedAt,
      registrationNotes: clients.registrationNotes,
      ownerId: clients.ownerId,
      ownerName: users.name,
      status: clients.status,
      importantLinks: clients.importantLinks,
      notes: clients.notes,
      createdAt: clients.createdAt,
      updatedAt: clients.updatedAt,
    })
    .from(clients)
    .leftJoin(users, eq(clients.ownerId, users.id))
    .where(eq(clients.id, id))
    .limit(1);

  if (!client) {
    return NextResponse.json({ error: "Cliente não encontrado" }, { status: 404 });
  }

  if (auth.isVmOps) {
    const [clientProjects, clientMeetings] = await Promise.all([
      db
        .select({
          id: projects.id,
          name: projects.name,
          status: projects.status,
          ownerId: projects.ownerId,
          ownerName: users.name,
          startDate: projects.startDate,
          dueDate: projects.dueDate,
          nextDelivery: projects.nextDelivery,
          githubUrl: projects.githubUrl,
          productionUrl: projects.productionUrl,
          updatedAt: projects.updatedAt,
        })
        .from(projects)
        .leftJoin(users, eq(projects.ownerId, users.id))
        .where(eq(projects.clientId, id))
        .orderBy(desc(projects.updatedAt)),
      db
        .select({
          id: meetings.id,
          title: meetings.title,
          meetingDate: meetings.meetingDate,
          decisions: meetings.decisions,
          nextActions: meetings.nextActions,
        })
        .from(meetings)
        .where(eq(meetings.clientId, id))
        .orderBy(desc(meetings.meetingDate))
        .limit(10),
    ]);

    return NextResponse.json(
      sanitizeClientDetailForVmOps({
        client,
        projects: clientProjects,
        meetings: clientMeetings,
      })
    );
  }

  const [
    clientContacts,
    clientProjects,
    clientMeetings,
    clientContracts,
    clientFinancial,
    originLeads,
    clientActivities,
  ] = await Promise.all([
    db
      .select()
      .from(contacts)
      .where(eq(contacts.clientId, id))
      .orderBy(desc(contacts.isPrimary), desc(contacts.createdAt)),
    db
      .select({
        id: projects.id,
        name: projects.name,
        status: projects.status,
        ownerId: projects.ownerId,
        ownerName: users.name,
        startDate: projects.startDate,
        dueDate: projects.dueDate,
        nextDelivery: projects.nextDelivery,
        soldValue: projects.soldValue,
        monthlyFee: projects.monthlyFee,
        contractTerms: projects.contractTerms,
        githubUrl: projects.githubUrl,
        productionUrl: projects.productionUrl,
        updatedAt: projects.updatedAt,
      })
      .from(projects)
      .leftJoin(users, eq(projects.ownerId, users.id))
      .where(eq(projects.clientId, id))
      .orderBy(desc(projects.updatedAt)),
    db
      .select({
        id: meetings.id,
        title: meetings.title,
        meetingDate: meetings.meetingDate,
        decisions: meetings.decisions,
        nextActions: meetings.nextActions,
      })
      .from(meetings)
      .where(eq(meetings.clientId, id))
      .orderBy(desc(meetings.meetingDate))
      .limit(10),
    db
      .select({
        id: contractDocuments.id,
        contractNumber: contractDocuments.contractNumber,
        title: contractDocuments.title,
        documentKind: contractDocuments.documentKind,
        status: contractDocuments.status,
        currentVersion: contractDocuments.currentVersion,
        totalValue: contractDocuments.totalValue,
        monthlyFee: contractDocuments.monthlyFee,
        projectId: contractDocuments.projectId,
        signedAt: contractDocuments.signedAt,
        updatedAt: contractDocuments.updatedAt,
      })
      .from(contractDocuments)
      .where(eq(contractDocuments.clientId, id))
      .orderBy(desc(contractDocuments.updatedAt)),
    auth.isVmPmo
      ? Promise.resolve([])
      : db
          .select({
            id: financialEntries.id,
            description: financialEntries.description,
            amount: financialEntries.amount,
            dueDate: financialEntries.dueDate,
            status: financialEntries.status,
            entryType: financialEntries.entryType,
          })
          .from(financialEntries)
          .where(eq(financialEntries.clientId, id))
          .orderBy(asc(financialEntries.dueDate))
          .limit(15),
    auth.isVmPmo
      ? Promise.resolve([])
      : db
          .select({
            id: leads.id,
            company: leads.company,
            source: leads.source,
            convertedAt: leads.convertedAt,
          })
          .from(leads)
          .where(eq(leads.convertedClientId, id)),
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
        and(eq(activities.entityType, "client"), eq(activities.entityId, id))
      )
      .orderBy(desc(activities.createdAt))
      .limit(20),
  ]);

  if (auth.isVmPmo) {
    return NextResponse.json({
      client,
      contacts: clientContacts,
      projects: clientProjects,
      meetings: clientMeetings,
      contracts: clientContracts,
      activities: clientActivities,
    });
  }

  return NextResponse.json({
    client,
    contacts: clientContacts,
    projects: clientProjects,
    meetings: clientMeetings,
    contracts: clientContracts,
    financialEntries: clientFinancial,
    originLeads,
    activities: clientActivities,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do cliente inválido");

  const auth = await requireApiAuth("clients:write", {
    pathname: `/api/clients/${id}`,
    method: "PATCH",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  let changedFields: string[] = [];
  if (auth.isVmPmo) {
    const fieldCheck = validateVmOpsWriteFields(
      parsedBody.data,
      VM_PMO_CLIENT_PATCH_ALLOWED_FIELDS
    );
    if (!fieldCheck.allowed) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: "client",
        entityId: id,
        action: "vm_pmo_denied",
        description: `Tentativa bloqueada do agente vm_pmo de alterar campo(s) não contratual(is) no cliente: ${fieldCheck.disallowedFields.join(", ")}.`,
        metadata: { disallowedFields: fieldCheck.disallowedFields },
      });
      return NextResponse.json(
        {
          error: `Campo(s) não autorizado(s) para o perfil vm_pmo em clientes: ${fieldCheck.disallowedFields.join(", ")}.`,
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
    const parsed = clientPatchSchema.safeParse(parsedBody.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const [updated] = await db
      .update(clients)
      .set({
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.company !== undefined ? { company: d.company } : {}),
        ...(d.email !== undefined ? { email: d.email } : {}),
        ...(d.phone !== undefined ? { phone: d.phone } : {}),
        ...(d.website !== undefined ? { website: d.website } : {}),
        ...(d.instagram !== undefined ? { instagram: d.instagram } : {}),
        ...(d.personType !== undefined ? { personType: d.personType } : {}),
        ...(d.legalName !== undefined ? { legalName: d.legalName } : {}),
        ...(d.tradeName !== undefined ? { tradeName: d.tradeName } : {}),
        ...(d.document !== undefined ? { document: d.document } : {}),
        ...(d.address !== undefined ? { address: d.address } : {}),
        ...(d.representativeName !== undefined
          ? { representativeName: d.representativeName }
          : {}),
        ...(d.representativeRole !== undefined
          ? { representativeRole: d.representativeRole }
          : {}),
        ...(d.representativeCpf !== undefined
          ? { representativeCpf: d.representativeCpf }
          : {}),
        ...(d.representativeDocument !== undefined
          ? { representativeDocument: d.representativeDocument }
          : {}),
        ...(d.officialEmail !== undefined
          ? { officialEmail: d.officialEmail }
          : {}),
        ...(d.registrationStatus !== undefined
          ? {
              registrationStatus: d.registrationStatus,
              registrationCheckedAt:
                d.registrationStatus === "conferido" ? new Date() : null,
            }
          : {}),
        ...(d.registrationNotes !== undefined
          ? { registrationNotes: d.registrationNotes }
          : {}),
        ...(d.ownerId !== undefined ? { ownerId: d.ownerId } : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
        ...(d.importantLinks !== undefined
          ? { importantLinks: d.importantLinks }
          : {}),
        ...(d.notes !== undefined ? { notes: d.notes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(clients.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Cliente não encontrado" },
        { status: 404 }
      );
    }

    await logActivity({
      userId: authUser.id,
      actor: auth.ctx,
      entityType: "client",
      entityId: updated.id,
      action: "client_updated",
      description: `Dados do cliente "${updated.company}" atualizados${changedFields.length ? ` (${changedFields.join(", ")})` : ""}.`,
      metadata: { changedFields },
    });

    return NextResponse.json({ client: updated });
  } catch (err) {
    console.error("Erro ao atualizar cliente:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar cliente" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do cliente inválido");

  const auth = await requireApiAuth("clients:write", {
    pathname: `/api/clients/${id}`,
    method: "DELETE",
  });
  if (!auth.ok) return auth.response;
  const [deleted] = await db
    .delete(clients)
    .where(eq(clients.id, id))
    .returning({ id: clients.id });

  if (!deleted) {
    return NextResponse.json({ error: "Cliente não encontrado" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
