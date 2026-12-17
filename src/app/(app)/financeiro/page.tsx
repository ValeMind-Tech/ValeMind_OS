"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_TYPES,
  EXPENSE_TYPE_MAP,
  FINANCIAL_ENTRY_TYPES,
  FINANCIAL_STATUSES,
  FINANCIAL_STATUS_MAP,
  PAYMENT_METHODS,
} from "@/lib/constants";
import type {
  ExpenseType,
  FinancialEntryType,
  FinancialStatus,
  SimulatorDefaults,
} from "@/db/schema";
import { formatCurrency, formatDate } from "@/lib/format";
import { fetchJsonCached, getCachedJson, invalidateApiCache } from "@/lib/client-cache";
import { SectionTabs, FINANCE_TABS } from "@/components/SectionTabs";
import { Modal } from "@/components/Modal";
import {
  FinancialSimulator2027,
  type SimulatorOpenLead,
} from "@/components/FinancialSimulator2027";
import type { SimpleClient } from "@/components/ProjectFormModal";
import type { SimpleProject } from "@/components/TaskFormModal";

interface FinancialEntryItem {
  id: string;
  clientId: string;
  clientCompany: string;
  projectId: string | null;
  projectName: string | null;
  description: string;
  entryType: FinancialEntryType;
  referenceMonth: string | null;
  amount: string;
  dueDate: string;
  paidAt: string | null;
  status: FinancialStatus;
  paymentMethod: string | null;
  notes: string | null;
}

interface ContractItem {
  id: string;
  projectId: string;
  projectName: string;
  projectStatus: string;
  clientId: string;
  clientCompany: string;
  totalSoldValue: string | null;
  setupValue: string | null;
  monthlyFee: string | null;
  billingStartDate: string | null;
  dueDay: number;
  secondDueDay?: number | null;
  paymentMethod: string | null;
  installmentsCount: number;
  active: boolean;
  notes: string | null;
}

interface ExpenseItem {
  id: string;
  description: string;
  expenseType: ExpenseType;
  category: string | null;
  projectId: string | null;
  projectName: string | null;
  amount: string;
  dueDate: string;
  paidAt: string | null;
  status: FinancialStatus;
  recurring: boolean;
  notes: string | null;
}

interface CashflowPoint {
  month: string;
  label: string;
  realizedIn: number;
  projectedIn: number;
  realizedOut: number;
  projectedOut: number;
  netRealized: number;
  netProjected: number;
}

interface FinanceSummary {
  receivedThisMonth: number;
  totalReceivedAllTime: number;
  forecastThisMonth: number;
  futureForecast: number;
  pendingAmount: number;
  overdueAmount: number;
  mrr: number;
  setupContractedTotal: number;
  oneTimeReceived: number;
  recurringReceived: number;
  oneTimeTotal: number;
  recurringTotal: number;
  contractedTotal: number;
  potentialPipelineTotal: number;
  potentialPipelineSetup: number;
  potentialPipelineMonthly: number;
  expensesPaidThisMonth: number;
  expensesPaidAllTime: number;
  expensesPending: number;
  effectiveMonthlyFixedCost: number;
  projectCostsTotal: number;
  reserveBalance: number;
  reserveTargetAmount: number;
  reserveTargetMonths: number;
  reserveMonthsCovered: number;
  monthlyCashflow: CashflowPoint[];
  byProject: {
    projectId: string;
    projectName: string;
    clientCompany: string;
    setupContracted: number;
    received: number;
    receivable: number;
    monthlyFee: number;
    projectCosts: number;
    marginValue: number;
    marginPct: number;
  }[];
}

