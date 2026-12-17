"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Compass,
  FolderKanban,
  GripVertical,
  Kanban,
  Layers,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  ROUTINE_FREQUENCIES,
  TASK_CATEGORIES,
  TASK_CATEGORY_MAP,
  TASK_PRIORITIES,
  TASK_PRIORITY_MAP,
  TASK_STATUSES,
  TASK_STATUS_MAP,
  WEEKDAYS_PT,
} from "@/lib/constants";
import type {
  RoutineFrequency,
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from "@/db/schema";
import { formatDate, isTaskOverdue } from "@/lib/format";
import {
  fetchJsonCached,
  getCachedJson,
  invalidateApiCache,
} from "@/lib/client-cache";
import { Modal } from "@/components/Modal";
import { TaskDrawer } from "@/components/TaskDrawer";
import type { SimpleProject, TaskRecord } from "@/components/TaskFormModal";
import type { SimpleUser } from "@/components/LeadFormModal";
import type { SimpleClient } from "@/components/ProjectFormModal";

type DisplayMode = "kanban" | "by_project" | "list" | "rotinas";
type QuickScope = "all" | "mine" | "week" | "overdue";

interface RoutineItem {
  id: string;
  title: string;
  description: string | null;
  category: TaskCategory;
  priority: TaskPriority;
  frequency: RoutineFrequency;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  assigneeId: string | null;
  assigneeName: string | null;
  strategicGoalId: string | null;
  strategicGoalTitle: string | null;
  active: boolean;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgente: 0,
  alta: 1,
  media: 2,
  baixa: 3,
};

const NEXT_STATUS: Record<TaskStatus, TaskStatus | null> = {
  a_fazer: "em_andamento",
  em_andamento: "revisao",
  revisao: "concluido",
  concluido: null,
};

const COLUMN_STYLES: Record<
  TaskStatus,
  { headerBg: string; countBg: string; ring: string }
> = {
  a_fazer: {
    headerBg: "bg-slate-100/80 border-slate-200/80",
    countBg: "bg-white text-slate-700",
    ring: "ring-slate-400/50 bg-slate-100/60",
  },
  em_andamento: {
    headerBg: "bg-blue-50/80 border-blue-200/70",
    countBg: "bg-white text-blue-700",
    ring: "ring-blue-400/60 bg-blue-50/50",
  },
  revisao: {
    headerBg: "bg-violet-50/80 border-violet-200/70",
    countBg: "bg-white text-violet-700",
    ring: "ring-violet-400/60 bg-violet-50/50",
  },
  concluido: {
    headerBg: "bg-emerald-50/80 border-emerald-200/70",
    countBg: "bg-white text-emerald-700",
    ring: "ring-emerald-400/60 bg-emerald-50/50",
  },
};

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getFirstName(name: string | null | undefined): string {
  if (!name) return "Sem resp.";
  return name.trim().split(/\s+/)[0];
}

export default function TarefasPage() {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [projects, setProjects] = useState<SimpleProject[]>([]);
  const [clients, setClients] = useState<SimpleClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [displayMode, setDisplayMode] = useState<DisplayMode>("kanban");
  const [scope, setScope] = useState<QuickScope>("all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all"); // "all" | "unassigned" | userId

  // Drag & Drop + inline quick add
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [quickAddCol, setQuickAddCol] = useState<TaskStatus | null>(null);
  const [quickAddTitle, setQuickAddTitle] = useState("");
  const [quickAdding, setQuickAdding] = useState(false);

  // Routines
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [routineModalOpen, setRoutineModalOpen] = useState(false);
  const [rTitle, setRTitle] = useState("");
  const [rDesc, setRDesc] = useState("");
  const [rCategory, setRCategory] = useState<TaskCategory>("operacional");
  const [rPriority, setRPriority] = useState<TaskPriority>("media");
  const [rFreq, setRFreq] = useState<RoutineFrequency>("semanal");
  const [rDayOfWeek, setRDayOfWeek] = useState("1");
  const [rDayOfMonth, setRDayOfMonth] = useState("1");
  const [rAssigneeId, setRAssigneeId] = useState("");
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [syncingRoutines, setSyncingRoutines] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Task Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [defaultModalStatus, setDefaultModalStatus] =
    useState<TaskStatus>("a_fazer");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q) setSearch(q);
  }, []);

  const loadData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (scope !== "all") qs.set("view", scope);
    if (search.trim()) qs.set("search", search.trim());
    if (categoryFilter !== "all") qs.set("category", categoryFilter);
    if (priorityFilter !== "all") qs.set("priority", priorityFilter);
    if (projectFilter !== "all") qs.set("projectId", projectFilter);
    if (
      assigneeFilter !== "all" &&
      assigneeFilter !== "unassigned" &&
      scope !== "mine"
    ) {
      qs.set("assigneeId", assigneeFilter);
    }
    const url = `/api/tasks?${qs.toString()}`;

    const cached = getCachedJson<{ tasks: TaskRecord[] }>(url);
    if (cached) {
      setTasks(cached.tasks ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [tasksData, usersData, projData, clientsData, routinesData] =
        await Promise.all([
          fetchJsonCached<{ tasks: TaskRecord[] }>(url, {
            force: Boolean(cached),
          }),
          fetchJsonCached<{ users: SimpleUser[] }>("/api/users", {
            maxAgeMs: 60_000,
          }).catch(() => null),
          fetchJsonCached<{ projects: SimpleProject[] }>("/api/projects", {
            maxAgeMs: 45_000,
          }).catch(() => null),
          fetchJsonCached<{ clients: SimpleClient[] }>("/api/clients", {
            maxAgeMs: 45_000,
          }).catch(() => null),
          fetchJsonCached<{ routines: RoutineItem[] }>("/api/routines", {
            maxAgeMs: 30_000,
          }).catch(() => null),
        ]);

      setTasks(tasksData.tasks ?? []);
      if (usersData) setUsers(usersData.users ?? []);
      if (projData) setProjects(projData.projects ?? []);
      if (clientsData) setClients(clientsData.clients ?? []);
      if (routinesData) setRoutines(routinesData.routines ?? []);
    } catch (err) {
      if (!cached) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar tarefas."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [
    scope,
    search,
    categoryFilter,
    priorityFilter,
    projectFilter,
    assigneeFilter,
  ]);

  useEffect(() => {
    const onExternalUpdate = () => void loadData();
    window.addEventListener("valemind:data-updated", onExternalUpdate);
    return () =>
      window.removeEventListener("valemind:data-updated", onExternalUpdate);
  }, [loadData]);

  useEffect(() => {
    if (!search.trim()) {
      void loadData();
      return;
    }
    const timer = setTimeout(loadData, 150);
    return () => clearTimeout(timer);
  }, [loadData, search]);

  const visibleTasks = useMemo(() => {
    const filtered =
      assigneeFilter === "unassigned"
        ? tasks.filter((t) => !t.assigneeId)
        : tasks;

    return [...filtered].sort((a, b) => {
      const aOver = isTaskOverdue(a.dueDate, a.status) ? 0 : 1;
      const bOver = isTaskOverdue(b.dueDate, b.status) ? 0 : 1;
      if (aOver !== bOver) return aOver - bOver;

      const pa = PRIORITY_RANK[a.priority] ?? 2;
      const pb = PRIORITY_RANK[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;

      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return a.title.localeCompare(b.title);
    });
  }, [tasks, assigneeFilter]);

  const tasksByStatus = useMemo(() => {
    const map: Record<TaskStatus, TaskRecord[]> = {
      a_fazer: [],
      em_andamento: [],
      revisao: [],
      concluido: [],
    };
    for (const t of visibleTasks) {
      map[t.status]?.push(t);
    }
    return map;
  }, [visibleTasks]);

  const metrics = useMemo(() => {
    const open = visibleTasks.filter((t) => t.status !== "concluido").length;
    const inProgress = visibleTasks.filter(
      (t) => t.status === "em_andamento" || t.status === "revisao"
    ).length;
    const overdue = visibleTasks.filter((t) =>
      isTaskOverdue(t.dueDate, t.status)
    ).length;
    const done = visibleTasks.filter((t) => t.status === "concluido").length;
    return { open, inProgress, overdue, done };
  }, [visibleTasks]);

  const hasActiveFilters =
    scope !== "all" ||
    search.trim() !== "" ||
    categoryFilter !== "all" ||
    priorityFilter !== "all" ||
    projectFilter !== "all" ||
    assigneeFilter !== "all";

  function clearFilters() {
    setScope("all");
    setSearch("");
    setCategoryFilter("all");
    setPriorityFilter("all");
    setProjectFilter("all");
    setAssigneeFilter("all");
  }

  async function handleQuickStatus(taskId: string, status: TaskStatus) {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status } : t))
    );
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    invalidateApiCache("/api/tasks");
    invalidateApiCache("/api/dashboard");
    invalidateApiCache("/api/strategic");
    if (!res.ok) loadData();
  }

  async function handleInlineQuickAdd(status: TaskStatus) {
    const title = quickAddTitle.trim();
    if (!title || quickAdding) return;
    setQuickAdding(true);
    try {
      const selectedProject =
        projectFilter !== "all"
          ? projects.find((p) => p.id === projectFilter)
          : null;
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          status,
          priority:
            priorityFilter !== "all"
              ? (priorityFilter as TaskPriority)
              : "media",
          category:
            categoryFilter !== "all"
              ? (categoryFilter as TaskCategory)
              : "operacional",
          projectId: selectedProject?.id ?? null,
          clientId: selectedProject?.clientId ?? null,
          assigneeId:
            assigneeFilter !== "all" && assigneeFilter !== "unassigned"
              ? assigneeFilter
              : null,
        }),
      });
      if (res.ok) {
        setQuickAddTitle("");
        setQuickAddCol(null);
        invalidateApiCache("/api/tasks");
        invalidateApiCache("/api/dashboard");
        loadData();
      }
    } finally {
      setQuickAdding(false);
    }
  }

  async function handleDelete(task: TaskRecord) {
    if (!confirm(`Excluir a tarefa "${task.title}"?`)) return;
    const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
    if (res.ok) {
      invalidateApiCache("/api/tasks");
      invalidateApiCache("/api/dashboard");
      invalidateApiCache("/api/strategic");
      loadData();
    }
  }

  async function handleCreateRoutine(e: React.FormEvent) {
    e.preventDefault();
    if (!rTitle.trim()) return;
    setSavingRoutine(true);
    try {
      const res = await fetch("/api/routines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: rTitle.trim(),
          description: rDesc.trim() || null,
          category: rCategory,
          priority: rPriority,
          frequency: rFreq,
          dayOfWeek: rFreq === "semanal" ? Number(rDayOfWeek) : null,
          dayOfMonth: rFreq === "mensal" ? Number(rDayOfMonth) : null,
          assigneeId: rAssigneeId || null,
          active: true,
        }),
      });
      if (res.ok) {
        setRoutineModalOpen(false);
        setRTitle("");
        setRDesc("");
        invalidateApiCache("/api/routines");
        invalidateApiCache("/api/tasks");
        loadData();
      }
    } finally {
      setSavingRoutine(false);
    }
  }

  async function handleToggleRoutine(routine: RoutineItem) {
    await fetch(`/api/routines/${routine.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !routine.active }),
    });
    invalidateApiCache("/api/routines");
    invalidateApiCache("/api/tasks");
    loadData();
  }

  async function handleDeleteRoutine(routine: RoutineItem) {
    if (!confirm(`Excluir a rotina "${routine.title}"?`)) return;
    const res = await fetch(`/api/routines/${routine.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      invalidateApiCache("/api/routines");
      loadData();
    }
  }

  async function handleGenerateRoutinesNow() {
    setSyncingRoutines(true);
    setSyncMessage(null);
    try {
      const res = await fetch("/api/routines/generate", { method: "POST" });
      if (res.ok) {
        const json = await res.json();
        setSyncMessage(
          json.generated > 0
            ? `${json.generated} nova(s) tarefa(s) de rotina gerada(s) sem duplicação.`
            : "Todas as rotinas do período já estão geradas (sem duplicações)."
        );
        invalidateApiCache("/api/tasks");
        loadData();
      }
    } finally {
      setSyncingRoutines(false);
    }
  }

  const groupedByProject = useMemo(() => {
    return visibleTasks.reduce<
      {
        key: string;
        label: string;
        projectId: string | null;
        items: TaskRecord[];
      }[]
    >((groups, task) => {
      const key = task.projectId ?? "__internal__";
      const label = task.projectName
        ? `${task.projectName}${task.clientCompany ? ` (${task.clientCompany})` : ""}`
        : "Operação Interna (sem projeto)";
      let group = groups.find((g) => g.key === key);
      if (!group) {
        group = { key, label, projectId: task.projectId, items: [] };
        groups.push(group);
      }
      group.items.push(task);
      return groups;
    }, []);
  }, [visibleTasks]);

  function openNewTaskModal(status: TaskStatus = "a_fazer") {
    setEditingTask(null);
    setDefaultModalStatus(status);
    setFormOpen(true);
  }

  function renderKanbanCard(task: TaskRecord) {
    const pr = TASK_PRIORITY_MAP[task.priority];
    const overdue = isTaskOverdue(task.dueDate, task.status);
    const done = task.status === "concluido";
    const nextStatus = NEXT_STATUS[task.status];
    const isDragging = draggingId === task.id;

    return (
      <div
        key={task.id}
        draggable
        onDragStart={(e) => {
          setDraggingId(task.id);
          e.dataTransfer.setData("text/plain", task.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDragOverCol(null);
        }}
        className={`group relative rounded-xl border border-[#E6E6E0] bg-white p-3 transition-colors duration-150 hover:border-[#D5D5CC] ${
          isDragging ? "opacity-40 scale-[0.98]" : ""
        } ${done ? "opacity-75" : ""}`}
      >
        {/* Top row: project chip + quick hover actions */}
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 group-hover:text-slate-400" />
            {task.projectId && task.projectName ? (
              <Link
                href={`/projetos/${task.projectId}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex max-w-[175px] items-center gap-1 truncate rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
              >
                <FolderKanban className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{task.projectName}</span>
              </Link>
            ) : (
              <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                Interno
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition">
            <button
              type="button"
              onClick={() => {
                setEditingTask(task);
                setFormOpen(true);
              }}
              title="Editar tarefa"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleDelete(task)}
              title="Excluir tarefa"
              className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Title + clean 2-line description preview (click to edit) */}
        <button
          type="button"
          onClick={() => {
            setEditingTask(task);
            setFormOpen(true);
          }}
          className="block w-full text-left"
        >
          <p
            className={`text-[13px] font-semibold leading-snug ${
              done
                ? "text-slate-400 line-through"
                : "text-slate-900 group-hover:text-indigo-700"
            }`}
          >
            {task.title}
          </p>
          {task.description ? (
            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
              {task.description}
            </p>
          ) : null}
        </button>

        {/* Subtle tags */}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {task.category ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${TASK_CATEGORY_MAP[task.category].badgeClass}`}
            >
              {TASK_CATEGORY_MAP[task.category].label}
            </span>
          ) : null}
          {task.priority === "urgente" || task.priority === "alta" ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${pr.badgeClass}`}
            >
              {pr.label}
            </span>
          ) : null}
          {task.routineId ? (
            <span
              title="Tarefa gerada por rotina recorrente"
              className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
            >
              <Repeat className="h-2.5 w-2.5" />
              Rotina
            </span>
          ) : null}
        </div>

        {/* Footer: Due date + Assignee + Quick advance / complete */}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
          <div className="flex items-center gap-1.5">
            {task.dueDate ? (
              overdue ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                  <AlertTriangle className="h-3 w-3" />
                  {formatDate(task.dueDate)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Calendar className="h-3 w-3 text-slate-400" />
                  {formatDate(task.dueDate)}
                </span>
              )
            ) : (
              <span className="text-[11px] text-slate-400">Sem prazo</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {task.assigneeName ? (
              <span
                title={task.assigneeName}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-1 pr-2 text-[11px] font-medium text-slate-700"
              >
                <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full bg-indigo-600 text-[9px] font-bold text-white">
                  {getInitials(task.assigneeName)}
                </span>
                {getFirstName(task.assigneeName)}
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">—</span>
            )}

            {nextStatus ? (
              <button
                type="button"
                onClick={() => handleQuickStatus(task.id, nextStatus)}
                title={`Mover para ${TASK_STATUS_MAP[nextStatus].label}`}
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleQuickStatus(task.id, "a_fazer")}
                title="Reabrir tarefa"
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 hover:bg-slate-100 hover:text-slate-600"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  function renderTaskRow(task: TaskRecord) {
    const st = TASK_STATUS_MAP[task.status];
    const pr = TASK_PRIORITY_MAP[task.priority];
    const overdue = isTaskOverdue(task.dueDate, task.status);
    const done = task.status === "concluido";

    return (
      <tr key={task.id} className="transition hover:bg-slate-50/70">
        <td className="px-4 py-3.5 align-top">
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              onClick={() =>
                handleQuickStatus(task.id, done ? "a_fazer" : "concluido")
              }
              title={done ? "Reabrir tarefa" : "Marcar como concluída"}
              className={`mt-0.5 rounded-full transition ${
                done
                  ? "text-emerald-600 hover:text-slate-400"
                  : "text-slate-300 hover:text-emerald-600"
              }`}
            >
              <CheckCircle2 className="h-4.5 w-4.5" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p
                  className={`font-semibold ${
                    done ? "text-slate-400 line-through" : "text-slate-900"
                  }`}
                >
                  {task.title}
                </p>
                {task.category ? (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${TASK_CATEGORY_MAP[task.category].badgeClass}`}
                  >
                    {TASK_CATEGORY_MAP[task.category].label}
                  </span>
                ) : null}
                {task.routineId ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    <Repeat className="h-2.5 w-2.5" />
                    Rotina
                  </span>
                ) : null}
              </div>
              {task.description ? (
                <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                  {task.description}
                </p>
              ) : null}
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {task.projectId && task.projectName ? (
                  <Link
                    href={`/projetos/${task.projectId}`}
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                  >
                    <FolderKanban className="h-3 w-3" />
                    {task.projectName}
                  </Link>
                ) : (
                  <span className="text-slate-400">Operação Interna</span>
                )}
                {task.clientId && task.clientCompany ? (
                  <Link
                    href={`/clientes/${task.clientId}`}
                    className="text-slate-500 hover:underline"
                  >
                    · {task.clientCompany}
                  </Link>
                ) : null}
                {task.strategicGoalTitle ? (
                  <Link
                    href="/planejamento"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:underline"
                  >
                    <Compass className="h-3 w-3" />
                    {task.strategicGoalTitle}
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </td>
        <td className="px-4 py-3.5 align-top">
          <select
            value={task.status}
            onChange={(e) =>
              handleQuickStatus(task.id, e.target.value as TaskStatus)
            }
            className={`rounded-full border px-2.5 py-1 text-xs font-medium focus:outline-none ${st.badgeClass}`}
          >
            {TASK_STATUSES.map((opt) => (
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
        <td className="px-4 py-3.5 align-top">
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${pr.badgeClass}`}
          >
            {pr.label}
          </span>
        </td>
        <td className="px-4 py-3.5 align-top text-xs">
          {overdue ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">
              <AlertTriangle className="h-3 w-3" />
              {formatDate(task.dueDate)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-slate-700">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {formatDate(task.dueDate)}
            </span>
          )}
        </td>
        <td className="px-4 py-3.5 align-top text-xs font-medium text-slate-700">
          <span className="inline-flex items-center gap-1">
            <User className="h-3.5 w-3.5 text-slate-400" />
            {task.assigneeName || "Sem resp."}
          </span>
        </td>
        <td className="px-4 py-3.5 align-top text-right">
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setEditingTask(task);
                setFormOpen(true);
              }}
              title="Editar tarefa"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDelete(task)}
              title="Excluir tarefa"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Display Mode Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tarefas e Operação
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Arraste cartões entre colunas ou filtre por pessoa e projeto em 1 clique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switcher */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            {(
              [
                { id: "kanban", label: "Kanban", icon: Kanban },
                { id: "by_project", label: "Projetos", icon: Layers },
                { id: "list", label: "Lista", icon: List },
                { id: "rotinas", label: "Rotinas", icon: Repeat },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = displayMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDisplayMode(m.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {m.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => openNewTaskModal("a_fazer")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Nova Tarefa
          </button>
        </div>
      </div>

      {/* Quick Filters & Person Chips */}
      {displayMode !== "rotinas" ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          {/* Row 1: Quick scopes + Person avatar chips */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: `Todas (${metrics.open} abertas)` },
                  { id: "mine", label: "Minhas" },
                  { id: "week", label: "Esta semana" },
                  {
                    id: "overdue",
                    label: `Atrasadas (${metrics.overdue})`,
                    danger: metrics.overdue > 0,
                  },
                ] as {
                  id: QuickScope;
                  label: string;
                  danger?: boolean;
                }[]
              ).map((s) => {
                const active = scope === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setScope(s.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? s.danger
                          ? "bg-rose-600 text-white"
                          : "bg-indigo-600 text-white"
                        : s.danger
                          ? "bg-rose-50 text-rose-700 hover:bg-rose-100"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>

            {/* Person filter pills */}
            {scope !== "mine" ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[11px] font-medium text-slate-400">
                  Pessoa:
                </span>
                <button
                  type="button"
                  onClick={() => setAssigneeFilter("all")}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    assigneeFilter === "all"
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  Todos
                </button>
                {users.map((u) => {
                  const active = assigneeFilter === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() =>
                        setAssigneeFilter(active ? "all" : u.id)
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pl-1 pr-2.5 text-xs font-medium transition ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-indigo-100 text-indigo-700"
                        }`}
                      >
                        {getInitials(u.name)}
                      </span>
                      {getFirstName(u.name)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    setAssigneeFilter(
                      assigneeFilter === "unassigned" ? "all" : "unassigned"
                    )
                  }
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    assigneeFilter === "unassigned"
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                  }`}
                >
                  Sem resp.
                </button>
              </div>
            ) : null}
          </div>

          {/* Row 2: Search + Project + Category + Priority */}
          <div className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tarefa, projeto ou cliente..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
              >
                <option value="all">Todos os projetos</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
              >
                <option value="all">Categoria</option>
                {TASK_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
              >
                <option value="all">Prioridade</option>
                {TASK_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-end md:col-span-1">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  title="Limpar filtros"
                  className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Limpar
                </button>
              ) : (
                <span className="text-xs font-medium text-slate-400">
                  {visibleTasks.length} itens
                </span>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Content area */}
      {displayMode === "rotinas" ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Rotinas Recorrentes Automáticas ({routines.length})
              </h2>
              <p className="text-xs text-slate-500">
                Gera tarefas semanais e mensais automaticamente sem duplicações
                usando chave única por período.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateRoutinesNow}
                disabled={syncingRoutines}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncingRoutines ? "animate-spin" : ""}`}
                />
                Sincronizar período
              </button>
              <button
                type="button"
                onClick={() => setRoutineModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Nova Rotina
              </button>
            </div>
          </div>

          {syncMessage ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {syncMessage}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {routines.map((r) => {
              const cat = TASK_CATEGORY_MAP[r.category];
              const pr = TASK_PRIORITY_MAP[r.priority];
              const scheduleLabel =
                r.frequency === "semanal"
                  ? `Toda ${WEEKDAYS_PT.find((w) => w.value === r.dayOfWeek)?.label ?? "Segunda-feira"}`
                  : `Todo dia ${r.dayOfMonth ?? 1} do mês`;
              return (
                <div
                  key={r.id}
                  className={`rounded-2xl border bg-white p-4 shadow-xs ${
                    r.active
                      ? "border-slate-200"
                      : "border-slate-200 opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                          <Repeat className="h-3 w-3" />
                          {scheduleLabel}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${cat.badgeClass}`}
                        >
                          {cat.label}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${pr.badgeClass}`}
                        >
                          {pr.label}
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-semibold text-slate-900">
                        {r.title}
                      </h3>
                      {r.description ? (
                        <p className="mt-1 text-xs text-slate-500">
                          {r.description}
                        </p>
                      ) : null}
                      <p className="mt-2 text-[11px] text-slate-500">
                        Responsável:{" "}
                        <strong>{r.assigneeName || "Sem atribuição"}</strong>
                        {r.strategicGoalTitle
                          ? ` · Meta: ${r.strategicGoalTitle}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleRoutine(r)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          r.active
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {r.active ? "Ativa" : "Pausada"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRoutine(r)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <Modal
            open={routineModalOpen}
            onClose={() => setRoutineModalOpen(false)}
            title="Nova Rotina Recorrente"
            description="Crie uma rotina semanal ou mensal que gera tarefas automaticamente sem duplicação."
            size="md"
          >
            <form onSubmit={handleCreateRoutine} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Título da rotina *
                </label>
                <input
                  required
                  value={rTitle}
                  onChange={(e) => setRTitle(e.target.value)}
                  placeholder="Ex.: Revisão de métricas comerciais"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Frequência
                  </label>
                  <select
                    value={rFreq}
                    onChange={(e) =>
                      setRFreq(e.target.value as RoutineFrequency)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {ROUTINE_FREQUENCIES.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                {rFreq === "semanal" ? (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Dia da semana
                    </label>
                    <select
                      value={rDayOfWeek}
                      onChange={(e) => setRDayOfWeek(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      {WEEKDAYS_PT.map((w) => (
                        <option key={w.value} value={w.value}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Dia do mês (1–28)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={28}
                      value={rDayOfMonth}
                      onChange={(e) => setRDayOfMonth(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Categoria
                  </label>
                  <select
                    value={rCategory}
                    onChange={(e) =>
                      setRCategory(e.target.value as TaskCategory)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Prioridade
                  </label>
                  <select
                    value={rPriority}
                    onChange={(e) =>
                      setRPriority(e.target.value as TaskPriority)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Responsável (opcional)
                </label>
                <select
                  value={rAssigneeId}
                  onChange={(e) => setRAssigneeId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Sem responsável</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Descrição
                </label>
                <textarea
                  rows={2}
                  value={rDesc}
                  onChange={(e) => setRDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setRoutineModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingRoutine}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
                >
                  {savingRoutine ? "Criando..." : "Salvar Rotina"}
                </button>
              </div>
            </form>
          </Modal>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {TASK_STATUSES.map((col) => (
            <div
              key={col.value}
              className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-slate-100/70"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error}
        </div>
      ) : displayMode === "kanban" ? (
        /* KANBAN BOARD */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {TASK_STATUSES.map((col) => {
            const colTasks = tasksByStatus[col.value] ?? [];
            const colStyle = COLUMN_STYLES[col.value];
            const isOver = dragOverCol === col.value;

            return (
              <div
                key={col.value}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverCol !== col.value) setDragOverCol(col.value);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.value) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const taskId =
                    e.dataTransfer.getData("text/plain") || draggingId;
                  setDragOverCol(null);
                  setDraggingId(null);
                  if (taskId) {
                    const existing = tasks.find((t) => t.id === taskId);
                    if (existing && existing.status !== col.value) {
                      void handleQuickStatus(taskId, col.value);
                    }
                  }
                }}
                className={`flex flex-col rounded-2xl border border-slate-200/90 bg-slate-50/70 transition ${
                  isOver ? `ring-2 ${colStyle.ring}` : ""
                }`}
              >
                {/* Column header */}
                <div
                  className={`flex items-center justify-between rounded-t-2xl border-b px-3.5 py-2.5 ${colStyle.headerBg}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${col.dotClass}`}
                    />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      {col.label}
                    </h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold shadow-2xs ${colStyle.countBg}`}
                    >
                      {colTasks.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewTaskModal(col.value)}
                    title={`Criar tarefa em ${col.label}`}
                    className="rounded-lg p-1 text-slate-500 transition hover:bg-white hover:text-slate-900"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {/* Cards container */}
                <div className="flex max-h-[calc(100vh-300px)] min-h-[220px] flex-1 flex-col gap-2.5 overflow-y-auto p-2.5">
                  {colTasks.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200/90 px-3 py-8 text-center">
                      <p className="text-xs font-medium text-slate-400">
                        {isOver
                          ? `Soltar em ${col.label}`
                          : "Arraste um cartão para cá"}
                      </p>
                    </div>
                  ) : (
                    colTasks.map(renderKanbanCard)
                  )}
                </div>

                {/* Inline quick add footer */}
                <div className="border-t border-slate-200/70 p-2">
                  {quickAddCol === col.value ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleInlineQuickAdd(col.value);
                      }}
                      className="space-y-1.5"
                    >
                      <input
                        autoFocus
                        value={quickAddTitle}
                        onChange={(e) => setQuickAddTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setQuickAddCol(null);
                            setQuickAddTitle("");
                          }
                        }}
                        placeholder="Título da tarefa..."
                        className="w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setQuickAddCol(null);
                            setQuickAddTitle("");
                          }}
                          className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-200/60"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={quickAdding || !quickAddTitle.trim()}
                          className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                        >
                          {quickAdding ? "Criando..." : "Adicionar"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddCol(col.value);
                        setQuickAddTitle("");
                      }}
                      className="flex w-full items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar cartão
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : visibleTasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <CheckSquare className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Nenhuma tarefa encontrada nesta visão
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Ajuste os filtros acima ou crie uma nova tarefa para a equipe.
          </p>
          <button
            type="button"
            onClick={() => openNewTaskModal("a_fazer")}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Criar tarefa
          </button>
        </div>
      ) : displayMode === "by_project" ? (
        <div className="space-y-5">
          {groupedByProject.map((group) => (
            <div
              key={group.key}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                {group.projectId ? (
                  <Link
                    href={`/projetos/${group.projectId}`}
                    className="text-sm font-semibold text-slate-900 hover:text-indigo-600"
                  >
                    {group.label}
                  </Link>
                ) : (
                  <span className="text-sm font-semibold text-slate-900">
                    {group.label}
                  </span>
                )}
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                  {group.items.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                  <tbody className="divide-y divide-slate-100">
                    {group.items.map(renderTaskRow)}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Tarefa / Projeto</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Prioridade</th>
                  <th className="px-4 py-3">Prazo</th>
                  <th className="px-4 py-3">Responsável</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTasks.map(renderTaskRow)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <TaskDrawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={loadData}
        users={users}
        projects={projects}
        task={editingTask}
        defaultStatus={defaultModalStatus}
      />
    </div>
  );
}
