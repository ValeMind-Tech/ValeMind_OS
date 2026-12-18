"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Save,
  Sparkles,
} from "lucide-react";
import {
  CONTRACT_IP_MODES,
  CONTRACT_TEMPLATE_TYPES,
  PAYMENT_METHODS,
} from "@/lib/constants";
import type {
  ClientPersonType,
  ClientRegistrationStatus,
  ContractDocumentKind,
  ContractIpMode,
  ContractTemplateType,
  ProjectContractTerms,
} from "@/db/schema";
import { formatCurrency } from "@/lib/format";
import { fetchJsonCached, invalidateApiCache } from "@/lib/client-cache";
import {
  buildStandardContractText,
  type ClientTemplateData,
  type CompanyTemplateData,
} from "@/lib/contract-templates";
import {
  analyzeContractDiagnostics,
  normalizeInstallments,
} from "@/lib/contract-diagnostics";
import { LegalContractDocument } from "@/components/LegalContractDocument";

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

interface ParentContractOption {
  id: string;
  contractNumber: string;
  title: string;
  documentKind: ContractDocumentKind;
  clientId: string;
  clientCompany: string;
  projectId: string | null;
}

function NovoContratoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [clients, setClients] = useState<ClientFull[]>([]);
  const [projects, setProjects] = useState<ProjectFull[]>([]);
  const [existingContracts, setExistingContracts] = useState<
    ParentContractOption[]
  >([]);
  const [company, setCompany] = useState<CompanyTemplateData>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Form state
  const [documentKind, setDocumentKind] =
    useState<ContractDocumentKind>("contrato");
  const [source, setSource] = useState<"template" | "openbot" | "manual">(
    "template"
  );
  const [templateType, setTemplateType] =
    useState<ContractTemplateType>("desenvolvimento_manutencao");
  const [parentContractId, setParentContractId] = useState("");
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [totalValue, setTotalValue] = useState("");
  const [setupValue, setSetupValue] = useState("");
  const [monthlyFee, setMonthlyFee] = useState("");
  const [dueDay, setDueDay] = useState("10");
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [ipMode, setIpMode] = useState<ContractIpMode>("licenca_mensal");
  const [content, setContent] = useState("");
  const [manualTextTouched, setManualTextTouched] = useState(false);
  const [showTextEditor, setShowTextEditor] = useState(false);
  const [internalAuditNotes, setInternalAuditNotes] = useState("");
  const [previewTab, setPreviewTab] = useState<"a4" | "diagnostics">("a4");

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const [clData, prData, coData, ctData] = await Promise.all([
          fetchJsonCached<{ clients: ClientFull[] }>("/api/clients"),
          fetchJsonCached<{ projects: ProjectFull[] }>("/api/projects"),
          fetchJsonCached<{ company: CompanyTemplateData | null }>("/api/company"),
          fetchJsonCached<{ contracts: ParentContractOption[] }>("/api/contracts"),
        ]);
        if (!active) return;
        setClients(clData.clients ?? []);
        setProjects(prData.projects ?? []);
        setCompany(coData.company ?? {});
        setExistingContracts(ctData.contracts ?? []);
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar clientes, projetos e dados da empresa."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId) ?? null,
    [clients, clientId]
  );

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === projectId) ?? null,
    [projects, projectId]
  );

  const filteredProjects = useMemo(() => {
    if (!clientId) return projects;
    return projects.filter((p) => p.clientId === clientId);
  }, [projects, clientId]);

  const generateDraft = useCallback(
    (overrides?: {
      client?: ClientFull | null;
      project?: ProjectFull | null;
      documentKind?: ContractDocumentKind;
      templateType?: ContractTemplateType;
      ipMode?: ContractIpMode;
      totalValue?: string;
      setupValue?: string;
      monthlyFee?: string;
      dueDay?: string;
      paymentMethod?: string;
      startDate?: string;
      dueDate?: string;
      parentContractId?: string;
    }) => {
      const cl =
        overrides?.client !== undefined ? overrides.client : selectedClient;
      if (!cl) return;
      const pr =
        overrides?.project !== undefined ? overrides.project : selectedProject;
      const effKind = overrides?.documentKind ?? documentKind;
      const effTpl = overrides?.templateType ?? templateType;
      const effIp = overrides?.ipMode ?? ipMode;
      const effTotal = overrides?.totalValue ?? totalValue;
      const effSetup = overrides?.setupValue ?? setupValue;
      const effMonthly = overrides?.monthlyFee ?? monthlyFee;
      const effDueDay = overrides?.dueDay ?? dueDay;
      const effMethod = overrides?.paymentMethod ?? paymentMethod;
      const effStart = overrides?.startDate ?? startDate;
      const effEnd = overrides?.dueDate ?? dueDate;
      const effParentId = overrides?.parentContractId ?? parentContractId;
      const parentDoc = existingContracts.find((c) => c.id === effParentId);

      const text = buildStandardContractText({
        documentKind: effKind,
        parentContractNumber: parentDoc?.contractNumber ?? null,
        templateType: effTpl,
        ipMode: effIp,
        company,
        client: cl,
        projectName: pr?.name ?? null,
        scope: pr?.contractTerms?.scopeSummary ?? pr?.description ?? null,
        contractTerms: pr?.contractTerms ?? null,
        totalValue: effTotal || null,
        setupValue: effSetup || null,
        monthlyFee: effMonthly || null,
        dueDay: Number(effDueDay) || 10,
        paymentMethod: effMethod || "PIX",
        startDate: effStart || null,
        dueDate: effEnd || null,
      });
      setContent(text);
    },
    [
      selectedClient,
      selectedProject,
      documentKind,
      templateType,
      ipMode,
      totalValue,
      setupValue,
      monthlyFee,
      dueDay,
      paymentMethod,
      startDate,
      dueDate,
      parentContractId,
      existingContracts,
      company,
    ]
  );

  // Inicialização via query params (?projectId=..., ?clientId=..., ?parentContractId=..., ?kind=...)
  useEffect(() => {
    if (loading || initialized) return;
    setInitialized(true);

    const qProject = searchParams.get("projectId") ?? "";
    const qClient = searchParams.get("clientId") ?? "";
    const qParent = searchParams.get("parentContractId") ?? "";
    const qKind = searchParams.get("kind") as ContractDocumentKind | null;

    const effKind: ContractDocumentKind =
      qKind && ["contrato", "aditivo", "tap", "anexo"].includes(qKind)
        ? qKind
        : "contrato";
    setDocumentKind(effKind);

    let initProject: ProjectFull | null = null;
    let initClient: ClientFull | null = null;

    if (qParent) {
      setParentContractId(qParent);
      const parentDoc = existingContracts.find((c) => c.id === qParent);
      if (parentDoc) {
        initClient =
          clients.find((c) => c.id === parentDoc.clientId) ?? null;
        if (parentDoc.projectId) {
          initProject =
            projects.find((p) => p.id === parentDoc.projectId) ?? null;
        }
      }
    }

    if (!initProject && qProject) {
      initProject = projects.find((p) => p.id === qProject) ?? null;
    }
    if (initProject && !initClient) {
      initClient =
        clients.find((c) => c.id === initProject!.clientId) ?? null;
    }
    if (!initClient && qClient) {
      initClient = clients.find((c) => c.id === qClient) ?? null;
    }
    if (!initClient && clients.length > 0) {
      initClient = clients[0];
    }

    if (initClient) setClientId(initClient.id);
    if (initProject) setProjectId(initProject.id);

    const terms = initProject?.contractTerms;
    const initTotal = initProject?.soldValue ? String(initProject.soldValue) : "";
    const initMonthly = initProject?.monthlyFee
      ? String(initProject.monthlyFee)
      : terms?.maintenance?.monthlyFee
        ? String(terms.maintenance.monthlyFee)
        : "";
    const initStart = initProject?.startDate
      ? initProject.startDate.slice(0, 10)
      : "";
    const initEnd = initProject?.dueDate ? initProject.dueDate.slice(0, 10) : "";
    const initIp: ContractIpMode = terms?.ipMode ?? "licenca_mensal";
    const initMethod = terms?.paymentMethod || "PIX";
    const initTpl: ContractTemplateType =
      Number(initTotal || 0) > 0 && Number(initMonthly || 0) > 0
        ? "desenvolvimento_manutencao"
        : Number(initMonthly || 0) > 0
          ? "manutencao"
          : "desenvolvimento";

    setTotalValue(initTotal);
    setMonthlyFee(initMonthly);
    setStartDate(initStart);
    setDueDate(initEnd);
    setIpMode(initIp);
    setPaymentMethod(initMethod);
    setTemplateType(initTpl);

    const baseTitle =
      effKind === "aditivo"
        ? `Termo Aditivo — ${initProject?.name || initClient?.company || "Contrato"}`
        : effKind === "tap"
          ? `Termo de Abertura de Projeto (TAP) — ${initProject?.name || initClient?.company || "Projeto"}`
          : `Contrato de Prestação de Serviços — ${initProject?.name || initClient?.company || "ValeMind"}`;
    setTitle(baseTitle);

    if (initClient) {
      const parentDoc = existingContracts.find((c) => c.id === qParent);
      setContent(
        buildStandardContractText({
          documentKind: effKind,
          parentContractNumber: parentDoc?.contractNumber ?? null,
          templateType: initTpl,
          ipMode: initIp,
          company,
          client: initClient,
          projectName: initProject?.name ?? null,
          scope: terms?.scopeSummary ?? initProject?.description ?? null,
          contractTerms: terms ?? null,
          totalValue: initTotal || null,
          monthlyFee: initMonthly || null,
          dueDay: 10,
          paymentMethod: initMethod,
          startDate: initStart || null,
          dueDate: initEnd || null,
        })
      );
    }
  }, [loading, initialized, searchParams, clients, projects, existingContracts, company]);

  // Atualiza a minuta automaticamente quando campos estruturais mudam (se não editada manualmente nem colada do OpenBot)
  useEffect(() => {
    if (!initialized || manualTextTouched || source !== "template" || !selectedClient) {
      return;
    }
    generateDraft();
  }, [
    initialized,
    manualTextTouched,
    source,
    selectedClient,
    selectedProject,
    documentKind,
    templateType,
    ipMode,
    totalValue,
    setupValue,
    monthlyFee,
    dueDay,
    paymentMethod,
    startDate,
    dueDate,
    parentContractId,
    generateDraft,
  ]);

  function handleClientChange(nextClientId: string) {
    setClientId(nextClientId);
    const nextClient = clients.find((c) => c.id === nextClientId) ?? null;
    if (selectedProject && selectedProject.clientId !== nextClientId) {
      setProjectId("");
    }
    if (nextClient) {
      const prefix =
        documentKind === "aditivo"
          ? "Termo Aditivo"
          : documentKind === "tap"
            ? "Termo de Abertura de Projeto (TAP)"
            : "Contrato de Prestação de Serviços";
      setTitle(`${prefix} — ${nextClient.company}`);
    }
  }

  function handleProjectChange(nextProjectId: string) {
    setProjectId(nextProjectId);
    const pr = projects.find((p) => p.id === nextProjectId) ?? null;
    if (!pr) return;

    const cl = clients.find((c) => c.id === pr.clientId) ?? selectedClient;
    if (cl && cl.id !== clientId) setClientId(cl.id);

    const terms = pr.contractTerms;
    const nextTotal = pr.soldValue ? String(pr.soldValue) : "";
    const nextMonthly = pr.monthlyFee
      ? String(pr.monthlyFee)
      : terms?.maintenance?.monthlyFee
        ? String(terms.maintenance.monthlyFee)
        : "";
    const nextStart = pr.startDate ? pr.startDate.slice(0, 10) : "";
    const nextEnd = pr.dueDate ? pr.dueDate.slice(0, 10) : "";
    const nextIp: ContractIpMode = terms?.ipMode ?? ipMode;
    const nextMethod = terms?.paymentMethod || paymentMethod;
    const nextTpl: ContractTemplateType =
      Number(nextTotal || 0) > 0 && Number(nextMonthly || 0) > 0
        ? "desenvolvimento_manutencao"
        : Number(nextMonthly || 0) > 0
          ? "manutencao"
          : "desenvolvimento";

    setTotalValue(nextTotal);
    setMonthlyFee(nextMonthly);
    setStartDate(nextStart);
    setDueDate(nextEnd);
    setIpMode(nextIp);
    setPaymentMethod(nextMethod);
    setTemplateType(nextTpl);

    const prefix =
      documentKind === "aditivo"
        ? "Termo Aditivo"
        : documentKind === "tap"
          ? "Termo de Abertura de Projeto (TAP)"
          : "Contrato de Prestação de Serviços";
    setTitle(`${prefix} — ${pr.name}`);
  }

  function handleKindChange(nextKind: ContractDocumentKind) {
    setDocumentKind(nextKind);
    const targetName = selectedProject?.name || selectedClient?.company || "ValeMind";
    const prefix =
      nextKind === "aditivo"
        ? "Termo Aditivo"
        : nextKind === "tap"
          ? "Termo de Abertura de Projeto (TAP)"
          : "Contrato de Prestação de Serviços";
    setTitle(`${prefix} — ${targetName}`);
  }

  const liveDiagnostics = useMemo(() => {
    if (!selectedClient) return null;
    return analyzeContractDiagnostics({
      company,
      client: selectedClient,
      project: selectedProject,
      contract: {
        totalValue: totalValue || null,
        setupValue: setupValue || null,
        monthlyFee: monthlyFee || null,
        content,
      },
    });
  }, [
    company,
    selectedClient,
    selectedProject,
    totalValue,
    setupValue,
    monthlyFee,
    content,
  ]);

  const installmentsSummary = useMemo(() => {
    const list = selectedProject?.contractTerms?.installments ?? [];
    if (list.length === 0) return null;
    const totalNum = Number(totalValue || selectedProject?.soldValue || 0);
    return normalizeInstallments(list, totalNum);
  }, [selectedProject, totalValue]);

  const totalPendingCount =
    (liveDiagnostics?.summary.errors ?? 0) +
    (liveDiagnostics?.summary.placeholders ?? 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!clientId) {
      setFormError("Selecione um cliente para gerar o documento.");
      return;
    }
    if (!content.trim()) {
      setFormError("O texto da minuta não pode estar vazio.");
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "Contrato de Prestação de Serviços",
          documentKind,
          parentContractId: parentContractId || null,
          templateType: source === "template" ? templateType : "personalizado",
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
        setFormError(json.error ?? "Erro ao gerar documento contratual.");
        return;
      }
      invalidateApiCache("/api/contracts");
      router.push(`/contratos/${json.contract.id}`);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E6E6E0] bg-white p-12 text-center text-sm text-[#87877F]">
        Preparando gerador contratual...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {loadError}
      </div>
    );
  }

  if (clients.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#D6D6CE] bg-white p-12 text-center">
        <FileText className="mx-auto h-9 w-9 text-[#87877F]" />
        <h2 className="mt-3 text-base font-semibold text-[#141413]">
          Cadastre um cliente antes de emitir o contrato
        </h2>
        <p className="mt-1 text-xs text-[#575751]">
          Os dados contratuais do cliente (CNPJ/CPF, endereço e representante) são preenchidos automaticamente.
        </p>
        <Link
          href="/clientes"
          className="mt-4 inline-flex items-center rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
        >
          Ir para Clientes
        </Link>
      </div>
    );
  }

  const companyOk = (liveDiagnostics?.missingCompanyFields.length ?? 0) === 0;
  const clientOk = (liveDiagnostics?.missingClientFields.length ?? 0) === 0;
  const commercialOk =
    (liveDiagnostics?.commercialDivergences.length ?? 0) === 0;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Cabeçalho fixo do gerador */}
      <div className="flex flex-col gap-3 border-b border-[#E6E6E0] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/contratos"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#575751] hover:text-[#141413]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Contratos
          </Link>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-[#141413]">
            Gerar documento contratual
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {liveDiagnostics ? (
            <button
              type="button"
              onClick={() =>
                setPreviewTab(previewTab === "diagnostics" ? "a4" : "diagnostics")
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                totalPendingCount === 0
                  ? "border-emerald-200 bg-emerald-50 text-[#059669]"
                  : "border-amber-200 bg-amber-50 text-[#D97706]"
              }`}
            >
              {totalPendingCount === 0 ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Pronto para emissão
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {totalPendingCount} pendência(s)
                </>
              )}
            </button>
          ) : null}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Salvando v1..." : "Salvar rascunho (v1)"}
          </button>
        </div>
      </div>

      {formError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {formError}
        </div>
      ) : null}

      {/* Layout 2 colunas: Formulário enxuto à esquerda + Prévia A4 ao vivo à direita */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Coluna Esquerda: Configuração guiada */}
        <div className="space-y-5 lg:col-span-5">
          {/* Bloco 1: Cliente & Projeto */}
          <section className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3.5">
            <h2 className="text-sm font-semibold text-[#141413]">
              Cliente e projeto
            </h2>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Cliente (Contratante) *
                </label>
                <select
                  required
                  value={clientId}
                  onChange={(e) => handleClientChange(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-white px-3 text-sm text-[#141413] focus:border-[#0F766E] focus:outline-none"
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
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Projeto vinculado
                </label>
                <select
                  value={projectId}
                  onChange={(e) => handleProjectChange(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-white px-3 text-sm text-[#141413] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="">Sem projeto específico</option>
                  {filteredProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Conferência rápida de prontidão */}
            {selectedClient ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F1ED] pt-3 text-xs">
                <Link
                  href="/configuracoes"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                    companyOk
                      ? "bg-[#F7F7F5] text-[#059669]"
                      : "bg-amber-50 text-[#D97706] hover:underline"
                  }`}
                >
                  {companyOk ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )}
                  Contratada
                  {!companyOk ? <ExternalLink className="h-2.5 w-2.5" /> : null}
                </Link>

                <Link
                  href={`/clientes/${selectedClient.id}`}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                    clientOk
                      ? "bg-[#F7F7F5] text-[#059669]"
                      : "bg-amber-50 text-[#D97706] hover:underline"
                  }`}
                >
                  {clientOk ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )}
                  Cadastro cliente
                  {!clientOk ? <ExternalLink className="h-2.5 w-2.5" /> : null}
                </Link>

                {selectedProject ? (
                  <Link
                    href={`/projetos/${selectedProject.id}`}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                      commercialOk
                        ? "bg-[#F7F7F5] text-[#059669]"
                        : "bg-amber-50 text-[#D97706] hover:underline"
                    }`}
                  >
                    {commercialOk ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" />
                    )}
                    Termos projeto
                    {!commercialOk ? <ExternalLink className="h-2.5 w-2.5" /> : null}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Bloco 2: Tipo e Condições */}
          <section className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3.5">
            <h2 className="text-sm font-semibold text-[#141413]">
              Tipo e condições
            </h2>

            {/* Tipo de documento */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#575751]">
                Documento
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-0.5 text-xs">
                {[
                  { value: "contrato" as const, label: "Contrato" },
                  { value: "aditivo" as const, label: "Aditivo" },
                  { value: "tap" as const, label: "TAP" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleKindChange(opt.value)}
                    className={`rounded-md py-1.5 font-medium transition-colors ${
                      documentKind === opt.value
                        ? "bg-white text-[#141413] shadow-2xs"
                        : "text-[#575751] hover:text-[#141413]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Origem da minuta */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#575751]">
                Origem do texto
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSource("template");
                    setManualTextTouched(false);
                  }}
                  className={`rounded-md py-1.5 font-medium transition-colors ${
                    source === "template"
                      ? "bg-white text-[#141413] shadow-2xs"
                      : "text-[#575751] hover:text-[#141413]"
                  }`}
                >
                  Gerar automático
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSource("openbot");
                    setShowTextEditor(true);
                  }}
                  className={`rounded-md py-1.5 font-medium transition-colors ${
                    source !== "template"
                      ? "bg-white text-[#141413] shadow-2xs"
                      : "text-[#575751] hover:text-[#141413]"
                  }`}
                >
                  Colar minuta / OpenBot
                </button>
              </div>
            </div>

            {documentKind === "aditivo" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Contrato principal vinculado
                </label>
                <select
                  value={parentContractId}
                  onChange={(e) => setParentContractId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-white px-3 text-sm text-[#141413] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="">Selecionar contrato principal</option>
                  {existingContracts
                    .filter((c) => c.documentKind === "contrato")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.contractNumber} — {c.clientCompany}
                      </option>
                    ))}
                </select>
              </div>
            ) : documentKind === "contrato" && source === "template" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Modelo jurídico
                </label>
                <select
                  value={templateType}
                  onChange={(e) =>
                    setTemplateType(e.target.value as ContractTemplateType)
                  }
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-white px-3 text-sm text-[#141413] focus:border-[#0F766E] focus:outline-none"
                >
                  {CONTRACT_TEMPLATE_TYPES.filter(
                    (t) => t.value !== "personalizado"
                  ).map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Título do documento *
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#E6E6E0] px-3 text-sm text-[#141413] focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Desenvolvimento (R$)
                </label>
                <input
                  inputMode="decimal"
                  value={totalValue}
                  onChange={(e) => setTotalValue(e.target.value)}
                  placeholder="6300.00"
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] px-3 text-sm tabular-nums text-[#141413] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Mensalidade (R$)
                </label>
                <input
                  inputMode="decimal"
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(e.target.value)}
                  placeholder="550.00"
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] px-3 text-sm tabular-nums text-[#141413] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            {installmentsSummary && installmentsSummary.items.length > 0 ? (
              <div className="rounded-lg bg-[#F7F7F5] px-3 py-2 text-xs text-[#575751] tabular-nums">
                <span className="font-medium text-[#141413]">
                  Parcelamento do projeto:{" "}
                </span>
                {installmentsSummary.items
                  .map((i) =>
                    i.computedPercentage !== null
                      ? `${i.computedPercentage}% (${formatCurrency(i.computedAmount)})`
                      : formatCurrency(i.computedAmount)
                  )
                  .join(" · ")}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Forma de pagamento
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 text-xs text-[#141413] focus:border-[#0F766E] focus:outline-none"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Dia vencimento
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] px-3 text-xs tabular-nums text-[#141413] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Início previsto
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] px-2.5 text-xs tabular-nums text-[#141413] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Entrega prevista
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] px-2.5 text-xs tabular-nums text-[#141413] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            {documentKind === "contrato" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Propriedade Intelectual
                </label>
                <select
                  value={ipMode}
                  onChange={(e) => setIpMode(e.target.value as ContractIpMode)}
                  className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-white px-3 text-xs text-[#141413] focus:border-[#0F766E] focus:outline-none"
                >
                  {CONTRACT_IP_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </section>

          {/* Bloco 3: Edição fina opcional + Nota interna */}
          <section className="rounded-xl border border-[#E6E6E0] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowTextEditor((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413] hover:text-[#0F766E]"
              >
                {showTextEditor ? (
                  <ChevronUp className="h-4 w-4 text-[#575751]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#575751]" />
                )}
                {source === "template"
                  ? "Personalizar texto das cláusulas (opcional)"
                  : "Texto da minuta (OpenBot / manual)"}
              </button>

              {manualTextTouched || source === "template" ? (
                <button
                  type="button"
                  onClick={() => {
                    setSource("template");
                    setManualTextTouched(false);
                    generateDraft();
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[#F7F7F5] px-2 py-1 text-[11px] font-medium text-[#0F766E] hover:bg-[#F0FDFA]"
                >
                  <Sparkles className="h-3 w-3" />
                  Regenerar
                </button>
              ) : null}
            </div>

            {showTextEditor ? (
              <textarea
                rows={12}
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setManualTextTouched(true);
                }}
                placeholder="Cole aqui a minuta jurídica em Markdown ou ajuste cláusulas específicas..."
                className="w-full rounded-lg border border-[#E6E6E0] p-3 font-mono text-xs leading-relaxed text-[#141413] focus:border-[#0F766E] focus:outline-none"
              />
            ) : (
              <p className="text-xs text-[#87877F]">
                O texto está sendo montado automaticamente a partir dos dados da empresa, cliente e projeto e aparece ao lado na prévia A4.
              </p>
            )}

            <div className="border-t border-[#F1F1ED] pt-3">
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Nota interna / parecer PMO (não aparece no PDF)
              </label>
              <textarea
                rows={2}
                value={internalAuditNotes}
                onChange={(e) => setInternalAuditNotes(e.target.value)}
                placeholder="Ex.: Conferir CNPJ oficial antes de enviar para assinatura..."
                className="w-full rounded-lg border border-[#E6E6E0] p-2.5 text-xs text-[#141413] placeholder:text-[#87877F] focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </section>
        </div>

        {/* Coluna Direita: Prévia jurídica A4 ao vivo + Diagnóstico */}
        <div className="lg:col-span-7">
          <div className="sticky top-4 overflow-hidden rounded-xl border border-[#E6E6E0] bg-[#F1F1ED]">
            {/* Barra da prévia */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E6E0] bg-white px-4 py-2.5">
              <div className="inline-flex rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewTab("a4")}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    previewTab === "a4"
                      ? "bg-white text-[#141413] shadow-2xs"
                      : "text-[#575751] hover:text-[#141413]"
                  }`}
                >
                  Prévia A4 ao vivo
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab("diagnostics")}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    previewTab === "diagnostics"
                      ? "bg-white text-[#141413] shadow-2xs"
                      : "text-[#575751] hover:text-[#141413]"
                  }`}
                >
                  Conferência ({totalPendingCount})
                </button>
              </div>

              <span className="text-[11px] text-[#87877F]">
                Padrão jurídico A4 · Texto preto · Serif clássica
              </span>
            </div>

            {previewTab === "diagnostics" ? (
              <div className="space-y-4 bg-white p-5 text-xs">
                {liveDiagnostics && totalPendingCount === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-[#059669]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="font-medium">
                      Tudo conferido: nenhuma pendência cadastral, divergência comercial ou campo em aberto na minuta.
                    </span>
                  </div>
                ) : liveDiagnostics ? (
                  <>
                    {liveDiagnostics.commercialDivergences.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[#DC2626]">
                          Divergências comerciais
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#141413]">
                          {liveDiagnostics.commercialDivergences.map((d, idx) => (
                            <li key={idx}>{d.message}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {liveDiagnostics.missingCompanyFields.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[#D97706]">
                          Pendências da Contratada (ValeMind)
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#141413]">
                          {liveDiagnostics.missingCompanyFields.map((m, idx) => (
                            <li key={idx}>{m.message}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {liveDiagnostics.missingClientFields.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[#D97706]">
                          Pendências do Cliente (Contratante)
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#141413]">
                          {liveDiagnostics.missingClientFields.map((m, idx) => (
                            <li key={idx}>{m.message}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {liveDiagnostics.unresolvedPlaceholders.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[#575751]">
                          Campos entre colchetes na minuta (
                          {liveDiagnostics.unresolvedPlaceholders.length})
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {liveDiagnostics.unresolvedPlaceholders.map((p, idx) => (
                            <span
                              key={idx}
                              className="rounded bg-[#F3F3EF] px-2 py-0.5 font-mono text-[11px] text-[#141413]"
                            >
                              {p.token}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : (
              <div className="max-h-[calc(100vh-11rem)] overflow-y-auto p-4 sm:p-5">
                <LegalContractDocument
                  contractNumber="PRÉVIA"
                  title={title || "Contrato de Prestação de Serviços"}
                  documentKind={documentKind}
                  versionNumber={1}
                  versionLabel="Rascunho em elaboração"
                  status="rascunho"
                  issuedAt={new Date().toISOString()}
                  content={content}
                  fallbackCompany={company}
                  fallbackClient={selectedClient}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}

export default function NovoContratoPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-[#E6E6E0] bg-white p-12 text-center text-sm text-[#87877F]">
          Carregando gerador de contratos...
        </div>
      }
    >
      <NovoContratoContent />
    </Suspense>
  );
}
