"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { CONTRACT_IP_MODES, PAYMENT_METHODS } from "@/lib/constants";
import type {
  ContractIpMode,
  ProjectContractTerms,
  ProjectDeliverable,
  ProjectInstallment,
} from "@/db/schema";
import { formatCurrency } from "@/lib/format";
import { normalizeInstallments } from "@/lib/contract-diagnostics";

interface ProjectContractTermsEditorProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  projectId: string;
  projectName: string;
  soldValue: string | null;
  monthlyFee: string | null;
  initialTerms?: ProjectContractTerms | null;
}

type EditorTab = "scope" | "payment" | "infra_ip" | "tap";

export function ProjectContractTermsEditor({
  open,
  onClose,
  onSaved,
  projectId,
  projectName,
  soldValue,
  monthlyFee,
  initialTerms,
}: ProjectContractTermsEditorProps) {
  const [tab, setTab] = useState<EditorTab>("scope");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Scope & deliverables
  const [scopeSummary, setScopeSummary] = useState("");
  const [exclusionsText, setExclusionsText] = useState("");
  const [deliverables, setDeliverables] = useState<ProjectDeliverable[]>([]);

  // Payment & maintenance
  const [installments, setInstallments] = useState<ProjectInstallment[]>([]);
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [dueDay, setDueDay] = useState("10");
  const [maintEnabled, setMaintEnabled] = useState(false);
  const [maintFee, setMaintFee] = useState("");
  const [maintMonths, setMaintMonths] = useState("");
  const [maintStart, setMaintStart] = useState("");
  const [maintPostPhase, setMaintPostPhase] = useState("");
  const [maintSla, setMaintSla] = useState("");

  // Infra, IP & Acceptance
  const [infraIncluded, setInfraIncluded] = useState(true);
  const [infraSummary, setInfraSummary] = useState("");
  const [infraThirdParty, setInfraThirdParty] = useState("");
  const [infraTransition, setInfraTransition] = useState("");
  const [ipMode, setIpMode] = useState<ContractIpMode>("cessao_apos_quitacao");
  const [ipNotes, setIpNotes] = useState("");
  const [specialConditions, setSpecialConditions] = useState("");
  const [acceptanceCriteria, setAcceptanceCriteria] = useState("");
  const [approverName, setApproverName] = useState("");

  // TAP
  const [tapVersion, setTapVersion] = useState("v1.0");
  const [tapStatus, setTapStatus] = useState<"rascunho" | "revisao" | "aprovado">(
    "rascunho"
  );
  const [tapObjectives, setTapObjectives] = useState("");
  const [tapAssumptions, setTapAssumptions] = useState("");
  const [tapRisks, setTapRisks] = useState("");
  const [tapApprovedBy, setTapApprovedBy] = useState("");
  const [tapContent, setTapContent] = useState("");

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTab("scope");
    const t = initialTerms ?? {};
    setScopeSummary(t.scopeSummary ?? "");
    setExclusionsText((t.exclusions ?? []).join("\n"));
    setDeliverables(t.deliverables ?? []);
    setInstallments(t.installments ?? []);
    setPaymentMethod(t.paymentMethod ?? "PIX");
    setDueDay(String(t.dueDay ?? 10));

    setMaintEnabled(
      t.maintenance?.enabled ?? Number(monthlyFee ?? 0) > 0
    );
    setMaintFee(
      t.maintenance?.monthlyFee != null
        ? String(t.maintenance.monthlyFee)
        : (monthlyFee ?? "")
    );
    setMaintMonths(
      t.maintenance?.durationMonths != null
        ? String(t.maintenance.durationMonths)
        : ""
    );
    setMaintStart(t.maintenance?.startCondition ?? "");
    setMaintPostPhase(t.maintenance?.postPhaseModel ?? "");
    setMaintSla(t.maintenance?.slaSummary ?? "");

    setInfraIncluded(t.infrastructure?.includedInMonthly ?? true);
    setInfraSummary(t.infrastructure?.summary ?? "");
    setInfraThirdParty(t.infrastructure?.thirdPartyCosts ?? "");
    setInfraTransition(t.infrastructure?.transitionTerms ?? "");
    setIpMode(t.ipMode ?? "cessao_apos_quitacao");
    setIpNotes(t.ipNotes ?? "");
    setSpecialConditions(t.specialConditions ?? "");
    setAcceptanceCriteria(t.acceptanceCriteria ?? "");
    setApproverName(t.approverName ?? "");

    setTapVersion(t.tap?.version ?? "v1.0");
    setTapStatus(t.tap?.status ?? "rascunho");
    setTapObjectives(t.tap?.objectives ?? "");
    setTapAssumptions(t.tap?.assumptions ?? "");
    setTapRisks(t.tap?.risks ?? "");
    setTapApprovedBy(t.tap?.approvedBy ?? "");
    setTapContent(t.tap?.content ?? "");
  }, [open, initialTerms, monthlyFee]);

  const baseSold = Number(soldValue ?? 0);
  const norm = normalizeInstallments(installments, baseSold);
  const maintTotal =
    maintEnabled && Number(maintFee || 0) > 0 && Number(maintMonths || 0) > 0
      ? Number(maintFee) * Number(maintMonths)
      : 0;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const exclusions = exclusionsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      const cleanedDeliverables = deliverables.filter((d) => d.title.trim());
      const cleanedInstallments = installments
        .filter((i) => i.label.trim())
        .map((i) => ({
          label: i.label.trim(),
          mode: i.mode,
          percentage: i.mode === "percent" ? Number(i.percentage ?? 0) : null,
          amount:
            i.mode === "fixed"
              ? Number(i.amount ?? 0)
              : baseSold > 0
                ? Math.round((baseSold * Number(i.percentage ?? 0)) / 100 * 100) / 100
                : i.amount ?? null,
          milestone: i.milestone?.trim() || null,
          dueDate: i.dueDate?.trim() || null,
          status: i.status ?? "previsto",
        }));

      const contractTerms: ProjectContractTerms = {
        scopeSummary: scopeSummary.trim() || null,
        exclusions,
        deliverables: cleanedDeliverables,
        installments: cleanedInstallments,
        paymentMethod: paymentMethod || null,
        dueDay: Number(dueDay) || 10,
        maintenance: {
          enabled: maintEnabled,
          monthlyFee: maintFee ? Number(maintFee) : null,
          durationMonths: maintMonths ? Number(maintMonths) : null,
          startCondition: maintStart.trim() || null,
          postPhaseModel: maintPostPhase.trim() || null,
          slaSummary: maintSla.trim() || null,
        },
        infrastructure: {
          includedInMonthly: infraIncluded,
          summary: infraSummary.trim() || null,
          thirdPartyCosts: infraThirdParty.trim() || null,
          transitionTerms: infraTransition.trim() || null,
        },
        ipMode,
        ipNotes: ipNotes.trim() || null,
        specialConditions: specialConditions.trim() || null,
        acceptanceCriteria: acceptanceCriteria.trim() || null,
        approverName: approverName.trim() || null,
        tap: {
          version: tapVersion.trim() || "v1.0",
          status: tapStatus,
          objectives: tapObjectives.trim() || null,
          assumptions: tapAssumptions.trim() || null,
          risks: tapRisks.trim() || null,
          approvedBy: tapApprovedBy.trim() || null,
          approvedAt:
            tapStatus === "aprovado"
              ? (initialTerms?.tap?.approvedAt ?? new Date().toISOString())
              : null,
          content: tapContent.trim() || null,
        },
      };

      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contractTerms }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao salvar condições contratuais.");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError("Erro de conexão ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Condições Comerciais, Escopo & TAP — ${projectName}`}
      description="Estruture os dados que alimentam automaticamente os contratos, aditivos, diagnósticos de divergência e a equipe PMO."
      size="xl"
    >
      <form onSubmit={handleSave} className="space-y-4">
        {/* Sub-tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
          {(
            [
              ["scope", "Escopo & Entregáveis"],
              ["payment", "Parcelamento & Manutenção"],
              ["infra_ip", "Infra, PI & Aceite"],
              ["tap", "TAP"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === key
                  ? "bg-[#0F766E] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "scope" ? (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Escopo contratado (resumo estruturado)
              </label>
              <textarea
                rows={3}
                value={scopeSummary}
                onChange={(e) => setScopeSummary(e.target.value)}
                placeholder="Descreva o objeto, módulos e limites principais do projeto..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Entregáveis ({deliverables.length})
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDeliverables((prev) => [
                      ...prev,
                      {
                        code: `E${prev.length + 1}`,
                        title: "",
                        description: "",
                        acceptanceCriteria: "",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar entregável
                </button>
              </div>
              <div className="space-y-2.5">
                {deliverables.map((d, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
                  >
                    <input
                      value={d.code ?? ""}
                      onChange={(e) =>
                        setDeliverables((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, code: e.target.value } : x
                          )
                        )
                      }
                      placeholder="E1"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                    />
                    <input
                      value={d.title}
                      onChange={(e) =>
                        setDeliverables((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, title: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Nome do entregável"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                    />
                    <input
                      value={d.description ?? ""}
                      onChange={(e) =>
                        setDeliverables((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, description: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Descrição / alcance"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-5"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDeliverables((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-rose-600 sm:col-span-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <input
                      value={d.acceptanceCriteria ?? ""}
                      onChange={(e) =>
                        setDeliverables((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, acceptanceCriteria: e.target.value }
                              : x
                          )
                        )
                      }
                      placeholder="Critério de aceite / evidência (opcional)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-12"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Exclusões expressas (uma por linha)
              </label>
              <textarea
                rows={4}
                value={exclusionsText}
                onChange={(e) => setExclusionsText(e.target.value)}
                placeholder={"Produção, gravação e edição de vídeos\nCadastro em massa de produtos\nMarketing e tráfego pago"}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed"
              />
            </div>
          </div>
        ) : null}

        {tab === "payment" ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <div>
                <span className="text-slate-500">Desenvolvimento no projeto: </span>
                <strong className="text-slate-900">{formatCurrency(baseSold)}</strong>
                {maintTotal > 0 ? (
                  <>
                    <span className="mx-2 text-slate-300">|</span>
                    <span className="text-slate-500">Mínimo c/ manutenção: </span>
                    <strong className="text-emerald-700">
                      {formatCurrency(baseSold + maintTotal)}
                    </strong>
                  </>
                ) : null}
              </div>
              {installments.length > 0 ? (
                <span
                  className={`font-semibold ${
                    Math.abs(norm.totalAmount - baseSold) <= 0.05
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }`}
                >
                  Soma parcelas: {formatCurrency(norm.totalAmount)} (
                  {norm.totalPercentage}%)
                </span>
              ) : null}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Parcelamento (por percentual % ou valor R$) e Marcos
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setInstallments((prev) => [
                      ...prev,
                      {
                        label: `${prev.length + 1}ª Parcela`,
                        mode: "percent",
                        percentage: 0,
                        amount: null,
                        milestone: "",
                        status: "previsto",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar parcela
                </button>
              </div>
              <div className="space-y-2.5">
                {installments.map((inst, idx) => {
                  const computed =
                    inst.mode === "percent" && baseSold > 0
                      ? (baseSold * Number(inst.percentage ?? 0)) / 100
                      : Number(inst.amount ?? 0);
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
                    >
                      <input
                        value={inst.label}
                        onChange={(e) =>
                          setInstallments((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, label: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Ex.: 1ª Parcela (Entrada)"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                      />
                      <select
                        value={inst.mode}
                        onChange={(e) =>
                          setInstallments((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    mode: e.target.value as "percent" | "fixed",
                                  }
                                : x
                            )
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs sm:col-span-2"
                      >
                        <option value="percent">Percentual (%)</option>
                        <option value="fixed">Valor fixo (R$)</option>
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        value={
                          inst.mode === "percent"
                            ? (inst.percentage ?? "")
                            : (inst.amount ?? "")
                        }
                        onChange={(e) => {
                          const v = e.target.value === "" ? null : Number(e.target.value);
                          setInstallments((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? inst.mode === "percent"
                                  ? { ...x, percentage: v }
                                  : { ...x, amount: v }
                                : x
                            )
                          );
                        }}
                        placeholder={inst.mode === "percent" ? "40" : "2520.00"}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                      />
                      <div className="flex items-center px-1 text-xs font-semibold text-slate-700 sm:col-span-2">
                        {formatCurrency(computed)}
                      </div>
                      <select
                        value={inst.status ?? "previsto"}
                        onChange={(e) =>
                          setInstallments((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    status: e.target.value as
                                      | "previsto"
                                      | "faturado"
                                      | "pago",
                                  }
                                : x
                            )
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs sm:col-span-1"
                      >
                        <option value="previsto">Prev.</option>
                        <option value="faturado">Fat.</option>
                        <option value="pago">Pago</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setInstallments((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-rose-600 sm:col-span-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <input
                        value={inst.milestone ?? ""}
                        onChange={(e) =>
                          setInstallments((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, milestone: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Marco / condição de exigibilidade (ex.: Na assinatura / Na homologação / No Aceite Integral)"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-12"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Forma de pagamento padrão
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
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
                  Dia de vencimento
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Manutenção / Fase Mensal */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={maintEnabled}
                  onChange={(e) => setMaintEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Possui fase de manutenção / mensalidade contratual
              </label>
              {maintEnabled ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Valor da mensalidade (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={maintFee}
                      onChange={(e) => setMaintFee(e.target.value)}
                      placeholder="550.00"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Qtd. de mensalidades previstas (deixe vazio se indeterminado)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={maintMonths}
                      onChange={(e) => setMaintMonths(e.target.value)}
                      placeholder="Ex.: 3"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Início / regra de cobrança da fase mensal
                    </label>
                    <input
                      value={maintStart}
                      onChange={(e) => setMaintStart(e.target.value)}
                      placeholder="Ex.: A partir do Aceite Integral"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Modelo após a fase mensal
                    </label>
                    <input
                      value={maintPostPhase}
                      onChange={(e) => setMaintPostPhase(e.target.value)}
                      placeholder="Ex.: Manutenção sob demanda ou Transição"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Atendimento / SLA (opcional)
                    </label>
                    <input
                      value={maintSla}
                      onChange={(e) => setMaintSla(e.target.value)}
                      placeholder="Ex.: Suporte comercial em horário útil via WhatsApp/e-mail"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === "infra_ip" ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Infraestrutura &amp; Transição
              </p>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={infraIncluded}
                  onChange={(e) => setInfraIncluded(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Infraestrutura acordada incluída durante a fase mensal
              </label>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Descrição da infraestrutura acordada
                </label>
                <input
                  value={infraSummary}
                  onChange={(e) => setInfraSummary(e.target.value)}
                  placeholder="Ex.: Servidor, banco de dados, APIs e armazenamento de vídeos"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Custos de terceiros
                </label>
                <input
                  value={infraThirdParty}
                  onChange={(e) => setInfraThirdParty(e.target.value)}
                  placeholder="Ex.: Domínio próprio, taxas Mercado Pago e e-mail transacional por conta da Contratante"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Regras de transição / entrega de pacote técnico
                </label>
                <textarea
                  rows={2}
                  value={infraTransition}
                  onChange={(e) => setInfraTransition(e.target.value)}
                  placeholder="Ex.: Ao término da fase mensal, pacote técnico com código, dump do banco e roteiro de implantação"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Regime de Propriedade Intelectual
                </label>
                <select
                  value={ipMode}
                  onChange={(e) => setIpMode(e.target.value as ContractIpMode)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {CONTRACT_IP_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Aprovador designado pelo cliente
                </label>
                <input
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="Ex.: Diego"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Detalhamento de Propriedade Intelectual / Licença
                </label>
                <textarea
                  rows={2}
                  value={ipNotes}
                  onChange={(e) => setIpNotes(e.target.value)}
                  placeholder="Ex.: Licença não exclusiva com direito de operação em infra própria após transição"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Critérios de aceite e homologação
                </label>
                <textarea
                  rows={2}
                  value={acceptanceCriteria}
                  onChange={(e) => setAcceptanceCriteria(e.target.value)}
                  placeholder="Ex.: Homologação por evidências e registro escrito de aceite dos entregáveis E1 a E7"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Condições especiais (cortesia, antecedentes, regras específicas)
                </label>
                <textarea
                  rows={2}
                  value={specialConditions}
                  onChange={(e) => setSpecialConditions(e.target.value)}
                  placeholder="Condições específicas negociadas com o cliente..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        ) : null}

        {tab === "tap" ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Versão do TAP
                </label>
                <input
                  value={tapVersion}
                  onChange={(e) => setTapVersion(e.target.value)}
                  placeholder="v1.0"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Status do TAP
                </label>
                <select
                  value={tapStatus}
                  onChange={(e) =>
                    setTapStatus(
                      e.target.value as "rascunho" | "revisao" | "aprovado"
                    )
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="rascunho">Rascunho</option>
                  <option value="revisao">Em revisão</option>
                  <option value="aprovado">Aprovado</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Aprovado por
                </label>
                <input
                  value={tapApprovedBy}
                  onChange={(e) => setTapApprovedBy(e.target.value)}
                  placeholder="Ex.: Brian Henrique"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Objetivos e justificativa
              </label>
              <textarea
                rows={2}
                value={tapObjectives}
                onChange={(e) => setTapObjectives(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Premissas
                </label>
                <textarea
                  rows={2}
                  value={tapAssumptions}
                  onChange={(e) => setTapAssumptions(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Riscos e dependências
                </label>
                <textarea
                  rows={2}
                  value={tapRisks}
                  onChange={(e) => setTapRisks(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Conteúdo completo do TAP (Markdown — opcional)
              </label>
              <textarea
                rows={5}
                value={tapContent}
                onChange={(e) => setTapContent(e.target.value)}
                placeholder="Cole ou redija o Termo de Abertura de Projeto completo..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
          >
            {saving ? "Salvando..." : "Salvar condições e TAP"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
