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
    "entries" | "expenses" | "recurring" | "analytics"
  >("entries");
  const [analyticsView, setAnalyticsView] = useState<
    "cashflow" | "projects" | "simulator"
  >("cashflow");
  const [kpiDrawer, setKpiDrawer] = useState<
    null | "received" | "receivable" | "mrr" | "expenses"
  >(null);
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

  const monthNamesShort = [
    "Jan",
    "Fev",
    "Mar",
    "Abr",
    "Mai",
    "Jun",
    "Jul",
    "Ago",
    "Set",
    "Out",
    "Nov",
    "Dez",
  ];
  const formatYmLabel = (ym: string) => {
    const [y, m] = ym.split("-");
    const idx = Number(m) - 1;
    if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return ym;
    return `${monthNamesShort[idx]}/${y}`;
  };
  const currentMonthLabel = formatYmLabel(currentYm);

  // Detalhamento transparente dos 4 indicadores principais
  const paidThisMonthEntries = entries.filter(
    (e) =>
      e.status === "pago" &&
      (e.paidAt ?? e.dueDate).slice(0, 7) === currentYm
  );
  const openEntriesAll = entries.filter(
    (e) =>
      e.status === "pendente" ||
      e.status === "previsto" ||
      e.status === "atrasado"
  );
  const openThisMonthEntries = openEntriesAll.filter(
    (e) => e.dueDate.slice(0, 7) <= currentYm || e.status === "atrasado"
  );
  const openFutureEntries = openEntriesAll.filter(
    (e) => e.dueDate.slice(0, 7) > currentYm && e.status !== "atrasado"
  );
  const openThisMonthTotal = openThisMonthEntries.reduce(
    (acc, e) => acc + Number(e.amount || 0),
    0
  );
  const openFutureTotal = openFutureEntries.reduce(
    (acc, e) => acc + Number(e.amount || 0),
    0
  );
  const openGroupedByMonth = Object.entries(
    openEntriesAll.reduce<Record<string, FinancialEntryItem[]>>((acc, item) => {
      const ym = item.dueDate.slice(0, 7);
      if (!acc[ym]) acc[ym] = [];
      acc[ym].push(item);
      return acc;
    }, {})
  ).sort(([a], [b]) => a.localeCompare(b));

  const activeMrrContracts = contracts.filter(
    (c) => c.active && Number(c.monthlyFee ?? 0) > 0
  );

  const visibleEntries = entries.filter((item) => {
    if (periodFilter === "all") return true;
    const ym = item.dueDate.slice(0, 7);
    if (item.status === "atrasado") return true;
    if (periodFilter === "current") return ym === currentYm;
    return ym === currentYm || ym === nextYm;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#141413]">
            Financeiro
          </h1>
          <p className="mt-0.5 text-sm text-[#575751]">
            Caixa, recebimentos, despesas e cobranças recorrentes dos projetos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "expenses" ? (
            <button
              type="button"
              onClick={openNewEntry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E6E0] bg-white px-3 py-2 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F3F3EF]"
            >
              <Plus className="h-3.5 w-3.5 text-[#575751]" />
              Novo recebimento
            </button>
          ) : (
            <button
              type="button"
              onClick={openNewExpense}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E6E0] bg-white px-3 py-2 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F3F3EF]"
            >
              <Plus className="h-3.5 w-3.5 text-[#575751]" />
              Despesa / reserva
            </button>
          )}
          {tab === "recurring" ? (
            <button
              type="button"
              onClick={() => openContractModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59]"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova recorrência
            </button>
          ) : tab === "expenses" ? (
            <button
              type="button"
              onClick={openNewExpense}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59]"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova despesa
            </button>
          ) : (
            <button
              type="button"
              onClick={openNewEntry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59]"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo recebimento
            </button>
          )}
        </div>
      </div>

      {/* Faixa enxuta de 4 indicadores clicáveis e transparentes */}
      {summary ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* 1. Recebido no mês */}
            <button
              type="button"
              onClick={() =>
                setKpiDrawer((prev) => (prev === "received" ? null : "received"))
              }
              className={`rounded-xl border bg-white px-4 py-3.5 text-left transition-colors ${
                kpiDrawer === "received"
                  ? "border-[#0F766E] ring-1 ring-[#0F766E]/25"
                  : "border-[#E6E6E0] hover:border-[#D6D6CE]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#575751]">
                  Recebido em {currentMonthLabel}
                </p>
                <span className="text-[11px] font-medium text-[#0F766E]">
                  {paidThisMonthEntries.length} pagto(s)
                </span>
              </div>
              <p className="mt-1 text-xl font-semibold tracking-tight text-[#059669] tabular-nums">
                {formatCurrency(summary.receivedThisMonth)}
              </p>
              <p className="mt-1 truncate text-xs text-[#87877F]">
                {paidThisMonthEntries.length > 0
                  ? `${Array.from(new Set(paidThisMonthEntries.map((e) => e.clientCompany))).join(", ")} · Ver detalhes`
                  : `Acumulado: ${formatCurrency(summary.totalReceivedAllTime)}`}
              </p>
            </button>

            {/* 2. A receber neste mês vs futuros */}
            <button
              type="button"
              onClick={() =>
                setKpiDrawer((prev) =>
                  prev === "receivable" ? null : "receivable"
                )
              }
              className={`rounded-xl border bg-white px-4 py-3.5 text-left transition-colors ${
                kpiDrawer === "receivable"
                  ? "border-[#0F766E] ring-1 ring-[#0F766E]/25"
                  : "border-[#E6E6E0] hover:border-[#D6D6CE]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#575751]">
                  A receber em {currentMonthLabel}
                </p>
                {summary.overdueAmount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-[#DC2626] tabular-nums">
                    {formatCurrency(summary.overdueAmount)} atraso
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#0F766E]">
                    Ver por mês
                  </span>
                )}
              </div>
              <p className="mt-1 text-xl font-semibold tracking-tight text-[#141413] tabular-nums">
                {formatCurrency(openThisMonthTotal)}
              </p>
              <p className="mt-1 truncate text-xs text-[#87877F] tabular-nums">
                Meses futuros: {formatCurrency(openFutureTotal)} ({openFutureEntries.length} lanç.)
              </p>
            </button>

            {/* 3. MRR ativo */}
            <button
              type="button"
              onClick={() =>
                setKpiDrawer((prev) => (prev === "mrr" ? null : "mrr"))
              }
              className={`rounded-xl border bg-white px-4 py-3.5 text-left transition-colors ${
                kpiDrawer === "mrr"
                  ? "border-[#0F766E] ring-1 ring-[#0F766E]/25"
                  : "border-[#E6E6E0] hover:border-[#D6D6CE]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#575751]">MRR ativo</p>
                <span className="text-[11px] font-medium text-[#0F766E]">
                  {activeMrrContracts.length} ativo(s)
                </span>
              </div>
              <p className="mt-1 text-xl font-semibold tracking-tight text-[#0F766E] tabular-nums">
                {formatCurrency(summary.mrr)}
                <span className="text-xs font-normal text-[#87877F]">/mês</span>
              </p>
              <p className="mt-1 truncate text-xs text-[#87877F]">
                {activeMrrContracts.length > 0
                  ? `${Array.from(new Set(activeMrrContracts.map((c) => c.clientCompany))).join(", ")} · Ver lista`
                  : "Nenhuma recorrência ativa"}
              </p>
            </button>

            {/* 4. Saídas & reserva */}
            <button
              type="button"
              onClick={() => {
                setKpiDrawer(null);
                setTab("expenses");
              }}
              className="rounded-xl border border-[#E6E6E0] bg-white px-4 py-3.5 text-left transition-colors hover:border-[#D6D6CE]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#575751]">Saídas &amp; reserva</p>
                <span className="text-[11px] font-medium text-[#575751] tabular-nums">
                  {summary.reserveMonthsCovered}/{summary.reserveTargetMonths}m reserva
                </span>
              </div>
              <p className="mt-1 text-xl font-semibold tracking-tight text-[#141413] tabular-nums">
                {formatCurrency(summary.expensesPaidThisMonth)}
                <span className="text-xs font-normal text-[#87877F]"> pago/mês</span>
              </p>
              <p className="mt-1 truncate text-xs text-[#87877F] tabular-nums">
                Reserva: {formatCurrency(summary.reserveBalance)} · Fixo:{" "}
                {formatCurrency(summary.effectiveMonthlyFixedCost)}
              </p>
            </button>
          </div>

          {/* Painel de detalhamento instantâneo ao clicar em qualquer indicador */}
          {kpiDrawer === "received" ? (
            <div className="rounded-xl border border-[#E6E6E0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#141413]">
                    Quem pagou em {currentMonthLabel} ({formatCurrency(summary.receivedThisMonth)})
                  </h2>
                  <p className="text-xs text-[#575751]">
                    Total acumulado registrado em todos os meses:{" "}
                    <strong className="text-[#141413] tabular-nums">
                      {formatCurrency(summary.totalReceivedAllTime)}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKpiDrawer(null)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
                >
                  Fechar
                </button>
              </div>
              {paidThisMonthEntries.length === 0 ? (
                <p className="text-xs text-[#87877F]">
                  Nenhum recebimento marcado como pago neste mês.
                </p>
              ) : (
                <div className="divide-y divide-[#F1F1ED] text-xs">
                  {paidThisMonthEntries.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div>
                        <span className="font-semibold text-[#141413]">
                          {item.clientCompany}
                        </span>
                        <span className="text-[#575751]"> · {item.description}</span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-[#575751]">
                          Pago em {formatDate(item.paidAt ?? item.dueDate)}
                        </span>
                        <span className="font-semibold text-[#059669]">
                          {formatCurrency(item.amount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : kpiDrawer === "receivable" ? (
            <div className="rounded-xl border border-[#E6E6E0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#141413]">
                    A receber por mês (Total em aberto:{" "}
                    <span className="tabular-nums">
                      {formatCurrency(openThisMonthTotal + openFutureTotal)}
                    </span>
                    )
                  </h2>
                  <p className="text-xs text-[#575751] tabular-nums">
                    {currentMonthLabel}: <strong>{formatCurrency(openThisMonthTotal)}</strong> · Meses futuros:{" "}
                    <strong>{formatCurrency(openFutureTotal)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKpiDrawer(null)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
                >
                  Fechar
                </button>
              </div>
              {openGroupedByMonth.length === 0 ? (
                <p className="text-xs text-[#87877F]">
                  Nenhum lançamento pendente ou previsto.
                </p>
              ) : (
                <div className="space-y-3">
                  {openGroupedByMonth.map(([ym, items]) => {
                    const monthSum = items.reduce(
                      (acc, e) => acc + Number(e.amount || 0),
                      0
                    );
                    const isCurrent = ym <= currentYm;
                    return (
                      <div
                        key={ym}
                        className="rounded-lg border border-[#E6E6E0] bg-[#F7F7F5]/60 p-3"
                      >
                        <div className="mb-2 flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#141413]">
                            {formatYmLabel(ym)}
                            {isCurrent ? " (Mês atual)" : " (Futuro)"}
                          </span>
                          <span className="font-semibold text-[#141413] tabular-nums">
                            {formatCurrency(monthSum)} · {items.length} item(ns)
                          </span>
                        </div>
                        <div className="divide-y divide-[#E6E6E0]/70 text-xs">
                          {items.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-[#141413]">
                                  {item.clientCompany}
                                </span>
                                <span className="text-[#575751]">
                                  {" "}
                                  · {item.description}
                                </span>
                              </div>
                              <div className="flex items-center gap-2.5 tabular-nums">
                                <span className="text-[#87877F]">
                                  Venc. {formatDate(item.dueDate)}
                                </span>
                                <span className="font-semibold text-[#141413]">
                                  {formatCurrency(item.amount)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleQuickStatus(item.id, "pago")}
                                  className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-[#059669] hover:bg-emerald-100"
                                >
                                  Pagar
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : kpiDrawer === "mrr" ? (
            <div className="rounded-xl border border-[#E6E6E0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#141413]">
                    Composição do MRR ativo ({formatCurrency(summary.mrr)}/mês)
                  </h2>
                  <p className="text-xs text-[#575751]">
                    Projetos com recorrência mensal marcada como ativa.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKpiDrawer(null)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
                >
                  Fechar
                </button>
              </div>
              {activeMrrContracts.length === 0 ? (
                <p className="text-xs text-[#87877F]">
                  Nenhuma recorrência ativa cadastrada.
                </p>
              ) : (
                <div className="divide-y divide-[#F1F1ED] text-xs">
                  {activeMrrContracts.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div>
                        <Link
                          href={`/projetos/${c.projectId}`}
                          className="font-semibold text-[#141413] hover:text-[#0F766E]"
                        >
                          {c.projectName}
                        </Link>
                        <span className="text-[#575751]">
                          {" "}
                          · {c.clientCompany} · Dia {c.dueDay}
                          {c.billingStartDate
                            ? ` · Início ${formatDate(c.billingStartDate)}`
                            : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 tabular-nums">
                        <span className="font-semibold text-[#0F766E]">
                          {formatCurrency(c.monthlyFee)}/mês
                        </span>
                        <button
                          type="button"
                          onClick={() => openContractModal(c)}
                          className="rounded-md border border-[#E6E6E0] px-2 py-0.5 text-[11px] font-medium text-[#141413] hover:bg-[#F3F3EF]"
                        >
                          Editar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Barra única de 4 abas */}
      <nav
        aria-label="Seções do financeiro"
        className="flex items-center gap-1 overflow-x-auto border-b border-[#E6E6E0]"
      >
        {[
          { id: "entries" as const, label: "Recebimentos", count: visibleEntries.length },
          { id: "expenses" as const, label: "Despesas & Reserva", count: expenses.length },
          { id: "recurring" as const, label: "Recorrências", count: contracts.length },
          { id: "analytics" as const, label: "Análises & Projeção", count: null },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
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

      {loading ? (
        <div className="rounded-xl border border-[#E6E6E0] bg-white p-12 text-center text-sm text-[#87877F]">
          Sincronizando lançamentos e recorrências...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          {error}
        </div>
      ) : tab === "entries" ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-2.5 rounded-xl border border-[#E6E6E0] bg-white p-3 lg:flex-row lg:items-center">
            <div className="inline-flex shrink-0 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] p-0.5 text-xs">
              {[
                { value: "current" as const, label: "Este mês" },
                { value: "next" as const, label: "60 dias" },
                { value: "all" as const, label: `Todos (${entries.length})` },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPeriodFilter(opt.value)}
                  className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                    periodFilter === opt.value
                      ? "bg-white text-[#141413] shadow-2xs"
                      : "text-[#575751] hover:text-[#141413]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#87877F]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar descrição, cliente ou projeto..."
                className="h-9 w-full rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] pl-9 pr-3 text-sm text-[#141413] placeholder:text-[#87877F] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 rounded-lg border border-[#E6E6E0] bg-white px-2.5 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none"
              >
                <option value="all">Todos os status</option>
                {FINANCIAL_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 rounded-lg border border-[#E6E6E0] bg-white px-2.5 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none"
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
            <div className="rounded-xl border border-dashed border-[#D6D6CE] bg-white p-12 text-center">
              <Wallet className="mx-auto h-9 w-9 text-[#87877F]" />
              <h3 className="mt-3 text-sm font-semibold text-[#141413]">
                Nenhum recebimento neste filtro
              </h3>
              <p className="mt-1 text-xs text-[#575751]">
                Configure uma recorrência de projeto ou registre um recebimento pontual.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={openNewEntry}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Novo recebimento
                </button>
                <button
                  type="button"
                  onClick={() => openContractModal()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E6E0] bg-white px-3.5 py-2 text-xs font-medium text-[#141413] hover:bg-[#F3F3EF]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#0F766E]" />
                  Configurar recorrência
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E6E6E0] bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E6E0] text-left text-sm">
                  <thead className="bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-wider text-[#575751]">
                    <tr>
                      <th className="px-4 py-2.5">Descrição / Cliente</th>
                      <th className="px-4 py-2.5">Tipo</th>
                      <th className="px-4 py-2.5">Vencimento</th>
                      <th className="px-4 py-2.5">Valor</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F1ED]">
                    {visibleEntries.map((entry) => {
                      const st = FINANCIAL_STATUS_MAP[entry.status];
                      return (
                        <tr key={entry.id} className="transition-colors hover:bg-[#F7F7F5]/70">
                          <td className="px-4 py-3 align-top">
                            <p className="font-medium text-[#141413]">
                              {entry.description}
                            </p>
                            <div className="mt-0.5 flex flex-wrap gap-1.5 text-xs text-[#575751]">
                              <Link
                                href={`/clientes/${entry.clientId}`}
                                className="hover:text-[#0F766E] hover:underline"
                              >
                                {entry.clientCompany}
                              </Link>
                              {entry.projectId && entry.projectName ? (
                                <Link
                                  href={`/projetos/${entry.projectId}`}
                                  className="text-[#0F766E] hover:underline"
                                >
                                  · {entry.projectName}
                                </Link>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                entry.entryType === "recorrente"
                                  ? "bg-[#F0FDFA] text-[#0F766E]"
                                  : "bg-[#F3F3EF] text-[#575751]"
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
                          <td className="px-4 py-3 align-top text-xs tabular-nums">
                            <div
                              className={
                                entry.status === "atrasado"
                                  ? "inline-flex items-center gap-1 font-semibold text-[#DC2626]"
                                  : "text-[#141413]"
                              }
                            >
                              {entry.status === "atrasado" ? (
                                <AlertTriangle className="h-3.5 w-3.5" />
                              ) : null}
                              {formatDate(entry.dueDate)}
                            </div>
                            {entry.paidAt ? (
                              <div className="mt-0.5 text-[#059669]">
                                Pago {formatDate(entry.paidAt)}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 align-top font-semibold text-[#141413] tabular-nums">
                            {formatCurrency(entry.amount)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <select
                              value={entry.status}
                              onChange={(e) =>
                                handleQuickStatus(
                                  entry.id,
                                  e.target.value as FinancialStatus
                                )
                              }
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium focus:outline-none ${st.badgeClass}`}
                            >
                              {FINANCIAL_STATUSES.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  className="bg-white text-[#141413]"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 align-top text-right">
                            <div className="inline-flex items-center gap-1">
                              {entry.status !== "pago" &&
                              entry.status !== "cancelado" ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuickStatus(entry.id, "pago")
                                  }
                                  title="Marcar como pago"
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-[#059669] hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Pagar
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => openEditEntry(entry)}
                                className="rounded-md p-1.5 text-[#575751] hover:bg-[#F3F3EF] hover:text-[#141413]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEntry(entry)}
                                className="rounded-md p-1.5 text-[#87877F] hover:bg-rose-50 hover:text-[#DC2626]"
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
      ) : tab === "recurring" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E6E0] bg-white px-4 py-3">
            <p className="text-xs text-[#575751]">
              Regras de cobrança mensal e setup dos projetos (geram lançamentos automaticamente). Para minutas jurídicas e PDFs, use{" "}
              <Link href="/contratos" className="font-medium text-[#0F766E] hover:underline">
                Contratos
              </Link>
              .
            </p>
            <button
              type="button"
              onClick={() => openContractModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
            >
              <Plus className="h-3.5 w-3.5" />
              Configurar recorrência
            </button>
          </div>

          {contracts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D6D6CE] bg-white p-12 text-center">
              <FileSpreadsheet className="mx-auto h-9 w-9 text-[#87877F]" />
              <h3 className="mt-3 text-sm font-semibold text-[#141413]">
                Nenhuma recorrência configurada
              </h3>
              <p className="mt-1 text-xs text-[#575751]">
                Defina o dia de vencimento e mensalidade de um projeto para automatizar os lançamentos mensais.
              </p>
              <button
                type="button"
                onClick={() => openContractModal()}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
              >
                <Plus className="h-3.5 w-3.5" />
                Configurar primeira recorrência
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E6E6E0] bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E6E0] text-left text-sm">
                  <thead className="bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-wider text-[#575751]">
                    <tr>
                      <th className="px-4 py-2.5">Projeto / Cliente</th>
                      <th className="px-4 py-2.5">Setup</th>
                      <th className="px-4 py-2.5">Mensalidade</th>
                      <th className="px-4 py-2.5">Regra de cobrança</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F1ED]">
                    {contracts.map((c) => (
                      <tr key={c.id} className="transition-colors hover:bg-[#F7F7F5]/70">
                        <td className="px-4 py-3">
                          <Link
                            href={`/projetos/${c.projectId}`}
                            className="font-medium text-[#141413] hover:text-[#0F766E]"
                          >
                            {c.projectName}
                          </Link>
                          <p className="text-xs text-[#575751]">{c.clientCompany}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#141413] tabular-nums">
                          {formatCurrency(c.setupValue ?? c.totalSoldValue)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#0F766E] tabular-nums">
                          {formatCurrency(c.monthlyFee)}/mês
                        </td>
                        <td className="px-4 py-3 text-xs text-[#575751] tabular-nums">
                          Dia {c.dueDay}
                          {c.secondDueDay ? ` e ${c.secondDueDay}` : ""}
                          {c.paymentMethod ? ` · ${c.paymentMethod}` : ""}
                          {c.billingStartDate ? ` · Início ${formatDate(c.billingStartDate)}` : ""}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              c.active
                                ? "bg-emerald-50 text-[#059669]"
                                : "bg-[#F3F3EF] text-[#575751]"
                            }`}
                          >
                            {c.active ? "Ativa" : "Pausada"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openContractModal(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E6E6E0] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F3F3EF]"
                          >
                            <Pencil className="h-3 w-3" />
                            Editar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : tab === "expenses" ? (
        <div className="space-y-4">
          {summary ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E6E0] bg-white px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-[#575751] tabular-nums">
                <span>
                  Custo fixo base:{" "}
                  <strong className="text-[#141413]">
                    {formatCurrency(summary.effectiveMonthlyFixedCost)}/mês
                  </strong>
                </span>
                <span>
                  Pendentes:{" "}
                  <strong className="text-[#141413]">
                    {formatCurrency(summary.expensesPending)}
                  </strong>
                </span>
                <span>
                  Reserva atual:{" "}
                  <strong className="text-[#059669]">
                    {formatCurrency(summary.reserveBalance)}
                  </strong>{" "}
                  / meta {formatCurrency(summary.reserveTargetAmount)} ({summary.reserveTargetMonths}m)
                </span>
              </div>
              <button
                type="button"
                onClick={openNewExpense}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar despesa / aporte
              </button>
            </div>
          ) : null}

          {expenses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D6D6CE] bg-white p-12 text-center text-sm text-[#575751]">
              Nenhuma despesa, custo fixo ou aporte na reserva cadastrado ainda.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E6E6E0] bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E6E0] text-left text-sm">
                  <thead className="bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-wider text-[#575751]">
                    <tr>
                      <th className="px-4 py-2.5">Descrição / Categoria</th>
                      <th className="px-4 py-2.5">Tipo</th>
                      <th className="px-4 py-2.5">Vencimento</th>
                      <th className="px-4 py-2.5">Valor</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F1ED]">
                    {expenses.map((ex) => {
                      const typeMeta = EXPENSE_TYPE_MAP[ex.expenseType];
                      const stMeta = FINANCIAL_STATUS_MAP[ex.status];
                      return (
                        <tr key={ex.id} className="transition-colors hover:bg-[#F7F7F5]/70">
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#141413]">
                              {ex.description}
                            </p>
                            <p className="text-xs text-[#575751]">
                              {ex.category || "Geral"}
                              {ex.projectName ? ` · ${ex.projectName}` : ""}
                              {ex.recurring ? " · Mensal" : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${typeMeta.badgeClass}`}
                            >
                              {typeMeta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#575751] tabular-nums">
                            {formatDate(ex.dueDate)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#141413] tabular-nums">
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
                                  className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-[#059669] hover:bg-emerald-100"
                                >
                                  Marcar pago
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => openEditExpense(ex)}
                                className="rounded-md p-1.5 text-[#575751] hover:bg-[#F3F3EF]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(ex)}
                                className="rounded-md p-1.5 text-[#87877F] hover:bg-rose-50 hover:text-[#DC2626]"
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
      ) : (
        <div className="space-y-4">
          {/* Resumo executivo secundário + seletor de visão analítica */}
          {summary ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E6E6E0] bg-white px-4 py-3">
                <p className="text-xs text-[#575751]">Contratado (setup + 12m MRR)</p>
                <p className="mt-1 text-base font-semibold text-[#141413] tabular-nums">
                  {formatCurrency(summary.contractedTotal)}
                </p>
                <p className="text-xs text-[#87877F] tabular-nums">
                  Realizado até hoje: {formatCurrency(summary.totalReceivedAllTime)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E6E6E0] bg-white px-4 py-3">
                <p className="text-xs text-[#575751]">Potencial comercial (Pipeline)</p>
                <p className="mt-1 text-base font-semibold text-[#141413] tabular-nums">
                  {formatCurrency(summary.potentialPipelineTotal)}
                </p>
                <p className="text-xs text-[#87877F] tabular-nums">
                  Setup est.: {formatCurrency(summary.potentialPipelineSetup)} · MRR: +
                  {formatCurrency(summary.potentialPipelineMonthly)}/mês
                </p>
              </div>
              <div className="rounded-xl border border-[#E6E6E0] bg-white px-4 py-3">
                <p className="text-xs text-[#575751]">Implantação (Setup)</p>
                <p className="mt-1 text-base font-semibold text-[#141413] tabular-nums">
                  {formatCurrency(summary.setupContractedTotal)}
                </p>
                <p className="text-xs text-[#059669] tabular-nums">
                  Recebido: {formatCurrency(summary.oneTimeReceived)}
                </p>
              </div>
            </div>
          ) : null}

          <div className="inline-flex rounded-lg border border-[#E6E6E0] bg-[#F1F1ED] p-0.5 text-xs">
            {[
              { id: "cashflow" as const, label: "Fluxo de Caixa" },
              {
                id: "projects" as const,
                label: `Margem por Projeto (${summary?.byProject.length ?? 0})`,
              },
              { id: "simulator" as const, label: "Simulador 2027" },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setAnalyticsView(v.id)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  analyticsView === v.id
                    ? "bg-white text-[#141413] shadow-2xs"
                    : "text-[#575751] hover:text-[#141413]"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          {analyticsView === "cashflow" ? (
            <div className="overflow-hidden rounded-xl border border-[#E6E6E0] bg-white">
              <div className="border-b border-[#F1F1ED] px-4 py-3">
                <h2 className="text-sm font-semibold text-[#141413]">
                  Fluxo de Caixa Mensal (Realizado × Projetado)
                </h2>
                <p className="mt-0.5 text-xs text-[#575751]">
                  Receitas pagas separadas de previsões futuras; nenhum valor é marcado como pago automaticamente.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E6E0] text-left text-xs tabular-nums">
                  <thead className="bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-wider text-[#575751]">
                    <tr>
                      <th className="px-4 py-2.5">Mês</th>
                      <th className="px-4 py-2.5 text-right">Entradas Realizadas</th>
                      <th className="px-4 py-2.5 text-right">Entradas Previstas</th>
                      <th className="px-4 py-2.5 text-right">Saídas Realizadas</th>
                      <th className="px-4 py-2.5 text-right">Saídas Previstas</th>
                      <th className="px-4 py-2.5 text-right">Saldo Projetado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F1ED]">
                    {(summary?.monthlyCashflow ?? []).map((cf) => (
                      <tr key={cf.month} className="hover:bg-[#F7F7F5]/70">
                        <td className="px-4 py-2.5 font-medium text-[#141413]">
                          {cf.label}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-[#059669]">
                          {formatCurrency(cf.realizedIn)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[#0F766E]">
                          {formatCurrency(cf.projectedIn)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[#DC2626]">
                          {formatCurrency(cf.realizedOut)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[#D97706]">
                          {formatCurrency(cf.projectedOut)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-semibold ${
                            cf.netProjected >= 0 ? "text-[#059669]" : "text-[#DC2626]"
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
          ) : analyticsView === "simulator" ? (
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
            <div className="overflow-hidden rounded-xl border border-[#E6E6E0] bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E6E0] text-left text-sm tabular-nums">
                  <thead className="bg-[#F7F7F5] text-[11px] font-semibold uppercase tracking-wider text-[#575751]">
                    <tr>
                      <th className="px-4 py-2.5">Projeto / Cliente</th>
                      <th className="px-4 py-2.5">Implantação</th>
                      <th className="px-4 py-2.5">Recebido</th>
                      <th className="px-4 py-2.5">A receber</th>
                      <th className="px-4 py-2.5">MRR</th>
                      <th className="px-4 py-2.5">Custos</th>
                      <th className="px-4 py-2.5">Margem Est.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F1ED]">
                    {(summary?.byProject ?? []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-10 text-center text-sm text-[#575751]"
                        >
                          Nenhum projeto com movimentação financeira ainda.
                        </td>
                      </tr>
                    ) : (
                      summary!.byProject.map((bp) => (
                        <tr key={bp.projectId} className="hover:bg-[#F7F7F5]/70">
                          <td className="px-4 py-3">
                            <Link
                              href={`/projetos/${bp.projectId}`}
                              className="font-medium text-[#141413] hover:text-[#0F766E]"
                            >
                              {bp.projectName}
                            </Link>
                            <p className="text-xs text-[#575751]">
                              {bp.clientCompany}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-medium text-[#141413]">
                            {formatCurrency(bp.setupContracted)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#059669]">
                            {formatCurrency(bp.received)}
                          </td>
                          <td className="px-4 py-3 font-medium text-[#D97706]">
                            {formatCurrency(bp.receivable)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#0F766E]">
                            {formatCurrency(bp.monthlyFee)}/mês
                          </td>
                          <td className="px-4 py-3 text-[#DC2626]">
                            {formatCurrency(bp.projectCosts)}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold text-[#059669]">
                              {formatCurrency(bp.marginValue)}
                            </span>
                            <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-[#059669]">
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
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              {savingEntry ? "Salvando..." : "Salvar recebimento"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Regra de Recorrência do Projeto */}
      <Modal
        open={contractModalOpen}
        onClose={() => setContractModalOpen(false)}
        title="Recorrência de Cobrança do Projeto"
        description="Define setup, vencimento e mensalidade recorrente automática (não substitui o contrato jurídico)."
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
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              {savingContract ? "Salvando..." : "Salvar recorrência"}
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
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              {savingExpense ? "Salvando..." : "Salvar despesa"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
