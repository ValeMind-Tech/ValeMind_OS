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
import { contractVersionCreateSchema } from "@/lib/validators";
import {
  invalidIdResponse,
  isValidUuid,
  parseJsonBody,
} from "@/lib/api-utils";
import {
  analyzeContractDiagnostics,
  buildContractSnapshot,
  computeContractContentHash,
} from "@/lib/contract-diagnostics";
import { logActivity } from "@/lib/activity";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do contrato inválido");

  const auth = await requireApiAuth("contracts:read", {
    pathname: `/api/contracts/${id}/versions`,
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const [contract] = await db
    .select({
      id: contractDocuments.id,
      contractNumber: contractDocuments.contractNumber,
      title: contractDocuments.title,
      status: contractDocuments.status,
      currentVersion: contractDocuments.currentVersion,
    })
    .from(contractDocuments)
    .where(eq(contractDocuments.id, id))
    .limit(1);

  if (!contract) {
    return NextResponse.json(
      { error: "Contrato não encontrado" },
      { status: 404 }
    );
  }

  const versions = await db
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
    .orderBy(desc(contractVersions.versionNumber));

  return NextResponse.json({ contract, versions });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do contrato inválido");

  const auth = await requireApiAuth("contracts:write", {
    pathname: `/api/contracts/${id}/versions`,
    method: "POST",
  });
  if (!auth.ok) return auth.response;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = contractVersionCreateSchema.safeParse(parsedBody.data);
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

    if (existing.status === "assinado") {
      return NextResponse.json(
        {
          error:
            "Contrato assinado é imutável. Para novas versões contratuais após assinatura, crie um Termo Aditivo vinculado.",
          code: "SIGNED_CONTRACT_IMMUTABLE",
        },
        { status: 409 }
      );
    }

    const d = parsed.data;
    const [[clientRow], [companyRow], projectRows] = await Promise.all([
      db
        .select()
        .from(clients)
        .where(eq(clients.id, existing.clientId))
        .limit(1),
      db.select().from(companySettings).limit(1),
      existing.projectId
        ? db
            .select()
            .from(projects)
            .where(eq(projects.id, existing.projectId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    if (!clientRow) {
      return NextResponse.json(
        { error: "Cliente vinculado não encontrado" },
        { status: 400 }
      );
    }

    const projectRow = projectRows[0] ?? null;
    const nextVersionNumber = existing.currentVersion + 1;
    const now = new Date();
    const nowIso = now.toISOString();
    const effectiveSource = auth.isVmPmo ? "openbot" : d.source;
    const contentHash = computeContractContentHash(d.content);

    const nextAttachments: ContractAttachment[] =
      d.attachments !== undefined
        ? d.attachments.map((a) => ({
            id: a.id || randomUUID(),
            label: a.label,
            kind: a.kind,
            url: a.url,
            notes: a.notes ?? null,
            versionRef: a.versionRef ?? `v${nextVersionNumber}`,
            addedAt: a.addedAt || nowIso,
          }))
        : existing.attachments ?? [];

    const snapshotData = buildContractSnapshot({
      company: companyRow ?? null,
      client: clientRow,
      project: projectRow,
      commercial: {
        totalValue: existing.totalValue,
        setupValue: existing.setupValue,
        monthlyFee: existing.monthlyFee,
        dueDay: existing.dueDay,
        paymentMethod: existing.paymentMethod,
        startDate: existing.startDate,
        dueDate: existing.dueDate,
        ipMode: existing.ipMode,
        templateType: existing.templateType,
        documentKind: existing.documentKind,
      },
    });

    const { updated, version } = await db.transaction(async (tx) => {
      const [doc] = await tx
        .update(contractDocuments)
        .set({
          currentVersion: nextVersionNumber,
          source: effectiveSource,
          content: d.content,
          contentHash,
          snapshotData,
          attachments: nextAttachments,
          ...(d.internalAuditNotes !== undefined
            ? { internalAuditNotes: d.internalAuditNotes }
            : {}),
          updatedAt: now,
        })
        .where(eq(contractDocuments.id, id))
        .returning();

      const [ver] = await tx
        .insert(contractVersions)
        .values({
          contractId: id,
          versionNumber: nextVersionNumber,
          label: d.label || `v${nextVersionNumber}.0`,
          source: effectiveSource,
          statusAtVersion: existing.status,
          content: d.content,
          contentHash,
          snapshotData,
          attachmentsSnapshot: nextAttachments,
          internalAuditNotes:
            d.internalAuditNotes ?? existing.internalAuditNotes,
          changeSummary:
            d.changeSummary || `Versão v${nextVersionNumber} registrada`,
          createdById: auth.user.id,
          createdByTokenId: auth.ctx.token?.id ?? null,
        })
        .returning();

      return { updated: doc, version: ver };
    });

    const diagnostics = analyzeContractDiagnostics({
      company: companyRow ?? null,
      client: clientRow,
      project: projectRow,
      contract: updated,
    });

    await logActivity({
      userId: auth.user.id,
      actor: auth.ctx,
      entityType: updated.projectId ? "project" : "contract",
      entityId: updated.projectId ?? updated.id,
      action: "contract_version_created",
      description: `Nova versão v${nextVersionNumber} (${version.label}) registrada no contrato ${updated.contractNumber}.`,
      metadata: {
        contractId: updated.id,
        versionNumber: nextVersionNumber,
        source: effectiveSource,
        contentHash,
      },
    });

    return NextResponse.json(
      { contract: updated, version, diagnostics },
      { status: 201 }
    );
  } catch (err) {
    console.error("Erro ao registrar versão do contrato:", err);
    return NextResponse.json(
      { error: "Erro ao registrar nova versão" },
      { status: 500 }
    );
  }
}
