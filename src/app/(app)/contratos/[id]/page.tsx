"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  History,
  Link2,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Save,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  CONTRACT_ATTACHMENT_KINDS,
  CONTRACT_DOC_STATUSES,
  CONTRACT_DOC_STATUS_MAP,
  CONTRACT_DOCUMENT_KIND_MAP,
} from "@/lib/constants";
import type {
  ContractAttachment,
  ContractDocStatus,
  ContractDocumentKind,
  ContractSnapshotData,
} from "@/db/schema";
import type { ContractDiagnosticsResult } from "@/lib/contract-diagnostics";
import { ensureExternalUrl, formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { LegalContractDocument } from "@/components/LegalContractDocument";
import { Modal } from "@/components/Modal";

interface ContractVersionItem {
  id: string;
  versionNumber: number;
  label: string | null;
  source: string;
  statusAtVersion: ContractDocStatus;
  content: string;
  contentHash: string;
  snapshotData: ContractSnapshotData;
  attachmentsSnapshot: ContractAttachment[];
  internalAuditNotes: string | null;
  changeSummary: string | null;
  createdByName: string | null;
  createdAt: string;
}

interface ContractDetail {
  id: string;
  contractNumber: string;
  title: string;
  documentKind: ContractDocumentKind;
  parentContractId: string | null;
  source: string;
  currentVersion: number;
  clientId: string;
  clientCompany: string;
  projectId: string | null;
  projectName: string | null;
  status: ContractDocStatus;
  totalValue: string | null;
  monthlyFee: string | null;
  content: string;
  contentHash: string | null;
  snapshotData: ContractSnapshotData | null;
  attachments: ContractAttachment[];
  internalAuditNotes: string | null;
  signatureProvider: string | null;
  signedUrl: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  signedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ChildDocument {
  id: string;
  contractNumber: string;
  title: string;
  documentKind: ContractDocumentKind;
  status: ContractDocStatus;
  currentVersion: number;
  signedAt: string | null;
}

const LIFECYCLE_STEPS: ContractDocStatus[] = [
  "rascunho",
  "revisao",
  "aprovado",
  "enviado",
  "assinado",
];

export default function ContratoDetalhePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const [contract, setContract] = useState<ContractDetail | null>(null);
  const [company, setCompany] = useState<Record<string, string | null> | null>(null);
  const [client, setClient] = useState<Record<string, string | null> | null>(null);
  const [versions, setVersions] = useState<ContractVersionItem[]>([]);
  const [childDocs, setChildDocs] = useState<ChildDocument[]>([]);
  const [parentDoc, setParentDoc] = useState<{
    id: string;
    contractNumber: string;
    title: string;
  } | null>(null);
  const [diagnostics, setDiagnostics] = useState<ContractDiagnosticsResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Version preview
  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(null);
  const [showSnapshot, setShowSnapshot] = useState(false);
  const [viewingAttachment, setViewingAttachment] =
    useState<ContractAttachment | null>(null);
  const [printAttachment, setPrintAttachment] =
    useState<ContractAttachment | null>(null);

  useEffect(() => {
    if (!printAttachment) return;
    const onAfterPrint = () => setPrintAttachment(null);
    window.addEventListener("afterprint", onAfterPrint);
    const timer = setTimeout(() => {
      window.print();
    }, 120);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [printAttachment]);

  // Editor state
  const [editing, setEditing] = useState(false);
  const [draftContent, setDraftContent] = useState("");
  const [versionLabel, setVersionLabel] = useState("");
  const [changeSummary, setChangeSummary] = useState("");

  // Governance / attachments / audit
  const [signedUrl, setSignedUrl] = useState("");
  const [signatureProvider, setSignatureProvider] = useState("");
  const [auditNotes, setAuditNotes] = useState("");
  const [newAttLabel, setNewAttLabel] = useState("");
  const [newAttKind, setNewAttKind] =
    useState<ContractAttachment["kind"]>("anexo");
  const [newAttUrl, setNewAttUrl] = useState("");
  const [newAttNotes, setNewAttNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${id}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? "Documento contratual não encontrado."
            : "Erro ao carregar documento contratual."
        );
      }
      const json = await res.json();
      setContract(json.contract);
      setCompany(json.company);
      setClient(json.client);
      setVersions(json.versions ?? []);
      setChildDocs(json.childDocuments ?? []);
      setParentDoc(json.parentContract ?? null);
      setDiagnostics(json.diagnostics ?? null);
      setDraftContent(json.contract.content);
      setSignedUrl(json.contract.signedUrl ?? "");
      setSignatureProvider(json.contract.signatureProvider ?? "");
      setAuditNotes(json.contract.internalAuditNotes ?? "");
      setSelectedVersionNum(json.contract.currentVersion);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar contrato."
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function saveChanges(patch: Record<string, unknown>, notice?: string) {
    setSaving(true);
    setActionError(null);
    setSavedNotice(null);
    try {
      const res = await fetch(`/api/contracts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "Erro ao atualizar contrato.");
        return;
      }
      await loadData();
      setEditing(false);
      setVersionLabel("");
      setChangeSummary("");
      setSavedNotice(notice ?? "Alterações salvas.");
      setTimeout(() => setSavedNotice(null), 3000);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddAttachment(e: React.FormEvent) {
    e.preventDefault();
    if (!contract || !newAttLabel.trim() || !newAttUrl.trim()) return;
    const nextList: ContractAttachment[] = [
      ...(contract.attachments ?? []),
      {
        id: crypto.randomUUID(),
        label: newAttLabel.trim(),
        kind: newAttKind,
        url: newAttUrl.trim(),
        notes: newAttNotes.trim() || null,
        versionRef: `v${contract.currentVersion}`,
        addedAt: new Date().toISOString(),
      },
    ];
    await saveChanges({ attachments: nextList }, "Anexo vinculado.");
    setNewAttLabel("");
    setNewAttUrl("");
    setNewAttNotes("");
  }

  async function handleRemoveAttachment(attId: string) {
    if (!contract) return;
    const nextList = (contract.attachments ?? []).filter((a) => a.id !== attId);
    await saveChanges({ attachments: nextList }, "Anexo removido.");
  }

  async function handleDelete() {
    if (!contract || contract.status === "assinado") return;
    if (!confirm(`Excluir o documento ${contract.contractNumber}?`)) return;
    const res = await fetch(`/api/contracts/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/contratos");
    } else {
      const j = await res.json().catch(() => ({}));
      setActionError(j.error ?? "Não foi possível excluir este documento.");
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Carregando documento contratual...
      </div>
    );
  }

  if (error || !contract) {
    return (
      <div className="space-y-4">
        <Link
          href="/contratos"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para Contratos
        </Link>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error ?? "Contrato não encontrado."}
        </div>
      </div>
    );
  }

  const isSigned = contract.status === "assinado";
  const st = CONTRACT_DOC_STATUS_MAP[contract.status];
  const kindMeta = CONTRACT_DOCUMENT_KIND_MAP[contract.documentKind];
  const activeVersion =
    versions.find((v) => v.versionNumber === selectedVersionNum) ??
    versions[0] ??
    null;
  const viewingHistorical =
    activeVersion !== null &&
    activeVersion.versionNumber !== contract.currentVersion;
  const displayContent = activeVersion ? activeVersion.content : contract.content;
  const displayHash = activeVersion
    ? activeVersion.contentHash
    : contract.contentHash;
  const displaySnapshot = activeVersion
    ? activeVersion.snapshotData
    : contract.snapshotData;

  return (
    <div className="space-y-6">
      {/* Toolbar & Governança (100% oculta no PDF/impressão) */}
      <div className="space-y-4 print:hidden">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Link
              href="/contratos"
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Gestão Contratual
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-200 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                {contract.contractNumber}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                {kindMeta.label} · v{contract.currentVersion}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${st.badgeClass}`}
              >
                {isSigned ? <Lock className="h-3 w-3" /> : null}
                {st.label}
              </span>
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
              {contract.title}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <Link
                href={`/clientes/${contract.clientId}`}
                className="font-medium text-teal-700 hover:underline"
              >
                Cliente: {contract.clientCompany}
              </Link>
              {contract.projectId && contract.projectName ? (
                <Link
                  href={`/projetos/${contract.projectId}`}
                  className="font-medium text-teal-700 hover:underline"
                >
                  Projeto: {contract.projectName}
                </Link>
              ) : null}
              {parentDoc ? (
                <Link
                  href={`/contratos/${parentDoc.id}`}
                  className="font-medium text-slate-700 hover:underline"
                >
                  Vinculado ao contrato {parentDoc.contractNumber}
                </Link>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isSigned ? (
              <button
                type="button"
                onClick={() => {
                  setDraftContent(contract.content);
                  setVersionLabel(`v${contract.currentVersion + 1}.0`);
                  setEditing((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-4 w-4" />
                {editing ? "Cancelar edição" : "Editar / Nova versão"}
              </button>
            ) : (
              <Link
                href={`/contratos/novo?parentContractId=${contract.id}&kind=aditivo`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100"
              >
                <FilePlus2 className="h-4 w-4" />
                Criar Termo Aditivo
              </Link>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" />
              Exportar / Imprimir PDF (A4)
            </button>

            {!isSigned ? (
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-xl border border-rose-200 bg-white p-2 text-rose-600 hover:bg-rose-50"
                title="Excluir documento"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Banner de proteção para contrato assinado */}
        {isSigned ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                <strong>Documento assinado e travado no servidor</strong>
                {contract.signedAt
                  ? ` em ${formatDateTime(contract.signedAt)}`
                  : ""}
                . O texto, valores e snapshot não podem sofrer alterações silenciosas; mudanças posteriores exigem Termo Aditivo vinculado.
              </span>
            </div>
            {contract.contentHash ? (
              <span className="font-mono text-[11px] text-emerald-800">
                SHA-256: {contract.contentHash.slice(0, 16)}
              </span>
            ) : null}
          </div>
        ) : null}

        {actionError ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {actionError}
          </div>
        ) : null}
        {savedNotice ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {savedNotice}
          </div>
        ) : null}

        {/* Fluxo de Governança (Rascunho -> Revisão -> Aprovado -> Enviado -> Assinado) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-slate-500">
              Fluxo contratual
            </span>
            {!isSigned ? (
              <span className="text-slate-400">
                Clique em uma etapa para avançar o status (marcar como Assinado bloqueia edições do texto)
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {LIFECYCLE_STEPS.map((step, idx) => {
              const currentIdx = LIFECYCLE_STEPS.indexOf(contract.status);
              const isCurrent = contract.status === step;
              const isPast = currentIdx > idx;
              const meta = CONTRACT_DOC_STATUS_MAP[step];
              return (
                <button
                  key={step}
                  type="button"
                  disabled={saving || isSigned || isCurrent}
                  onClick={() => {
                    if (
                      step === "assinado" &&
                      !confirm(
                        "Marcar este documento como ASSINADO? Após assinado, o texto e valores ficarão bloqueados contra alterações."
                      )
                    ) {
                      return;
                    }
                    void saveChanges(
                      { status: step },
                      `Status alterado para ${meta.label}.`
                    );
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition disabled:cursor-default ${
                    isCurrent
                      ? "border-teal-600 bg-teal-50 text-teal-900"
                      : isPast
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      isCurrent
                        ? "bg-teal-700 text-white"
                        : isPast
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {isPast ? "✓" : idx + 1}
                  </span>
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Diagnóstico automático de campos ausentes, placeholders e divergências */}
        {diagnostics ? (
          <div
            className={`rounded-2xl border p-4 text-xs shadow-xs ${
              diagnostics.readyForSignature
                ? "border-emerald-200 bg-emerald-50/50 text-emerald-950"
                : "border-amber-200 bg-amber-50/60 text-amber-950"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                {diagnostics.readyForSignature ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                )}
                <span>
                  {diagnostics.readyForSignature
                    ? "Minuta conferida: sem pendências obrigatórias, divergências comerciais ou campos em aberto."
                    : `Diagnóstico contratual: ${diagnostics.summary.errors} pendência(s) obrigatória(s), ${diagnostics.summary.warnings} alerta(s) e ${diagnostics.summary.placeholders} marcador(es) [A PREENCHER/CONFIRMAR].`}
                </span>
              </div>
              <span className="text-[11px] font-medium">
                {diagnostics.readyForApproval
                  ? "Apto p/ aprovação"
                  : "Revisar antes de aprovar"}
              </span>
            </div>

            {!diagnostics.readyForSignature ? (
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                {diagnostics.commercialDivergences.length > 0 ? (
                  <div className="rounded-xl border border-rose-200 bg-white/90 p-3 text-rose-900">
                    <p className="font-semibold">Divergências comerciais / snapshot</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {diagnostics.commercialDivergences.map((d, i) => (
                        <li key={i}>{d.message}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {diagnostics.missingCompanyFields.length +
                  diagnostics.missingClientFields.length +
                  diagnostics.missingProjectFields.length >
                0 ? (
                  <div className="rounded-xl border border-amber-200 bg-white/90 p-3 text-amber-950">
                    <p className="font-semibold">Campos ausentes (Contratada / Cliente / Projeto)</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {[
                        ...diagnostics.missingClientFields,
                        ...diagnostics.missingCompanyFields,
                        ...diagnostics.missingProjectFields,
                      ]
                        .slice(0, 8)
                        .map((m, i) => (
                          <li key={i}>{m.message}</li>
                        ))}
                    </ul>
                  </div>
                ) : null}

                {diagnostics.unresolvedPlaceholders.length > 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-white/90 p-3 text-amber-950 md:col-span-2">
                    <p className="font-semibold">
                      Campos em aberto no texto ({diagnostics.unresolvedPlaceholders.length})
                    </p>
                    <ul className="mt-1 space-y-0.5 font-mono text-[11px]">
                      {diagnostics.unresolvedPlaceholders.slice(0, 6).map((p, i) => (
                        <li key={i}>
                          Linha {p.line}: <strong>{p.token}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Controle de Versões + Snapshot Preservado */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-600" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Controle de versões ({versions.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowSnapshot((prev) => !prev)}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              {showSnapshot
                ? "Ocultar snapshot preservado"
                : "Ver dados preservados desta versão (Snapshot)"}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {versions.map((v) => {
              const active = v.versionNumber === activeVersion?.versionNumber;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVersionNum(v.versionNumber)}
                  className={`rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <div className="font-semibold">
                    v{v.versionNumber}
                    {v.label ? ` · ${v.label}` : ""}
                  </div>
                  <div
                    className={`text-[10px] ${active ? "text-slate-300" : "text-slate-500"}`}
                  >
                    {v.source} · {formatDate(v.createdAt)}
                  </div>
                </button>
              );
            })}
          </div>

          {viewingHistorical && activeVersion ? (
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>
                Visualizando versão histórica <strong>v{activeVersion.versionNumber}</strong>
                {activeVersion.changeSummary
                  ? ` — ${activeVersion.changeSummary}`
                  : ""}
                .
              </span>
              <button
                type="button"
                onClick={() => setSelectedVersionNum(contract.currentVersion)}
                className="font-semibold underline"
              >
                Voltar para versão atual (v{contract.currentVersion})
              </button>
            </div>
          ) : null}

          {showSnapshot && displaySnapshot ? (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-3">
              <div>
                <p className="font-semibold text-slate-800">Contratada (congelada)</p>
                <p className="mt-1 text-slate-700">
                  {displaySnapshot.company.legalName || "—"}
                </p>
                <p className="text-slate-500">
                  CNPJ: {displaySnapshot.company.cnpj || "—"}
                </p>
                <p className="text-slate-500">
                  Rep.: {displaySnapshot.company.representativeName || "—"}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-800">Contratante (congelada)</p>
                <p className="mt-1 text-slate-700">
                  {displaySnapshot.client.legalName || displaySnapshot.client.company}
                </p>
                <p className="text-slate-500">
                  Doc.: {displaySnapshot.client.document || "—"}
                </p>
                <p className="text-slate-500">
                  Endereço: {displaySnapshot.client.address || "—"}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-800">Comercial (congelado)</p>
                <p className="mt-1 text-slate-700">
                  Desenv.: {formatCurrency(displaySnapshot.commercial.totalValue)}
                </p>
                <p className="text-slate-500">
                  Mensal: {formatCurrency(displaySnapshot.commercial.monthlyFee)}
                </p>
                <p className="text-slate-500">
                  Capturado em {formatDateTime(displaySnapshot.capturedAt)}
                </p>
              </div>
            </div>
          ) : null}
        </div>

        {/* Assinatura, Anexos, Aditivos e Auditoria Interna */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Link assinado + Anexos */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <Paperclip className="h-4 w-4" />
              Documento assinado &amp; Anexos ({contract.attachments?.length ?? 0})
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                value={signatureProvider}
                onChange={(e) => setSignatureProvider(e.target.value)}
                placeholder="Provedor (Gov.br, Autentique...)"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
              />
              <div className="flex items-center gap-1.5 sm:col-span-2">
                <Link2 className="h-4 w-4 shrink-0 text-slate-400" />
                <input
                  value={signedUrl}
                  onChange={(e) => setSignedUrl(e.target.value)}
                  placeholder="Link do documento assinado..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    saveChanges(
                      { signedUrl, signatureProvider },
                      "Dados de assinatura salvos."
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
                >
                  {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  Salvar
                </button>
              </div>
            </div>

            {contract.signedUrl ? (
              <a
                href={ensureExternalUrl(contract.signedUrl)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Abrir documento assinado <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}

            {/* Lista de anexos do contrato (acessíveis e exportáveis — exclui auditorias privadas) */}
            {(() => {
              const clientAttachments = (contract.attachments ?? []).filter(
                (att) => att.kind !== "auditoria" && !att.isPrivate
              );
              return clientAttachments.length > 0 ? (
                <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2 text-xs">
                  {clientAttachments.map((att) => {
                    const hasHttpLink = /^https?:\/\//i.test(att.url || "");
                    const hasStoredContent = Boolean(att.content);
                    return (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                              {att.kind}
                            </span>
                            <span className="font-semibold text-slate-900">
                              {att.label}
                            </span>
                            {att.versionRef ? (
                              <span className="text-[10px] text-slate-400">
                                ({att.versionRef})
                              </span>
                            ) : null}
                          </div>
                          {att.notes ? (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {att.notes}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {hasStoredContent ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setViewingAttachment(att)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                title="Visualizar anexo no painel"
                              >
                                <Eye className="h-3 w-3" />
                                Ver
                              </button>
                              <button
                                type="button"
                                onClick={() => setPrintAttachment(att)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                title="Exportar anexo em PDF A4"
                              >
                                <Printer className="h-3 w-3" />
                                PDF
                              </button>
                              <a
                                href={`/api/contracts/${contract.id}/attachments/${att.id}?download=1`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-teal-700 hover:bg-teal-50"
                                title="Baixar arquivo .md"
                              >
                                <Download className="h-3 w-3" />
                                .md
                              </a>
                            </>
                          ) : hasHttpLink ? (
                            <a
                              href={ensureExternalUrl(att.url)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-teal-700 hover:bg-teal-50"
                            >
                              Abrir <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span
                              className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800"
                              title={att.url}
                            >
                              Referência local
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(att.id)}
                            className="rounded p-1 text-slate-400 hover:text-rose-600"
                            title="Remover anexo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null;
            })()}

            {/* Adicionar anexo */}
            <form
              onSubmit={handleAddAttachment}
              className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-12"
            >
              <select
                value={newAttKind}
                onChange={(e) =>
                  setNewAttKind(e.target.value as ContractAttachment["kind"])
                }
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs sm:col-span-3"
              >
                {CONTRACT_ATTACHMENT_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
              <input
                value={newAttLabel}
                onChange={(e) => setNewAttLabel(e.target.value)}
                placeholder="Nome (ex.: Anexo A v0.3)"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs sm:col-span-4"
              />
              <input
                value={newAttUrl}
                onChange={(e) => setNewAttUrl(e.target.value)}
                placeholder="URL / caminho Drive"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs sm:col-span-4"
              />
              <button
                type="submit"
                disabled={saving || !newAttLabel.trim() || !newAttUrl.trim()}
                className="flex items-center justify-center rounded-lg bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 sm:col-span-1"
                title="Vincular anexo"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>

          {/* Auditoria Interna + Aditivos vinculados */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Auditoria Interna PMO / Jurídica (não impressa no PDF)
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  saveChanges(
                    { internalAuditNotes: auditNotes },
                    "Nota de auditoria interna salva."
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-200"
              >
                <Save className="h-3 w-3" />
                Salvar nota
              </button>
            </div>
            <textarea
              rows={4}
              value={auditNotes}
              onChange={(e) => setAuditNotes(e.target.value)}
              placeholder="Registre aqui parecer interno, pendências jurídicas ou conferência do PMO..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs leading-relaxed focus:bg-white focus:outline-none"
            />

            {/* Documentos de auditoria / checklists internos (privados, nunca exportados ao cliente) */}
            {(() => {
              const privateAttachments = (contract.attachments ?? []).filter(
                (att) => att.kind === "auditoria" || att.isPrivate
              );
              return privateAttachments.length > 0 ? (
                <div className="border-t border-slate-100 pt-2.5 text-xs">
                  <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                    <Lock className="h-3 w-3" />
                    Checklists &amp; auditorias privadas ({privateAttachments.length})
                  </p>
                  <div className="divide-y divide-slate-100">
                    {privateAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                            Privado · Interno
                          </span>{" "}
                          <span className="font-medium text-slate-900">
                            {att.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {att.content ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setViewingAttachment(att)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3 w-3" />
                                Ver interno
                              </button>
                              <a
                                href={`/api/contracts/${contract.id}/attachments/${att.id}?download=1`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Download className="h-3 w-3" />
                                .md
                              </a>
                            </>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(att.id)}
                            className="rounded p-1 text-slate-400 hover:text-rose-600"
                            title="Remover registro interno"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null;
            })()}

            {childDocs.length > 0 ? (
              <div className="border-t border-slate-100 pt-2.5">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Aditivos e anexos vinculados ({childDocs.length})
                </p>
                <div className="space-y-1.5 text-xs">
                  {childDocs.map((child) => (
                    <Link
                      key={child.id}
                      href={`/contratos/${child.id}`}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-1.5 hover:bg-slate-50"
                    >
                      <span className="truncate font-medium text-slate-900">
                        <span className="font-mono text-[11px] text-slate-500">
                          {child.contractNumber}
                        </span>{" "}
                        {child.title}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-600">
                        v{child.currentVersion} · {CONTRACT_DOC_STATUS_MAP[child.status].label}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Editor inline (gera nova versão imutável; bloqueado em contratos assinados) */}
      {editing && !isSigned ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs print:hidden">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Rótulo da nova versão
              </label>
              <input
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                placeholder={`v${contract.currentVersion + 1}.0 — Ajuste cláusula de pagamento`}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Resumo da alteração (histórico de versões)
              </label>
              <input
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="Ex.: Atualizado parcelamento para 40/40/20"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
          </div>
          <textarea
            rows={24}
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            className="w-full rounded-xl border border-slate-200 p-4 font-mono text-xs leading-relaxed focus:border-teal-600 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftContent(contract.content);
                setEditing(false);
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                saveChanges(
                  {
                    content: draftContent,
                    createVersion: true,
                    versionLabel: versionLabel.trim() || undefined,
                    changeSummary: changeSummary.trim() || undefined,
                  },
                  `Nova versão v${contract.currentVersion + 1} salva com snapshot preservado.`
                )
              }
              className="rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              {saving
                ? "Salvando..."
                : `Salvar como v${contract.currentVersion + 1}`}
            </button>
          </div>
        </div>
      ) : null}

      {/* Visualização e Exportação PDF em Padrão Jurídico Sóbrio A4 */}
      {printAttachment && printAttachment.content ? (
        <LegalContractDocument
          contractNumber={contract.contractNumber}
          title={printAttachment.label}
          documentKind={printAttachment.kind === "tap" ? "tap" : "anexo"}
          versionNumber={activeVersion?.versionNumber ?? contract.currentVersion}
          versionLabel={printAttachment.versionRef ?? activeVersion?.label}
          status={contract.status}
          issuedAt={printAttachment.addedAt ?? contract.createdAt}
          content={printAttachment.content}
          snapshot={displaySnapshot}
          fallbackCompany={company}
          fallbackClient={client as { company?: string | null; name?: string | null; personType?: "pj" | "pf" | null; legalName?: string | null; document?: string | null; representativeName?: string | null; representativeRole?: string | null; representativeCpf?: string | null } | null}
        />
      ) : (
        <LegalContractDocument
          contractNumber={contract.contractNumber}
          title={contract.title}
          documentKind={contract.documentKind}
          versionNumber={activeVersion?.versionNumber ?? contract.currentVersion}
          versionLabel={activeVersion?.label}
          status={contract.status}
          issuedAt={activeVersion?.createdAt ?? contract.createdAt}
          content={displayContent}
          contentHash={displayHash}
          snapshot={displaySnapshot}
          fallbackCompany={company}
          fallbackClient={client as { company?: string | null; name?: string | null; personType?: "pj" | "pf" | null; legalName?: string | null; document?: string | null; representativeName?: string | null; representativeRole?: string | null; representativeCpf?: string | null } | null}
        />
      )}

      {/* Modal de visualização de anexo ou checklist interno */}
      <Modal
        open={Boolean(viewingAttachment)}
        onClose={() => setViewingAttachment(null)}
        title={viewingAttachment?.label ?? "Anexo"}
        description={
          viewingAttachment?.kind === "auditoria" || viewingAttachment?.isPrivate
            ? "Documento interno privado (PMO / Jurídico) — não incluído no PDF do contrato e não exportável ao cliente."
            : "Visualização no padrão documental da ValeMind."
        }
        size="xl"
      >
        {viewingAttachment ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-semibold ${
                    viewingAttachment.kind === "auditoria" ||
                    viewingAttachment.isPrivate
                      ? "bg-amber-50 text-amber-900"
                      : "bg-teal-50 text-teal-800"
                  }`}
                >
                  {viewingAttachment.kind === "auditoria" ||
                  viewingAttachment.isPrivate
                    ? "Uso interno privado"
                    : viewingAttachment.kind.toUpperCase()}
                </span>
                {viewingAttachment.versionRef ? (
                  <span className="text-slate-500">
                    Versão {viewingAttachment.versionRef}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                {viewingAttachment.content ? (
                  <a
                    href={`/api/contracts/${contract.id}/attachments/${viewingAttachment.id}?download=1`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar .md
                  </a>
                ) : null}
                {viewingAttachment.content &&
                viewingAttachment.kind !== "auditoria" &&
                !viewingAttachment.isPrivate ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingAttachment;
                      setViewingAttachment(null);
                      setPrintAttachment(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Exportar PDF (A4)
                  </button>
                ) : null}
              </div>
            </div>

            {viewingAttachment.content ? (
              viewingAttachment.kind === "auditoria" ||
              viewingAttachment.isPrivate ? (
                <pre className="max-h-[65vh] overflow-y-auto whitespace-pre-wrap rounded-xl border border-amber-200 bg-amber-50/40 p-4 font-sans text-xs leading-relaxed text-slate-900">
                  {viewingAttachment.content}
                </pre>
              ) : (
                <div className="max-h-[68vh] overflow-y-auto rounded-xl border border-slate-200 bg-[#F1F1ED] p-4">
                  <LegalContractDocument
                    contractNumber={contract.contractNumber}
                    title={viewingAttachment.label}
                    documentKind={
                      viewingAttachment.kind === "tap" ? "tap" : "anexo"
                    }
                    versionNumber={
                      activeVersion?.versionNumber ?? contract.currentVersion
                    }
                    versionLabel={viewingAttachment.versionRef}
                    status={contract.status}
                    issuedAt={viewingAttachment.addedAt ?? contract.createdAt}
                    content={viewingAttachment.content}
                    snapshot={displaySnapshot}
                    fallbackCompany={company}
                    fallbackClient={client as { company?: string | null; name?: string | null; personType?: "pj" | "pf" | null; legalName?: string | null; document?: string | null; representativeName?: string | null; representativeRole?: string | null; representativeCpf?: string | null } | null}
                  />
                </div>
              )
            ) : (
              <p className="text-xs text-slate-600">
                Referência vinculada: <code>{viewingAttachment.url}</code>
              </p>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
