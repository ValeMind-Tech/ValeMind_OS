"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileSignature,
  Lock,
  Plus,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import {
  CONTRACT_DOC_STATUS_MAP,
  CONTRACT_DOCUMENT_KIND_MAP,
  CONTRACT_DOCUMENT_KINDS,
  CONTRACT_TEMPLATE_MAP,
} from "@/lib/constants";
import type {
  ClientRegistrationStatus,
  ContractDocStatus,
  ContractDocumentKind,
  ContractTemplateType,
} from "@/db/schema";
import { ensureExternalUrl, formatCurrency, formatDate } from "@/lib/format";
import { fetchJsonCached, getCachedJson, invalidateApiCache } from "@/lib/client-cache";
import type { CompanyTemplateData } from "@/lib/contract-templates";

interface ContractListItem {
  id: string;
  contractNumber: string;
  title: string;
  documentKind: ContractDocumentKind;
  parentContractId: string | null;
  templateType: ContractTemplateType;
  source: string;
  currentVersion: number;
  clientId: string;
  clientCompany: string;
  clientName: string;
  clientRegistrationStatus?: ClientRegistrationStatus;
  projectId: string | null;
  projectName: string | null;
  status: ContractDocStatus;
  totalValue: string | null;
  setupValue: string | null;
  monthlyFee: string | null;
  signedUrl: string | null;
  signedAt: string | null;
  createdAt: string;
}

type PhaseFilter = "all" | "drafting" | "signing" | "signed";

function ContratosPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [contracts, setContracts] = useState<ContractListItem[]>([]);
  const [company, setCompany] = useState<CompanyTemplateData>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [phase, setPhase] = useState<PhaseFilter>("all");
  const [kindFilter, setKindFilter] = useState("all");
  const [search, setSearch] = useState("");

  // Compatibilidade com links antigos (/contratos?projectId=... ou ?parentContractId=...)
  useEffect(() => {
    const qProject = searchParams.get("projectId");
    const qParent = searchParams.get("parentContractId");
    const qClient = searchParams.get("clientId");
    const qKind = searchParams.get("kind");
    const qNew = searchParams.get("new");
    if (qProject || qParent || qClient || qNew) {
      const params = new URLSearchParams();
      if (qProject) params.set("projectId", qProject);
      if (qParent) params.set("parentContractId", qParent);
      if (qClient) params.set("clientId", qClient);
      if (qKind) params.set("kind", qKind);
      router.replace(`/contratos/novo?${params.toString()}`);
    }
  }, [searchParams, router]);

  const loadData = useCallback(async () => {
    const cachedContracts = getCachedJson<{ contracts: ContractListItem[] }>(
      "/api/contracts"
    );
    const cachedCompany = getCachedJson<{ company: CompanyTemplateData | null }>(
      "/api/company"
    );
    if (cachedContracts) {
      setContracts(cachedContracts.contracts ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    if (cachedCompany?.company) {
      setCompany(cachedCompany.company);
    }

    setError(null);
    try {
      const [ctData, coData] = await Promise.all([
        fetchJsonCached<{ contracts: ContractListItem[] }>("/api/contracts"),
        fetchJsonCached<{ company: CompanyTemplateData | null }>("/api/company"),
      ]);
      setContracts(ctData.contracts ?? []);
      setCompany(coData.company ?? {});
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os documentos contratuais."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleDelete(item: ContractListItem) {
    if (item.status === "assinado") return;
    if (!confirm(`Excluir o documento ${item.contractNumber}?`)) return;
    const res = await fetch(`/api/contracts/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      invalidateApiCache("/api/contracts");
      loadData();
    }
  }

  const counts = useMemo(() => {
    let drafting = 0;
    let signing = 0;
    let signed = 0;
    for (const c of contracts) {
      if (c.status === "rascunho" || c.status === "revisao") drafting++;
      else if (c.status === "aprovado" || c.status === "enviado") signing++;
      else if (c.status === "assinado") signed++;
    }
    return { all: contracts.length, drafting, signing, signed };
  }, [contracts]);

  const visibleContracts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((item) => {
      if (phase === "drafting" && item.status !== "rascunho" && item.status !== "revisao") {
        return false;
      }
      if (phase === "signing" && item.status !== "aprovado" && item.status !== "enviado") {
        return false;
      }
      if (phase === "signed" && item.status !== "assinado") {
        return false;
      }
      if (kindFilter !== "all" && item.documentKind !== kindFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.contractNumber.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.clientCompany.toLowerCase().includes(q) ||
        (item.projectName ?? "").toLowerCase().includes(q)
      );
    });
  }, [contracts, phase, kindFilter, search]);

  const missingCompanyCnpj = !company.cnpj;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#141413]">
            Contratos
          </h1>
          <p className="mt-0.5 text-sm text-[#575751]">
            Contratos jurídicos, aditivos e TAPs em padrão A4, com versões e conferência automática.
          </p>
        </div>
        <Link
          href="/contratos/novo"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59]"
        >
          <Plus className="h-4 w-4" />
          Novo contrato
        </Link>
      </div>

      {/* Aviso discreto apenas se faltar CNPJ da Contratada */}
      {missingCompanyCnpj ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">
                Complete os dados jurídicos da ValeMind (Contratada)
              </p>
              <p className="mt-0.5 text-amber-800">
                Preencha uma única vez CNPJ, razão social, endereço, representante e foro em Configurações para preenchimento automático.
              </p>
            </div>
          </div>
          <Link
            href="/configuracoes"
            className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-500"
          >
            Configurar empresa
          </Link>
        </div>
      ) : null}

      {/* Barra única de fases clicáveis */}
      <nav
        aria-label="Fases dos contratos"
        className="flex items-center gap-1 overflow-x-auto border-b border-[#E6E6E0]"
      >
        {[
          { id: "all" as const, label: "Todos", count: counts.all },
          { id: "drafting" as const, label: "Em elaboração", count: counts.drafting },
          { id: "signing" as const, label: "Aprovados & Assinatura", count: counts.signing },
          { id: "signed" as const, label: "Assinados", count: counts.signed },
        ].map((item) => {
          const active = phase === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setPhase(item.id)}
              className={`relative shrink-0 px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
                active
                  ? "text-[#141413]"
                  : "text-[#575751] hover:text-[#141413]"
              }`}
            >
              <span>{item.label}</span>
              <span className="ml-1.5 rounded-full bg-[#F3F3EF] px-1.5 py-0.5 text-[11px] font-medium text-[#575751] tabular-nums">
                {item.count}
              </span>
              {active ? (
                <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#0F766E]" />
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Busca e filtro de tipo */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-[#E6E6E0] bg-white p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#87877F]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar número, título, cliente ou projeto..."
            className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] pl-9 pr-3 text-sm text-[#141413] placeholder:text-[#87877F] focus:border-[#0F766E] focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="h-9 rounded-lg border border-[#E6E6E0] bg-white px-3 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none sm:w-44"
        >
          <option value="all">Todos os tipos</option>
          {CONTRACT_DOCUMENT_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
      </div>

      {/* Listagem */}
      {loading ? (
        <div className="rounded-xl border border-[#E6E6E0] bg-white p-12 text-center text-sm text-[#87877F]">
          Carregando documentos contratuais...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          {error}
        </div>
      ) : visibleContracts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D6D6CE] bg-white p-12 text-center">
          <FileSignature className="mx-auto h-9 w-9 text-[#87877F]" />
          <h3 className="mt-3 text-sm font-semibold text-[#141413]">
            {contracts.length === 0
              ? "Nenhum documento contratual emitido ainda"
              : "Nenhum documento corresponde aos filtros"}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#575751]">
            {contracts.length === 0
              ? "Gere contratos, aditivos ou TAPs automaticamente a partir dos dados do cliente e do projeto, com prévia A4 ao vivo."
              : "Ajuste a busca, o tipo de documento ou a fase selecionada acima."}
          </p>
          {contracts.length === 0 ? (
            <Link
              href="/contratos/novo"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
            >
              <Plus className="h-4 w-4" />
              Gerar primeiro contrato
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E6E6E0] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E6E6E0] text-left text-sm">
              <thead className="bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-wider text-[#575751]">
                <tr>
                  <th className="px-4 py-2.5">Documento</th>
                  <th className="px-4 py-2.5">Cliente / Projeto</th>
                  <th className="px-4 py-2.5">Valores</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F1ED]">
                {visibleContracts.map((item) => {
                  const st = CONTRACT_DOC_STATUS_MAP[item.status];
                  const tpl = CONTRACT_TEMPLATE_MAP[item.templateType];
                  const kindMeta = CONTRACT_DOCUMENT_KIND_MAP[item.documentKind];
                  const isSigned = item.status === "assinado";
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#F7F7F5]/70"
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[#F3F3EF] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#141413]">
                            {item.contractNumber}
                          </span>
                          <span className="text-[11px] font-medium text-[#575751]">
                            {kindMeta.shortLabel} · v{item.currentVersion}
                          </span>
                          {item.source === "openbot" ? (
                            <span className="rounded bg-[#F0FDFA] px-1.5 py-0.5 text-[10px] font-medium text-[#0F766E]">
                              OpenBot PMO
                            </span>
                          ) : null}
                        </div>
                        <Link
                          href={`/contratos/${item.id}`}
                          className="mt-1 block font-medium text-[#141413] hover:text-[#0F766E]"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-[#87877F]">{tpl?.label}</p>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/clientes/${item.clientId}`}
                            className="font-medium text-[#141413] hover:text-[#0F766E] hover:underline"
                          >
                            {item.clientCompany}
                          </Link>
                          {item.clientRegistrationStatus === "conferido" ? (
                            <span title="Cadastro contratual conferido">
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                            </span>
                          ) : null}
                        </div>
                        {item.projectId && item.projectName ? (
                          <Link
                            href={`/projetos/${item.projectId}`}
                            className="mt-0.5 block text-xs text-[#0F766E] hover:underline"
                          >
                            {item.projectName}
                          </Link>
                        ) : (
                          <span className="mt-0.5 block text-xs text-[#87877F]">
                            Sem projeto vinculado
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-xs tabular-nums">
                        {Number(item.totalValue ?? 0) > 0 ? (
                          <div className="font-semibold text-[#141413]">
                            {formatCurrency(item.totalValue)}
                          </div>
                        ) : null}
                        {Number(item.monthlyFee ?? 0) > 0 ? (
                          <div className="font-medium text-[#0F766E]">
                            {formatCurrency(item.monthlyFee)}/mês
                          </div>
                        ) : null}
                        <div className="mt-0.5 text-[#87877F]">
                          {formatDate(item.createdAt)}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.badgeClass}`}
                        >
                          {isSigned ? <Lock className="h-3 w-3" /> : null}
                          {st.label}
                        </span>
                        {item.signedUrl ? (
                          <div>
                            <a
                              href={ensureExternalUrl(item.signedUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#059669] hover:underline"
                            >
                              Documento assinado
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        ) : null}
                      </td>

                      <td className="px-4 py-3 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/contratos/${item.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F3F3EF]"
                          >
                            <Printer className="h-3.5 w-3.5 text-[#575751]" />
                            Abrir / PDF
                          </Link>
                          {!isSigned ? (
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="rounded-lg p-1.5 text-[#87877F] hover:bg-rose-50 hover:text-[#DC2626]"
                              title="Excluir documento"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span
                              className="rounded-lg p-1.5 text-[#059669]"
                              title="Assinado — protegido contra edição e exclusão"
                            >
                              <Lock className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ContratosPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-[#E6E6E0] bg-white p-12 text-center text-sm text-[#87877F]">
          Carregando contratos...
        </div>
      }
    >
      <ContratosPageContent />
    </Suspense>
  );
}
