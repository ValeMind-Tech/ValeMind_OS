"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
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
  Upload,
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
import {
  ensureExternalUrl,
  formatCurrency,
  formatDate,
  formatDateTime,
} from "@/lib/format";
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
  clientLegalName: string | null;
  clientDocument: string | null;
  clientPersonType: "pj" | "pf";
  clientRegistrationStatus: "pendente" | "incompleto" | "conferido";
  projectId: string | null;
  projectName: string | null;
  status: ContractDocStatus;
  totalValue: string | null;
  setupValue: string | null;
  monthlyFee: string | null;
  dueDay: number;
  paymentMethod: string | null;
  content: string;
  contentHash: string | null;
  snapshotData: ContractSnapshotData | null;
  attachments: ContractAttachment[];
  internalAuditNotes: string | null;
  signatureProvider: string | null;
  signedUrl: string | null;
  signedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  createdAt: string;
}

interface CompanySummary {
  legalName: string | null;
  tradeName: string | null;
  cnpj: string | null;
  representativeName: string | null;
  representativeRole: string | null;
  representativeCpf: string | null;
  city: string | null;
  state: string | null;
  defaultForumCity: string | null;
}

interface ChildDocSummary {
  id: string;
  contractNumber: string;
  title: string;
  documentKind: ContractDocumentKind;
  status: ContractDocStatus;
  currentVersion: number;
  createdAt: string;
}

type DetailTab = "document" | "attachments" | "diagnostics" | "audit";

