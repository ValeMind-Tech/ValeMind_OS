"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  MapPin,
  Pencil,
  Plus,
  Tag,
  Trash2,
  TrendingUp,
} from "lucide-react";
import type {
  CommercialTargets,
  MrrMilestone,
  StrategicGoalCategory,
  StrategicGoalPeriod,
  StrategicGoalStatus,
} from "@/db/schema";
import {
  STRATEGIC_GOAL_CATEGORIES,
  STRATEGIC_GOAL_CATEGORY_MAP,
  STRATEGIC_GOAL_PERIODS,
  STRATEGIC_GOAL_STATUSES,
  STRATEGIC_GOAL_STATUS_MAP,
} from "@/lib/constants";
import { formatCurrency } from "@/lib/format";
import {
  fetchJsonCached,
  getCachedJson,
  invalidateApiCache,
} from "@/lib/client-cache";
import { Modal } from "@/components/Modal";
import {
  MrrEvolutionChart,
  type MrrChartPoint,
} from "@/components/MrrEvolutionChart";
import type { SimpleUser } from "@/components/LeadFormModal";

interface LinkedTaskSummary {
  id: string;
  title: string;
  status: "a_fazer" | "em_andamento" | "revisao" | "concluido";
  dueDate: string | null;
  assigneeName: string | null;
}

interface StrategicGoalItem {
  id: string;
  code: string | null;
  title: string;
  description: string | null;
  year: number;
  periodType: StrategicGoalPeriod;
  quarter: number | null;
  month: number | null;
  category: StrategicGoalCategory;
  metricKey: string | null;
  unit: string;
  targetValue: string;
  currentValue: string;
  targetValueNum: number;
  realizedValue: number;
  progressPct: number;
  isAutoMetric: boolean;
  status: StrategicGoalStatus;
  ownerId: string | null;
  ownerName: string | null;
  linkedTasksCount: number;
  linkedTasksCompleted: number;
  linkedTasks: LinkedTaskSummary[];
}

interface PortfolioItem {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  priority2027: boolean;
  reusableProduct: boolean;
  active: boolean;
  projectsCount: number;
  leadsCount: number;
}

interface StrategicResponse {
  year: number;
  currentMonth: string;
  config: {
    mrrMilestones: MrrMilestone[];
    commercialTargets: CommercialTargets;
    prioritySegments: string[];
    priorityRegions: string[];
  };
  portfolio: PortfolioItem[];
  goals: StrategicGoalItem[];
  mrrSeries: MrrChartPoint[];
  realizedSummary: {
    realizedRevenueYear: number;
    realizedRevenueAllTime: number;
    contractedRevenueYear: number;
    currentRealMrr: number;
    activeClientsCount: number;
    replicableProductsCount: number;
    reserveBalance: number;
    effectiveMonthlyFixedCost: number;
    reserveMonthsCovered: number;
    reserveTargetAmount: number;
  };
}

type MainTab = "placar" | "trimestres" | "foco";

function formatGoalValue(value: number, unit: string): string {
  if (unit === "BRL") return formatCurrency(value);
  if (unit === "%") return `${Math.round(value)}%`;
  if (unit === "meses") return `${value.toFixed(1).replace(".0", "")} meses`;
  return `${Number.isInteger(value) ? value : value.toFixed(1)}`;
}