export default function FinanceiroPage() {
  const [tab, setTab] = useState<
    "entries" | "expenses" | "cashflow" | "contracts" | "projects" | "simulator"
  >("entries");
  const [entries, setEntries] = useState<FinancialEntryItem[]>([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [openLeads, setOpenLeads] = useState<SimulatorOpenLead[]>([]);
  const [simulatorDefaults, setSimulatorDefaults] =
    useState<SimulatorDefaults | null>(null);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [clients, setClients] = useState<SimpleClient[]>([]);
  const [projects, setProjects] = useState<SimpleProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Expense modal
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [xDesc, setXDesc] = useState("");
  const [xType, setXType] = useState<ExpenseType>("fixo");
  const [xCategory, setXCategory] = useState("Infraestrutura / Cloud");
  const [xProjectId, setXProjectId] = useState("");
  const [xAmount, setXAmount] = useState("");
  const [xDueDate, setXDueDate] = useState("");
  const [xStatus, setXStatus] = useState<FinancialStatus>("pendente");
  const [xRecurring, setXRecurring] = useState(false);
  const [xNotes, setXNotes] = useState("");
  const [savingExpense, setSavingExpense] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState<"current" | "next" | "all">(
    "current"
  );

  // Entry modal
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FinancialEntryItem | null>(null);
  const [eClientId, setEClientId] = useState("");
  const [eCreateNewClient, setECreateNewClient] = useState(false);
  const [eNewClientCompany, setENewClientCompany] = useState("");
  const [eProjectId, setEProjectId] = useState("");
  const [eDescription, setEDescription] = useState("");
  const [eType, setEType] = useState<FinancialEntryType>("pontual");
  const [eAmount, setEAmount] = useState("");
  const [eDueDate, setEDueDate] = useState("");
  const [ePaidAt, setEPaidAt] = useState("");
  const [eStatus, setEStatus] = useState<FinancialStatus>("pendente");
  const [eMethod, setEMethod] = useState("PIX");
  const [eNotes, setENotes] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);

  // Contract modal
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [cProjectId, setCProjectId] = useState("");
  const [cCreateNewProject, setCCreateNewProject] = useState(false);
  const [cNewProjectName, setCNewProjectName] = useState("");
  const [cNewProjectClientId, setCNewProjectClientId] = useState("");
  const [cNewProjectClientCompany, setCNewProjectClientCompany] = useState("");
  const [cTotalSold, setCTotalSold] = useState("");
  const [cSetup, setCSetup] = useState("");
  const [cMonthly, setCMonthly] = useState("");
  const [cStartDate, setCStartDate] = useState("");
  const [cDueDay, setCDueDay] = useState("10");
  const [cSecondDueDay, setCSecondDueDay] = useState("");
  const [cMethod, setCMethod] = useState("PIX");
  const [cInstallments, setCInstallments] = useState("1");
  const [cActive, setCActive] = useState(true);
  const [cGenerateInstallments, setCGenerateInstallments] = useState(false);
  const [cNotes, setCNotes] = useState("");
  const [savingContract, setSavingContract] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (statusFilter !== "all") qs.set("status", statusFilter);
    if (typeFilter !== "all") qs.set("entryType", typeFilter);
    const url = `/api/financial?${qs.toString()}`;

    const cached = getCachedJson<{
      entries?: FinancialEntryItem[];
      contracts?: ContractItem[];
      expenses?: ExpenseItem[];
      openLeads?: SimulatorOpenLead[];
      simulatorDefaults?: SimulatorDefaults | null;
      summary?: FinanceSummary | null;
    }>(url);
    if (cached) {
      setEntries(cached.entries ?? []);
      setContracts(cached.contracts ?? []);
      setExpenses(cached.expenses ?? []);
      setOpenLeads(cached.openLeads ?? []);
      setSimulatorDefaults(cached.simulatorDefaults ?? null);
      setSummary(cached.summary ?? null);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [finData, clientsData, projData] = await Promise.all([
        fetchJsonCached<{
          entries?: FinancialEntryItem[];
          contracts?: ContractItem[];
          expenses?: ExpenseItem[];
          openLeads?: SimulatorOpenLead[];
          simulatorDefaults?: SimulatorDefaults | null;
          summary?: FinanceSummary | null;
        }>(url, { force: Boolean(cached) }),
        fetchJsonCached<{ clients: SimpleClient[] }>("/api/clients", {
          maxAgeMs: 45_000,
        }).catch(() => null),
        fetchJsonCached<{ projects: SimpleProject[] }>("/api/projects", {
          maxAgeMs: 45_000,
        }).catch(() => null),
      ]);

      setEntries(finData.entries ?? []);
      setContracts(finData.contracts ?? []);
      setExpenses(finData.expenses ?? []);
      setOpenLeads(finData.openLeads ?? []);
      setSimulatorDefaults(finData.simulatorDefaults ?? null);
      setSummary(finData.summary ?? null);

      if (clientsData) setClients(clientsData.clients ?? []);
      if (projData) setProjects(projData.projects ?? []);
    } catch (err) {
      if (!cached) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar financeiro."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, typeFilter]);

  useEffect(() => {
    if (!search.trim()) {
      void loadData();
      return;
    }
    const timer = setTimeout(loadData, 150);
    return () => clearTimeout(timer);
  }, [loadData, search]);

  function openNewEntry() {
    setFormError(null);
    setEditingEntry(null);
    setEClientId(clients[0]?.id ?? "");
    setECreateNewClient(clients.length === 0);
    setENewClientCompany("");
    setEProjectId("");
    setEDescription("");
    setEType("pontual");
    setEAmount("");
    setEDueDate(new Date().toISOString().slice(0, 10));
    setEPaidAt("");
    setEStatus("pendente");
    setEMethod("PIX");
    setENotes("");
    setEntryModalOpen(true);
  }

  function openEditEntry(entry: FinancialEntryItem) {
    setFormError(null);
    setEditingEntry(entry);
    setEClientId(entry.clientId);
    setECreateNewClient(false);
    setENewClientCompany("");
    setEProjectId(entry.projectId ?? "");
    setEDescription(entry.description);
    setEType(entry.entryType);
    setEAmount(entry.amount);
    setEDueDate(entry.dueDate?.slice(0, 10) ?? "");
    setEPaidAt(entry.paidAt?.slice(0, 10) ?? "");
    setEStatus(entry.status);
    setEMethod(entry.paymentMethod ?? "PIX");
    setENotes(entry.notes ?? "");
    setEntryModalOpen(true);
  }

  function openContractModal(existing?: ContractItem) {
    setFormError(null);
    if (existing) {
      setCProjectId(existing.projectId);
      setCCreateNewProject(false);
      setCNewProjectName("");
      setCNewProjectClientId("");
      setCNewProjectClientCompany("");
      setCTotalSold(existing.totalSoldValue ?? "");
      setCSetup(existing.setupValue ?? "");
      setCMonthly(existing.monthlyFee ?? "");
      setCStartDate(
        existing.billingStartDate?.slice(0, 10) ??
          new Date().toISOString().slice(0, 10)
      );
      setCDueDay(String(existing.dueDay ?? 10));
      setCSecondDueDay(
        existing.secondDueDay ? String(existing.secondDueDay) : ""
      );
      setCMethod(existing.paymentMethod ?? "PIX");
      setCInstallments(String(existing.installmentsCount ?? 1));
      setCActive(existing.active);
      setCGenerateInstallments(false);
      setCNotes(existing.notes ?? "");
    } else {
      setCProjectId(projects[0]?.id ?? "");
      setCCreateNewProject(projects.length === 0);
      setCNewProjectName("");
      setCNewProjectClientId(clients[0]?.id ?? "");
      setCNewProjectClientCompany("");
      setCTotalSold("");
      setCSetup("");
      setCMonthly("");
      setCStartDate(new Date().toISOString().slice(0, 10));
      setCDueDay("5");
      setCSecondDueDay("");
      setCMethod("PIX");
      setCInstallments("1");
      setCActive(true);
      setCGenerateInstallments(true);
      setCNotes("");
    }
    setContractModalOpen(true);
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSavingEntry(true);
    try {
      const url = editingEntry
        ? `/api/financial/${editingEntry.id}`
        : "/api/financial";
      const method = editingEntry ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: !editingEntry && eCreateNewClient ? null : eClientId,
          ...(!editingEntry && eCreateNewClient
            ? { newClient: { company: eNewClientCompany } }
            : {}),
          projectId: eProjectId || null,
          description: eDescription,
          entryType: eType,
          amount: eAmount,
          dueDate: eDueDate,
          paidAt: ePaidAt || null,
          status: eStatus,
          paymentMethod: eMethod || null,
          notes: eNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error ?? "Erro ao salvar lançamento");
        return;
      }
      setEntryModalOpen(false);
      invalidateApiCache("/api/financial");
      invalidateApiCache("/api/dashboard");
      invalidateApiCache("/api/strategic");
      loadData();
    } finally {
      setSavingEntry(false);
    }
  }

  async function handleSaveContract(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSavingContract(true);
    try {
      const res = await fetch("/api/financial/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: cCreateNewProject ? null : cProjectId,
          ...(cCreateNewProject
            ? {
                newProject: {
                  name: cNewProjectName,
                  clientId:
                    clients.length > 0 && cNewProjectClientId
                      ? cNewProjectClientId
                      : null,
                  clientCompany:
                    !cNewProjectClientId ? cNewProjectClientCompany : null,
                },
              }
            : {}),
          totalSoldValue: cTotalSold || null,
          setupValue: cSetup || null,
          monthlyFee: cMonthly || null,
          billingStartDate: cStartDate || null,
          dueDay: Number(cDueDay) || 10,
          secondDueDay: cSecondDueDay ? Number(cSecondDueDay) : null,
          paymentMethod: cMethod || null,
          installmentsCount: Number(cInstallments) || 1,
          active: cActive,
          generateInstallments: cGenerateInstallments,
          notes: cNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error ?? "Erro ao salvar contrato");
        return;
      }
      setContractModalOpen(false);
      invalidateApiCache("/api/financial");
      invalidateApiCache("/api/dashboard");
      invalidateApiCache("/api/strategic");
      loadData();
    } finally {
      setSavingContract(false);
    }
  }

  async function handleQuickStatus(id: string, status: FinancialStatus) {
    setEntries((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
    const res = await fetch(`/api/financial/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    invalidateApiCache("/api/financial");
    invalidateApiCache("/api/dashboard");
    invalidateApiCache("/api/strategic");
    if (res.ok) {
      loadData();
    } else {
      loadData();
    }
  }

  async function handleDeleteEntry(entry: FinancialEntryItem) {
    if (!confirm(`Excluir o lançamento "${entry.description}"?`)) return;
    const res = await fetch(`/api/financial/${entry.id}`, { method: "DELETE" });
    if (res.ok) {
      invalidateApiCache("/api/financial");
      invalidateApiCache("/api/strategic");
      loadData();
    }
  }

  function openNewExpense() {
    setFormError(null);
    setEditingExpense(null);
    setXDesc("");
    setXType("fixo");
    setXCategory("Infraestrutura / Cloud");
    setXProjectId("");
    setXAmount("");
    setXDueDate(new Date().toISOString().slice(0, 10));
    setXStatus("pendente");
    setXRecurring(true);
    setXNotes("");
    setExpenseModalOpen(true);
  }

  function openEditExpense(item: ExpenseItem) {
    setFormError(null);
    setEditingExpense(item);
    setXDesc(item.description);
    setXType(item.expenseType);
    setXCategory(item.category ?? "Outros");
    setXProjectId(item.projectId ?? "");
    setXAmount(item.amount);
    setXDueDate(item.dueDate.slice(0, 10));
    setXStatus(item.status);
    setXRecurring(item.recurring);
    setXNotes(item.notes ?? "");
    setExpenseModalOpen(true);
  }

  async function handleExpenseSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSavingExpense(true);
    try {
      const url = editingExpense
        ? `/api/financial/expenses/${editingExpense.id}`
        : "/api/financial/expenses";
      const method = editingExpense ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: xDesc,
          expenseType: xType,
          category: xCategory,
          projectId: xProjectId || null,
          amount: xAmount,
          dueDate: xDueDate,
          status: xStatus,
          recurring: xRecurring,
          notes: xNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error ?? "Erro ao salvar despesa.");
        return;
      }
      setExpenseModalOpen(false);
      invalidateApiCache("/api/financial");
      invalidateApiCache("/api/strategic");
      loadData();
    } finally {
      setSavingExpense(false);
    }
  }

  async function handleExpenseQuickStatus(id: string, status: FinancialStatus) {
    const res = await fetch(`/api/financial/expenses/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      invalidateApiCache("/api/financial");
      invalidateApiCache("/api/strategic");
      loadData();
    }
  }

  async function handleDeleteExpense(item: ExpenseItem) {
    if (!confirm(`Excluir a despesa "${item.description}"?`)) return;
    const res = await fetch(`/api/financial/expenses/${item.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      invalidateApiCache("/api/financial");
      invalidateApiCache("/api/strategic");
      loadData();
    }
  }

  const nowDate = new Date();
  const currentYm = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}`;
  const nextMonthDate = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth() + 1,
    1
  );
  const nextYm = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, "0")}`;

  const visibleEntries = entries.filter((item) => {
    if (periodFilter === "all") return true;
    const ym = item.dueDate.slice(0, 7);
    if (item.status === "atrasado") return true;
    if (periodFilter === "current") return ym === currentYm;
    return ym === currentYm || ym === nextYm;
  });

  return (
    <div className="space-y-5">
      <SectionTabs items={FINANCE_TABS} />

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#141413]">
            Financeiro
          </h1>
          <p className="mt-0.5 text-sm text-[#575751]">
            Contratos dos projetos, recebimentos, mensalidades e MRR.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewExpense}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 shadow-xs hover:bg-rose-100"
          >
            <Plus className="h-4 w-4" />
            Nova Despesa / Reserva
          </button>
          <button
            type="button"
            onClick={() => openContractModal()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
            Configurar Contrato
          </button>
          <button
            type="button"
            onClick={openNewEntry}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Novo Recebimento
          </button>
        </div>
      </div>

      {/* KPIs Reais */}
      {summary ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Recebido no mês</p>
            <p className="mt-1.5 text-lg font-bold text-emerald-700">
              {formatCurrency(summary.receivedThisMonth)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Total geral: {formatCurrency(summary.totalReceivedAllTime)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Previsto no mês</p>
            <p className="mt-1.5 text-lg font-bold text-slate-900">
              {formatCurrency(summary.forecastThisMonth)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Futuro: {formatCurrency(summary.futureForecast)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Pendentes</p>
            <p className="mt-1.5 text-lg font-bold text-amber-700">
              {formatCurrency(summary.pendingAmount)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Previstos + pendentes
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Atrasados</p>
            <p className="mt-1.5 text-lg font-bold text-rose-700">
              {formatCurrency(summary.overdueAmount)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Vencidos não pagos
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">MRR Ativo</p>
            <p className="mt-1.5 text-lg font-bold text-indigo-700">
              {formatCurrency(summary.mrr)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Recorrência mensal
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">
              Implantação (Setup)
            </p>
            <p className="mt-1.5 text-lg font-bold text-slate-900">
              {formatCurrency(summary.setupContractedTotal)}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-700">
              Recebido: {formatCurrency(summary.oneTimeReceived)}
            </p>
          </div>
        </div>
      ) : null}

      {/* Segunda faixa: Contratado × Potencial × Despesas × Reserva Empresarial */}
      {summary ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">
              Realizado × Contratado (12m)
            </p>
            <p className="mt-1 text-sm font-semibold text-emerald-700">
              Realizado: {formatCurrency(summary.totalReceivedAllTime)}
            </p>
            <p className="text-xs text-slate-600">
              Contratado (setup + 12m MRR):{" "}
              <strong>{formatCurrency(summary.contractedTotal)}</strong>
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
            <p className="text-xs font-medium text-amber-800">
              Potencial Comercial (Pipeline)
            </p>
            <p className="mt-1 text-lg font-bold text-amber-900">
              {formatCurrency(summary.potentialPipelineTotal)}
            </p>
            <p className="text-[11px] text-amber-800/80">
              Setup est.: {formatCurrency(summary.potentialPipelineSetup)} · MRR:
              +{formatCurrency(summary.potentialPipelineMonthly)}/mês
            </p>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-xs">
            <p className="text-xs font-medium text-rose-800">
              Despesas & Custos Fixos
            </p>
            <p className="mt-1 text-lg font-bold text-rose-800">
              {formatCurrency(summary.expensesPaidThisMonth)}
              <span className="text-xs font-normal text-rose-600"> /mês pago</span>
            </p>
            <p className="text-[11px] text-rose-700">
              Fixo base: {formatCurrency(summary.effectiveMonthlyFixedCost)}/mês ·
              Pendentes: {formatCurrency(summary.expensesPending)}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-emerald-800">
                Reserva Financeira
              </p>
              <span className="text-[11px] font-semibold text-emerald-700">
                {summary.reserveMonthsCovered}/{summary.reserveTargetMonths}m
              </span>
            </div>
            <p className="mt-1 text-lg font-bold text-emerald-900">
              {formatCurrency(summary.reserveBalance)}
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
              <div
                className="h-full rounded-full bg-emerald-600"
                style={{
                  width: `${Math.min(
                    100,
                    summary.reserveTargetAmount > 0
                      ? Math.round(
                          (summary.reserveBalance / summary.reserveTargetAmount) *
                            100
                        )
                      : 0
                  )}%`,
                }}
              />
            </div>
            <p className="mt-1 text-[11px] text-emerald-800/80">
              Meta ({summary.reserveTargetMonths} meses fixos):{" "}
              {formatCurrency(summary.reserveTargetAmount)}
            </p>
          </div>
        </div>
      ) : null}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            id: "entries" as const,
            label: `Recebimentos (${visibleEntries.length})`,
          },
          { id: "expenses" as const, label: `Despesas & Custos (${expenses.length})` },
          { id: "cashflow" as const, label: "Fluxo de Caixa" },
          { id: "contracts" as const, label: `Contratos (${contracts.length})` },
          {
            id: "projects" as const,
            label: `Margem por Projeto (${summary?.byProject.length ?? 0})`,
          },
          { id: "simulator" as const, label: "Simulador 2027" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              tab === t.id
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Sincronizando lançamentos e recorrências no Neon...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error}
        </div>
      ) : tab === "entries" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xs">
              {[
                { value: "current" as const, label: "Mês atual" },
                { value: "next" as const, label: "Atual + Próximo mês" },
                { value: "all" as const, label: `Todos (${entries.length})` },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPeriodFilter(opt.value)}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                    periodFilter === opt.value
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500">
              {periodFilter === "current"
                ? "Exibindo apenas os vencimentos deste mês (e eventuais atrasados)."
                : periodFilter === "next"
                  ? "Exibindo este mês e o próximo mês."
                  : "Exibindo todo o histórico e previsões cadastradas."}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar descrição, cliente ou projeto..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">Todos os status</option>
                {FINANCIAL_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">Pontual + Recorrente</option>
                {FINANCIAL_ENTRY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {visibleEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <Wallet className="mx-auto h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                Nenhum recebimento cadastrado
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Configure o contrato de um projeto (gerando mensalidades automaticamente) ou registre um recebimento pontual.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={openNewEntry}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
                >
                  <Plus className="h-4 w-4" />
                  Novo Recebimento
                </button>
                <button
                  type="button"
                  onClick={() => openContractModal()}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
                  Configurar Contrato
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Descrição / Cliente</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Vencimento / Pago em</th>
                      <th className="px-4 py-3">Valor</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleEntries.map((entry) => {
                      const st = FINANCIAL_STATUS_MAP[entry.status];
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3.5 align-top">
                            <p className="font-semibold text-slate-900">
                              {entry.description}
                            </p>
                            <div className="mt-0.5 flex flex-wrap gap-2 text-xs text-slate-500">
                              <Link
                                href={`/clientes/${entry.clientId}`}
                                className="hover:text-indigo-600 hover:underline"
                              >
                                {entry.clientCompany}
                              </Link>
                              {entry.projectId && entry.projectName ? (
                                <Link
                                  href={`/projetos/${entry.projectId}`}
                                  className="text-indigo-600 hover:underline"
                                >
                                  · {entry.projectName}
                                </Link>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                entry.entryType === "recorrente"
                                  ? "bg-indigo-50 text-indigo-700"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {entry.entryType === "recorrente" ? (
                                <RefreshCw className="h-3 w-3" />
                              ) : (
                                <CreditCard className="h-3 w-3" />
                              )}
                              {entry.entryType === "recorrente"
                                ? "Recorrente"
                                : "Pontual"}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 align-top text-xs">
                            <div
                              className={
                                entry.status === "atrasado"
                                  ? "inline-flex items-center gap-1 font-semibold text-rose-700"
                                  : "text-slate-700"
                              }
                            >
                              {entry.status === "atrasado" ? (
                                <AlertTriangle className="h-3.5 w-3.5" />
                              ) : null}
                              {formatDate(entry.dueDate)}
                            </div>
                            {entry.paidAt ? (
                              <div className="mt-0.5 text-emerald-700">
                                Pago: {formatDate(entry.paidAt)}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3.5 align-top font-semibold text-slate-900">
                            {formatCurrency(entry.amount)}
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <select
                              value={entry.status}
                              onChange={(e) =>
                                handleQuickStatus(
                                  entry.id,
                                  e.target.value as FinancialStatus
                                )
                              }
                              className={`rounded-full border px-2.5 py-1 text-xs font-medium focus:outline-none ${st.badgeClass}`}
                            >
                              {FINANCIAL_STATUSES.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  className="bg-white text-slate-900"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3.5 align-top text-right">
                            <div className="inline-flex items-center gap-1">
                              {entry.status !== "pago" &&
                              entry.status !== "cancelado" ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuickStatus(entry.id, "pago")
                                  }
                                  title="Marcar como pago"
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Pagar
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => openEditEntry(entry)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEntry(entry)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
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
      ) : tab === "contracts" ? (
        contracts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              Nenhum contrato configurado
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Configure o contrato de um projeto para definir parcelas, vencimento e mensalidade recorrente automática.
            </p>
            <button
              type="button"
              onClick={() => openContractModal()}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Configurar primeiro contrato
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {contracts.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      href={`/projetos/${c.projectId}`}
                      className="text-base font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {c.projectName}
                    </Link>
                    <p className="text-xs text-slate-500">{c.clientCompany}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        c.active
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {c.active ? "Recorrência ativa" : "Pausado"}
                    </span>
                    <button
                      type="button"
                      onClick={() => openContractModal(c)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="text-slate-500">Vendido</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {formatCurrency(c.totalSoldValue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Implantação</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {formatCurrency(c.setupValue ?? c.totalSoldValue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Mensalidade</p>
                    <p className="mt-0.5 font-semibold text-emerald-700">
                      {formatCurrency(c.monthlyFee)}/mês
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>
                    Vencimento dia {c.dueDay}
                    {c.secondDueDay ? ` e dia ${c.secondDueDay} (50/50)` : ""}
                  </span>
                  {c.paymentMethod ? <span>· {c.paymentMethod}</span> : null}
                  <span>· {c.installmentsCount} parcela(s)</span>
                  {c.billingStartDate ? (
                    <span>· Início: {formatDate(c.billingStartDate)}</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )
      ) : tab === "expenses" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-600">
              Cadastre custos fixos (cloud, ferramentas, assinaturas), custos por
              projeto, impostos e aportes na reserva financeira.
            </p>
            <button
              type="button"
              onClick={openNewExpense}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Registrar Despesa / Aporte
            </button>
          </div>

          {expenses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
              Nenhuma despesa, custo fixo ou aporte na reserva cadastrado ainda.
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Descrição / Categoria</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Vencimento</th>
                      <th className="px-4 py-3">Valor</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expenses.map((ex) => {
                      const typeMeta = EXPENSE_TYPE_MAP[ex.expenseType];
                      const stMeta = FINANCIAL_STATUS_MAP[ex.status];
                      return (
                        <tr key={ex.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {ex.description}
                            </p>
                            <p className="text-xs text-slate-500">
                              {ex.category || "Geral"}
                              {ex.projectName ? ` · Projeto: ${ex.projectName}` : ""}
                              {ex.recurring ? " · Recorrente mensal" : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${typeMeta.badgeClass}`}
                            >
                              {typeMeta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {formatDate(ex.dueDate)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {formatCurrency(ex.amount)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${stMeta.badgeClass}`}
                            >
                              {stMeta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {ex.status !== "pago" ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleExpenseQuickStatus(ex.id, "pago")
                                  }
                                  className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  Marcar pago
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => openEditExpense(ex)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(ex)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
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
      ) : tab === "cashflow" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Fluxo de Caixa Mensal (Realizado × Projetado)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Receitas pagas são exibidas separadamente de recebimentos previstos
              e contratos futuros. Nenhum valor contratado é marcado como pago
              automaticamente.
            </p>
            <div className="mt-5 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Mês</th>
                    <th className="px-3 py-2.5 text-right">Entradas Realizadas</th>
                    <th className="px-3 py-2.5 text-right">Entradas Previstas</th>
                    <th className="px-3 py-2.5 text-right">Saídas Realizadas</th>
                    <th className="px-3 py-2.5 text-right">Saídas Previstas</th>
                    <th className="px-3 py-2.5 text-right">Saldo Projetado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(summary?.monthlyCashflow ?? []).map((cf) => (
                    <tr key={cf.month} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {cf.label}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                        {formatCurrency(cf.realizedIn)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-indigo-700">
                        {formatCurrency(cf.projectedIn)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-rose-700">
                        {formatCurrency(cf.realizedOut)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-amber-700">
                        {formatCurrency(cf.projectedOut)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-semibold ${
                          cf.netProjected >= 0
                            ? "text-emerald-700"
                            : "text-rose-700"
                        }`}
                      >
                        {formatCurrency(cf.netProjected)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === "simulator" ? (
        <FinancialSimulator2027
          currentActiveMrr={summary?.mrr ?? 0}
          openLeads={openLeads}
          initialDefaults={
            simulatorDefaults ?? {
              extraNewClients: 5,
              avgSetupTicket: 3000,
              avgMonthlyFee: 350,
              monthlyFixedCosts: 500,
              taxRatePct: 6,
              reserveTargetMonths: 6,
              newClientStartMonth: "2027-03",
              selectedLeadAssumptions: {},
            }
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Projeto / Cliente</th>
                  <th className="px-4 py-3">Implantação</th>
                  <th className="px-4 py-3">Recebido (Pago)</th>
                  <th className="px-4 py-3">A receber</th>
                  <th className="px-4 py-3">MRR</th>
                  <th className="px-4 py-3">Custos Projeto</th>
                  <th className="px-4 py-3">Margem Est.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(summary?.byProject ?? []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-sm text-slate-500"
                    >
                      Nenhum projeto com movimentação financeira ainda.
                    </td>
                  </tr>
                ) : (
                  summary!.byProject.map((bp) => (
                    <tr key={bp.projectId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/projetos/${bp.projectId}`}
                          className="font-semibold text-slate-900 hover:text-indigo-600"
                        >
                          {bp.projectName}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {bp.clientCompany}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-900">
                        {formatCurrency(bp.setupContracted)}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-emerald-700">
                        {formatCurrency(bp.received)}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-amber-700">
                        {formatCurrency(bp.receivable)}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-indigo-700">
                        {formatCurrency(bp.monthlyFee)}/mês
                      </td>
                      <td className="px-4 py-3.5 text-rose-700">
                        {formatCurrency(bp.projectCosts)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-semibold text-emerald-700">
                          {formatCurrency(bp.marginValue)}
                        </span>
                        <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          {bp.marginPct}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Recebimento */}
      <Modal
        open={entryModalOpen}
        onClose={() => setEntryModalOpen(false)}
        title={editingEntry ? "Editar Recebimento" : "Novo Recebimento"}
        description="Registre cobranças pontuais ou recorrentes vinculadas ao cliente e projeto."
        size="lg"
      >
        <form onSubmit={handleSaveEntry} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-700">
                  Cliente *
                </label>
                {!editingEntry && clients.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setECreateNewClient((prev) => !prev)}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-500"
                  >
                    {eCreateNewClient ? "Selecionar existente" : "+ Novo cliente"}
                  </button>
                ) : null}
              </div>
              {!editingEntry && eCreateNewClient ? (
                <input
                  required
                  value={eNewClientCompany}
                  onChange={(e) => setENewClientCompany(e.target.value)}
                  placeholder="Nome da empresa / cliente"
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50/30 px-3 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              ) : (
                <select
                  required
                  value={eClientId}
                  onChange={(e) => setEClientId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Selecionar cliente</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Projeto (opcional)
              </label>
              <select
                value={eProjectId}
                onChange={(e) => {
                  const val = e.target.value;
                  setEProjectId(val);
                  const found = projects.find((p) => p.id === val);
                  if (found) setEClientId(found.clientId);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Sem projeto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Descrição *
              </label>
              <input
                required
                value={eDescription}
                onChange={(e) => setEDescription(e.target.value)}
                placeholder="Ex.: Entrada 50% E-commerce / Mensalidade Dezembro"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Valor (R$) *
              </label>
              <input
                required
                inputMode="decimal"
                value={eAmount}
                onChange={(e) => setEAmount(e.target.value)}
                placeholder="2500.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tipo de receita
              </label>
              <select
                value={eType}
                onChange={(e) => setEType(e.target.value as FinancialEntryType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {FINANCIAL_ENTRY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Vencimento *
              </label>
              <input
                required
                type="date"
                value={eDueDate}
                onChange={(e) => setEDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Data do pagamento
              </label>
              <input
                type="date"
                value={ePaidAt}
                onChange={(e) => setEPaidAt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status
              </label>
              <select
                value={eStatus}
                onChange={(e) => setEStatus(e.target.value as FinancialStatus)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {FINANCIAL_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Forma de pagamento
              </label>
              <select
                value={eMethod}
                onChange={(e) => setEMethod(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Observações
            </label>
            <textarea
              rows={2}
              value={eNotes}
              onChange={(e) => setENotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="sticky bottom-0 -mx-6 -mb-5 flex justify-end gap-2 border-t border-slate-100 bg-white px-6 py-3.5">
            <button
              type="button"
              onClick={() => setEntryModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEntry}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {savingEntry ? "Salvando..." : "Salvar Recebimento"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Contrato do Projeto */}
      <Modal
        open={contractModalOpen}
        onClose={() => setContractModalOpen(false)}
        title="Contrato Financeiro do Projeto"
        description="Mensalidades recorrentes ativas geram automaticamente os lançamentos dos meses seguintes."
        size="lg"
      >
        <form onSubmit={handleSaveContract} className="space-y-4">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700">
                Projeto *
              </label>
              {projects.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setCCreateNewProject((prev) => !prev)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-500"
                >
                  {cCreateNewProject
                    ? "Selecionar projeto existente"
                    : "+ Criar novo projeto"}
                </button>
              ) : null}
            </div>

            {cCreateNewProject ? (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-700">
                    Nome do projeto *
                  </label>
                  <input
                    required
                    value={cNewProjectName}
                    onChange={(e) => setCNewProjectName(e.target.value)}
                    placeholder="Ex.: E-commerce Real Mercado"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-700">
                    Cliente *
                  </label>
                  {clients.length > 0 ? (
                    <select
                      value={cNewProjectClientId}
                      onChange={(e) => setCNewProjectClientId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm"
                    >
                      <option value="">Cadastrar novo cliente abaixo</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.company}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      value={cNewProjectClientCompany}
                      onChange={(e) =>
                        setCNewProjectClientCompany(e.target.value)
                      }
                      placeholder="Empresa / Cliente"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm"
                    />
                  )}
                </div>
                {clients.length > 0 && !cNewProjectClientId ? (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-700">
                      Nome da nova empresa / cliente *
                    </label>
                    <input
                      required
                      value={cNewProjectClientCompany}
                      onChange={(e) =>
                        setCNewProjectClientCompany(e.target.value)
                      }
                      placeholder="Empresa / Cliente"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm"
                    />
                  </div>
                ) : null}
              </div>
            ) : (
              <select
                required
                value={cProjectId}
                onChange={(e) => setCProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Selecionar projeto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.clientCompany ? ` — ${p.clientCompany}` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Valor total vendido (R$)
              </label>
              <input
                inputMode="decimal"
                value={cTotalSold}
                onChange={(e) => setCTotalSold(e.target.value)}
                placeholder="15000.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Valor de implantação (R$)
              </label>
              <input
                inputMode="decimal"
                value={cSetup}
                onChange={(e) => setCSetup(e.target.value)}
                placeholder="5000.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Mensalidade (R$)
              </label>
              <input
                inputMode="decimal"
                value={cMonthly}
                onChange={(e) => setCMonthly(e.target.value)}
                placeholder="1500.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Início da cobrança
              </label>
              <input
                type="date"
                value={cStartDate}
                onChange={(e) => setCStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Dia de vencimento (1 a 31)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={cDueDay}
                onChange={(e) => setCDueDay(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                2º dia de vencimento (opcional — divide 50/50)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={cSecondDueDay}
                onChange={(e) => setCSecondDueDay(e.target.value)}
                placeholder="Ex.: 20 (dia 05 e dia 20)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Forma de pagamento
              </label>
              <select
                value={cMethod}
                onChange={(e) => setCMethod(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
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
                Número de parcelas (implantação)
              </label>
              <input
                type="number"
                min={1}
                max={48}
                value={cInstallments}
                onChange={(e) => setCInstallments(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={cActive}
                onChange={(e) => setCActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Recorrência ativa (gerar mensalidades automaticamente)
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={cGenerateInstallments}
                onChange={(e) => setCGenerateInstallments(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Gerar agora os lançamentos pontuais de implantação / parcelas
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Observações do contrato
            </label>
            <textarea
              rows={2}
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="sticky bottom-0 -mx-6 -mb-5 flex justify-end gap-2 border-t border-slate-100 bg-white px-6 py-3.5">
            <button
              type="button"
              onClick={() => setContractModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingContract}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {savingContract ? "Salvando..." : "Salvar Contrato"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Despesa / Custo Fixo / Aporte na Reserva */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title={
          editingExpense
            ? "Editar Despesa / Saída"
            : "Nova Despesa, Custo ou Reserva"
        }
        description="Registre custos fixos, custos por projeto, impostos ou aportes na reserva empresarial."
        size="lg"
      >
        <form onSubmit={handleExpenseSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Descrição *
              </label>
              <input
                required
                value={xDesc}
                onChange={(e) => setXDesc(e.target.value)}
                placeholder="Ex.: Vercel Pro / Neon Postgres / Aporte Reserva Dezembro"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tipo de lançamento
              </label>
              <select
                value={xType}
                onChange={(e) => setXType(e.target.value as ExpenseType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {EXPENSE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Categoria
              </label>
              <select
                value={xCategory}
                onChange={(e) => setXCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Valor (R$) *
              </label>
              <input
                required
                type="text"
                inputMode="decimal"
                value={xAmount}
                onChange={(e) => setXAmount(e.target.value)}
                placeholder="500.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Data / Vencimento *
              </label>
              <input
                required
                type="date"
                value={xDueDate}
                onChange={(e) => setXDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status
              </label>
              <select
                value={xStatus}
                onChange={(e) => setXStatus(e.target.value as FinancialStatus)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {FINANCIAL_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Projeto vinculado (para margem por projeto)
              </label>
              <select
                value={xProjectId}
                onChange={(e) => setXProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Custo geral da empresa</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={xRecurring}
                  onChange={(e) => setXRecurring(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Custo recorrente mensal (usado na base de custos fixos)
              </label>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Observações
              </label>
              <textarea
                rows={2}
                value={xNotes}
                onChange={(e) => setXNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingExpense}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {savingExpense ? "Salvando..." : "Salvar Despesa"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
