"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  Calendar,
  ExternalLink,
  KanbanSquare,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
} from "lucide-react";
import {
  INTERACTION_CHANNELS,
  LEAD_SOURCES,
  LEAD_STAGE_MAP,
  LEAD_STAGE_ORDER,
  LEAD_STAGES,
} from "@/lib/constants";
import type { LeadStage } from "@/db/schema";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { fetchJsonCached, getCachedJson, invalidateApiCache } from "@/lib/client-cache";
import { SectionTabs, COMMERCIAL_TABS } from "@/components/SectionTabs";
import { Modal } from "@/components/Modal";
import {
  LeadFormModal,
  type LeadRecord,
  type SimpleUser,
} from "@/components/LeadFormModal";
import { ConvertLeadModal } from "@/components/ConvertLeadModal";

export default function LeadsPage() {
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<LeadRecord | null>(null);
  const [convertingLead, setConvertingLead] = useState<LeadRecord | null>(null);

  // Histórico de interações por lead
  const [interactionLead, setInteractionLead] = useState<LeadRecord | null>(
    null
  );
  const [interactions, setInteractions] = useState<
    {
      id: string;
      channel: string;
      summary: string;
      nextStep: string | null;
      interactionDate: string;
      userName: string | null;
    }[]
  >([]);
  const [loadingInteractions, setLoadingInteractions] = useState(false);
  const [intChannel, setIntChannel] = useState("WhatsApp");
  const [intSummary, setIntSummary] = useState("");
  const [intNextStep, setIntNextStep] = useState("");
  const [savingInteraction, setSavingInteraction] = useState(false);

  async function openInteractions(lead: LeadRecord) {
    setInteractionLead(lead);
    setIntChannel("WhatsApp");
    setIntSummary("");
    setIntNextStep("");
    setLoadingInteractions(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/interactions`);
      if (res.ok) {
        const json = await res.json();
        setInteractions(json.interactions ?? []);
      }
    } finally {
      setLoadingInteractions(false);
    }
  }

  async function handleAddInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!interactionLead || !intSummary.trim()) return;
    setSavingInteraction(true);
    try {
      const res = await fetch(`/api/leads/${interactionLead.id}/interactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: intChannel,
          summary: intSummary.trim(),
          nextStep: intNextStep.trim() || null,
        }),
      });
      if (res.ok) {
        setIntSummary("");
        setIntNextStep("");
        invalidateApiCache("/api/leads");
        const listRes = await fetch(
          `/api/leads/${interactionLead.id}/interactions`
        );
        if (listRes.ok) {
          setInteractions((await listRes.json()).interactions ?? []);
        }
        loadData();
      }
    } finally {
      setSavingInteraction(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q) setSearch(q);
  }, []);

  const loadData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (stageFilter !== "all") qs.set("stage", stageFilter);
    if (ownerFilter !== "all") qs.set("ownerId", ownerFilter);
    if (sourceFilter !== "all") qs.set("source", sourceFilter);
    const url = `/api/leads?${qs.toString()}`;

    const cached = getCachedJson<{ leads: LeadRecord[] }>(url);
    if (cached) {
      setLeads(cached.leads ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [leadsData, usersData] = await Promise.all([
        fetchJsonCached<{ leads: LeadRecord[] }>(url, {
          force: Boolean(cached),
        }),
        fetchJsonCached<{ users: SimpleUser[] }>("/api/users", {
          maxAgeMs: 60_000,
        }).catch(() => null),
      ]);

      setLeads(leadsData.leads ?? []);
      if (usersData) setUsers(usersData.users ?? []);
    } catch (err) {
      if (!cached) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar leads."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [search, stageFilter, ownerFilter, sourceFilter]);

  useEffect(() => {
    if (!search.trim()) {
      void loadData();
      return;
    }
    const timer = setTimeout(loadData, 150);
    return () => clearTimeout(timer);
  }, [loadData, search]);

  async function handleQuickStageChange(leadId: string, newStage: LeadStage) {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, stage: newStage } : l))
    );
    const res = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: newStage }),
    });
    invalidateApiCache("/api/leads");
    invalidateApiCache("/api/dashboard");
    if (!res.ok) {
      loadData();
    }
  }

  async function handleDelete(lead: LeadRecord) {
    if (!confirm(`Excluir o lead "${lead.company}"? Esta ação não pode ser desfeita.`)) {
      return;
    }
    const res = await fetch(`/api/leads/${lead.id}`, { method: "DELETE" });
    if (res.ok) {
      invalidateApiCache("/api/leads");
      invalidateApiCache("/api/dashboard");
      loadData();
    }
  }

  const totalPotential = leads
    .filter((l) => l.stage !== "perdido")
    .reduce((acc, l) => acc + Number(l.potentialValue ?? 0), 0);

  const weightedPotential = leads
    .filter((l) => l.stage !== "perdido" && l.stage !== "fechado")
    .reduce((acc, l) => {
      const base = Number(l.potentialValue ?? l.potentialSetupValue ?? 0);
      const prob = (l.probability ?? 50) / 100;
      return acc + base * prob;
    }, 0);

  const currentYm = new Date().toISOString().slice(0, 7);
  const monthLeads = leads.filter((l) => l.createdAt.slice(0, 7) === currentYm);
  const commercialKpis = [
    { label: "Prospectadas (mês)", actual: monthLeads.length, target: 40 },
    {
      label: "Conversas",
      actual: monthLeads.filter(
        (l) => LEAD_STAGE_ORDER[l.stage] >= LEAD_STAGE_ORDER.respondeu
      ).length,
      target: 12,
    },
    {
      label: "Reuniões",
      actual: monthLeads.filter(
        (l) => LEAD_STAGE_ORDER[l.stage] >= LEAD_STAGE_ORDER.reuniao
      ).length,
      target: 4,
    },
    {
      label: "Propostas",
      actual: monthLeads.filter(
        (l) => LEAD_STAGE_ORDER[l.stage] >= LEAD_STAGE_ORDER.proposta
      ).length,
      target: 2,
    },
    {
      label: "Fechamentos",
      actual: leads.filter(
        (l) => l.stage === "fechado" && l.convertedAt?.slice(0, 7) === currentYm
      ).length,
      target: 1,
    },
  ];

  return (
    <div className="space-y-5">
      <SectionTabs items={COMMERCIAL_TABS} />

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#141413]">
            Leads
          </h1>
          <p className="mt-0.5 text-sm text-[#575751]">
            Prospecção comercial, follow-ups e conversão em Cliente + Workspace.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/comercial/pipeline"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <KanbanSquare className="h-4 w-4 text-slate-500" />
            Ver Pipeline
          </Link>
          <button
            type="button"
            onClick={() => {
              setEditingLead(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Novo Lead
          </button>
        </div>
      </div>

      {/* Indicadores Comerciais Mensais vs Metas 2027 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {commercialKpis.map((k) => {
          const pct = Math.min(100, Math.round((k.actual / k.target) * 100));
          return (
            <div
              key={k.label}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
            >
              <p className="text-[11px] font-medium text-slate-500">{k.label}</p>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-lg font-bold text-slate-900">
                  {k.actual}
                </span>
                <span className="text-[11px] text-slate-400">
                  Meta: {k.target}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600"
                  style={{ width: `${Math.max(pct, 4)}%` }}
                />
              </div>
            </div>
          );
        })}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 shadow-xs">
          <p className="text-[11px] font-medium text-emerald-800">
            Pipeline Ponderado
          </p>
          <p className="mt-1 text-base font-bold text-emerald-900">
            {formatCurrency(weightedPotential)}
          </p>
          <p className="mt-1 text-[11px] text-emerald-700">
            Bruto: {formatCurrency(totalPotential)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar empresa, contato, e-mail ou próxima ação..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="md:col-span-2">
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">Etapas</option>
            {LEAD_STAGES.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">Todos responsáveis</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">Origens</option>
            {LEAD_SOURCES.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <span>
          <strong className="text-slate-900">{leads.length}</strong>{" "}
          {leads.length === 1 ? "lead encontrado" : "leads encontrados"}
        </span>
        <span>
          Potencial somado (exceto perdidos):{" "}
          <strong className="text-slate-900">
            {formatCurrency(totalPotential)}
          </strong>
        </span>
      </div>

      {/* Table / States */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Carregando leads do banco...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error}
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Target className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Nenhum lead cadastrado
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Cadastre o primeiro lead para começar a acompanhar o funil comercial da ValeMind.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingLead(null);
              setFormOpen(true);
            }}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Cadastrar primeiro lead
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Empresa / Contato</th>
                  <th className="px-4 py-3">Etapa</th>
                  <th className="px-4 py-3">Valor potencial</th>
                  <th className="px-4 py-3">Próxima ação / Follow-up</th>
                  <th className="px-4 py-3">Responsável / Origem</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((lead) => {
                  const stageMeta = LEAD_STAGE_MAP[lead.stage];
                  return (
                    <tr
                      key={lead.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {lead.company}
                          </span>
                          {lead.existingClientCompany ? (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                              Cliente: {lead.existingClientCompany}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-500">
                          {lead.contactName}
                          {lead.phone ? ` · ${lead.phone}` : ""}
                        </div>
                        {lead.segment || lead.region || lead.portfolioCategoryName ? (
                          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
                            {lead.portfolioCategoryName ? (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                                {lead.portfolioCategoryName}
                              </span>
                            ) : null}
                            {lead.segment ? (
                              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800">
                                {lead.segment}
                              </span>
                            ) : null}
                            {lead.region ? (
                              <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-sky-800">
                                {lead.region}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <select
                          value={lead.stage}
                          onChange={(e) =>
                            handleQuickStageChange(
                              lead.id,
                              e.target.value as LeadStage
                            )
                          }
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium focus:outline-none ${stageMeta.badgeClass}`}
                        >
                          {LEAD_STAGES.map((st) => (
                            <option
                              key={st.value}
                              value={st.value}
                              className="bg-white text-slate-900"
                            >
                              {st.label}
                            </option>
                          ))}
                        </select>
                        {lead.convertedClientId ? (
                          <Link
                            href={`/clientes/${lead.convertedClientId}`}
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                          >
                            Convertido em cliente
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-slate-900">
                          {lead.potentialValue
                            ? formatCurrency(lead.potentialValue)
                            : "—"}
                        </div>
                        {lead.potentialSetupValue || lead.potentialMonthlyFee ? (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {lead.potentialSetupValue
                              ? `Setup ${formatCurrency(lead.potentialSetupValue)}`
                              : ""}
                            {lead.potentialSetupValue && lead.potentialMonthlyFee
                              ? " · "
                              : ""}
                            {lead.potentialMonthlyFee
                              ? `${formatCurrency(lead.potentialMonthlyFee)}/mês`
                              : ""}
                          </div>
                        ) : null}
                        {lead.probability !== null &&
                        lead.probability !== undefined ? (
                          <div className="mt-0.5 text-[11px] font-medium text-indigo-600">
                            Prob.: {lead.probability}%
                            {lead.expectedCloseDate
                              ? ` · Prev.: ${formatDate(lead.expectedCloseDate)}`
                              : ""}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="max-w-xs text-xs text-slate-700">
                          {lead.nextAction || "—"}
                        </div>
                        {lead.nextFollowUpAt ? (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <Calendar className="h-3 w-3" />
                            {formatDate(lead.nextFollowUpAt)}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="text-xs font-medium text-slate-700">
                          {lead.ownerName || "Sem responsável"}
                        </div>
                        <div className="text-xs text-slate-400">
                          {lead.source || "Origem não informada"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openInteractions(lead)}
                            title="Histórico de interações e follow-ups"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <MessageSquarePlus className="h-3.5 w-3.5 text-indigo-600" />
                            Follow-up
                          </button>
                          {!lead.convertedClientId ? (
                            <button
                              type="button"
                              onClick={() => setConvertingLead(lead)}
                              title="Converter em Cliente + Projeto"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                              Converter
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLead(lead);
                              setFormOpen(true);
                            }}
                            title="Editar lead"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(lead)}
                            title="Excluir lead"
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

      <LeadFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={loadData}
        users={users}
        initialLead={editingLead}
      />

      <ConvertLeadModal
        open={Boolean(convertingLead)}
        onClose={() => setConvertingLead(null)}
        onConverted={loadData}
        lead={convertingLead}
        users={users}
      />

      {/* Modal Histórico de Interações & Follow-ups */}
      <Modal
        open={Boolean(interactionLead)}
        onClose={() => setInteractionLead(null)}
        title={`Histórico de Interações — ${interactionLead?.company ?? ""}`}
        description="Registre contatos, retornos e próximos passos. O último contato do lead é atualizado automaticamente."
        size="lg"
      >
        <div className="space-y-4">
          <form
            onSubmit={handleAddInteraction}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Canal
                </label>
                <select
                  value={intChannel}
                  onChange={(e) => setIntChannel(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  {INTERACTION_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Próximo passo (atualiza no lead)
                </label>
                <input
                  value={intNextStep}
                  onChange={(e) => setIntNextStep(e.target.value)}
                  placeholder="Ex.: Reenviar proposta revisada sexta-feira"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Resumo da interação *
              </label>
              <textarea
                required
                rows={2}
                value={intSummary}
                onChange={(e) => setIntSummary(e.target.value)}
                placeholder="O que foi conversado, objeções ou retorno do cliente..."
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingInteraction}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {savingInteraction ? "Salvando..." : "Registrar interação"}
              </button>
            </div>
          </form>

          {loadingInteractions ? (
            <p className="py-4 text-center text-xs text-slate-500">
              Carregando histórico...
            </p>
          ) : interactions.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              Nenhuma interação registrada ainda para este lead.
            </p>
          ) : (
            <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
              {interactions.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      {item.channel}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(item.interactionDate)}
                      {item.userName ? ` · ${item.userName}` : ""}
                    </span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-slate-800">
                    {item.summary}
                  </p>
                  {item.nextStep ? (
                    <p className="mt-1 text-[11px] text-emerald-700">
                      <strong>Próximo passo:</strong> {item.nextStep}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
