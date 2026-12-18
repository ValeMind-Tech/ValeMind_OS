"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  FileSignature,
  Lock,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  CONTRACT_DOC_STATUSES,
  CONTRACT_DOC_STATUS_MAP,
  CONTRACT_DOCUMENT_KIND_MAP,
  CONTRACT_DOCUMENT_KINDS,
  CONTRACT_IP_MODES,
  CONTRACT_TEMPLATE_MAP,
  CONTRACT_TEMPLATE_TYPES,
  PAYMENT_METHODS,
} from "@/lib/constants";
import type {
  ClientPersonType,
  ClientRegistrationStatus,
  ContractDocStatus,
  ContractDocumentKind,
  ContractIpMode,
  ContractTemplateType,
  ProjectContractTerms,
} from "@/db/schema";
import {
  ensureExternalUrl,
  formatCurrency,
  formatDate,
} from "@/lib/format";
import { fetchJsonCached, getCachedJson } from "@/lib/client-cache";
import {
  buildStandardContractText,
  type ClientTemplateData,
  type CompanyTemplateData,
} from "@/lib/contract-templates";
import { analyzeContractDiagnostics } from "@/lib/contract-diagnostics";
import { SectionTabs, FINANCE_TABS } from "@/components/SectionTabs";
import { Modal } from "@/components/Modal";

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
  dueDay: number;
  paymentMethod: string | null;
  startDate: string | null;
  dueDate: string | null;
  ipMode: ContractIpMode;
  signedUrl: string | null;
  signedAt: string | null;
  createdAt: string;
}

interface ClientFull extends ClientTemplateData {
  id: string;
  personType?: ClientPersonType;
  registrationStatus?: ClientRegistrationStatus;
}

interface ProjectFull {
  id: string;
  name: string;
  clientId: string;
  description: string | null;
  soldValue: string | null;
  monthlyFee: string | null;
  startDate: string | null;
  dueDate: string | null;
  contractTerms?: ProjectContractTerms | null;
}

function ContratosPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [contracts, setContracts] = useState<ContractListItem[]>([]);
  const [clients, setClients] = useState<ClientFull[]>([]);
  const [projects, setProjects] = useState<ProjectFull[]>([]);
  const [company, setCompany] = useState<CompanyTemplateData>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [kindFilter, setKindFilter] = useState("all");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [autoOpenedFromQuery, setAutoOpenedFromQuery] = useState(false);
  const [documentKind, setDocumentKind] =
    useState<ContractDocumentKind>("contrato");
  const [parentContractId, setParentContractId] = useState("");
  const [source, setSource] = useState<"template" | "manual" | "openbot">(
    "template"
  );
  const [title, setTitle] = useState("");
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [templateType, setTemplateType] = useState<ContractTemplateType>(
    "desenvolvimento_manutencao"
  );
  const [ipMode, setIpMode] = useState<ContractIpMode>("cessao_apos_quitacao");
  const [totalValue, setTotalValue] = useState("");
  const [setupValue, setSetupValue] = useState("");
  const [monthlyFee, setMonthlyFee] = useState("");
  const [dueDay, setDueDay] = useState("10");
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [scope, setScope] = useState("");
  const [content, setContent] = useState("");
  const [internalAuditNotes, setInternalAuditNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (statusFilter !== "all") qs.set("status", statusFilter);
    if (kindFilter !== "all") qs.set("documentKind", kindFilter);
    const url = `/api/contracts?${qs.toString()}`;

    const cached = getCachedJson<{ contracts: ContractListItem[] }>(url);
    if (cached) {
      setContracts(cached.contracts ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [cData, cliData, projData, compData] = await Promise.all([
        fetchJsonCached<{ contracts: ContractListItem[] }>(url, {
          force: Boolean(cached),
        }),
        fetchJsonCached<{ clients: ClientFull[] }>("/api/clients", {
          maxAgeMs: 45_000,
        }).catch(() => null),
        fetchJsonCached<{ projects: ProjectFull[] }>("/api/projects", {
          maxAgeMs: 45_000,
        }).catch(() => null),
        fetchJsonCached<{ company: CompanyTemplateData }>("/api/company", {
          maxAgeMs: 60_000,
        }).catch(() => null),
      ]);

      setContracts(cData.contracts ?? []);
      if (cliData) setClients(cliData.clients ?? []);
      if (projData) setProjects(projData.projects ?? []);
      if (compData) setCompany(compData.company ?? {});
    } catch (err) {
      if (!cached) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar contratos."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, kindFilter]);

  useEffect(() => {
    if (!search.trim()) {
      void loadData();
      return;
    }
    const timer = setTimeout(loadData, 150);
    return () => clearTimeout(timer);
  }, [loadData, search]);

  function generateDraftText(overrides?: {
    documentKind?: ContractDocumentKind;
    parentContractId?: string;
    clientId?: string;
    projectId?: string;
    templateType?: ContractTemplateType;
    ipMode?: ContractIpMode;
    totalValue?: string;
    setupValue?: string;
    monthlyFee?: string;
    dueDay?: string;
    paymentMethod?: string;
    startDate?: string;
    dueDate?: string;
    scope?: string;
  }) {
    const cId = overrides?.clientId ?? clientId;
    const pId = overrides?.projectId ?? projectId;
    const parentId = overrides?.parentContractId ?? parentContractId;
    const client = clients.find((c) => c.id === cId);
    if (!client) return;
    const project = projects.find((p) => p.id === pId);
    const parent = contracts.find((c) => c.id === parentId);

    const text = buildStandardContractText({
      documentKind: overrides?.documentKind ?? documentKind,
      parentContractNumber: parent?.contractNumber ?? null,
      templateType: overrides?.templateType ?? templateType,
      ipMode: overrides?.ipMode ?? ipMode,
      company,
      client,
      projectName: project?.name ?? null,
      scope: overrides?.scope ?? scope,
      contractTerms: project?.contractTerms ?? null,
      totalValue: overrides?.totalValue ?? totalValue,
      setupValue: overrides?.setupValue ?? setupValue,
      monthlyFee: overrides?.monthlyFee ?? monthlyFee,
      dueDay: Number(overrides?.dueDay ?? dueDay) || 10,
      paymentMethod: overrides?.paymentMethod ?? paymentMethod,
      startDate: overrides?.startDate ?? startDate,
      dueDate: overrides?.dueDate ?? dueDate,
    });
    setContent(text);
  }

  const openNewContract = useCallback(
    (prefill?: {
      projectId?: string;
      parentContractId?: string;
      kind?: ContractDocumentKind;
    }) => {
      setFormError(null);
      const parentDoc = prefill?.parentContractId
        ? contracts.find((c) => c.id === prefill.parentContractId)
        : undefined;
      const targetProject = prefill?.projectId
        ? projects.find((p) => p.id === prefill.projectId)
        : parentDoc?.projectId
          ? projects.find((p) => p.id === parentDoc.projectId)
          : undefined;
      const defaultClient = targetProject
        ? clients.find((c) => c.id === targetProject.clientId)
        : parentDoc
          ? clients.find((c) => c.id === parentDoc.clientId)
          : clients[0];
      const defaultProject =
        targetProject ??
        (defaultClient
          ? projects.find((p) => p.clientId === defaultClient.id)
          : undefined);

      const kind =
        prefill?.kind ?? (parentDoc ? "aditivo" : "contrato");
      const cId = defaultClient?.id ?? "";
      const pId = defaultProject?.id ?? "";
      const terms = defaultProject?.contractTerms ?? null;
      const sold = defaultProject?.soldValue ?? "";
      const fee =
        defaultProject?.monthlyFee ??
        (terms?.maintenance?.monthlyFee != null
          ? String(terms.maintenance.monthlyFee)
          : "");
      const start =
        defaultProject?.startDate?.slice(0, 10) ??
        new Date().toISOString().slice(0, 10);
      const due = defaultProject?.dueDate?.slice(0, 10) ?? "";
      const desc = terms?.scopeSummary ?? defaultProject?.description ?? "";
      const resolvedIp: ContractIpMode =
        terms?.ipMode ?? "cessao_apos_quitacao";
      const resolvedMethod = terms?.paymentMethod ?? "PIX";
      const resolvedDueDay = String(terms?.dueDay ?? 10);
      const tType: ContractTemplateType =
        Number(fee) > 0 && Number(sold) === 0
          ? "manutencao"
          : Number(fee) > 0
            ? "desenvolvimento_manutencao"
            : "desenvolvimento";

      setDocumentKind(kind);
      setParentContractId(parentDoc?.id ?? "");
      setSource("template");
      setClientId(cId);
      setProjectId(pId);
      setTitle(
        kind === "aditivo" && parentDoc
          ? `Termo Aditivo — ${parentDoc.contractNumber}`
          : kind === "tap" && defaultProject
            ? `TAP — ${defaultProject.name}`
            : defaultProject
              ? `Contrato — ${defaultProject.name}`
              : defaultClient
                ? `Contrato de Prestação de Serviços — ${defaultClient.company}`
                : ""
      );
      setTemplateType(tType);
      setIpMode(resolvedIp);
      setTotalValue(kind === "aditivo" ? "" : sold);
      setSetupValue("");
      setMonthlyFee(kind === "aditivo" ? "" : fee);
      setDueDay(resolvedDueDay);
      setPaymentMethod(resolvedMethod);
      setStartDate(start);
      setDueDate(due);
      setScope(desc);
      setInternalAuditNotes("");

      if (defaultClient) {
        setContent(
          buildStandardContractText({
            documentKind: kind,
            parentContractNumber: parentDoc?.contractNumber ?? null,
            templateType: tType,
            ipMode: resolvedIp,
            company,
            client: defaultClient,
            projectName: defaultProject?.name ?? null,
            scope: desc,
            contractTerms: terms,
            totalValue: kind === "aditivo" ? "" : sold,
            setupValue: "",
            monthlyFee: kind === "aditivo" ? "" : fee,
            dueDay: Number(resolvedDueDay) || 10,
            paymentMethod: resolvedMethod,
            startDate: start,
            dueDate: due,
          })
        );
      } else {
        setContent("");
      }

      setModalOpen(true);
    },
    [clients, projects, contracts, company]
  );

  // Abrir automaticamente se veio de /projetos/[id] ou /contratos/[id] (Criar Aditivo)
  useEffect(() => {
    if (autoOpenedFromQuery || loading || clients.length === 0) return;
    const qProj = searchParams.get("projectId") ?? undefined;
    const qParent = searchParams.get("parentContractId") ?? undefined;
    const qKind = searchParams.get("kind") as ContractDocumentKind | null;
    if (qProj || qParent) {
      setAutoOpenedFromQuery(true);
      openNewContract({
        projectId: qProj,
        parentContractId: qParent,
        kind: qKind ?? undefined,
      });
    }
  }, [autoOpenedFromQuery, loading, clients.length, searchParams, openNewContract]);

  function handleProjectPick(newProjectId: string) {
    setProjectId(newProjectId);
    const proj = projects.find((p) => p.id === newProjectId);
    if (!proj) return;
    const terms = proj.contractTerms ?? null;
    const fee =
      proj.monthlyFee ??
      (terms?.maintenance?.monthlyFee != null
        ? String(terms.maintenance.monthlyFee)
        : "");
    const resolvedIp = terms?.ipMode ?? ipMode;
    const resolvedMethod = terms?.paymentMethod ?? paymentMethod;
    const resolvedDueDay = String(terms?.dueDay ?? dueDay);
    const resolvedScope = terms?.scopeSummary ?? proj.description ?? "";

    setClientId(proj.clientId);
    setTitle(
      documentKind === "tap"
        ? `TAP — ${proj.name}`
        : documentKind === "aditivo"
          ? `Termo Aditivo — ${proj.name}`
          : `Contrato — ${proj.name}`
    );
    setTotalValue(proj.soldValue ?? "");
    setMonthlyFee(fee);
    setIpMode(resolvedIp);
    setPaymentMethod(resolvedMethod);
    setDueDay(resolvedDueDay);
    setStartDate(
      proj.startDate?.slice(0, 10) ?? new Date().toISOString().slice(0, 10)
    );
    setDueDate(proj.dueDate?.slice(0, 10) ?? "");
    setScope(resolvedScope);
    generateDraftText({
      clientId: proj.clientId,
      projectId: proj.id,
      ipMode: resolvedIp,
      totalValue: proj.soldValue ?? "",
      monthlyFee: fee,
      dueDay: resolvedDueDay,
      paymentMethod: resolvedMethod,
      startDate:
        proj.startDate?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
      dueDate: proj.dueDate?.slice(0, 10) ?? "",
      scope: resolvedScope,
    });
  }

  const liveDiagnostics = useMemo(() => {
    if (!modalOpen || !clientId) return null;
    const cl = clients.find((c) => c.id === clientId) ?? null;
    const pr = projects.find((p) => p.id === projectId) ?? null;
    return analyzeContractDiagnostics({
      company,
      client: cl,
      project: pr,
      contract: {
        totalValue: totalValue || null,
        setupValue: setupValue || null,
        monthlyFee: monthlyFee || null,
        content,
      },
    });
  }, [
    modalOpen,
    clientId,
    projectId,
    clients,
    projects,
    company,
    totalValue,
    setupValue,
    monthlyFee,
    content,
  ]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          documentKind,
          parentContractId: parentContractId || null,
          templateType,
          source,
          clientId,
          projectId: projectId || null,
          status: "rascunho",
          totalValue: totalValue || null,
          setupValue: setupValue || null,
          monthlyFee: monthlyFee || null,
          dueDay: Number(dueDay) || 10,
          paymentMethod,
          startDate: startDate || null,
          dueDate: dueDate || null,
          ipMode,
          content,
          internalAuditNotes: internalAuditNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error ?? "Erro ao emitir contrato");
        return;
      }
      setModalOpen(false);
      router.push(`/contratos/${json.contract.id}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: ContractListItem) {
    if (item.status === "assinado") return;
    if (!confirm(`Excluir o documento ${item.contractNumber}?`)) return;
    const res = await fetch(`/api/contracts/${item.id}`, { method: "DELETE" });
    if (res.ok) loadData();
  }

  const missingCompanyCnpj = !company.cnpj;

  return (
    <div className="space-y-5">
      <SectionTabs items={FINANCE_TABS} />

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#141413]">
            Gestão Contratual &amp; Documentos Jurídicos
          </h1>
          <p className="mt-0.5 text-sm text-[#575751]">
            Contratos, aditivos e TAPs com preenchimento automático, controle de versões, snapshots preservados, diagnóstico de pendências e padrão A4 jurídico.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openNewContract()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59]"
        >
          <Plus className="h-4 w-4" />
          Emitir Documento
        </button>
      </div>

      {/* Company CNPJ reminder banner */}
      {missingCompanyCnpj ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">
                Configure os dados jurídicos da ValeMind (Contratada) antes de emitir
              </p>
              <p className="text-xs text-amber-800">
                Preencha uma única vez Razão Social, CNPJ, endereço, representante legal, cargo, foro e dados bancários em Configurações.
              </p>
            </div>
          </div>
          <Link
            href="/configuracoes"
            className="shrink-0 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500"
          >
            Configurar Contratada
          </Link>
        </div>
      ) : null}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar número, título, cliente ou projeto..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">Todos os tipos</option>
            {CONTRACT_DOCUMENT_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">Todos os status</option>
            {CONTRACT_DOC_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Carregando documentos contratuais...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error}
        </div>
      ) : contracts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FileSignature className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Nenhum documento contratual emitido ainda
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Emita contratos, aditivos ou TAPs a partir dos dados do cliente e projeto ou receba minutas da equipe PMO do OpenBot.
          </p>
          <button
            type="button"
            onClick={() => openNewContract()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59]"
          >
            <Plus className="h-4 w-4" />
            Emitir primeiro contrato
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Nº / Documento</th>
                  <th className="px-4 py-3">Cliente / Projeto</th>
                  <th className="px-4 py-3">Valores</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contracts.map((item) => {
                  const st = CONTRACT_DOC_STATUS_MAP[item.status];
                  const tpl = CONTRACT_TEMPLATE_MAP[item.templateType];
                  const kindMeta = CONTRACT_DOCUMENT_KIND_MAP[item.documentKind];
                  const isSigned = item.status === "assinado";
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            {item.contractNumber}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {kindMeta.shortLabel} · v{item.currentVersion}
                          </span>
                          {item.source === "openbot" ? (
                            <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-800">
                              OpenBot PMO
                            </span>
                          ) : null}
                        </div>
                        <Link
                          href={`/contratos/${item.id}`}
                          className="mt-1 block font-semibold text-slate-900 hover:text-teal-700"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-slate-400">{tpl?.label}</p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <Link
                          href={`/clientes/${item.clientId}`}
                          className="font-medium text-slate-800 hover:text-teal-700 hover:underline"
                        >
                          {item.clientCompany}
                        </Link>
                        {item.projectId && item.projectName ? (
                          <div>
                            <Link
                              href={`/projetos/${item.projectId}`}
                              className="text-xs text-teal-700 hover:underline"
                            >
                              {item.projectName}
                            </Link>
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top text-xs">
                        {Number(item.totalValue ?? 0) > 0 ? (
                          <div className="font-semibold text-slate-900">
                            {formatCurrency(item.totalValue)}
                          </div>
                        ) : null}
                        {Number(item.monthlyFee ?? 0) > 0 ? (
                          <div className="font-medium text-emerald-700">
                            {formatCurrency(item.monthlyFee)}/mês
                          </div>
                        ) : null}
                        <div className="text-slate-400">
                          Emitido: {formatDate(item.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${st.badgeClass}`}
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
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                            >
                              Link assinado <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/contratos/${item.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Abrir / PDF
                          </Link>
                          {!isSigned ? (
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Excluir documento"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <span
                              className="rounded-lg p-1.5 text-emerald-700"
                              title="Documento assinado — protegido contra exclusão e alterações"
                            >
                              <Lock className="h-4 w-4" />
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

      {/* Modal Emitir Documento Contratual */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Emitir Documento Contratual"
        description="Preenche automaticamente dados da Contratada, do Cliente e do Projeto (incluindo parcelamento e entregáveis) ou recebe minuta personalizada do OpenBot."
        size="xl"
      >
        {clients.length === 0 ? (
          <div className="space-y-4 py-4 text-center">
            <p className="text-sm text-slate-600">
              Cadastre primeiro o cliente na aba <strong>Clientes</strong> antes de emitir um contrato.
            </p>
            <Link
              href="/clientes"
              className="inline-block rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white"
            >
              Ir para Clientes
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tipo de documento
                </label>
                <select
                  value={documentKind}
                  onChange={(e) => {
                    const k = e.target.value as ContractDocumentKind;
                    setDocumentKind(k);
                    generateDraftText({ documentKind: k });
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {CONTRACT_DOCUMENT_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Origem da minuta
                </label>
                <select
                  value={source}
                  onChange={(e) =>
                    setSource(e.target.value as "template" | "manual" | "openbot")
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="template">Modelo ValeMind</option>
                  <option value="openbot">Minuta OpenBot PMO</option>
                  <option value="manual">Redação manual</option>
                </select>
              </div>
              {documentKind === "aditivo" || documentKind === "anexo" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Contrato principal vinculado
                  </label>
                  <select
                    value={parentContractId}
                    onChange={(e) => {
                      setParentContractId(e.target.value);
                      generateDraftText({ parentContractId: e.target.value });
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Selecionar contrato principal</option>
                    {contracts
                      .filter((c) => c.documentKind === "contrato")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.contractNumber} — {c.clientCompany}
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Modelo jurídico
                  </label>
                  <select
                    value={templateType}
                    onChange={(e) => {
                      const val = e.target.value as ContractTemplateType;
                      setTemplateType(val);
                      if (val !== "personalizado") {
                        generateDraftText({ templateType: val });
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {CONTRACT_TEMPLATE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Cliente (Contratante) *
                </label>
                <select
                  required
                  value={clientId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClientId(val);
                    generateDraftText({ clientId: val });
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Selecionar cliente</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company}
                      {c.document ? ` (${c.document})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Projeto vinculado (preenche escopo, parcelas e valores)
                </label>
                <select
                  value={projectId}
                  onChange={(e) => handleProjectPick(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Sem projeto específico</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Título do documento *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Valor de desenvolvimento / projeto (R$)
                </label>
                <input
                  inputMode="decimal"
                  value={totalValue}
                  onChange={(e) => setTotalValue(e.target.value)}
                  placeholder="6300.00"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Mensalidade (R$)
                </label>
                <input
                  inputMode="decimal"
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(e.target.value)}
                  placeholder="550.00"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Propriedade Intelectual
                </label>
                <select
                  value={ipMode}
                  onChange={(e) => {
                    const val = e.target.value as ContractIpMode;
                    setIpMode(val);
                    generateDraftText({ ipMode: val });
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {CONTRACT_IP_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Forma de pagto.
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Dia venc.
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Diagnóstico pré-emissão */}
            {liveDiagnostics &&
            (liveDiagnostics.summary.errors > 0 ||
              liveDiagnostics.summary.placeholders > 0) ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Diagnóstico pré-emissão: {liveDiagnostics.summary.errors}{" "}
                  pendência(s) cadastral/comercial ·{" "}
                  {liveDiagnostics.summary.placeholders} campo(s) entre colchetes na minuta
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {[
                    ...liveDiagnostics.commercialDivergences,
                    ...liveDiagnostics.missingClientFields,
                    ...liveDiagnostics.missingCompanyFields,
                  ]
                    .slice(0, 4)
                    .map((issue, idx) => (
                      <li key={idx}>{issue.message}</li>
                    ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 px-3.5 py-2">
              <span className="text-xs text-slate-700">
                Gere o texto padrão com dados estruturados ou cole a minuta personalizada do OpenBot:
              </span>
              <button
                type="button"
                onClick={() => generateDraftText()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs hover:bg-slate-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                Regenerar minuta padrão
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Texto da minuta (Markdown jurídico ou texto puro) *
              </label>
              <textarea
                required
                rows={12}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs leading-relaxed"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nota / auditoria interna jurídica (não aparece no PDF)
              </label>
              <textarea
                rows={2}
                value={internalAuditNotes}
                onChange={(e) => setInternalAuditNotes(e.target.value)}
                placeholder="Pendências internas, parecer PMO ou pontos a confirmar com o cliente..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
              />
            </div>

            {formError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {formError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
              >
                {saving ? "Salvando v1..." : "Salvar rascunho (v1)"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export default function ContratosPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Carregando gestão contratual...
        </div>
      }
    >
      <ContratosPageContent />
    </Suspense>
  );
}
