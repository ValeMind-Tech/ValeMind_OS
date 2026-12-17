"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  FolderKanban,
  Plus,
  Target,
} from "lucide-react";
import {
  LEAD_STAGE_MAP,
  PROJECT_STATUS_MAP,
} from "@/lib/constants";
import type {
  LeadStage,
  ProjectStatus,
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from "@/db/schema";
import {
  formatCurrency,
  formatDate,
  isProjectOverdue,
  isTaskOverdue,
} from "@/lib/format";
import {
  fetchJsonCached,
  getCachedJson,
  invalidateApiCache,
} from "@/lib/client-cache";
import { TaskDrawer } from "@/components/TaskDrawer";
import type { SimpleProject, TaskRecord } from "@/components/TaskFormModal";
import type { SimpleUser } from "@/components/LeadFormModal";

interface DashboardTask {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  category?: TaskCategory;
  dueDate: string | null;
  projectId: string | null;
  projectName: string | null;
  clientId?: string | null;
  assigneeId?: string | null;
  assigneeName: string | null;
}

interface ActiveProjectItem {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  startDate: string | null;
  dueDate: string | null;
  nextDelivery: string | null;
  soldValue: number | null;
  monthlyFee: number | null;
  clientId: string;
  clientCompany: string;
  isInternal: boolean;
  ownerName: string | null;
  portfolioName: string | null;
  tasksTotal: number;
  tasksCompleted: number;
  tasksPending: number;
  nextTasks: DashboardTask[];
}

interface DashboardData {
  period: string;
  currentUser?: {
    id: string;
    name: string;
  };
  commercial: {
    openPipelineValue: number;
    upcomingFollowUps: {
      id: string;
      company: string;
      contactName: string;
      stage: LeadStage;
      nextAction: string | null;
      nextFollowUpAt: string | null;
      ownerName: string | null;
    }[];
  };
  projects: {
    totalClients: number;
    activeClientsCount: number;
    activeProjectsCount: number;
    overdueProjectsCount: number;
    activeMrr: number;
    activeProjectsList?: ActiveProjectItem[];
  };
  financial: {
    receivedThisMonth: number;
    forecastThisMonth: number;
    pendingAmount: number;
    overdueAmount: number;
    mrr: number;
  };
  tasks: {
    totalTasksCount: number;
    pendingTasksCount: number;
    overdueTasksCount: number;
    completedTasksCount: number;
    upcomingTasks: DashboardTask[];
  };
}

const PROJECT_STAGE_OPTIONS: { value: ProjectStatus; label: string }[] = [
  { value: "planejamento", label: "Planejamento" },
  { value: "desenvolvimento", label: "Desenvolvimento" },
  { value: "homologacao", label: "Homologação" },
  { value: "producao", label: "Produção" },
  { value: "manutencao", label: "Manutenção" },
];

function formatTodayLabel(): string {
  const now = new Date();
  const formatted = now.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function getFirstName(name: string | null | undefined): string {
  if (!name) return "";
  return name.trim().split(/\s+/)[0];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Mapa de Workspaces
  const [workspaceScope, setWorkspaceScope] = useState<
    "clients" | "internal" | "all"
  >("clients");

  // Fila Rápida (Coluna Direita)
  const [queueTab, setQueueTab] = useState<"mine" | "team" | "overdue">("mine");
  const [teamMemberFilter, setTeamMemberFilter] = useState<string>("all");
  const [quickTitle, setQuickTitle] = useState("");
  const [creatingQuick, setCreatingQuick] = useState(false);

  // Drawer lateral de tarefa
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Partial<TaskRecord> | null>(
    null
  );

  const loadDashboard = useCallback(async (force = false) => {
    const url = "/api/dashboard?period=30d";
    const cached = getCachedJson<DashboardData>(url);
    if (cached && !force) {
      setData(cached);
      setLoading(false);
    } else if (!cached) {
      setLoading(true);
    }
    setError(null);
    try {
      const [dash, uData] = await Promise.all([
        fetchJsonCached<DashboardData>(url, { force: force || Boolean(cached) }),
        fetchJsonCached<{ users: SimpleUser[] }>("/api/users", {
          maxAgeMs: 60_000,
        }).catch(() => null),
      ]);
      setData(dash);
      if (uData) setUsers(uData.users ?? []);
    } catch (err) {
      if (!cached) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar o painel."
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
    const onExternalUpdate = () => void loadDashboard(true);
    window.addEventListener("valemind:data-updated", onExternalUpdate);
    return () =>
      window.removeEventListener("valemind:data-updated", onExternalUpdate);
  }, [loadDashboard]);

  async function handleQuickProjectStatus(
    projectId: string,
    newStatus: ProjectStatus
  ) {
    setData((prev) => {
      if (!prev?.projects.activeProjectsList) return prev;
      return {
        ...prev,
        projects: {
          ...prev.projects,
          activeProjectsList: prev.projects.activeProjectsList.map((p) =>
            p.id === projectId ? { ...p, status: newStatus } : p
          ),
        },
      };
    });
    const res = await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    invalidateApiCache("/api/dashboard");
    invalidateApiCache("/api/projects");
    if (!res.ok) void loadDashboard(true);
  }

  async function handleCompleteTask(taskId: string) {
    // Atualização otimista imediata na fila e nos cards de workspace
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        tasks: {
          ...prev.tasks,
          pendingTasksCount: Math.max(0, prev.tasks.pendingTasksCount - 1),
          completedTasksCount: prev.tasks.completedTasksCount + 1,
          upcomingTasks: prev.tasks.upcomingTasks.filter(
            (t) => t.id !== taskId
          ),
        },
        projects: {
          ...prev.projects,
          activeProjectsList: prev.projects.activeProjectsList?.map((p) => {
            const hadTask = p.nextTasks.some((t) => t.id === taskId);
            if (!hadTask) return p;
            return {
              ...p,
              tasksCompleted: p.tasksCompleted + 1,
              tasksPending: Math.max(0, p.tasksPending - 1),
              nextTasks: p.nextTasks.filter((t) => t.id !== taskId),
            };
          }),
        },
      };
    });

    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "concluido" }),
    });
    invalidateApiCache("/api/dashboard");
    invalidateApiCache("/api/tasks");
    invalidateApiCache("/api/projects");
    if (!res.ok) void loadDashboard(true);
  }

  async function handleQuickAddTask(e: React.FormEvent) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    setCreatingQuick(true);
    try {
      const targetAssignee =
        queueTab === "mine"
          ? data?.currentUser?.id ?? null
          : teamMemberFilter !== "all"
            ? users.find((u) => u.name === teamMemberFilter)?.id ?? null
            : data?.currentUser?.id ?? null;

      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          priority: "media",
          category: "operacional",
          status: "a_fazer",
          assigneeId: targetAssignee,
        }),
      });
      if (res.ok) {
        setQuickTitle("");
        invalidateApiCache("/api/dashboard");
        invalidateApiCache("/api/tasks");
        await loadDashboard(true);
      }
    } finally {
      setCreatingQuick(false);
    }
  }

  const allProjects = data?.projects.activeProjectsList ?? [];
  const clientProjects = useMemo(
    () => allProjects.filter((p) => !p.isInternal),
    [allProjects]
  );
  const internalProjects = useMemo(
    () => allProjects.filter((p) => p.isInternal),
    [allProjects]
  );

  const visibleWorkspaces =
    workspaceScope === "clients"
      ? clientProjects
      : workspaceScope === "internal"
        ? internalProjects
        : allProjects;

  const currentUserId = data?.currentUser?.id;
  const currentUserFirst = getFirstName(data?.currentUser?.name);

  const allPendingTasks = data?.tasks.upcomingTasks ?? [];

  const assigneeNames = useMemo(() => {
    const names = new Set<string>();
    for (const t of allPendingTasks) {
      if (t.assigneeName) names.add(t.assigneeName);
    }
    return Array.from(names).sort();
  }, [allPendingTasks]);

  const queueTasks = useMemo(() => {
    if (queueTab === "overdue") {
      return allPendingTasks.filter((t) => isTaskOverdue(t.dueDate, t.status));
    }
    if (queueTab === "mine") {
      if (!currentUserId) return allPendingTasks.slice(0, 12);
      return allPendingTasks
        .filter((t) => t.assigneeId === currentUserId)
        .slice(0, 14);
    }
    const list =
      teamMemberFilter === "all"
        ? allPendingTasks
        : allPendingTasks.filter((t) => t.assigneeName === teamMemberFilter);
    return list.slice(0, 14);
  }, [allPendingTasks, queueTab, currentUserId, teamMemberFilter]);

  const simpleProjects: SimpleProject[] = useMemo(
    () =>
      allProjects.map((p) => ({
        id: p.id,
        name: p.name,
        clientId: p.clientId,
        clientCompany: p.clientCompany,
      })),
    [allProjects]
  );

  function openTaskInDrawer(task: DashboardTask) {
    setSelectedTask({
      id: task.id,
      title: task.title,
      description: task.description ?? null,
      status: task.status,
      priority: task.priority,
      category: task.category ?? "operacional",
      dueDate: task.dueDate,
      projectId: task.projectId,
      projectName: task.projectName,
      clientId: task.clientId ?? null,
      assigneeId: task.assigneeId ?? null,
      assigneeName: task.assigneeName,
    });
    setDrawerOpen(true);
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho limpo + Pulso compacto em 1 linha */}
      <div className="flex flex-col gap-4 border-b border-[#E6E6E0] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#141413]">
            {currentUserFirst ? `Bom trabalho, ${currentUserFirst}` : "Início"}
          </h1>
          <p className="mt-0.5 text-sm text-[#575751]">{formatTodayLabel()}</p>
        </div>

        {data ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <Link
              href="/financeiro"
              className="group flex flex-col transition-colors"
            >
              <span className="text-[#86867E] group-hover:text-[#575751]">
                MRR ativo
              </span>
              <span className="mt-0.5 text-sm font-semibold tabular-nums text-[#141413]">
                {formatCurrency(data.financial.mrr)}
              </span>
            </Link>

            <div className="hidden h-7 w-px bg-[#E6E6E0] sm:block" />

            <Link
              href="/financeiro"
              className="group flex flex-col transition-colors"
            >
              <span className="text-[#86867E] group-hover:text-[#575751]">
                Caixa do mês
              </span>
              <span className="mt-0.5 text-sm font-semibold tabular-nums text-[#0F766E]">
                {formatCurrency(data.financial.receivedThisMonth)}
                <span className="ml-1 text-xs font-normal text-[#86867E]">
                  / {formatCurrency(data.financial.forecastThisMonth)}
                </span>
              </span>
            </Link>

            <div className="hidden h-7 w-px bg-[#E6E6E0] sm:block" />

            <Link
              href="/comercial/pipeline"
              className="group flex flex-col transition-colors"
            >
              <span className="text-[#86867E] group-hover:text-[#575751]">
                Pipeline aberto
              </span>
              <span className="mt-0.5 text-sm font-semibold tabular-nums text-[#141413]">
                {formatCurrency(data.commercial.openPipelineValue)}
              </span>
            </Link>

            <div className="hidden h-7 w-px bg-[#E6E6E0] sm:block" />

            <button
              type="button"
              onClick={() => setQueueTab("overdue")}
              className="group flex flex-col text-left transition-colors"
            >
              <span className="text-[#86867E] group-hover:text-[#575751]">
                Atrasadas
              </span>
              <span
                className={`mt-0.5 text-sm font-semibold tabular-nums ${
                  data.tasks.overdueTasksCount > 0
                    ? "text-rose-600"
                    : "text-[#141413]"
                }`}
              >
                {data.tasks.overdueTasksCount}
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:col-span-8">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-xl border border-[#E6E6E0] bg-white p-5"
              />
            ))}
          </div>
          <div className="h-96 animate-pulse rounded-xl border border-[#E6E6E0] bg-white p-5 lg:col-span-4" />
        </div>
      ) : error || !data ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          {error ?? "Não foi possível carregar o painel."}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* ESQUERDA (68%): Mapa de Workspaces */}
          <div className="space-y-6 lg:col-span-8">
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-lg border border-[#E6E6E0] bg-[#F1F1ED] p-0.5 text-xs font-medium">
                  {(
                    [
                      {
                        id: "clients",
                        label: `Clientes (${clientProjects.length})`,
                      },
                      {
                        id: "internal",
                        label: `Interno & Lab (${internalProjects.length})`,
                      },
                      {
                        id: "all",
                        label: `Todos (${allProjects.length})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setWorkspaceScope(tab.id)}
                      className={`rounded-md px-3 py-1.5 transition-colors duration-150 ${
                        workspaceScope === tab.id
                          ? "bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.06)]"
                          : "text-[#575751] hover:text-[#141413]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <Link
                  href="/projetos"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#575751] transition-colors hover:text-[#0F766E]"
                >
                  Gerenciar workspaces
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {visibleWorkspaces.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D5D5CC] bg-white p-10 text-center">
                  <FolderKanban className="mx-auto h-7 w-7 text-[#86867E]" />
                  <p className="mt-2 text-sm font-medium text-[#141413]">
                    Nenhum workspace nesta visão
                  </p>
                  <Link
                    href="/projetos"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                  >
                    Criar novo workspace
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {visibleWorkspaces.map((project) => {
                    const st = PROJECT_STATUS_MAP[project.status];
                    const overdue = isProjectOverdue(
                      project.dueDate,
                      project.status
                    );
                    const pct =
                      project.tasksTotal > 0
                        ? Math.round(
                            (project.tasksCompleted / project.tasksTotal) * 100
                          )
                        : 0;

                    return (
                      <article
                        key={project.id}
                        className="flex flex-col justify-between rounded-xl border border-[#E6E6E0] bg-white p-4 transition-colors duration-150 hover:border-[#D5D5CC]"
                      >
                        <div>
                          {/* Header do Workspace */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <Link
                                href={`/projetos/${project.id}`}
                                className="block truncate text-[15px] font-semibold text-[#141413] transition-colors hover:text-[#0F766E]"
                              >
                                {project.name}
                              </Link>
                              <p className="mt-0.5 truncate text-xs text-[#86867E]">
                                {project.clientCompany}
                                {project.ownerName
                                  ? ` · ${getFirstName(project.ownerName)}`
                                  : ""}
                              </p>
                            </div>

                            <select
                              aria-label={`Etapa de ${project.name}`}
                              value={project.status}
                              onChange={(e) =>
                                handleQuickProjectStatus(
                                  project.id,
                                  e.target.value as ProjectStatus
                                )
                              }
                              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium focus:outline-none ${st.badgeClass}`}
                            >
                              {PROJECT_STAGE_OPTIONS.map((opt) => (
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

                          {/* Foco atual em 1 linha limpa */}
                          {project.nextDelivery ? (
                            <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#575751]">
                              {project.nextDelivery}
                            </p>
                          ) : null}

                          {/* Próximas tarefas com check direto de 1 clique */}
                          <div className="mt-3.5 border-t border-[#F1F1ED] pt-3">
                            {project.nextTasks.length === 0 ? (
                              <p className="text-xs text-[#86867E]">
                                Tudo em dia neste workspace.
                              </p>
                            ) : (
                              <ul className="space-y-1.5">
                                {project.nextTasks.slice(0, 3).map((t) => {
                                  const tOverdue = isTaskOverdue(
                                    t.dueDate,
                                    t.status
                                  );
                                  return (
                                    <li
                                      key={t.id}
                                      className="group flex items-start gap-2 text-xs"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => handleCompleteTask(t.id)}
                                        title="Concluir tarefa"
                                        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#D5D5CC] text-transparent transition-colors hover:border-[#0F766E] hover:bg-[#F0FDFA] hover:text-[#0F766E]"
                                      >
                                        <Check className="h-2.5 w-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openTaskInDrawer(t)}
                                        className="min-w-0 flex-1 truncate text-left text-[#141413] transition-colors hover:text-[#0F766E]"
                                      >
                                        {t.title}
                                      </button>
                                      <span
                                        className={`shrink-0 text-[11px] tabular-nums ${
                                          tOverdue
                                            ? "font-medium text-rose-600"
                                            : "text-[#86867E]"
                                        }`}
                                      >
                                        {t.assigneeName
                                          ? getFirstName(t.assigneeName)
                                          : ""}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        </div>

                        {/* Rodapé do Workspace */}
                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#F1F1ED] pt-3 text-[11px] text-[#86867E]">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#F1F1ED]">
                              <div
                                className="h-full rounded-full bg-[#0F766E] transition-all duration-200"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="tabular-nums text-[#575751]">
                              {project.tasksCompleted}/{project.tasksTotal}
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            {project.dueDate ? (
                              <span
                                className={`inline-flex items-center gap-1 tabular-nums ${
                                  overdue
                                    ? "font-semibold text-rose-600"
                                    : "text-[#86867E]"
                                }`}
                              >
                                <Calendar className="h-3 w-3" />
                                {formatDate(project.dueDate)}
                              </span>
                            ) : null}
                            <Link
                              href={`/projetos/${project.id}`}
                              className="font-medium text-[#0F766E] hover:underline"
                            >
                              Abrir
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Follow-ups comerciais em faixa enxuta (só aparece quando existem) */}
            {data.commercial.upcomingFollowUps.length > 0 ? (
              <section className="rounded-xl border border-[#E6E6E0] bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                    <Target className="h-4 w-4 text-amber-600" />
                    Próximos follow-ups comerciais
                  </h2>
                  <Link
                    href="/comercial/pipeline"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                  >
                    Ver funil
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="divide-y divide-[#F1F1ED]">
                  {data.commercial.upcomingFollowUps.slice(0, 4).map((f) => {
                    const st = LEAD_STAGE_MAP[f.stage];
                    return (
                      <Link
                        key={f.id}
                        href={`/comercial/leads?q=${encodeURIComponent(f.company)}`}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs transition-colors first:pt-0 last:pb-0 hover:text-[#0F766E]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#141413]">
                            {f.company}
                          </span>
                          <span className="mx-1.5 text-[#D5D5CC]">·</span>
                          <span className="text-[#575751]">
                            {f.nextAction || "Retomar contato"}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                          <span className="tabular-nums text-[#86867E]">
                            {formatDate(f.nextFollowUpAt)}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>

          {/* DIREITA (32%, sticky): Minha Fila Rápida */}
          <aside className="rounded-xl border border-[#E6E6E0] bg-white p-4 lg:sticky lg:top-[76px] lg:col-span-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#141413]">
                Fila rápida
              </h2>
              <Link
                href="/tarefas"
                className="text-xs font-medium text-[#0F766E] hover:underline"
              >
                Ver todas ({data.tasks.pendingTasksCount})
              </Link>
            </div>

            {/* Abas Minhas / Equipe / Atrasadas */}
            <div className="mt-3 grid grid-cols-3 rounded-lg bg-[#F1F1ED] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setQueueTab("mine")}
                className={`rounded-md py-1.5 transition-colors duration-150 ${
                  queueTab === "mine"
                    ? "bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.06)]"
                    : "text-[#575751] hover:text-[#141413]"
                }`}
              >
                Minhas
              </button>
              <button
                type="button"
                onClick={() => setQueueTab("team")}
                className={`rounded-md py-1.5 transition-colors duration-150 ${
                  queueTab === "team"
                    ? "bg-white text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.06)]"
                    : "text-[#575751] hover:text-[#141413]"
                }`}
              >
                Equipe
              </button>
              <button
                type="button"
                onClick={() => setQueueTab("overdue")}
                className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition-colors duration-150 ${
                  queueTab === "overdue"
                    ? "bg-white text-rose-600 shadow-[0_1px_2px_rgba(20,20,19,0.06)]"
                    : "text-[#575751] hover:text-[#141413]"
                }`}
              >
                Atrasadas
                {data.tasks.overdueTasksCount > 0 ? (
                  <span className="tabular-nums text-[10px] font-semibold">
                    ({data.tasks.overdueTasksCount})
                  </span>
                ) : null}
              </button>
            </div>

            {/* Subfiltro por pessoa na aba Equipe */}
            {queueTab === "team" && assigneeNames.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setTeamMemberFilter("all")}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    teamMemberFilter === "all"
                      ? "bg-[#141413] text-white"
                      : "bg-[#F3F3EF] text-[#575751] hover:text-[#141413]"
                  }`}
                >
                  Todos
                </button>
                {assigneeNames.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setTeamMemberFilter(name)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      teamMemberFilter === name
                        ? "bg-[#141413] text-white"
                        : "bg-[#F3F3EF] text-[#575751] hover:text-[#141413]"
                    }`}
                  >
                    {getFirstName(name)}
                  </button>
                ))}
              </div>
            ) : null}

            {/* Quick-Add inline */}
            <form onSubmit={handleQuickAddTask} className="mt-3 flex gap-1.5">
              <input
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Adicionar tarefa e apertar Enter..."
                className="flex-1 rounded-lg border border-[#E6E6E0] bg-[#F7F7F5] px-2.5 py-1.5 text-xs text-[#141413] placeholder:text-[#86867E] transition-colors focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={creatingQuick || !quickTitle.trim()}
                title="Criar tarefa"
                className="inline-flex items-center justify-center rounded-lg bg-[#0F766E] px-2.5 py-1.5 text-white transition-colors hover:bg-[#115E59] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>

            {/* Lista de tarefas da fila */}
            <div className="mt-3 divide-y divide-[#F1F1ED]">
              {queueTasks.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-xs font-medium text-[#575751]">
                    {queueTab === "overdue"
                      ? "Nenhuma tarefa atrasada."
                      : "Fila limpa por aqui."}
                  </p>
                  <p className="mt-1 text-[11px] text-[#86867E]">
                    Use o campo acima para capturar uma nova tarefa.
                  </p>
                </div>
              ) : (
                queueTasks.map((t) => {
                  const overdue = isTaskOverdue(t.dueDate, t.status);
                  const highPrio =
                    t.priority === "urgente" || t.priority === "alta";
                  return (
                    <div
                      key={t.id}
                      className="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-0"
                    >
                      <button
                        type="button"
                        onClick={() => handleCompleteTask(t.id)}
                        title="Marcar como concluída"
                        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#D5D5CC] text-transparent transition-colors hover:border-[#0F766E] hover:bg-[#F0FDFA] hover:text-[#0F766E]"
                      >
                        <Check className="h-2.5 w-2.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openTaskInDrawer(t)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="line-clamp-2 text-xs font-medium leading-snug text-[#141413] hover:text-[#0F766E]">
                          {t.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#86867E]">
                          <span className="truncate">
                            {t.projectName || "Interno"}
                          </span>
                          {queueTab !== "mine" && t.assigneeName ? (
                            <span>· {getFirstName(t.assigneeName)}</span>
                          ) : null}
                          {t.dueDate ? (
                            <span
                              className={`inline-flex items-center gap-0.5 tabular-nums ${
                                overdue ? "font-semibold text-rose-600" : ""
                              }`}
                            >
                              {overdue ? (
                                <AlertCircle className="h-2.5 w-2.5" />
                              ) : null}
                              {formatDate(t.dueDate)}
                            </span>
                          ) : null}
                        </div>
                      </button>

                      {highPrio ? (
                        <span
                          title={
                            t.priority === "urgente"
                              ? "Prioridade urgente"
                              : "Prioridade alta"
                          }
                          className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                            t.priority === "urgente"
                              ? "bg-rose-500"
                              : "bg-amber-500"
                          }`}
                        />
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Drawer lateral para editar qualquer tarefa sem sair do Dashboard */}
      <TaskDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        task={selectedTask}
        projects={simpleProjects}
        users={users}
        onSaved={() => void loadDashboard(true)}
      />
    </div>
  );
}