export default function ContratoDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [contract, setContract] = useState<ContractDetail | null>(null);
  const [company, setCompany] = useState<CompanySummary | null>(null);
  const [client, setClient] = useState<Record<string, unknown> | null>(null);
  const [versions, setVersions] = useState<ContractVersionItem[]>([]);
  const [childDocs, setChildDocs] = useState<ChildDocSummary[]>([]);
  const [parentDoc, setParentDoc] = useState<{
    id: string;
    contractNumber: string;
    title: string;
    status: ContractDocStatus;
  } | null>(null);
  const [diagnostics, setDiagnostics] =
    useState<ContractDiagnosticsResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DetailTab>("document");
  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(
    null
  );
  const [editing, setEditing] = useState(false);
  const [draftContent, setDraftContent] = useState("");
  const [versionLabel, setVersionLabel] = useState("");
  const [changeSummary, setChangeSummary] = useState("");

  const [signedUrl, setSignedUrl] = useState("");
  const [signatureProvider, setSignatureProvider] = useState("");
  const [auditNotes, setAuditNotes] = useState("");

  // Novo anexo (arquivo .md/.txt, texto colado ou URL externa)
  const [newAttKind, setNewAttKind] =
    useState<ContractAttachment["kind"]>("anexo");
  const [newAttLabel, setNewAttLabel] = useState("");
  const [newAttMode, setNewAttMode] = useState<"file" | "link">("file");
  const [newAttUrl, setNewAttUrl] = useState("");
  const [newAttFilename, setNewAttFilename] = useState("");
  const [newAttContent, setNewAttContent] = useState("");
  const [newAttNotes, setNewAttNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [viewingAttachment, setViewingAttachment] =
    useState<ContractAttachment | null>(null);
  const [printAttachment, setPrintAttachment] =
    useState<ContractAttachment | null>(null);
  const [activeJumpBanner, setActiveJumpBanner] = useState<{
    line: number;
    token: string;
  } | null>(null);
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingJumpRef = useRef<{ line: number; token: string } | null>(null);

  useEffect(() => {
    if (!editing || activeTab !== "document" || !pendingJumpRef.current) return;
    const { line, token } = pendingJumpRef.current;
    pendingJumpRef.current = null;
    const timer = setTimeout(() => {
      const el = editorTextareaRef.current;
      if (!el) return;
      const lines = el.value.split("\n");
      let offset = 0;
      const targetLineIdx = Math.max(0, Math.min(lines.length - 1, line - 1));
      for (let i = 0; i < targetLineIdx; i++) {
        offset += (lines[i]?.length ?? 0) + 1;
      }
      const lineStr = lines[targetLineIdx] ?? "";
      const inLineIdx = lineStr.indexOf(token);
      let start = inLineIdx >= 0 ? offset + inLineIdx : el.value.indexOf(token);
      if (start < 0) start = offset;
      const end = start + token.length;

      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
      el.setSelectionRange(start, end);
      // Posiciona o scroll interno do textarea próximo à linha alvo
      const approxLineHeight = 19.5;
      el.scrollTop = Math.max(0, (targetLineIdx - 5) * approxLineHeight);
    }, 80);
    return () => clearTimeout(timer);
  }, [editing, activeTab, draftContent]);

  function jumpToPlaceholder(line: number, token: string) {
    if (!contract || contract.status === "assinado") return;
    setSelectedVersionNum(contract.currentVersion);
    if (!editing) {
      setDraftContent(contract.content);
    }
    pendingJumpRef.current = { line, token };
    setActiveJumpBanner({ line, token });
    setActiveTab("document");
    setEditing(true);
  }

  function getDiagnosticIssueHref(issue: {
    category: string;
    field?: string;
  }): { href: string; actionLabel: string } | null {
    if (!contract) return null;
    const ret = encodeURIComponent(`/contratos/${contract.id}`);
    const fieldParam = issue.field ? `&field=${encodeURIComponent(issue.field)}` : "";
    if (issue.category === "client") {
      return {
        href: `/clientes/${contract.clientId}?edit=1${fieldParam}&returnTo=${ret}`,
        actionLabel: "Preencher cliente",
      };
    }
    if (issue.category === "company") {
      return {
        href: `/configuracoes?returnTo=${ret}${fieldParam}`,
        actionLabel: "Configurações",
      };
    }
    if (issue.category === "project" && contract.projectId) {
      return {
        href: `/projetos/${contract.projectId}`,
        actionLabel: "Editar projeto",
      };
    }
    return null;
  }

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Contrato não encontrado");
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
        return false;
      }
      await loadData();
      setEditing(false);
      setVersionLabel("");
      setChangeSummary("");
      setSavedNotice(notice ?? "Alterações salvas.");
      setTimeout(() => setSavedNotice(null), 3500);
      return true;
    } finally {
      setSaving(false);
    }
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setNewAttFilename(file.name);
    if (!newAttLabel.trim()) {
      setNewAttLabel(file.name.replace(/\.[^.]+$/, ""));
    }
    const reader = new FileReader();
    reader.onload = () => {
      setNewAttContent(typeof reader.result === "string" ? reader.result : "");
    };
    reader.readAsText(file, "utf-8");
  }

  async function handleAddAttachment(e: React.FormEvent) {
    e.preventDefault();
    if (!contract || !newAttLabel.trim()) return;
    if (newAttMode === "link" && !newAttUrl.trim()) {
      setActionError("Informe a URL externa do documento (https://...).");
      return;
    }
    if (newAttMode === "file" && !newAttContent.trim()) {
      setActionError("Selecione um arquivo .md/.txt ou cole o texto do anexo.");
      return;
    }

    const isPrivate = newAttKind === "auditoria";
    const safeSlug = newAttLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const nextAttachment: ContractAttachment = {
      id: `att-${Date.now()}`,
      label: newAttLabel.trim(),
      kind: newAttKind,
      url:
        newAttMode === "link"
          ? newAttUrl.trim()
          : `valemind://${newAttFilename || `${safeSlug || "anexo"}.md`}`,
      filename:
        newAttMode === "file"
          ? newAttFilename || `${safeSlug || "anexo"}.md`
          : null,
      content: newAttMode === "file" ? newAttContent : null,
      notes: newAttNotes.trim() || null,
      versionRef: `v${contract.currentVersion}`,
      addedAt: new Date().toISOString(),
      isPrivate,
    };

    const nextList = [...(contract.attachments ?? []), nextAttachment];
    const ok = await saveChanges(
      { attachments: nextList },
      isPrivate
        ? "Documento interno privado adicionado em Auditoria."
        : "Anexo adicionado ao contrato."
    );
    if (ok) {
      setNewAttLabel("");
      setNewAttUrl("");
      setNewAttFilename("");
      setNewAttContent("");
      setNewAttNotes("");
    }
  }

  async function handleRemoveAttachment(attId: string) {
    if (!contract) return;
    if (!confirm("Remover este anexo do contrato?")) return;
    const nextList = (contract.attachments ?? []).filter((a) => a.id !== attId);
    await saveChanges({ attachments: nextList }, "Anexo removido.");
  }

  async function handleStatusChange(nextStatus: ContractDocStatus) {
    if (!contract || nextStatus === contract.status) return;
    if (nextStatus === "assinado") {
      if (
        !confirm(
          "Marcar este documento como ASSINADO? Após assinado, o texto e os valores ficam bloqueados contra alterações silenciosas."
        )
      ) {
        return;
      }
    }
    await saveChanges(
      { status: nextStatus },
      `Status atualizado para ${CONTRACT_DOC_STATUS_MAP[nextStatus].label}.`
    );
  }

  async function handleDelete() {
    if (!contract || contract.status === "assinado") return;
    if (!confirm(`Excluir permanentemente o documento ${contract.contractNumber}?`)) {
      return;
    }
    const res = await fetch(`/api/contracts/${contract.id}`, { method: "DELETE" });
    if (res.ok) router.push("/contratos");
    else {
      const json = await res.json().catch(() => ({}));
      setActionError(json.error ?? "Não foi possível excluir o documento.");
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E6E6E0] bg-white p-12 text-center text-sm text-[#87877F]">
        Carregando documento contratual...
      </div>
    );
  }

  if (error || !contract) {
    return (
      <div className="space-y-4">
        <Link
          href="/contratos"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#575751] hover:text-[#141413]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para Contratos
        </Link>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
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

  const displayContent = activeVersion?.content ?? contract.content;
  const displayHash = activeVersion?.contentHash ?? contract.contentHash;
  const displaySnapshot = activeVersion?.snapshotData ?? contract.snapshotData;

  const clientAttachments = (contract.attachments ?? []).filter(
    (att) => att.kind !== "auditoria" && !att.isPrivate
  );
  const privateAttachments = (contract.attachments ?? []).filter(
    (att) => att.kind === "auditoria" || att.isPrivate
  );

  const pendingTotal =
    (diagnostics?.summary.errors ?? 0) +
    (diagnostics?.summary.placeholders ?? 0);

  return (
    <div className="space-y-5">
      {/* Tudo acima do documento some automaticamente na impressão/PDF */}
      <div className="space-y-4 print:hidden">
        {/* Cabeçalho enxuto e acionável */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <Link
              href="/contratos"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#575751] hover:text-[#141413]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar para Contratos
            </Link>

            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#F3F3EF] px-2 py-0.5 font-mono text-xs font-medium text-[#141413]">
                {contract.contractNumber}
              </span>
              <span className="text-xs text-[#575751]">
                {kindMeta.label} · v{contract.currentVersion}
              </span>
              <select
                value={contract.status}
                disabled={saving}
                onChange={(e) =>
                  handleStatusChange(e.target.value as ContractDocStatus)
                }
                aria-label="Status do contrato"
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold focus:outline-none ${st.badgeClass}`}
              >
                {CONTRACT_DOC_STATUSES.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    className="bg-white text-[#141413]"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <h1 className="mt-1.5 text-[20px] font-semibold tracking-tight text-[#141413]">
              {contract.title}
            </h1>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#575751]">
              <Link
                href={`/clientes/${contract.clientId}`}
                className="font-medium text-[#0F766E] hover:underline"
              >
                {contract.clientCompany}
              </Link>
              {contract.projectId && contract.projectName ? (
                <Link
                  href={`/projetos/${contract.projectId}`}
                  className="font-medium text-[#0F766E] hover:underline"
                >
                  · {contract.projectName}
                </Link>
              ) : null}
              {Number(contract.totalValue ?? 0) > 0 ? (
                <span className="tabular-nums">
                  · {formatCurrency(contract.totalValue)}
                </span>
              ) : null}
              {Number(contract.monthlyFee ?? 0) > 0 ? (
                <span className="tabular-nums">
                  · {formatCurrency(contract.monthlyFee)}/mês
                </span>
              ) : null}
              {parentDoc ? (
                <Link
                  href={`/contratos/${parentDoc.id}`}
                  className="text-[#575751] hover:underline"
                >
                  · Vinculado a {parentDoc.contractNumber}
                </Link>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isSigned ? (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("document");
                  setSelectedVersionNum(contract.currentVersion);
                  setDraftContent(contract.content);
                  setEditing((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  editing
                    ? "border border-[#E6E6E0] bg-white text-[#141413] hover:bg-[#F3F3EF]"
                    : "bg-[#0F766E] text-white hover:bg-[#115E59]"
                }`}
              >
                <Pencil className="h-3.5 w-3.5" />
                {editing ? "Fechar editor" : "Editar documento"}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-[#059669]">
                <Lock className="h-3.5 w-3.5" />
                Assinado (imutável)
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setActiveTab("document");
                setTimeout(() => window.print(), 60);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E6E0] bg-white px-3.5 py-2 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#F3F3EF]"
            >
              <Printer className="h-3.5 w-3.5 text-[#575751]" />
              Exportar PDF (A4)
            </button>

            {contract.documentKind === "contrato" ? (
              <Link
                href={`/contratos/novo?parentContractId=${contract.id}&kind=aditivo`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E6E0] bg-white px-3 py-2 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF] hover:text-[#141413]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                Aditivo
              </Link>
            ) : null}

            {!isSigned ? (
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-lg border border-[#E6E6E0] bg-white p-2 text-[#87877F] hover:border-rose-200 hover:bg-rose-50 hover:text-[#DC2626]"
                title="Excluir documento"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Avisos de ação */}
        {actionError ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {actionError}
          </div>
        ) : null}
        {savedNotice ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-[#059669]">
            {savedNotice}
          </div>
        ) : null}

        {/* Barra única de 4 abas limpas (substitui os 5 cards empilhados!) */}
        <nav
          aria-label="Seções do contrato"
          className="flex items-center gap-1 overflow-x-auto border-b border-[#E6E6E0]"
        >
          {[
            { id: "document" as const, label: "Documento", count: null },
            {
              id: "attachments" as const,
              label: "Anexos & Assinatura",
              count: clientAttachments.length,
            },
            {
              id: "diagnostics" as const,
              label: "Pendências & Versões",
              count: pendingTotal > 0 ? pendingTotal : versions.length,
            },
            {
              id: "audit" as const,
              label: "Auditoria Privada",
              count: privateAttachments.length > 0 ? privateAttachments.length : null,
            },
          ].map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  if (t.id !== "document") setEditing(false);
                }}
                className={`relative shrink-0 px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? "text-[#141413]"
                    : "text-[#575751] hover:text-[#141413]"
                }`}
              >
                <span>{t.label}</span>
                {t.count !== null ? (
                  <span className="ml-1.5 rounded-full bg-[#F3F3EF] px-1.5 py-0.5 text-[11px] font-medium text-[#575751] tabular-nums">
                    {t.count}
                  </span>
                ) : null}
                {active ? (
                  <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#0F766E]" />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Faixa compacta de alerta na aba Documento (1 linha clicável!) */}
        {activeTab === "document" && !editing && diagnostics && pendingTotal > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
              <span>
                <strong>{diagnostics.summary.errors} pendência(s)</strong> cadastral(is) e{" "}
                <strong>{diagnostics.summary.placeholders} marcador(es)</strong> [A PREENCHER/CONFIRMAR] abertos antes da assinatura.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("diagnostics")}
              className="font-semibold text-amber-900 underline"
            >
              Ver pendências
            </button>
          </div>
        ) : null}

        {viewingHistorical && activeVersion ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
            <span>
              Visualizando versão histórica <strong>v{activeVersion.versionNumber}</strong>
              {activeVersion.label ? ` (${activeVersion.label})` : ""}.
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

        {/* ABA: ANEXOS & ASSINATURA */}
        {activeTab === "attachments" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Lista de anexos + assinatura */}
            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                    <Paperclip className="h-4 w-4 text-[#575751]" />
                    Anexos do contrato ({clientAttachments.length})
                  </h2>
                  <span className="text-[11px] text-[#87877F]">
                    Acessíveis e exportáveis em PDF ou .md
                  </span>
                </div>

                {clientAttachments.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#D6D6CE] p-6 text-center text-xs text-[#87877F]">
                    Nenhum anexo vinculado ainda. Use o formulário ao lado para subir o Anexo Único, TAP ou link externo.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F1F1ED] text-xs">
                    {clientAttachments.map((att) => {
                      const hasHttpLink = /^https?:\/\//i.test(att.url || "");
                      const hasStoredContent = Boolean(att.content);
                      return (
                        <div
                          key={att.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-[#F3F3EF] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#575751]">
                                {att.kind}
                              </span>
                              <span className="font-semibold text-[#141413]">
                                {att.label}
                              </span>
                              {att.versionRef ? (
                                <span className="text-[10px] text-[#87877F]">
                                  {att.versionRef}
                                </span>
                              ) : null}
                            </div>
                            {att.notes ? (
                              <p className="mt-0.5 text-[11px] text-[#575751]">
                                {att.notes}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {hasStoredContent ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setViewingAttachment(att)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F3F3EF]"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Ver
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPrintAttachment(att)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F3F3EF]"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  PDF
                                </button>
                                <a
                                  href={`/api/contracts/${contract.id}/attachments/${att.id}?download=1`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  .md
                                </a>
                              </>
                            ) : hasHttpLink ? (
                              <a
                                href={ensureExternalUrl(att.url)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
                              >
                                Abrir link <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">
                                Sem arquivo anexado
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveAttachment(att.id)}
                              className="rounded-lg p-1.5 text-[#87877F] hover:bg-rose-50 hover:text-[#DC2626]"
                              title="Remover anexo"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Link do documento assinado */}
              <div className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3">
                <h2 className="text-sm font-semibold text-[#141413]">
                  Registro de assinatura eletrônica
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    value={signatureProvider}
                    onChange={(e) => setSignatureProvider(e.target.value)}
                    placeholder="Provedor (Gov.br, Autentique...)"
                    className="h-9 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] px-3 text-xs focus:border-[#0F766E] focus:bg-white focus:outline-none"
                  />
                  <div className="flex items-center gap-2 sm:col-span-2">
                    <Link2 className="h-4 w-4 shrink-0 text-[#87877F]" />
                    <input
                      value={signedUrl}
                      onChange={(e) => setSignedUrl(e.target.value)}
                      placeholder="Link https:// do documento assinado..."
                      className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] px-3 text-xs focus:border-[#0F766E] focus:bg-white focus:outline-none"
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
                      className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[#0F766E] px-3 text-xs font-semibold text-white hover:bg-[#115E59]"
                    >
                      {savedNotice ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Salvar
                    </button>
                  </div>
                </div>
                {contract.signedUrl && /^https?:\/\//i.test(contract.signedUrl) ? (
                  <a
                    href={ensureExternalUrl(contract.signedUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] hover:underline"
                  >
                    Abrir documento assinado <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </div>
            </div>

            {/* Adicionar novo anexo (arquivo real ou link externo) */}
            <form
              onSubmit={handleAddAttachment}
              className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3 lg:col-span-5"
            >
              <h2 className="text-sm font-semibold text-[#141413]">
                Adicionar anexo ao contrato
              </h2>

              <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setNewAttMode("file")}
                  className={`rounded-md py-1.5 font-medium ${
                    newAttMode === "file"
                      ? "bg-white text-[#141413] shadow-2xs"
                      : "text-[#575751]"
                  }`}
                >
                  Arquivo (.md / .txt) ou texto
                </button>
                <button
                  type="button"
                  onClick={() => setNewAttMode("link")}
                  className={`rounded-md py-1.5 font-medium ${
                    newAttMode === "link"
                      ? "bg-white text-[#141413] shadow-2xs"
                      : "text-[#575751]"
                  }`}
                >
                  Link externo (Drive / HTTPS)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Categoria
                  </label>
                  <select
                    value={newAttKind}
                    onChange={(e) =>
                      setNewAttKind(e.target.value as ContractAttachment["kind"])
                    }
                    className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 text-xs"
                  >
                    {CONTRACT_ATTACHMENT_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Título do anexo *
                  </label>
                  <input
                    required
                    value={newAttLabel}
                    onChange={(e) => setNewAttLabel(e.target.value)}
                    placeholder="Ex.: Anexo Único v0.5"
                    className="h-9 w-full rounded-lg border border-[#E6E6E0] px-2.5 text-xs"
                  />
                </div>
              </div>

              {newAttMode === "file" ? (
                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#D6D6CE] bg-[#F7F7F5] px-3 py-3 text-xs font-medium text-[#575751] hover:border-[#0F766E] hover:text-[#0F766E]">
                    <Upload className="h-4 w-4" />
                    <span>
                      {newAttFilename
                        ? `Arquivo carregado: ${newAttFilename}`
                        : "Selecionar arquivo .md ou .txt do computador"}
                    </span>
                    <input
                      type="file"
                      accept=".md,.txt,text/markdown,text/plain"
                      onChange={handleFilePick}
                      className="hidden"
                    />
                  </label>
                  <textarea
                    rows={5}
                    value={newAttContent}
                    onChange={(e) => setNewAttContent(e.target.value)}
                    placeholder="Ou cole aqui o conteúdo do Anexo Único / TAP em Markdown..."
                    className="w-full rounded-lg border border-[#E6E6E0] p-2.5 font-mono text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    URL externa (https://) *
                  </label>
                  <input
                    required
                    value={newAttUrl}
                    onChange={(e) => setNewAttUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="h-9 w-full rounded-lg border border-[#E6E6E0] px-2.5 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Resumo (opcional)
                </label>
                <input
                  value={newAttNotes}
                  onChange={(e) => setNewAttNotes(e.target.value)}
                  placeholder="Ex.: Entregáveis E1–E7 e critérios de aceite"
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] px-2.5 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {newAttKind === "auditoria"
                  ? "Salvar em Auditoria Privada"
                  : "Vincular anexo ao contrato"}
              </button>
            </form>
          </div>
        ) : null}

        {/* ABA: PENDÊNCIAS & VERSÕES */}
        {activeTab === "diagnostics" ? (
          <div className="space-y-4">
            {diagnostics ? (
              <div className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                    {diagnostics.readyForSignature ? (
                      <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-[#D97706]" />
                    )}
                    Diagnóstico cadastral e comercial
                  </h2>
                  <span className="text-xs font-medium text-[#575751]">
                    {diagnostics.summary.errors} obrigatória(s) ·{" "}
                    {diagnostics.summary.warnings} alerta(s) ·{" "}
                    {diagnostics.summary.placeholders} marcador(es)
                  </span>
                </div>

                {diagnostics.readyForSignature ? (
                  <p className="rounded-lg bg-emerald-50 p-3 text-[#059669]">
                    Nenhuma pendência obrigatória, divergência comercial ou marcador aberto.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {diagnostics.commercialDivergences.length > 0 ? (
                      <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-3 text-rose-900">
                        <p className="font-semibold">Divergências comerciais</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {diagnostics.commercialDivergences.map((d, i) => (
                            <li key={i}>{d.message}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {diagnostics.missingClientFields.length +
                      diagnostics.missingCompanyFields.length +
                      diagnostics.missingProjectFields.length >
                    0 ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-amber-950 md:col-span-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold">
                            Campos ausentes (Contratada / Cliente / Projeto)
                          </p>
                          <span className="text-[11px] text-amber-800">
                            Clique em qualquer item para preencher diretamente
                          </span>
                        </div>
                        <div className="mt-2 divide-y divide-amber-200/60">
                          {[
                            ...diagnostics.missingClientFields,
                            ...diagnostics.missingCompanyFields,
                            ...diagnostics.missingProjectFields,
                          ].map((m, i) => {
                            const target = getDiagnosticIssueHref(m);
                            return target ? (
                              <Link
                                key={i}
                                href={target.href}
                                className="group flex items-center justify-between gap-3 py-1.5 text-xs transition-colors hover:bg-amber-100/60 rounded px-1.5 -mx-1.5"
                              >
                                <span className="text-amber-950">
                                  {m.message}
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#0F766E] group-hover:underline">
                                  {target.actionLabel}
                                  <ArrowRight className="h-3 w-3" />
                                </span>
                              </Link>
                            ) : (
                              <div key={i} className="py-1.5 text-xs">
                                {m.message}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {diagnostics.unresolvedPlaceholders.length > 0 ? (
                      <div className="rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-3 md:col-span-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-[#141413]">
                            Marcadores em aberto na minuta (
                            {diagnostics.unresolvedPlaceholders.length})
                          </p>
                          {!isSigned ? (
                            <span className="text-[11px] text-[#575751]">
                              Clique para ir direto à linha no editor
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-2 max-h-60 divide-y divide-[#E6E6E0]/70 overflow-y-auto">
                          {diagnostics.unresolvedPlaceholders.map((p, i) => (
                            <button
                              key={i}
                              type="button"
                              disabled={isSigned}
                              onClick={() => jumpToPlaceholder(p.line, p.token)}
                              className="group flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left font-mono text-[11px] text-[#575751] transition-colors hover:bg-white disabled:cursor-default disabled:hover:bg-transparent"
                            >
                              <span className="min-w-0 truncate">
                                <span className="text-[#87877F]">
                                  Linha {p.line}:
                                </span>{" "}
                                <strong className="text-[#141413]">
                                  {p.token}
                                </strong>
                              </span>
                              {!isSigned ? (
                                <span className="inline-flex shrink-0 items-center gap-1 font-sans text-[11px] font-semibold text-[#0F766E] opacity-80 group-hover:opacity-100">
                                  Editar
                                  <ArrowRight className="h-3 w-3" />
                                </span>
                              ) : null}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            {/* Versões + Snapshot */}
            <div className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#575751]" />
                <h2 className="text-sm font-semibold text-[#141413]">
                  Histórico de versões ({versions.length})
                </h2>
              </div>

              <div className="flex flex-wrap gap-2">
                {versions.map((v) => {
                  const active = v.versionNumber === activeVersion?.versionNumber;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVersionNum(v.versionNumber);
                        setActiveTab("document");
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                        active
                          ? "border-[#141413] bg-[#141413] text-white"
                          : "border-[#E6E6E0] bg-[#F7F7F5] text-[#141413] hover:bg-[#F1F1ED]"
                      }`}
                    >
                      <div className="font-semibold">
                        v{v.versionNumber}
                        {v.label ? ` · ${v.label}` : ""}
                      </div>
                      <div
                        className={`text-[10px] ${
                          active ? "text-neutral-300" : "text-[#87877F]"
                        }`}
                      >
                        {v.source} · {formatDate(v.createdAt)}
                      </div>
                    </button>
                  );
                })}
              </div>

              {displaySnapshot ? (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-3 text-xs sm:grid-cols-3">
                  <div>
                    <p className="font-semibold text-[#141413]">
                      Contratada (snapshot)
                    </p>
                    <p className="mt-1 text-[#575751]">
                      {displaySnapshot.company.legalName || "—"}
                    </p>
                    <p className="text-[#87877F]">
                      CNPJ: {displaySnapshot.company.cnpj || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#141413]">
                      Contratante (snapshot)
                    </p>
                    <p className="mt-1 text-[#575751]">
                      {displaySnapshot.client.legalName ||
                        displaySnapshot.client.company}
                    </p>
                    <p className="text-[#87877F]">
                      Doc.: {displaySnapshot.client.document || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#141413]">
                      Comercial (snapshot)
                    </p>
                    <p className="mt-1 text-[#575751] tabular-nums">
                      Desenv.: {formatCurrency(displaySnapshot.commercial.totalValue)} ·
                      Mensal: {formatCurrency(displaySnapshot.commercial.monthlyFee)}
                    </p>
                    <p className="text-[#87877F]">
                      {formatDateTime(displaySnapshot.capturedAt)}
                    </p>
                  </div>
                </div>
              ) : null}

              {childDocs.length > 0 ? (
                <div className="border-t border-[#F1F1ED] pt-3">
                  <p className="mb-1.5 text-xs font-semibold text-[#575751]">
                    Aditivos vinculados ({childDocs.length})
                  </p>
                  <div className="space-y-1.5 text-xs">
                    {childDocs.map((child) => (
                      <Link
                        key={child.id}
                        href={`/contratos/${child.id}`}
                        className="flex items-center justify-between rounded-lg border border-[#E6E6E0] px-3 py-2 hover:bg-[#F7F7F5]"
                      >
                        <span className="font-medium text-[#141413]">
                          {child.contractNumber} · {child.title}
                        </span>
                        <span className="text-[#575751]">
                          v{child.currentVersion} ·{" "}
                          {CONTRACT_DOC_STATUS_MAP[child.status].label}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* ABA: AUDITORIA PRIVADA (NUNCA IMPRESSA NO PDF) */}
        {activeTab === "audit" ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-[#D97706]" />
                  <h2 className="text-sm font-semibold text-[#141413]">
                    Notas internas PMO / Jurídico (privado · fora do PDF)
                  </h2>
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar nota
                </button>
              </div>
              <textarea
                rows={8}
                value={auditNotes}
                onChange={(e) => setAuditNotes(e.target.value)}
                placeholder="Registre parecer interno, pendências jurídicas ou conferência do PMO (nunca entra no PDF do cliente)..."
                className="w-full rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-3 text-xs leading-relaxed text-[#141413] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>

            {privateAttachments.length > 0 ? (
              <div className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-2.5 text-xs">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#D97706]" />
                  Checklists &amp; auditorias privadas ({privateAttachments.length})
                </h3>
                <div className="divide-y divide-[#F1F1ED]">
                  {privateAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          Privado · Uso interno
                        </span>{" "}
                        <span className="font-semibold text-[#141413]">
                          {att.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {att.content ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setViewingAttachment(att)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F3F3EF]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver interno
                            </button>
                            <a
                              href={`/api/contracts/${contract.id}/attachments/${att.id}?download=1`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              .md
                            </a>
                          </>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(att.id)}
                          className="rounded-lg p-1.5 text-[#87877F] hover:bg-rose-50 hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* EDITOR AO VIVO (aparece imediatamente no topo da aba Documento ao clicar em "Editar documento") */}
        {activeTab === "document" && editing && !isSigned ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-3 rounded-xl border border-[#E6E6E0] bg-white p-4 lg:col-span-6">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Rótulo da versão (opcional)
                  </label>
                  <input
                    value={versionLabel}
                    onChange={(e) => setVersionLabel(e.target.value)}
                    placeholder={`v${contract.currentVersion + 1}.0 — Revisão de cláusulas`}
                    className="h-9 w-full rounded-lg border border-[#E6E6E0] px-2.5 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Resumo da alteração
                  </label>
                  <input
                    value={changeSummary}
                    onChange={(e) => setChangeSummary(e.target.value)}
                    placeholder="Ex.: Preenchido CNPJ e marco intermediário"
                    className="h-9 w-full rounded-lg border border-[#E6E6E0] px-2.5 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
              </div>
              {activeJumpBanner ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-[#F0FDFA] px-3 py-2 text-xs text-[#0F766E]">
                  <span className="truncate">
                    Selecionado na <strong>Linha {activeJumpBanner.line}</strong>:{" "}
                    <code className="font-mono font-semibold">
                      {activeJumpBanner.token}
                    </code>{" "}
                    — digite o texto final para substituir.
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveJumpBanner(null)}
                    className="text-[11px] font-medium underline"
                  >
                    Ok
                  </button>
                </div>
              ) : null}
              <textarea
                ref={editorTextareaRef}
                rows={26}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                className="w-full rounded-lg border border-[#E6E6E0] p-3 font-mono text-xs leading-relaxed text-[#141413] focus:border-[#0F766E] focus:outline-none"
              />
              <div className="flex justify-end gap-2 border-t border-[#F1F1ED] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setDraftContent(contract.content);
                    setEditing(false);
                  }}
                  className="rounded-lg border border-[#E6E6E0] px-3.5 py-2 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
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
                  className="rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
                >
                  {saving
                    ? "Salvando..."
                    : `Salvar como v${contract.currentVersion + 1}`}
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#E6E6E0] bg-[#F1F1ED] lg:col-span-6">
              <div className="border-b border-[#E6E6E0] bg-white px-4 py-2 text-xs font-medium text-[#575751]">
                Prévia A4 em tempo real
              </div>
              <div className="max-h-[75vh] overflow-y-auto p-4">
                <LegalContractDocument
                  contractNumber={contract.contractNumber}
                  title={contract.title}
                  documentKind={contract.documentKind}
                  versionNumber={contract.currentVersion + 1}
                  versionLabel={versionLabel || "Prévia de edição"}
                  status={contract.status}
                  issuedAt={contract.createdAt}
                  content={draftContent}
                  snapshot={displaySnapshot}
                  fallbackCompany={company}
                  fallbackClient={
                    client as {
                      company?: string | null;
                      name?: string | null;
                      personType?: "pj" | "pf" | null;
                      legalName?: string | null;
                      document?: string | null;
                      representativeName?: string | null;
                      representativeRole?: string | null;
                      representativeCpf?: string | null;
                    } | null
                  }
                />
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Folha A4 jurídica (visível na aba Documento e SEMPRE usada na impressão/PDF) */}
      <div
        className={
          activeTab === "document" && !editing
            ? "block"
            : "hidden print:block"
        }
      >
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
            fallbackClient={
              client as {
                company?: string | null;
                name?: string | null;
                personType?: "pj" | "pf" | null;
                legalName?: string | null;
                document?: string | null;
                representativeName?: string | null;
                representativeRole?: string | null;
                representativeCpf?: string | null;
              } | null
            }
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
            fallbackClient={
              client as {
                company?: string | null;
                name?: string | null;
                personType?: "pj" | "pf" | null;
                legalName?: string | null;
                document?: string | null;
                representativeName?: string | null;
                representativeRole?: string | null;
                representativeCpf?: string | null;
              } | null
            }
          />
        )}
      </div>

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
                    fallbackClient={
                      client as {
                        company?: string | null;
                        name?: string | null;
                        personType?: "pj" | "pf" | null;
                        legalName?: string | null;
                        document?: string | null;
                        representativeName?: string | null;
                        representativeRole?: string | null;
                        representativeCpf?: string | null;
                      } | null
                    }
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
