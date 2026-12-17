"use client";

import { useEffect, useState } from "react";
import { Calendar, CheckCircle2, Trash2, X } from "lucide-react";
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "@/lib/constants";
import type { TaskCategory, TaskPriority, TaskStatus } from "@/db/schema";
import { invalidateApiCache } from "@/lib/client-cache";
import type { SimpleProject, TaskRecord } from "@/components/TaskFormModal";
import type { SimpleUser } from "@/components/LeadFormModal";

export interface TaskDrawerProps {
  open: boolean;
  onClose: () => void;
  task?: Partial<TaskRecord> | null;
  defaultStatus?: TaskStatus;
  defaultProjectId?: string | null;
  defaultAssigneeId?: string | null;
  projects: SimpleProject[];
  users: SimpleUser[];
  onSaved: () => void;
  onDeleted?: () => void;
}

export function TaskDrawer({
  open,
  onClose,
  task,
  defaultStatus = "a_fazer",
  defaultProjectId = null,
  defaultAssigneeId = null,
  projects,
  users,
  onSaved,
  onDeleted,
}: TaskDrawerProps) {
  const isEdit = Boolean(task?.id);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>(defaultStatus);
  const [priority, setPriority] = useState<TaskPriority>("media");
  const [category, setCategory] = useState<TaskCategory>("operacional");
  const [projectId, setProjectId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setStatus(task?.status ?? defaultStatus);
    setPriority(task?.priority ?? "media");
    setCategory(task?.category ?? "operacional");
    setProjectId(task?.projectId ?? defaultProjectId ?? "");
    setAssigneeId(task?.assigneeId ?? defaultAssigneeId ?? "");
    setDueDate(task?.dueDate ?? "");
  }, [open, task, defaultStatus, defaultProjectId, defaultAssigneeId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Informe o título da tarefa.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const url = isEdit ? `/api/tasks/${task!.id}` : "/api/tasks";
      const method = isEdit ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          status,
          priority,
          category,
          projectId: projectId || null,
          assigneeId: assigneeId || null,
          dueDate: dueDate || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar a tarefa.");
        return;
      }
      invalidateApiCache("/api/tasks");
      invalidateApiCache("/api/dashboard");
      invalidateApiCache("/api/projects");
      invalidateApiCache("/api/strategic");
      onSaved();
      onClose();
    } catch {
      setError("Erro de conexão ao salvar tarefa.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!task?.id) return;
    if (!confirm(`Excluir a tarefa "${title}"?`)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      if (res.ok) {
        invalidateApiCache("/api/tasks");
        invalidateApiCache("/api/dashboard");
        invalidateApiCache("/api/projects");
        if (onDeleted) onDeleted();
        else onSaved();
        onClose();
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#141413]/25 transition-opacity"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Editar tarefa" : "Nova tarefa"}
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#E6E6E0] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E6E6E0] px-5 py-3.5">
          <div className="flex items-center gap-2">
            {isEdit ? (
              <button
                type="button"
                onClick={() =>
                  setStatus(status === "concluido" ? "a_fazer" : "concluido")
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  status === "concluido"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-[#E6E6E0] bg-white text-[#575751] hover:border-emerald-300 hover:text-emerald-700"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {status === "concluido" ? "Concluída" : "Marcar concluída"}
              </button>
            ) : (
              <h2 className="text-sm font-semibold text-[#141413]">
                Nova tarefa
              </h2>
            )}
          </div>
          <div className="flex items-center gap-1">
            {isEdit ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                title="Excluir tarefa"
                className="rounded-lg p-1.5 text-[#86867E] transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel"
              className="rounded-lg p-1.5 text-[#86867E] transition-colors hover:bg-[#F3F3EF] hover:text-[#141413]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col overflow-y-auto"
        >
          <div className="flex-1 space-y-5 p-5">
            {error ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            ) : null}

            <div>
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Título da tarefa..."
                className="w-full border-0 bg-transparent p-0 text-base font-semibold text-[#141413] placeholder:text-[#86867E] focus:outline-none focus:ring-0"
              />
            </div>

            <div>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notas, links, contexto ou critérios de entrega..."
                className="w-full resize-none rounded-xl border border-[#E6E6E0] bg-[#F7F7F5]/70 px-3 py-2.5 text-sm leading-relaxed text-[#141413] placeholder:text-[#86867E] transition-colors focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-3 border-t border-[#E6E6E0] pt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none"
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Prioridade
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Responsável
                  </label>
                  <select
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none"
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
                  <label className="mb-1 flex items-center gap-1 text-xs font-medium text-[#575751]">
                    <Calendar className="h-3 w-3 text-[#86867E]" />
                    Prazo
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-1.5 text-xs font-medium tabular-nums text-[#141413] focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Workspace / Projeto
                  </label>
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none"
                  >
                    <option value="">Interno / Geral</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#575751]">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TaskCategory)}
                    className="w-full rounded-lg border border-[#E6E6E0] bg-white px-2.5 py-2 text-xs font-medium text-[#141413] focus:border-[#0F766E] focus:outline-none"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#E6E6E0] bg-[#F7F7F5]/60 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#575751] transition-colors hover:bg-[#E6E6E0]/60 hover:text-[#141413]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
            >
              {saving
                ? "Salvando..."
                : isEdit
                  ? "Salvar alterações"
                  : "Criar tarefa"}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
