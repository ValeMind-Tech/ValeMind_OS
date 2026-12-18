import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  companySettings,
  contractDocuments,
  contractVersions,
  projects,
  users,
  type ContractAttachment,
} from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { VM_PMO_ALLOWED_CONTRACT_STATUSES } from "@/lib/agent-policy";
import { contractDocumentPatchSchema } from "@/lib/validators";
import { parseNumericInput } from "@/lib/format";
import {
  invalidIdResponse,
  isValidUuid,
  parseJsonBody,
} from "@/lib/api-utils";
import { logActivity } from "@/lib/activity";
import { CONTRACT_DOC_STATUS_MAP } from "@/lib/constants";
import {
  analyzeContractDiagnostics,
  buildContractSnapshot,
  computeContractContentHash,
} from "@/lib/contract-diagnostics";

const SIGNED_LOCKED_FIELDS = [
  "title",
  "documentKind",
  "parentContractId",
  "templateType",
  "source",
  "clientId",
  "projectId",
  "totalValue",
  "setupValue",
  "monthlyFee",
  "dueDay",
  "paymentMethod",
  "startDate",
  "dueDate",
  "ipMode",
  "content",
  "createVersion",
] as const;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do contrato inválido");

  const auth = await requireApiAuth("contracts:read", {
    pathname: `/api/contracts/${id}`,
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const [contractRow] = await db
    .select()
    .from(contractDocuments)
    .where(eq(contractDocuments.id, id))
    .limit(1);

  if (!contractRow) {
    return NextResponse.json(
      { error: "Contrato não encontrado" },
      { status: 404 }
    );
  }

  const [
    [clientRow],
    [companyRow],
    projectRows,
    versionRows,
    childRows,
    parentRows,
  ] = await Promise.all([
    db
      .select()
      .from(clients)
      .where(eq(clients.id, contractRow.clientId))
      .limit(1),
    db.select().from(companySettings).limit(1),
    contractRow.projectId
      ? db
          .select()
          .from(projects)
          .where(eq(projects.id, contractRow.projectId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({
        id: contractVersions.id,
        contractId: contractVersions.contractId,
        versionNumber: contractVersions.versionNumber,
        label: contractVersions.label,
        source: contractVersions.source,
        statusAtVersion: contractVersions.statusAtVersion,
        content: contractVersions.content,
        contentHash: contractVersions.contentHash,
        snapshotData: contractVersions.snapshotData,
        attachmentsSnapshot: contractVersions.attachmentsSnapshot,
        internalAuditNotes: contractVersions.internalAuditNotes,
        changeSummary: contractVersions.changeSummary,
        createdById: contractVersions.createdById,
        createdByName: users.name,
        createdByTokenId: contractVersions.createdByTokenId,
        createdAt: contractVersions.createdAt,
      })
      .from(contractVersions)
      .leftJoin(users, eq(contractVersions.createdById, users.id))
      .where(eq(contractVersions.contractId, id))
      .orderBy(desc(contractVersions.versionNumber)),
    db
      .select({
        id: contractDocuments.id,
        contractNumber: contractDocuments.contractNumber,
        title: contractDocuments.title,
        documentKind: contractDocuments.documentKind,
        status: contractDocuments.status,
        currentVersion: contractDocuments.currentVersion,
        totalValue: contractDocuments.totalValue,
        signedAt: contractDocuments.signedAt,
        updatedAt: contractDocuments.updatedAt,
      })
      .from(contractDocuments)
      .where(eq(contractDocuments.parentContractId, id))
      .orderBy(desc(contractDocuments.createdAt)),
    contractRow.parentContractId
      ? db
          .select({
            id: contractDocuments.id,
            contractNumber: contractDocuments.contractNumber,
            title: contractDocuments.title,
            status: contractDocuments.status,
          })
          .from(contractDocuments)
          .where(eq(contractDocuments.id, contractRow.parentContractId))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const projectRow = projectRows[0] ?? null;

  const diagnostics = analyzeContractDiagnostics({
    company: companyRow ?? null,
    client: clientRow ?? null,
    project: projectRow,
    contract: contractRow,
  });

  const contract = {
    ...contractRow,
    clientCompany: clientRow?.company ?? "",
    clientLegalName: clientRow?.legalName ?? null,
    clientDocument: clientRow?.document ?? null,
    clientPersonType: clientRow?.personType ?? "pj",
    clientRegistrationStatus: clientRow?.registrationStatus ?? "pendente",
    projectName: projectRow?.name ?? null,
  };

  return NextResponse.json({
    contract,
    company: companyRow ?? null,
    client: clientRow ?? null,
    project: projectRow,
    versions: versionRows,
    childDocuments: childRows,
    parentContract: parentRows[0] ?? null,
    diagnostics,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do contrato inválido");

  const auth = await requireApiAuth("contracts:write", {
    pathname: `/api/contracts/${id}`,
    method: "PATCH",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = contractDocumentPatchSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }

  try {
    const [existing] = await db
      .select()
      .from(contractDocuments)
      .where(eq(contractDocuments.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Contrato não encontrado" },
        { status: 404 }
      );
    }

    const d = parsed.data;
    const rawBody =
      parsedBody.data && typeof parsedBody.data === "object"
        ? (parsedBody.data as Record<string, unknown>)
        : {};

    // 1. Restrição de status para agente vm_pmo
    if (
      auth.isVmPmo &&
      d.status !== undefined &&
      !VM_PMO_ALLOWED_CONTRACT_STATUSES.has(d.status)
    ) {
      return NextResponse.json(
        {
          error: `O perfil vm_pmo não pode alterar o status do contrato para "${d.status}". Aprovação, envio e assinatura exigem ação humana.`,
          code: "PMO_STATUS_RESTRICTED",
        },
        { status: 403 }
      );
    }

    // 2. Proteção de imutabilidade para documentos assinados (impede alterações silenciosas!)
    if (existing.status === "assinado") {
      const attemptedLockedFields = SIGNED_LOCKED_FIELDS.filter(
        (field) => field in rawBody && rawBody[field] !== undefined
      );
      const attemptingDisallowedStatus =
        d.status !== undefined &&
        d.status !== "assinado" &&
        (auth.isVmPmo || d.status !== "cancelado");

      if (attemptedLockedFields.length > 0 || attemptingDisallowedStatus) {
        await logActivity({
          userId: authUser.id,
          actor: auth.ctx,
          entityType: existing.projectId ? "project" : "contract",
          entityId: existing.projectId ?? existing.id,
          action: "contract_signed_edit_blocked",
          description: `Tentativa bloqueada de alterar contrato assinado ${existing.contractNumber}.`,
          metadata: {
            contractId: existing.id,
            attemptedLockedFields,
            requestedStatus: d.status ?? null,
          },
        });
        return NextResponse.json(
          {
            error:
              "Contrato assinado é imutável e não permite alteração de texto, valores ou condições. Crie um Termo Aditivo vinculado para formalizar mudanças.",
            code: "SIGNED_CONTRACT_IMMUTABLE",
            lockedFields: attemptedLockedFields,
          },
          { status: 409 }
        );
      }

      // Em contrato assinado, permite apenas vincular/atualizar evidência de assinatura, provedor, auditoria ou anexos de comprovação
      const nowIso = new Date().toISOString();
      const mergedAttachments: ContractAttachment[] | undefined =
        d.attachments !== undefined
          ? d.attachments.map((a) => ({
              id: a.id || randomUUID(),
              label: a.label,
              kind: a.kind,
              url: a.url,
              notes: a.notes ?? null,
              versionRef: a.versionRef ?? `v${existing.currentVersion}`,
              addedAt: a.addedAt || nowIso,
              content: a.content ?? null,
              filename: a.filename ?? null,
              isPrivate: a.isPrivate ?? a.kind === "auditoria",
            }))
          : undefined;

      const [updatedSigned] = await db
        .update(contractDocuments)
        .set({
          ...(d.signedUrl !== undefined ? { signedUrl: d.signedUrl } : {}),
          ...(d.signatureProvider !== undefined
            ? { signatureProvider: d.signatureProvider }
            : {}),
          ...(d.internalAuditNotes !== undefined
            ? { internalAuditNotes: d.internalAuditNotes }
            : {}),
          ...(mergedAttachments !== undefined
            ? { attachments: mergedAttachments }
            : {}),
          ...(d.status === "cancelado" ? { status: "cancelado" } : {}),
          updatedAt: new Date(),
        })
        .where(eq(contractDocuments.id, id))
        .returning();

      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: updatedSigned.projectId ? "project" : "contract",
        entityId: updatedSigned.projectId ?? updatedSigned.id,
        action:
          d.status === "cancelado"
            ? "contract_status_changed"
            : "contract_signed_metadata_updated",
        description:
          d.status === "cancelado"
            ? `Contrato ${updatedSigned.contractNumber} marcado como Cancelado.`
            : `Evidências/anexos do contrato assinado ${updatedSigned.contractNumber} atualizados (texto e valores preservados).`,
        metadata: { contractId: updatedSigned.id },
      });

      return NextResponse.json({ contract: updatedSigned });
    }

    // 3. Documento ainda editável (rascunho / revisao / aprovado / enviado / cancelado)
    const now = new Date();
    const nextClientId = d.clientId ?? existing.clientId;
    const nextProjectId =
      d.projectId !== undefined ? d.projectId : existing.projectId;
    const nextContent = d.content !== undefined ? d.content : existing.content;
    const nextContentHash = computeContractContentHash(nextContent);
    const contentChanged = nextContentHash !== (existing.contentHash ?? computeContractContentHash(existing.content));
    const shouldCreateVersion = Boolean(d.createVersion) || contentChanged;

    const nowIso = now.toISOString();
    const nextAttachments: ContractAttachment[] =
      d.attachments !== undefined
        ? d.attachments.map((a) => ({
            id: a.id || randomUUID(),
            label: a.label,
            kind: a.kind,
            url: a.url,
            notes: a.notes ?? null,
            versionRef:
              a.versionRef ??
              `v${shouldCreateVersion ? existing.currentVersion + 1 : existing.currentVersion}`,
            addedAt: a.addedAt || nowIso,
            content: a.content ?? null,
            filename: a.filename ?? null,
            isPrivate: a.isPrivate ?? a.kind === "auditoria",
          }))
        : existing.attachments ?? [];

    const [[clientRow], [companyRow], projectRows] = await Promise.all([
      db.select().from(clients).where(eq(clients.id, nextClientId)).limit(1),
      db.select().from(companySettings).limit(1),
      nextProjectId
        ? db
            .select()
            .from(projects)
            .where(eq(projects.id, nextProjectId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    if (!clientRow) {
      return NextResponse.json(
        { error: "Cliente selecionado não existe" },
        { status: 400 }
      );
    }

    const projectRow = projectRows[0] ?? null;

    const nextTotal =
      d.totalValue !== undefined
        ? parseNumericInput(d.totalValue)
        : existing.totalValue;
    const nextSetup =
      d.setupValue !== undefined
        ? parseNumericInput(d.setupValue)
        : existing.setupValue;
    const nextMonthly =
      d.monthlyFee !== undefined
        ? parseNumericInput(d.monthlyFee)
        : existing.monthlyFee;
    const nextDueDay = d.dueDay ?? existing.dueDay;
    const nextPaymentMethod =
      d.paymentMethod !== undefined ? d.paymentMethod : existing.paymentMethod;
    const nextStartDate =
      d.startDate !== undefined ? d.startDate || null : existing.startDate;
    const nextDueDate =
      d.dueDate !== undefined ? d.dueDate || null : existing.dueDate;
    const nextIpMode = d.ipMode ?? existing.ipMode;
    const nextTemplateType = d.templateType ?? existing.templateType;
    const nextDocumentKind = d.documentKind ?? existing.documentKind;
    const nextStatus = d.status ?? existing.status;
    const nextSource = auth.isVmPmo ? "openbot" : (d.source ?? existing.source);

    const freshSnapshot = buildContractSnapshot({
      company: companyRow ?? null,
      client: clientRow,
      project: projectRow,
      commercial: {
        totalValue: nextTotal,
        setupValue: nextSetup,
        monthlyFee: nextMonthly,
        dueDay: nextDueDay,
        paymentMethod: nextPaymentMethod,
        startDate: nextStartDate,
        dueDate: nextDueDate,
        ipMode: nextIpMode,
        templateType: nextTemplateType,
        documentKind: nextDocumentKind,
      },
    });

    const nextVersionNumber = shouldCreateVersion
      ? existing.currentVersion + 1
      : existing.currentVersion;

    const reviewedAt =
      nextStatus === "revisao" && !existing.reviewedAt ? now : existing.reviewedAt;
    const approvedAt =
      nextStatus === "aprovado" && !existing.approvedAt ? now : existing.approvedAt;
    const approvedById =
      nextStatus === "aprovado" && !existing.approvedById
        ? authUser.id
        : existing.approvedById;
    const sentAt =
      nextStatus === "enviado" && !existing.sentAt ? now : existing.sentAt;
    const signedAt =
      nextStatus === "assinado" && !existing.signedAt ? now : existing.signedAt;

    const { updated, createdVersion } = await db.transaction(async (tx) => {
      const [doc] = await tx
        .update(contractDocuments)
        .set({
          ...(d.title !== undefined ? { title: d.title } : {}),
          documentKind: nextDocumentKind,
          ...(d.parentContractId !== undefined
            ? { parentContractId: d.parentContractId }
            : {}),
          templateType: nextTemplateType,
          source: nextSource,
          clientId: nextClientId,
          projectId: nextProjectId,
          status: nextStatus,
          currentVersion: nextVersionNumber,
          totalValue: nextTotal,
          setupValue: nextSetup,
          monthlyFee: nextMonthly,
          dueDay: nextDueDay,
          paymentMethod: nextPaymentMethod,
          startDate: nextStartDate,
          dueDate: nextDueDate,
          ipMode: nextIpMode,
          content: nextContent,
          contentHash: nextContentHash,
          snapshotData: shouldCreateVersion
            ? freshSnapshot
            : (existing.snapshotData ?? freshSnapshot),
          attachments: nextAttachments,
          ...(d.internalAuditNotes !== undefined
            ? { internalAuditNotes: d.internalAuditNotes }
            : {}),
          ...(d.signatureProvider !== undefined
            ? { signatureProvider: d.signatureProvider }
            : {}),
          ...(d.signedUrl !== undefined ? { signedUrl: d.signedUrl } : {}),
          reviewedAt,
          approvedAt,
          approvedById,
          sentAt,
          signedAt,
          updatedAt: now,
        })
        .where(eq(contractDocuments.id, id))
        .returning();

      let ver = null;
      if (shouldCreateVersion) {
        const [insertedVer] = await tx
          .insert(contractVersions)
          .values({
            contractId: doc.id,
            versionNumber: nextVersionNumber,
            label: d.versionLabel || `v${nextVersionNumber}.0`,
            source: nextSource,
            statusAtVersion: nextStatus,
            content: nextContent,
            contentHash: nextContentHash,
            snapshotData: freshSnapshot,
            attachmentsSnapshot: nextAttachments,
            internalAuditNotes:
              d.internalAuditNotes !== undefined
                ? d.internalAuditNotes
                : existing.internalAuditNotes,
            changeSummary:
              d.changeSummary ||
              (auth.isVmPmo
                ? "Nova revisão enviada via OpenBot PMO"
                : "Edição manual da minuta contratual"),
            createdById: authUser.id,
            createdByTokenId: auth.ctx.token?.id ?? null,
          })
          .returning();
        ver = insertedVer;
      }

      return { updated: doc, createdVersion: ver };
    });

    const diagnostics = analyzeContractDiagnostics({
      company: companyRow ?? null,
      client: clientRow,
      project: projectRow,
      contract: updated,
    });

    if (d.status && d.status !== existing.status) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: updated.projectId ? "project" : "contract",
        entityId: updated.projectId ?? updated.id,
        action: "contract_status_changed",
        description: `Contrato ${updated.contractNumber} alterado para ${CONTRACT_DOC_STATUS_MAP[updated.status].label}.`,
        metadata: {
          contractId: updated.id,
          fromStatus: existing.status,
          toStatus: updated.status,
          versionNumber: updated.currentVersion,
        },
      });
    } else if (shouldCreateVersion) {
      await logActivity({
        userId: authUser.id,
        actor: auth.ctx,
        entityType: updated.projectId ? "project" : "contract",
        entityId: updated.projectId ?? updated.id,
        action: "contract_version_created",
        description: `Nova versão v${updated.currentVersion} registrada no contrato ${updated.contractNumber}.`,
        metadata: {
          contractId: updated.id,
          versionNumber: updated.currentVersion,
          contentHash: updated.contentHash,
        },
      });
    }

    return NextResponse.json({
      contract: updated,
      version: createdVersion,
      diagnostics,
    });
  } catch (err) {
    console.error("Erro ao atualizar contrato:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar contrato" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do contrato inválido");

  const auth = await requireApiAuth("contracts:write", {
    pathname: `/api/contracts/${id}`,
    method: "DELETE",
  });
  if (!auth.ok) return auth.response;

  const [existing] = await db
    .select({
      id: contractDocuments.id,
      contractNumber: contractDocuments.contractNumber,
      status: contractDocuments.status,
      projectId: contractDocuments.projectId,
    })
    .from(contractDocuments)
    .where(eq(contractDocuments.id, id))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Contrato não encontrado" },
      { status: 404 }
    );
  }

  if (existing.status === "assinado") {
    return NextResponse.json(
      {
        error:
          "Não é permitido excluir um contrato assinado. Utilize o status Cancelado ou registre um Termo Aditivo.",
        code: "SIGNED_CONTRACT_IMMUTABLE",
      },
      { status: 409 }
    );
  }

  await db.delete(contractDocuments).where(eq(contractDocuments.id, id));

  await logActivity({
    userId: auth.user.id,
    actor: auth.ctx,
    entityType: existing.projectId ? "project" : "contract",
    entityId: existing.projectId ?? existing.id,
    action: "contract_document_deleted",
    description: `Contrato ${existing.contractNumber} excluído.`,
  });

  return NextResponse.json({ ok: true });
}
