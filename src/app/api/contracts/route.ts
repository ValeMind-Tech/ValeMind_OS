import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  companySettings,
  contractDocStatusEnum,
  contractDocumentKindEnum,
  contractDocuments,
  contractVersions,
  projects,
  users,
  type ContractAttachment,
  type ContractDocumentKind,
} from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { VM_PMO_ALLOWED_CONTRACT_STATUSES } from "@/lib/agent-policy";
import { contractDocumentSchema } from "@/lib/validators";
import { parseNumericInput } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import {
  analyzeContractDiagnostics,
  buildContractSnapshot,
  computeContractContentHash,
} from "@/lib/contract-diagnostics";
import { buildStandardContractText } from "@/lib/contract-templates";
import {
  parseJsonBody,
  validateEnumFilter,
  validateUuidFilter,
} from "@/lib/api-utils";

async function generateContractNumber(
  kind: ContractDocumentKind
): Promise<string> {
  const year = new Date().getFullYear();
  const kindPrefix =
    kind === "aditivo"
      ? `VM-AD-${year}-`
      : kind === "tap"
        ? `VM-TAP-${year}-`
        : kind === "anexo"
          ? `VM-ANX-${year}-`
          : `VM-${year}-`;

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contractDocuments)
    .where(ilike(contractDocuments.contractNumber, `${kindPrefix}%`));

  let nextNum = (row?.count ?? 0) + 1;
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `${kindPrefix}${String(nextNum + attempt).padStart(3, "0")}`;
    const [exists] = await db
      .select({ id: contractDocuments.id })
      .from(contractDocuments)
      .where(eq(contractDocuments.contractNumber, candidate))
      .limit(1);
    if (!exists) return candidate;
  }
  return `${kindPrefix}${Date.now().toString().slice(-5)}`;
}

