"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Plus,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
} from "lucide-react";

interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

interface ApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  accessLevel: "read_write" | "read_only" | "vm_ops" | "vm_pmo";
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export default function ConfiguracoesPage() {
  const [me, setMe] = useState<UserInfo | null>(null);
  const [team, setTeam] = useState<UserInfo[]>([]);

  // Company fiscal profile
  const [legalName, setLegalName] = useState("ValeMind");
  const [tradeName, setTradeName] = useState("ValeMind");
  const [cnpj, setCnpj] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateUf, setStateUf] = useState("");
  const [representativeName, setRepresentativeName] = useState("");
  const [representativeRole, setRepresentativeRole] = useState("");
  const [representativeCpf, setRepresentativeCpf] = useState("");
  const [representativeDocument, setRepresentativeDocument] = useState("");
  const [companyEmail, setCompanyEmail] = useState("");
  const [companyPhone, setCompanyPhone] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [bankDetails, setBankDetails] = useState("");
  const [defaultForumCity, setDefaultForumCity] = useState("");
  const [defaultSignaturePlatform, setDefaultSignaturePlatform] = useState("");
  const [legalNotes, setLegalNotes] = useState("");
  const [savingCompany, setSavingCompany] = useState(false);
  const [companyFeedback, setCompanyFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const [highlightedField, setHighlightedField] = useState<string | null>(null);
  const [returnToContract, setReturnToContract] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const field = sp.get("field");
    const ret = sp.get("returnTo");
    if (ret && ret.startsWith("/")) setReturnToContract(ret);
    if (field) {
      setHighlightedField(field);
      const timer = setTimeout(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-company-field="${field}"]`
        );
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus();
        }
      }, 250);
      return () => clearTimeout(timer);
    }
  }, []);

  // Password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  // CLI / API Tokens
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [tokenName, setTokenName] = useState("");
  const [tokenAccess, setTokenAccess] = useState<
    "read_write" | "read_only" | "vm_ops" | "vm_pmo"
  >("read_write");
  const [tokenExpiry, setTokenExpiry] = useState<string>("90");
  const [creatingToken, setCreatingToken] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [newTokenPlain, setNewTokenPlain] = useState<string | null>(null);
  const [newTokenLabel, setNewTokenLabel] = useState<string>("");
  const [copiedField, setCopiedField] = useState<"token" | "cmd" | null>(null);
  const [tokenFeedback, setTokenFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  async function refreshTokens() {
    try {
      const res = await fetch("/api/cli/tokens", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setTokens(d.tokens ?? []);
      }
    } finally {
      setLoadingTokens(false);
    }
  }

  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/users"),
      fetch("/api/company"),
      fetch("/api/cli/tokens", { cache: "no-store" }),
    ]).then(async ([meRes, usersRes, compRes, tokRes]) => {
      if (meRes.ok) {
        const d = await meRes.json();
        setMe(d.user);
      }
      if (usersRes.ok) {
        const d = await usersRes.json();
        setTeam(d.users ?? []);
      }
      if (compRes.ok) {
        const d = await compRes.json();
        const c = d.company;
        if (c) {
          setLegalName(c.legalName ?? "ValeMind");
          setTradeName(c.tradeName ?? "ValeMind");
          setCnpj(c.cnpj ?? "");
          setAddress(c.address ?? "");
          setCity(c.city ?? "");
          setStateUf(c.state ?? "");
          setRepresentativeName(c.representativeName ?? "");
          setRepresentativeRole(c.representativeRole ?? "");
          setRepresentativeCpf(c.representativeCpf ?? "");
          setRepresentativeDocument(c.representativeDocument ?? "");
          setCompanyEmail(c.email ?? "");
          setCompanyPhone(c.phone ?? "");
          setPixKey(c.pixKey ?? "");
          setBankDetails(c.bankDetails ?? "");
          setDefaultForumCity(c.defaultForumCity ?? "");
          setDefaultSignaturePlatform(c.defaultSignaturePlatform ?? "");
          setLegalNotes(c.legalNotes ?? "");
        }
      }
      if (tokRes.ok) {
        const d = await tokRes.json();
        setTokens(d.tokens ?? []);
      }
      setLoadingTokens(false);
    });
  }, []);

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    setTokenFeedback(null);
    const trimmed = tokenName.trim();
    if (!trimmed) return;
    setCreatingToken(true);
    try {
      const expiresInDays =
        tokenExpiry === "never" ? null : Number(tokenExpiry);
      const res = await fetch("/api/cli/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          accessLevel: tokenAccess,
          expiresInDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTokenFeedback({
          type: "error",
          text: data.error ?? "Erro ao gerar token.",
        });
        return;
      }
      setNewTokenPlain(data.token ?? null);
      setNewTokenLabel(trimmed);
      setTokenName("");
      setTokenFeedback({
        type: "ok",
        text: "Token criado. Copie agora — ele não será exibido novamente.",
      });
      await refreshTokens();
    } catch {
      setTokenFeedback({ type: "error", text: "Erro de conexão." });
    } finally {
      setCreatingToken(false);
    }
  }

  async function handleRevokeToken(tok: ApiTokenItem) {
    setTokenFeedback(null);
    setRevokingId(tok.id);
    try {
      const res = await fetch(`/api/cli/tokens/${tok.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setTokenFeedback({
          type: "error",
          text: data.error ?? "Erro ao revogar token.",
        });
        return;
      }
      setTokenFeedback({
        type: "ok",
        text: `Token "${tok.name}" revogado imediatamente.`,
      });
      await refreshTokens();
    } catch {
      setTokenFeedback({ type: "error", text: "Erro de conexão." });
    } finally {
      setRevokingId(null);
    }
  }

  async function copyText(text: string, field: "token" | "cmd") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback ignored
    }
  }

  async function handleCompanySubmit(e: React.FormEvent) {
    e.preventDefault();
    setCompanyFeedback(null);
    setSavingCompany(true);
    try {
      const res = await fetch("/api/company", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          legalName,
          tradeName,
          cnpj,
          address,
          city,
          state: stateUf,
          representativeName,
          representativeRole,
          representativeCpf,
          representativeDocument,
          email: companyEmail,
          phone: companyPhone,
          pixKey,
          bankDetails,
          defaultForumCity,
          defaultSignaturePlatform,
          legalNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCompanyFeedback({
          type: "error",
          text: data.error ?? "Erro ao salvar dados da empresa.",
        });
        return;
      }
      setCompanyFeedback({
        type: "ok",
        text: "Dados da ValeMind salvos no Neon e prontos para emissão de contratos.",
      });
    } catch {
      setCompanyFeedback({ type: "error", text: "Erro de conexão." });
    } finally {
      setSavingCompany(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (newPassword !== confirmPassword) {
      setFeedback({
        type: "error",
        text: "A confirmação da nova senha não confere.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error ?? "Erro ao alterar senha.",
        });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({
        type: "ok",
        text: "Senha atualizada com sucesso no Neon Postgres.",
      });
    } catch {
      setFeedback({ type: "error", text: "Erro de conexão." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        {returnToContract ? (
          <Link
            href={returnToContract}
            className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-[#F0FDFA] px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-teal-100/70"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para o contrato
          </Link>
        ) : null}
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Configurações
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Dados fiscais/jurídicos da ValeMind (MEI/CNPJ), alteração de senha e equipe ativa.
        </p>
      </div>

      {/* Dados da Empresa (Contratada) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Building2 className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Dados Jurídicos e Fiscais da ValeMind (Contratada)
            </h2>
            <p className="text-xs text-slate-500">
              Usados automaticamente no preenchimento dos contratos emitidos pelo ValeMind OS.
            </p>
          </div>
        </div>

        <form onSubmit={handleCompanySubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Razão Social (MEI / CNPJ) *
              </label>
              <input
                data-company-field="legalName"
                required
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Ex.: 00.000.000 BRIAN HENRIQUE..."
                className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${highlightedField === "legalName" ? "border-teal-600 ring-2 ring-teal-500/25" : "border-slate-200"}`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nome Fantasia *
              </label>
              <input
                required
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                placeholder="ValeMind"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                CNPJ
              </label>
              <input
                data-company-field="cnpj"
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                placeholder="00.000.000/0001-00"
                className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${highlightedField === "cnpj" ? "border-teal-600 ring-2 ring-teal-500/25" : "border-slate-200"}`}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Endereço completo
              </label>
              <input
                data-company-field="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, nº, bairro, CEP"
                className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${highlightedField === "address" ? "border-teal-600 ring-2 ring-teal-500/25" : "border-slate-200"}`}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Cidade (Foro)
                </label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ex.: São José dos Campos"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  UF
                </label>
                <input
                  maxLength={2}
                  value={stateUf}
                  onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                  placeholder="SP"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Representante legal
              </label>
              <input
                data-company-field="representativeName"
                value={representativeName}
                onChange={(e) => setRepresentativeName(e.target.value)}
                placeholder="Nome completo"
                className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${highlightedField === "representativeName" ? "border-teal-600 ring-2 ring-teal-500/25" : "border-slate-200"}`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Cargo do representante
              </label>
              <input
                value={representativeRole}
                onChange={(e) => setRepresentativeRole(e.target.value)}
                placeholder="Ex.: Sócio-Administrador / Titular"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                CPF do representante
              </label>
              <input
                data-company-field="representativeCpf"
                value={representativeCpf}
                onChange={(e) => setRepresentativeCpf(e.target.value)}
                placeholder="000.000.000-00"
                className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${highlightedField === "representativeCpf" ? "border-teal-600 ring-2 ring-teal-500/25" : "border-slate-200"}`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                RG / Identificação adicional (opcional)
              </label>
              <input
                value={representativeDocument}
                onChange={(e) => setRepresentativeDocument(e.target.value)}
                placeholder="Ex.: RG 00.000.000-0 SSP/SP"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Chave PIX
              </label>
              <input
                data-company-field="pixKey"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="CNPJ / E-mail / Chave PIX"
                className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${highlightedField === "pixKey" ? "border-teal-600 ring-2 ring-teal-500/25" : "border-slate-200"}`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Dados bancários completos (opcional)
              </label>
              <input
                value={bankDetails}
                onChange={(e) => setBankDetails(e.target.value)}
                placeholder="Banco, agência, conta, titular"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Foro padrão dos contratos
              </label>
              <input
                value={defaultForumCity}
                onChange={(e) => setDefaultForumCity(e.target.value)}
                placeholder="Ex.: Guaratinguetá/SP"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Plataforma de assinatura padrão
              </label>
              <input
                value={defaultSignaturePlatform}
                onChange={(e) => setDefaultSignaturePlatform(e.target.value)}
                placeholder="Ex.: Gov.br, Autentique ou ZapSign"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Observações jurídicas / fiscais padrão (opcional)
              </label>
              <input
                value={legalNotes}
                onChange={(e) => setLegalNotes(e.target.value)}
                placeholder="Ex.: Emissão de NF-e de serviços vinculada à quitação de cada parcela"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                E-mail oficial
              </label>
              <input
                type="email"
                value={companyEmail}
                onChange={(e) => setCompanyEmail(e.target.value)}
                placeholder="contato@valemind.com.br"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Telefone / WhatsApp
              </label>
              <input
                value={companyPhone}
                onChange={(e) => setCompanyPhone(e.target.value)}
                placeholder="(12) 99999-9999"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {companyFeedback ? (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                companyFeedback.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {companyFeedback.text}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={savingCompany}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {savingCompany ? "Salvando..." : "Salvar dados da empresa"}
          </button>
        </form>
      </section>

      {/* Tokens de API / CLI */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Tokens de API &amp; CLI (<code className="font-mono text-sm">vm</code>)
              </h2>
              <p className="text-xs text-slate-500">
                Chaves pessoais para autenticar a CLI no terminal, automações ou agentes de IA sem salvar sua senha.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
            {tokens.filter((t) => !t.revokedAt && (!t.expiresAt || new Date(t.expiresAt) > new Date())).length} ativo(s)
          </span>
        </div>

        {/* One-time reveal banner */}
        {newTokenPlain ? (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <p className="text-sm font-semibold">
                  Novo token &ldquo;{newTokenLabel}&rdquo; — copie agora! Ele não será exibido novamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewTokenPlain(null)}
                className="text-xs font-medium text-amber-800 hover:underline"
              >
                Ocultar
              </button>
            </div>

            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2">
                <code className="flex-1 break-all font-mono text-xs text-slate-800">
                  {newTokenPlain}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(newTokenPlain, "token")}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  {copiedField === "token" ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copiar token
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-3 py-2 text-slate-100">
                <code className="flex-1 break-all font-mono text-xs">
                  vm login --token {newTokenPlain}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    copyText(`vm login --token ${newTokenPlain}`, "cmd")
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-600"
                >
                  {copiedField === "cmd" ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Comando copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copiar comando
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Create new token form */}
        <form
          onSubmit={handleCreateToken}
          className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-12 sm:items-end"
        >
          <div className="sm:col-span-5">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nome do dispositivo ou uso *
            </label>
            <input
              required
              minLength={2}
              maxLength={80}
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              placeholder="Ex.: Notebook Brian, Agente IA, CI..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Permissão
            </label>
            <select
              value={tokenAccess}
              onChange={(e) =>
                setTokenAccess(
                  e.target.value as
                    | "read_write"
                    | "read_only"
                    | "vm_ops"
                    | "vm_pmo"
                )
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="read_write">Leitura e escrita</option>
              <option value="read_only">Somente leitura</option>
              <option value="vm_ops">VM-OPS (Agente operacional)</option>
              <option value="vm_pmo">VM-PMO (Contratos e PMO)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Validade
            </label>
            <select
              value={tokenExpiry}
              onChange={(e) => setTokenExpiry(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="30">30 dias</option>
              <option value="90">90 dias</option>
              <option value="365">1 ano</option>
              <option value="never">Sem expiração</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={creatingToken || !tokenName.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {creatingToken ? "Gerando..." : "Gerar token"}
            </button>
          </div>
        </form>

        {tokenFeedback ? (
          <div
            className={`mb-4 rounded-xl border px-3.5 py-2.5 text-sm ${
              tokenFeedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {tokenFeedback.text}
          </div>
        ) : null}

        {/* Token list */}
        {loadingTokens ? (
          <p className="text-sm text-slate-500">Carregando tokens...</p>
        ) : tokens.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
            Nenhum token gerado ainda. Crie um acima ou rode{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
              vm login
            </code>{" "}
            no terminal.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Nome</th>
                  <th className="py-2 pr-3">Prefixo</th>
                  <th className="py-2 pr-3">Acesso</th>
                  <th className="py-2 pr-3">Criado em</th>
                  <th className="py-2 pr-3">Último uso</th>
                  <th className="py-2 pr-3">Validade</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tokens.map((tok) => {
                  const isRevoked = Boolean(tok.revokedAt);
                  const isExpired =
                    !isRevoked &&
                    Boolean(tok.expiresAt) &&
                    new Date(tok.expiresAt as string) <= new Date();
                  const isActive = !isRevoked && !isExpired;
                  return (
                    <tr key={tok.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {tok.name}
                      </td>
                      <td className="py-2.5 pr-3">
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                          {tok.tokenPrefix}…
                        </code>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            tok.accessLevel === "read_only"
                              ? "bg-sky-50 text-sky-700"
                              : tok.accessLevel === "vm_ops"
                                ? "bg-teal-50 text-teal-800"
                                : tok.accessLevel === "vm_pmo"
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {tok.accessLevel === "read_only"
                            ? "Somente leitura"
                            : tok.accessLevel === "vm_ops"
                              ? "VM-OPS (Restrito)"
                              : tok.accessLevel === "vm_pmo"
                                ? "VM-PMO (Contratos)"
                                : "Leitura e escrita"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {formatShortDate(tok.createdAt)}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {tok.lastUsedAt ? formatShortDate(tok.lastUsedAt) : "Nunca"}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {tok.expiresAt
                          ? formatShortDate(tok.expiresAt)
                          : "Sem expiração"}
                      </td>
                      <td className="py-2.5 pr-3">
                        {isRevoked ? (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                            Revogado
                          </span>
                        ) : isExpired ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                            Expirado
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            Ativo
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {isActive ? (
                          <button
                            type="button"
                            disabled={revokingId === tok.id}
                            onClick={() => handleRevokeToken(tok)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {revokingId === tok.id ? "Revogando..." : "Revogar"}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Alterar Senha */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Alterar minha senha
            </h2>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Senha atual
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nova senha (mínimo 6 caracteres)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Confirmar nova senha
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {feedback ? (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                  feedback.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {feedback.text}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? "Atualizando..." : "Salvar nova senha"}
            </button>
          </form>
        </section>

        {/* Usuários & Infra */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2">
              <Users className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Usuários ativos ({team.length})
              </h2>
            </div>
            <ul className="space-y-2.5">
              {team.map((u) => (
                <li
                  key={u.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {u.name}{" "}
                      {me?.id === u.id ? (
                        <span className="ml-1 text-xs font-medium text-indigo-600">
                          (você)
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                    {u.role === "founder" ? "Responsável" : "Membro"}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <Database className="h-5 w-5 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Infraestrutura & Segurança
              </h2>
            </div>
            <div className="space-y-2 text-sm text-slate-600">
              <p className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Banco oficial conectado:{" "}
                <strong className="text-slate-900">Neon Postgres</strong>
              </p>
              <p className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Sessões autenticadas com cookie{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">
                  httpOnly
                </code>{" "}
                e Cofre AES-256-GCM
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