export default function PlanejamentoEstrategicoPage() {
  const [data, setData] = useState<StrategicResponse | null>(null);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MainTab>("placar");
  const [activeQuarter, setActiveQuarter] = useState<number>(1);
  const [periodFilter, setPeriodFilter] = useState<"all" | StrategicGoalPeriod>(
    "all"
  );

  // Quick-add inline por trimestre
  const [quarterQuickTitle, setQuarterQuickTitle] = useState("");
  const [addingQuarterTask, setAddingQuarterTask] = useState(false);

  // Goal modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<StrategicGoalItem | null>(null);
  const [gTitle, setGTitle] = useState("");
  const [gDesc, setGDesc] = useState("");
  const [gPeriod, setGPeriod] = useState<StrategicGoalPeriod>("anual");
  const [gQuarter, setGQuarter] = useState("");
  const [gMonth, setGMonth] = useState("");
  const [gCategory, setGCategory] = useState<StrategicGoalCategory>("financeiro");
  const [gUnit, setGUnit] = useState("un");
  const [gTarget, setGTarget] = useState("");
  const [gCurrent, setGCurrent] = useState("");
  const [gStatus, setGStatus] = useState<StrategicGoalStatus>("em_andamento");
  const [gOwnerId, setGOwnerId] = useState("");
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalError, setGoalError] = useState<string | null>(null);

  // Portfolio edit modal
  const [portfolioModalOpen, setPortfolioModalOpen] = useState(false);
  const [editingPortfolio, setEditingPortfolio] =
    useState<PortfolioItem | null>(null);
  const [pName, setPName] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pPriority, setPPriority] = useState(false);
  const [pReusable, setPReusable] = useState(false);
  const [savingPortfolio, setSavingPortfolio] = useState(false);

  // MRR Projection modal
  const [mrrModalOpen, setMrrModalOpen] = useState(false);
  const [draftMilestones, setDraftMilestones] = useState<MrrMilestone[]>([]);
  const [savingMrr, setSavingMrr] = useState(false);

  const loadData = useCallback(async (force = false) => {
    const url = "/api/strategic?year=2027";
    const cached = getCachedJson<StrategicResponse>(url);
    if (cached && !force) {
      setData(cached);
      setLoading(false);
    } else if (!cached) {
      setLoading(true);
    }
    setError(null);
    try {
      const [strat, uData] = await Promise.all([
        fetchJsonCached<StrategicResponse>(url, {
          force: force || Boolean(cached),
        }),
        fetchJsonCached<{ users: SimpleUser[] }>("/api/users", {
          maxAgeMs: 60_000,
        }).catch(() => null),
      ]);
      setData(strat);
      if (uData) setUsers(uData.users ?? []);
    } catch (err) {
      if (!cached) {
        setError(
          err instanceof Error
            ? err.message
            : "Erro ao carregar metas de 2027."
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  function openNewGoal(
    defaultPeriod: StrategicGoalPeriod = "anual",
    quarter?: number
  ) {
    setGoalError(null);
    setEditingGoal(null);
    setGTitle("");
    setGDesc("");
    setGPeriod(defaultPeriod);
    setGQuarter(quarter ? String(quarter) : "");
    setGMonth("");
    setGCategory("operacional");
    setGUnit("un");
    setGTarget("100");
    setGCurrent("0");
    setGStatus("em_andamento");
    setGOwnerId("");
    setGoalModalOpen(true);
  }

  function openEditGoal(goal: StrategicGoalItem) {
    setGoalError(null);
    setEditingGoal(goal);
    setGTitle(goal.title);
    setGDesc(goal.description ?? "");
    setGPeriod(goal.periodType);
    setGQuarter(goal.quarter ? String(goal.quarter) : "");
    setGMonth(goal.month ? String(goal.month) : "");
    setGCategory(goal.category);
    setGUnit(goal.unit);
    setGTarget(String(goal.targetValueNum));
    setGCurrent(String(goal.realizedValue));
    setGStatus(goal.status);
    setGOwnerId(goal.ownerId ?? "");
    setGoalModalOpen(true);
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    setGoalError(null);
    setSavingGoal(true);
    try {
      const url = editingGoal
        ? `/api/strategic/goals/${editingGoal.id}`
        : "/api/strategic/goals";
      const method = editingGoal ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: gTitle,
          description: gDesc,
          year: 2027,
          periodType: gPeriod,
          quarter:
            gPeriod === "trimestral" && gQuarter ? Number(gQuarter) : null,
          month: gPeriod === "mensal" && gMonth ? Number(gMonth) : null,
          category: gCategory,
          unit: gUnit,
          targetValue: gTarget || 0,
          currentValue: gCurrent || 0,
          status: gStatus,
          ownerId: gOwnerId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setGoalError(json.error ?? "Erro ao salvar meta.");
        return;
      }
      setGoalModalOpen(false);
      invalidateApiCache("/api/strategic");
      invalidateApiCache("/api/dashboard");
      await loadData(true);
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleDeleteGoal(goal: StrategicGoalItem) {
    if (!confirm(`Excluir a meta "${goal.title}"?`)) return;
    const res = await fetch(`/api/strategic/goals/${goal.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      invalidateApiCache("/api/strategic");
      invalidateApiCache("/api/dashboard");
      await loadData(true);
    }
  }

  async function handleToggleLinkedTask(task: LinkedTaskSummary) {
    const nextStatus = task.status === "concluido" ? "a_fazer" : "concluido";
    const res = await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      invalidateApiCache("/api/strategic");
      invalidateApiCache("/api/tasks");
      invalidateApiCache("/api/dashboard");
      await loadData(true);
    }
  }

  async function handleAddQuarterTask(
    e: React.FormEvent,
    goalId: string
  ) {
    e.preventDefault();
    const title = quarterQuickTitle.trim();
    if (!title) return;
    setAddingQuarterTask(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category: "estrategia",
          priority: "media",
          status: "a_fazer",
          strategicGoalId: goalId,
        }),
      });
      if (res.ok) {
        setQuarterQuickTitle("");
        invalidateApiCache("/api/strategic");
        invalidateApiCache("/api/tasks");
        await loadData(true);
      }
    } finally {
      setAddingQuarterTask(false);
    }
  }

  function openEditPortfolio(item: PortfolioItem) {
    setEditingPortfolio(item);
    setPName(item.name);
    setPDesc(item.description ?? "");
    setPPriority(item.priority2027);
    setPReusable(item.reusableProduct);
    setPortfolioModalOpen(true);
  }

  async function handleSavePortfolio(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPortfolio) return;
    setSavingPortfolio(true);
    try {
      const res = await fetch(
        `/api/strategic/portfolio/${editingPortfolio.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: pName,
            description: pDesc,
            priority2027: pPriority,
            reusableProduct: pReusable,
          }),
        }
      );
      if (res.ok) {
        setPortfolioModalOpen(false);
        invalidateApiCache("/api/strategic");
        await loadData(true);
      }
    } finally {
      setSavingPortfolio(false);
    }
  }

  async function handleToggleReusable(item: PortfolioItem) {
    await fetch(`/api/strategic/portfolio/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reusableProduct: !item.reusableProduct }),
    });
    invalidateApiCache("/api/strategic");
    await loadData(true);
  }

  function openMrrEditor() {
    if (!data) return;
    setDraftMilestones(data.config.mrrMilestones.map((m) => ({ ...m })));
    setMrrModalOpen(true);
  }

  async function handleSaveMrr(e: React.FormEvent) {
    e.preventDefault();
    setSavingMrr(true);
    try {
      const res = await fetch("/api/strategic", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: 2027,
          mrrMilestones: draftMilestones,
        }),
      });
      if (res.ok) {
        setMrrModalOpen(false);
        invalidateApiCache("/api/strategic");
        await loadData(true);
      }
    } finally {
      setSavingMrr(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-14 w-64 animate-pulse rounded-xl bg-[#E6E6E0]/60" />
        <div className="h-64 animate-pulse rounded-xl border border-[#E6E6E0] bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
        {error ?? "Não foi possível carregar as metas."}
      </div>
    );
  }

  const annualGoals = data.goals.filter((g) => g.periodType === "anual");
  const quarters = [1, 2, 3, 4].map((q) => ({
    quarter: q,
    goal: data.goals.find(
      (g) => g.periodType === "trimestral" && g.quarter === q
    ),
  }));
  const selectedQuarterGoal = quarters.find(
    (q) => q.quarter === activeQuarter
  )?.goal;

  const keyMilestones = data.mrrSeries.filter((m) =>
    ["2026-12", "2027-03", "2027-06", "2027-09", "2027-12"].includes(m.month)
  );

  const filteredGoals =
    periodFilter === "all"
      ? data.goals
      : data.goals.filter((g) => g.periodType === periodFilter);

  return (
    <div className="space-y-6">
      {/* Header simples e direto */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#141413]">
            Metas 2027
          </h1>
          <p className="mt-0.5 text-sm text-[#575751]">
            Quanto falta para bater o ano, o que entregar em cada trimestre e onde focar vendas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/financeiro"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E6E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F3F3EF]"
          >
            <TrendingUp className="h-3.5 w-3.5 text-[#0F766E]" />
            Simulador financeiro
          </Link>
          <button
            type="button"
            onClick={() => openNewGoal("anual")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#115E59]"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova meta
          </button>
        </div>
      </div>

      {/* 3 Abas claras */}
      <div className="flex items-center gap-1 border-b border-[#E6E6E0]">
        {(
          [
            { id: "placar", label: "Placar 2027" },
            { id: "trimestres", label: "Plano por Trimestre (Q1–Q4)" },
            { id: "foco", label: "Foco & Portfólio" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`relative px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
              activeTab === tab.id
                ? "text-[#141413]"
                : "text-[#575751] hover:text-[#141413]"
            }`}
          >
            {tab.label}
            {activeTab === tab.id ? (
              <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#0F766E]" />
            ) : null}
          </button>
        ))}
      </div>

      {/* ABA 1: PLACAR 2027 */}
      {activeTab === "placar" ? (
        <div className="space-y-6">
          {/* Metas Anuais em lista limpa e escaneável */}
          <section className="rounded-xl border border-[#E6E6E0] bg-white">
            <div className="flex items-center justify-between border-b border-[#F1F1ED] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#141413]">
                Objetivos do ano
              </h2>
              <span className="text-xs text-[#86867E]">
                Atualizado automaticamente com o financeiro e clientes
              </span>
            </div>

            <div className="divide-y divide-[#F1F1ED]">
              {annualGoals.map((goal) => {
                const isRevenue = goal.metricKey === "annual_revenue";
                const isReserve = goal.metricKey === "financial_reserve";
                return (
                  <div
                    key={goal.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#141413]">
                          {goal.title}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-[#575751]">
                        {isRevenue
                          ? `Contratado a receber em 2027: ${formatCurrency(data.realizedSummary.contractedRevenueYear)}`
                          : isReserve
                            ? `Acumulado: ${formatCurrency(data.realizedSummary.reserveBalance)} de ${formatCurrency(data.realizedSummary.reserveTargetAmount)}`
                            : goal.description || "Meta anual ValeMind"}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 sm:w-[320px] sm:justify-end">
                      <div className="min-w-[140px] flex-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold tabular-nums text-[#141413]">
                            {formatGoalValue(goal.realizedValue, goal.unit)}
                          </span>
                          <span className="tabular-nums text-[#86867E]">
                            de {formatGoalValue(goal.targetValueNum, goal.unit)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F1ED]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              goal.progressPct >= 80
                                ? "bg-emerald-600"
                                : "bg-[#0F766E]"
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(goal.progressPct, 3))}%`,
                            }}
                          />
                        </div>
                      </div>

                      <span className="w-10 text-right text-xs font-semibold tabular-nums text-[#575751]">
                        {goal.progressPct}%
                      </span>

                      <button
                        type="button"
                        onClick={() => openEditGoal(goal)}
                        title="Editar meta"
                        className="rounded-lg p-1.5 text-[#86867E] transition-colors hover:bg-[#F3F3EF] hover:text-[#141413]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Trajetória de MRR */}
          <section className="rounded-xl border border-[#E6E6E0] bg-white p-5">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#141413]">
                  Crescimento de MRR até Dez/2027
                </h2>
                <p className="mt-0.5 text-xs text-[#575751]">
                  Realizado vs. projeção combinada por trimestre.
                </p>
              </div>
              <button
                type="button"
                onClick={openMrrEditor}
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#E6E6E0] px-2.5 py-1.5 text-xs font-medium text-[#575751] transition-colors hover:bg-[#F3F3EF] hover:text-[#141413]"
              >
                <Pencil className="h-3.5 w-3.5" />
                Ajustar projeção
              </button>
            </div>

            {/* Marcos em faixa limpa sem 5 cards pesados */}
            <div className="mb-5 grid grid-cols-2 divide-y divide-[#F1F1ED] rounded-lg border border-[#E6E6E0] bg-[#F7F7F5]/60 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
              {keyMilestones.map((m) => (
                <div key={m.month} className="px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-[#86867E]">
                    {m.label}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#141413]">
                    {formatCurrency(m.projected)}
                  </p>
                  <p className="text-[11px] tabular-nums text-[#575751]">
                    {m.realized !== null
                      ? `Real: ${formatCurrency(m.realized)}`
                      : `Meta: ${formatCurrency(m.target)}`}
                  </p>
                </div>
              ))}
            </div>

            <MrrEvolutionChart data={data.mrrSeries} />
          </section>
        </div>
      ) : null}

      {/* ABA 2: PLANO POR TRIMESTRE (Q1–Q4) */}
      {activeTab === "trimestres" ? (
        <div className="space-y-5">
          {/* Seletor visual Q1–Q4 */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {quarters.map(({ quarter, goal }) => {
              const selected = activeQuarter === quarter;
              const pct =
                goal && goal.linkedTasksCount > 0
                  ? Math.round(
                      (goal.linkedTasksCompleted / goal.linkedTasksCount) * 100
                    )
                  : goal?.progressPct ?? 0;

              return (
                <button
                  key={quarter}
                  type="button"
                  onClick={() => {
                    setActiveQuarter(quarter);
                    setQuarterQuickTitle("");
                  }}
                  className={`rounded-xl border p-4 text-left transition-colors duration-150 ${
                    selected
                      ? "border-[#0F766E] bg-white ring-1 ring-[#0F766E]/20"
                      : "border-[#E6E6E0] bg-white/70 hover:border-[#D5D5CC] hover:bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-semibold ${
                        selected ? "text-[#0F766E]" : "text-[#86867E]"
                      }`}
                    >
                      Q{quarter} · 2027
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[#575751]">
                      {pct}%
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-sm font-semibold text-[#141413]">
                    {goal?.title ?? `Definir foco do Q${quarter}`}
                  </p>
                  <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[#F1F1ED]">
                    <div
                      className="h-full rounded-full bg-[#0F766E]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detalhe acionável do trimestre selecionado */}
          {selectedQuarterGoal ? (
            <section className="rounded-xl border border-[#E6E6E0] bg-white p-5">
              <div className="flex flex-col gap-3 border-b border-[#F1F1ED] pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-[#141413]">
                      Q{activeQuarter}: {selectedQuarterGoal.title}
                    </h2>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STRATEGIC_GOAL_STATUS_MAP[selectedQuarterGoal.status].badgeClass}`}
                    >
                      {
                        STRATEGIC_GOAL_STATUS_MAP[selectedQuarterGoal.status]
                          .label
                      }
                    </span>
                  </div>
                  {selectedQuarterGoal.description ? (
                    <p className="mt-1 max-w-2xl text-sm text-[#575751]">
                      {selectedQuarterGoal.description}
                    </p>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => openEditGoal(selectedQuarterGoal)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E6E6E0] px-3 py-1.5 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF] hover:text-[#141413]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar trimestre
                </button>
              </div>

              {/* Checklist interativo das entregas do trimestre */}
              <div className="mt-4">
                <div className="mb-3 flex items-center justify-between text-xs text-[#575751]">
                  <span className="font-medium">
                    Entregas vinculadas ({selectedQuarterGoal.linkedTasksCompleted}
                    /{selectedQuarterGoal.linkedTasksCount} concluídas)
                  </span>
                </div>

                <form
                  onSubmit={(e) =>
                    handleAddQuarterTask(e, selectedQuarterGoal.id)
                  }
                  className="mb-4 flex gap-2"
                >
                  <input
                    value={quarterQuickTitle}
                    onChange={(e) => setQuarterQuickTitle(e.target.value)}
                    placeholder={`Adicionar entrega ao Q${activeQuarter} e apertar Enter...`}
                    className="flex-1 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] px-3 py-2 text-xs text-[#141413] placeholder:text-[#86867E] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={addingQuarterTask || !quarterQuickTitle.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar
                  </button>
                </form>

                {selectedQuarterGoal.linkedTasks.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#86867E]">
                    Nenhuma entrega vinculada a este trimestre ainda. Adicione acima.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F1F1ED]">
                    {selectedQuarterGoal.linkedTasks.map((t) => {
                      const done = t.status === "concluido";
                      return (
                        <li
                          key={t.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleLinkedTask(t)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                done
                                  ? "border-[#0F766E] bg-[#0F766E] text-white"
                                  : "border-[#D5D5CC] text-transparent hover:border-[#0F766E]"
                              }`}
                            >
                              <Check className="h-2.5 w-2.5" />
                            </span>
                            <span
                              className={`truncate ${
                                done
                                  ? "text-[#86867E] line-through"
                                  : "text-[#141413]"
                              }`}
                            >
                              {t.title}
                            </span>
                          </button>
                          {t.assigneeName ? (
                            <span className="shrink-0 text-xs text-[#86867E]">
                              {t.assigneeName.split(" ")[0]}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          ) : (
            <div className="rounded-xl border border-dashed border-[#D5D5CC] bg-white p-10 text-center">
              <p className="text-sm font-medium text-[#141413]">
                Nenhuma meta definida para o Q{activeQuarter} ainda.
              </p>
              <button
                type="button"
                onClick={() => openNewGoal("trimestral", activeQuarter)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
              >
                <Plus className="h-3.5 w-3.5" />
                Criar objetivo do Q{activeQuarter}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* ABA 3: FOCO & PORTFÓLIO */}
      {activeTab === "foco" ? (
        <div className="space-y-6">
          {/* O que vendemos */}
          <section className="rounded-xl border border-[#E6E6E0] bg-white">
            <div className="flex items-center justify-between border-b border-[#F1F1ED] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#141413]">
                  Linhas de solução (Portfólio)
                </h2>
                <p className="text-xs text-[#575751]">
                  Foco de escala 2027: produtos replicáveis consolidados (
                  {data.realizedSummary.replicableProductsCount}/2).
                </p>
              </div>
            </div>

            <div className="divide-y divide-[#F1F1ED]">
              {data.portfolio.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#141413]">
                        {item.name}
                      </span>
                      {item.priority2027 ? (
                        <span className="rounded-full bg-[#F0FDFA] px-2 py-0.5 text-[11px] font-medium text-[#0F766E] ring-1 ring-[#99F6E4]">
                          Prioridade 2027
                        </span>
                      ) : null}
                    </div>
                    {item.description ? (
                      <p className="mt-0.5 text-xs text-[#575751]">
                        {item.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="tabular-nums text-[#86867E]">
                      {item.projectsCount} proj. · {item.leadsCount} leads
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleReusable(item)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        item.reusableProduct
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-[#E6E6E0] bg-white text-[#575751] hover:bg-[#F3F3EF]"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {item.reusableProduct ? "Replicável" : "Marcar replicável"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditPortfolio(item)}
                      className="rounded-lg p-1.5 text-[#86867E] hover:bg-[#F3F3EF] hover:text-[#141413]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Para quem vendemos */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-[#E6E6E0] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                  <Tag className="h-4 w-4 text-amber-600" />
                  Segmentos prioritários
                </h2>
                <Link
                  href="/comercial/leads"
                  className="text-xs font-medium text-[#0F766E] hover:underline"
                >
                  Ver leads
                </Link>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.config.prioritySegments.map((seg) => (
                  <span
                    key={seg}
                    className="rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] px-2.5 py-1 text-xs font-medium text-[#141413]"
                  >
                    {seg}
                  </span>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-[#E6E6E0] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                  <MapPin className="h-4 w-4 text-[#0F766E]" />
                  Regiões foco (Vale do Paraíba)
                </h2>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.config.priorityRegions.map((reg) => (
                  <span
                    key={reg}
                    className="rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] px-2.5 py-1 text-xs font-medium text-[#141413]"
                  >
                    {reg}
                  </span>
                ))}
              </div>
            </section>
          </div>

          {/* Lista completa de metas para edição avançada */}
          <section className="rounded-xl border border-[#E6E6E0] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1F1ED] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#141413]">
                Todas as metas cadastradas ({filteredGoals.length})
              </h2>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { value: "all", label: "Todas" },
                    ...STRATEGIC_GOAL_PERIODS,
                  ] as const
                ).map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPeriodFilter(p.value)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      periodFilter === p.value
                        ? "bg-[#141413] text-white"
                        : "text-[#575751] hover:bg-[#F3F3EF]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#F1F1ED]">
              {filteredGoals.map((g) => {
                const cat = STRATEGIC_GOAL_CATEGORY_MAP[g.category];
                return (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-medium text-[#141413]">
                        {g.title}
                      </span>
                      <span className="ml-2 text-[#86867E]">
                        {g.periodType === "anual"
                          ? `Anual ${g.year}`
                          : g.periodType === "trimestral"
                            ? `Q${g.quarter}`
                            : "Mensal"}{" "}
                        · {cat.label}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="tabular-nums font-medium text-[#575751]">
                        {formatGoalValue(g.realizedValue, g.unit)} /{" "}
                        {formatGoalValue(g.targetValueNum, g.unit)} (
                        {g.progressPct}%)
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditGoal(g)}
                        className="rounded p-1 text-[#86867E] hover:bg-[#F3F3EF] hover:text-[#141413]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGoal(g)}
                        className="rounded p-1 text-[#86867E] hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}

      {/* Modal Criar/Editar Meta */}
      <Modal
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? "Editar meta" : "Nova meta"}
        description="Defina metas anuais, trimestrais ou mensais."
        size="lg"
      >
        <form onSubmit={handleSaveGoal} className="space-y-4">
          {goalError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {goalError}
            </div>
          ) : null}
          <div>
            <label className="mb-1 block text-xs font-medium text-[#575751]">
              Título da meta *
            </label>
            <input
              required
              value={gTitle}
              onChange={(e) => setGTitle(e.target.value)}
              className="w-full rounded-lg border border-[#E6E6E0] px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#575751]">
              Descrição
            </label>
            <textarea
              rows={2}
              value={gDesc}
              onChange={(e) => setGDesc(e.target.value)}
              className="w-full rounded-lg border border-[#E6E6E0] px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Período
              </label>
              <select
                value={gPeriod}
                onChange={(e) =>
                  setGPeriod(e.target.value as StrategicGoalPeriod)
                }
                className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
              >
                {STRATEGIC_GOAL_PERIODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            {gPeriod === "trimestral" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#575751]">
                  Trimestre
                </label>
                <select
                  value={gQuarter}
                  onChange={(e) => setGQuarter(e.target.value)}
                  className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="1">Q1</option>
                  <option value="2">Q2</option>
                  <option value="3">Q3</option>
                  <option value="4">Q4</option>
                </select>
              </div>
            ) : null}
            <div>
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Categoria
              </label>
              <select
                value={gCategory}
                onChange={(e) =>
                  setGCategory(e.target.value as StrategicGoalCategory)
                }
                className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
              >
                {STRATEGIC_GOAL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Status
              </label>
              <select
                value={gStatus}
                onChange={(e) =>
                  setGStatus(e.target.value as StrategicGoalStatus)
                }
                className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
              >
                {STRATEGIC_GOAL_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Realizado
              </label>
              <input
                type="number"
                step="any"
                value={gCurrent}
                onChange={(e) => setGCurrent(e.target.value)}
                className="w-full rounded-lg border border-[#E6E6E0] px-2.5 py-2 text-xs tabular-nums focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Alvo
              </label>
              <input
                type="number"
                step="any"
                value={gTarget}
                onChange={(e) => setGTarget(e.target.value)}
                className="w-full rounded-lg border border-[#E6E6E0] px-2.5 py-2 text-xs tabular-nums focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#575751]">
                Unidade
              </label>
              <select
                value={gUnit}
                onChange={(e) => setGUnit(e.target.value)}
                className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
              >
                <option value="BRL">R$ (BRL)</option>
                <option value="un">Unidades</option>
                <option value="%">%</option>
                <option value="meses">Meses</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#575751]">
              Responsável
            </label>
            <select
              value={gOwnerId}
              onChange={(e) => setGOwnerId(e.target.value)}
              className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
            >
              <option value="">Sem responsável</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGoalModalOpen(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingGoal}
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50"
            >
              {savingGoal ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Editar Portfólio */}
      <Modal
        open={portfolioModalOpen}
        onClose={() => setPortfolioModalOpen(false)}
        title="Editar linha de solução"
        size="md"
      >
        <form onSubmit={handleSavePortfolio} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#575751]">
              Nome
            </label>
            <input
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="w-full rounded-lg border border-[#E6E6E0] px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#575751]">
              Descrição
            </label>
            <textarea
              rows={3}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              className="w-full rounded-lg border border-[#E6E6E0] px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-2 text-xs text-[#141413]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={pPriority}
                onChange={(e) => setPPriority(e.target.checked)}
              />
              Prioridade 2027
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={pReusable}
                onChange={(e) => setPReusable(e.target.checked)}
              />
              Produto replicável consolidado
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPortfolioModalOpen(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingPortfolio}
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50"
            >
              {savingPortfolio ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Ajustar Projeção MRR */}
      <Modal
        open={mrrModalOpen}
        onClose={() => setMrrModalOpen(false)}
        title="Ajustar projeção de MRR 2027"
        size="md"
      >
        <form onSubmit={handleSaveMrr} className="space-y-3">
          {draftMilestones.map((m, idx) => (
            <div key={m.month} className="grid grid-cols-3 items-center gap-2">
              <span className="text-xs font-medium text-[#141413]">
                {m.label}
              </span>
              <input
                type="number"
                value={m.projected}
                onChange={(e) => {
                  const next = [...draftMilestones];
                  next[idx] = { ...m, projected: Number(e.target.value) };
                  setDraftMilestones(next);
                }}
                placeholder="Projetado"
                className="rounded-lg border border-[#E6E6E0] px-2.5 py-1.5 text-xs tabular-nums focus:border-[#0F766E] focus:outline-none"
              />
              <input
                type="number"
                value={m.target}
                onChange={(e) => {
                  const next = [...draftMilestones];
                  next[idx] = { ...m, target: Number(e.target.value) };
                  setDraftMilestones(next);
                }}
                placeholder="Meta"
                className="rounded-lg border border-[#E6E6E0] px-2.5 py-1.5 text-xs tabular-nums focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={() => setMrrModalOpen(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#575751] hover:bg-[#F3F3EF]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingMrr}
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50"
            >
              {savingMrr ? "Salvando..." : "Salvar projeção"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