export async function GET(request: Request) {
  const auth = await requireApiAuth("contracts:read", {
    pathname: "/api/contracts",
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "").trim();
  const kind = (searchParams.get("documentKind") ?? searchParams.get("kind") ?? "").trim();
  const clientId = (searchParams.get("clientId") ?? "").trim();
  const projectId = (searchParams.get("projectId") ?? "").trim();
  const parentContractId = (searchParams.get("parentContractId") ?? "").trim();

  const conditions = [];
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        ilike(contractDocuments.title, pattern),
        ilike(contractDocuments.contractNumber, pattern),
        ilike(clients.company, pattern),
        ilike(projects.name, pattern)
      )
    );
  }
  const statusCheck = validateEnumFilter(
    status,
    contractDocStatusEnum.enumValues,
    "status"
  );
  if (!statusCheck.ok) return statusCheck.response;
  if (statusCheck.value) {
    conditions.push(eq(contractDocuments.status, statusCheck.value));
  }

  const kindCheck = validateEnumFilter(
    kind,
    contractDocumentKindEnum.enumValues,
    "documentKind"
  );
  if (!kindCheck.ok) return kindCheck.response;
  if (kindCheck.value) {
    conditions.push(eq(contractDocuments.documentKind, kindCheck.value));
  }

  const clientCheck = validateUuidFilter(clientId, "clientId");
  if (!clientCheck.ok) return clientCheck.response;
  if (clientCheck.value) {
    conditions.push(eq(contractDocuments.clientId, clientCheck.value));
  }

  const projectCheck = validateUuidFilter(projectId, "projectId");
  if (!projectCheck.ok) return projectCheck.response;
  if (projectCheck.value) {
    conditions.push(eq(contractDocuments.projectId, projectCheck.value));
  }

  const parentCheck = validateUuidFilter(parentContractId, "parentContractId");
  if (!parentCheck.ok) return parentCheck.response;
  if (parentCheck.value) {
    conditions.push(eq(contractDocuments.parentContractId, parentCheck.value));
  }

  const rows = await db
    .select({
      id: contractDocuments.id,
      contractNumber: contractDocuments.contractNumber,
      title: contractDocuments.title,
      documentKind: contractDocuments.documentKind,
      parentContractId: contractDocuments.parentContractId,
      templateType: contractDocuments.templateType,
      source: contractDocuments.source,
      currentVersion: contractDocuments.currentVersion,
      clientId: contractDocuments.clientId,
      clientCompany: clients.company,
      clientName: clients.name,
      clientRegistrationStatus: clients.registrationStatus,
      projectId: contractDocuments.projectId,
      projectName: projects.name,
      status: contractDocuments.status,
      totalValue: contractDocuments.totalValue,
      setupValue: contractDocuments.setupValue,
      monthlyFee: contractDocuments.monthlyFee,
      dueDay: contractDocuments.dueDay,
      paymentMethod: contractDocuments.paymentMethod,
      startDate: contractDocuments.startDate,
      dueDate: contractDocuments.dueDate,
      ipMode: contractDocuments.ipMode,
      signatureProvider: contractDocuments.signatureProvider,
      signedUrl: contractDocuments.signedUrl,
      reviewedAt: contractDocuments.reviewedAt,
      approvedAt: contractDocuments.approvedAt,
      sentAt: contractDocuments.sentAt,
      signedAt: contractDocuments.signedAt,
      attachments: contractDocuments.attachments,
      createdByName: users.name,
      createdAt: contractDocuments.createdAt,
      updatedAt: contractDocuments.updatedAt,
    })
    .from(contractDocuments)
    .innerJoin(clients, eq(contractDocuments.clientId, clients.id))
    .leftJoin(projects, eq(contractDocuments.projectId, projects.id))
    .leftJoin(users, eq(contractDocuments.createdById, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(contractDocuments.updatedAt));

  return NextResponse.json({ contracts: rows });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth("contracts:write", {
    pathname: "/api/contracts",
    method: "POST",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = contractDocumentSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }

  try {
    const d = parsed.data;

    if (auth.isVmPmo && !VM_PMO_ALLOWED_CONTRACT_STATUSES.has(d.status)) {
      return NextResponse.json(
        {
          error: `O perfil vm_pmo só pode criar minutas com status "rascunho" ou "revisao" (recebido: "${d.status}"). Aprovação, envio e assinatura exigem ação humana.`,
          code: "PMO_STATUS_RESTRICTED",
        },
        { status: 403 }
      );
    }

    const [[clientRow], [companyRow], projectRows, parentRows] =
      await Promise.all([
        db.select().from(clients).where(eq(clients.id, d.clientId)).limit(1),
        db.select().from(companySettings).limit(1),
        d.projectId
          ? db
              .select()
              .from(projects)
              .where(eq(projects.id, d.projectId))
              .limit(1)
          : Promise.resolve([]),
        d.parentContractId
          ? db
              .select({
                id: contractDocuments.id,
                contractNumber: contractDocuments.contractNumber,
              })
              .from(contractDocuments)
              .where(eq(contractDocuments.id, d.parentContractId))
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
    if (d.projectId && !projectRow) {
      return NextResponse.json(
        { error: "Projeto selecionado não existe" },
        { status: 400 }
      );
    }

    const parentRow = parentRows[0] ?? null;
    if (d.parentContractId && !parentRow) {
      return NextResponse.json(
        { error: "Contrato principal vinculado não existe" },
        { status: 400 }
      );
    }

    const resolvedTotal =
      parseNumericInput(d.totalValue) ?? projectRow?.soldValue ?? null;
    const resolvedSetup = parseNumericInput(d.setupValue);
    const resolvedMonthly =
      parseNumericInput(d.monthlyFee) ??
      projectRow?.monthlyFee ??
      (projectRow?.contractTerms?.maintenance?.monthlyFee != null
        ? String(projectRow.contractTerms.maintenance.monthlyFee)
        : null);
    const resolvedStart = d.startDate || projectRow?.startDate || null;
    const resolvedDue = d.dueDate || projectRow?.dueDate || null;
    const resolvedDueDay =
      d.dueDay ?? projectRow?.contractTerms?.dueDay ?? 10;
    const resolvedPaymentMethod =
      d.paymentMethod ?? projectRow?.contractTerms?.paymentMethod ?? "PIX";
    const resolvedIpMode = projectRow?.contractTerms?.ipMode ?? d.ipMode;

    const rawContent = d.content?.trim() ?? "";
    const finalContent =
      d.autoGenerate || rawContent.length < 20
        ? buildStandardContractText({
            documentKind: d.documentKind,
            parentContractNumber: parentRow?.contractNumber ?? null,
            templateType: d.templateType,
            ipMode: resolvedIpMode,
            company: companyRow ?? {},
            client: clientRow,
            projectName: projectRow?.name ?? null,
            scope:
              projectRow?.contractTerms?.scopeSummary ??
              projectRow?.description ??
              null,
            contractTerms: projectRow?.contractTerms ?? null,
            totalValue: resolvedTotal,
            setupValue: resolvedSetup,
            monthlyFee: resolvedMonthly,
            dueDay: resolvedDueDay,
            paymentMethod: resolvedPaymentMethod,
            startDate: resolvedStart,
            dueDate: resolvedDue,
          })
        : rawContent;

    const contractNumber = await generateContractNumber(d.documentKind);
    const contentHash = computeContractContentHash(finalContent);
    const nowIso = new Date().toISOString();
    const attachments: ContractAttachment[] = (d.attachments ?? []).map((a) => ({
      id: a.id || randomUUID(),
      label: a.label,
      kind: a.kind,
      url: a.url,
      notes: a.notes ?? null,
      versionRef: a.versionRef ?? "v1",
      addedAt: a.addedAt || nowIso,
      content: a.content ?? null,
      filename: a.filename ?? null,
      isPrivate: a.isPrivate ?? a.kind === "auditoria",
    }));

    const snapshotData = buildContractSnapshot({
      company: companyRow ?? null,
      client: clientRow,
      project: projectRow,
      commercial: {
        totalValue: resolvedTotal,
        setupValue: resolvedSetup,
        monthlyFee: resolvedMonthly,
        dueDay: resolvedDueDay,
        paymentMethod: resolvedPaymentMethod,
        startDate: resolvedStart,
        dueDate: resolvedDue,
        ipMode: resolvedIpMode,
        templateType: d.templateType,
        documentKind: d.documentKind,
      },
    });

    const now = new Date();
    const effectiveSource = auth.isVmPmo ? "openbot" : d.source;

    const { created, version } = await db.transaction(async (tx) => {
      const [doc] = await tx
        .insert(contractDocuments)
        .values({
          contractNumber,
          title: d.title,
          documentKind: d.documentKind,
          parentContractId: d.parentContractId ?? null,
          templateType: d.templateType,
          source: effectiveSource,
          currentVersion: 1,
          clientId: d.clientId,
          projectId: d.projectId ?? null,
          status: d.status,
          totalValue: resolvedTotal,
          setupValue: resolvedSetup,
          monthlyFee: resolvedMonthly,
          dueDay: resolvedDueDay,
          paymentMethod: resolvedPaymentMethod,
          startDate: resolvedStart,
          dueDate: resolvedDue,
          ipMode: resolvedIpMode,
          content: finalContent,
          contentHash,
          snapshotData,
          attachments,
          internalAuditNotes: d.internalAuditNotes ?? null,
          signatureProvider:
            d.signatureProvider ??
            companyRow?.defaultSignaturePlatform ??
            null,
          signedUrl: d.signedUrl ?? null,
          reviewedAt: d.status === "revisao" ? now : null,
          approvedAt: d.status === "aprovado" ? now : null,
          approvedById: d.status === "aprovado" ? authUser.id : null,
          sentAt: d.status === "enviado" ? now : null,
          signedAt: d.status === "assinado" ? now : null,
          createdById: authUser.id,
        })
        .returning();

      const [ver] = await tx
        .insert(contractVersions)
        .values({
          contractId: doc.id,
          versionNumber: 1,
          label: d.versionLabel || "v1.0 — Emissão inicial",
          source: effectiveSource,
          statusAtVersion: d.status,
          content: finalContent,
          contentHash,
          snapshotData,
          attachmentsSnapshot: attachments,
          internalAuditNotes: d.internalAuditNotes ?? null,
          changeSummary:
            d.changeSummary ||
            (effectiveSource === "openbot"
              ? "Minuta inicial enviada pela equipe PMO do OpenBot"
              : "Emissão inicial da minuta"),
          createdById: authUser.id,
          createdByTokenId: auth.ctx.token?.id ?? null,
        })
        .returning();

      return { created: doc, version: ver };
    });

    const diagnostics = analyzeContractDiagnostics({
      company: companyRow ?? null,
      client: clientRow,
      project: projectRow,
      contract: created,
    });

    await logActivity({
      userId: authUser.id,
      actor: auth.ctx,
      entityType: created.projectId ? "project" : "contract",
      entityId: created.projectId ?? created.id,
      action: "contract_document_created",
      description: `Documento ${created.contractNumber} (${created.documentKind}, v1) "${created.title}" criado (${effectiveSource}).`,
      metadata: {
        contractId: created.id,
        contractNumber: created.contractNumber,
        documentKind: created.documentKind,
        source: effectiveSource,
        versionNumber: 1,
      },
    });

    return NextResponse.json(
      { contract: created, version, diagnostics },
      { status: 201 }
    );
  } catch (err) {
    console.error("Erro ao criar contrato jurídico:", err);
    return NextResponse.json(
      { error: "Erro ao salvar contrato" },
      { status: 500 }
    );
  }
}
