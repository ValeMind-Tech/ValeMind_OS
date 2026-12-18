"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import {
  CLIENT_PERSON_TYPES,
  CLIENT_REGISTRATION_STATUSES,
  CLIENT_STATUSES,
} from "@/lib/constants";
import type {
  ClientPersonType,
  ClientRegistrationStatus,
  ClientStatus,
  ImportantLink,
} from "@/db/schema";
import type { SimpleUser } from "@/components/LeadFormModal";

export interface ClientFormData {
  id: string;
  name: string;
  company: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  instagram: string | null;
  personType?: ClientPersonType;
  legalName?: string | null;
  tradeName?: string | null;
  document?: string | null;
  address?: string | null;
  representativeName?: string | null;
  representativeRole?: string | null;
  representativeCpf?: string | null;
  representativeDocument?: string | null;
  officialEmail?: string | null;
  registrationStatus?: ClientRegistrationStatus;
  registrationCheckedAt?: string | null;
  registrationNotes?: string | null;
  ownerId: string | null;
  status: ClientStatus;
  importantLinks: ImportantLink[];
  notes: string | null;
}

interface ClientFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  users: SimpleUser[];
  initialClient?: ClientFormData | null;
  focusField?: string | null;
}

export function ClientFormModal({
  open,
  onClose,
  onSaved,
  users,
  initialClient,
  focusField,
}: ClientFormModalProps) {
  const isEditing = Boolean(initialClient);
  const [company, setCompany] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [instagram, setInstagram] = useState("");
  const [personType, setPersonType] = useState<ClientPersonType>("pj");
  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [document, setDocument] = useState("");
  const [address, setAddress] = useState("");
  const [representativeName, setRepresentativeName] = useState("");
  const [representativeRole, setRepresentativeRole] = useState("");
  const [representativeCpf, setRepresentativeCpf] = useState("");
  const [representativeDocument, setRepresentativeDocument] = useState("");
  const [officialEmail, setOfficialEmail] = useState("");
  const [registrationStatus, setRegistrationStatus] =
    useState<ClientRegistrationStatus>("pendente");
  const [registrationNotes, setRegistrationNotes] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [status, setStatus] = useState<ClientStatus>("ativo");
  const [importantLinks, setImportantLinks] = useState<ImportantLink[]>([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !focusField) return;
    const timer = setTimeout(() => {
      const target = window.document.querySelector<HTMLElement>(
        `[data-client-field="${focusField}"]`
      );
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.focus();
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [open, focusField]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialClient) {
      setCompany(initialClient.company);
      setName(initialClient.name);
      setEmail(initialClient.email ?? "");
      setPhone(initialClient.phone ?? "");
      setWebsite(initialClient.website ?? "");
      setInstagram(initialClient.instagram ?? "");
      setPersonType(initialClient.personType ?? "pj");
      setLegalName(initialClient.legalName ?? "");
      setTradeName(initialClient.tradeName ?? "");
      setDocument(initialClient.document ?? "");
      setAddress(initialClient.address ?? "");
      setRepresentativeName(initialClient.representativeName ?? "");
      setRepresentativeRole(initialClient.representativeRole ?? "");
      setRepresentativeCpf(initialClient.representativeCpf ?? "");
      setRepresentativeDocument(initialClient.representativeDocument ?? "");
      setOfficialEmail(initialClient.officialEmail ?? "");
      setRegistrationStatus(initialClient.registrationStatus ?? "pendente");
      setRegistrationNotes(initialClient.registrationNotes ?? "");
      setOwnerId(initialClient.ownerId ?? "");
      setStatus(initialClient.status);
      setImportantLinks(initialClient.importantLinks ?? []);
      setNotes(initialClient.notes ?? "");
    } else {
      setCompany("");
      setName("");
      setEmail("");
      setPhone("");
      setWebsite("");
      setInstagram("");
      setPersonType("pj");
      setLegalName("");
      setTradeName("");
      setDocument("");
      setAddress("");
      setRepresentativeName("");
      setRepresentativeRole("");
      setRepresentativeCpf("");
      setRepresentativeDocument("");
      setOfficialEmail("");
      setRegistrationStatus("pendente");
      setRegistrationNotes("");
      setOwnerId(users[0]?.id ?? "");
      setStatus("ativo");
      setImportantLinks([]);
      setNotes("");
    }
  }, [open, initialClient, users]);

  function addLinkRow() {
    setImportantLinks((prev) => [...prev, { label: "", url: "" }]);
  }

  function updateLinkRow(index: number, field: "label" | "url", value: string) {
    setImportantLinks((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  }

  function removeLinkRow(index: number) {
    setImportantLinks((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const cleanedLinks = importantLinks.filter(
      (l) => l.label.trim() && l.url.trim()
    );

    try {
      const url = isEditing
        ? `/api/clients/${initialClient!.id}`
        : "/api/clients";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company,
          name,
          email,
          phone,
          website,
          instagram,
          personType,
          legalName,
          tradeName,
          document,
          address,
          representativeName,
          representativeRole,
          representativeCpf,
          representativeDocument,
          officialEmail,
          registrationStatus,
          registrationNotes,
          ownerId: ownerId || null,
          status,
          importantLinks: cleanedLinks,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erro ao salvar cliente");
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Erro de conexão ao salvar cliente.");
    } finally {
      setSaving(false);
    }
  }

  const isPj = personType === "pj";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar Cliente" : "Novo Cliente"}
      description="Centralize os dados operacionais e a qualificação contratual do cliente."
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Empresa / Marca *
            </label>
            <input
              required
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Ex.: Nardo e Vera"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nome do contato principal *
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Diego"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              E-mail operacional
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contato@empresa.com.br"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Telefone / WhatsApp
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(12) 99999-9999"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Site
            </label>
            <input
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://empresa.com.br"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Instagram
            </label>
            <input
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder="@empresa"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Responsável interno
            </label>
            <select
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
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
              Status do cliente
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ClientStatus)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            >
              {CLIENT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Dados Contratuais e Qualificação Jurídica */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Dados Contratuais (Contratante)
              </p>
              <p className="text-[11px] text-slate-500">
                Utilizados automaticamente no preenchimento de contratos e conferidos pela equipe PMO. Protegidos por permissão.
              </p>
            </div>
            <select
              data-client-field="registrationStatus"
              value={registrationStatus}
              onChange={(e) =>
                setRegistrationStatus(
                  e.target.value as ClientRegistrationStatus
                )
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
            >
              {CLIENT_REGISTRATION_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  Conferência: {st.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tipo de pessoa
              </label>
              <select
                value={personType}
                onChange={(e) =>
                  setPersonType(e.target.value as ClientPersonType)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              >
                {CLIENT_PERSON_TYPES.map((pt) => (
                  <option key={pt.value} value={pt.value}>
                    {pt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {isPj ? "CNPJ" : "CPF"}
              </label>
              <input
                data-client-field="document"
                value={document}
                onChange={(e) => setDocument(e.target.value)}
                placeholder={isPj ? "00.000.000/0001-00" : "000.000.000-00"}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {isPj ? "Razão Social" : "Nome civil completo"}
              </label>
              <input
                data-client-field="legalName"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder={
                  isPj ? "Razão social conforme CNPJ" : "Nome completo conforme documento"
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nome Fantasia
              </label>
              <input
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                placeholder="Nome fantasia (opcional)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Endereço completo (sede ou domicílio)
              </label>
              <input
                data-client-field="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, nº, complemento, bairro, cidade/UF, CEP"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                E-mail oficial (notificações e assinatura)
              </label>
              <input
                data-client-field="officialEmail"
                type="email"
                value={officialEmail}
                onChange={(e) => setOfficialEmail(e.target.value)}
                placeholder="juridico@empresa.com.br"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Representante legal (quem assina)
              </label>
              <input
                data-client-field="representativeName"
                value={representativeName}
                onChange={(e) => setRepresentativeName(e.target.value)}
                placeholder="Nome completo do signatário"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Cargo do representante
              </label>
              <input
                data-client-field="representativeRole"
                value={representativeRole}
                onChange={(e) => setRepresentativeRole(e.target.value)}
                placeholder="Ex.: Sócio-Administrador, Proprietário"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                CPF do representante
              </label>
              <input
                data-client-field="representativeCpf"
                value={representativeCpf}
                onChange={(e) => setRepresentativeCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                RG / Identificação adicional (quando necessária)
              </label>
              <input
                value={representativeDocument}
                onChange={(e) => setRepresentativeDocument(e.target.value)}
                placeholder="Ex.: RG 00.000.000-0 SSP/SP"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Observações da conferência cadastral
              </label>
              <input
                value={registrationNotes}
                onChange={(e) => setRegistrationNotes(e.target.value)}
                placeholder="Ex.: Aguardando cartão CNPJ e comprovante de endereço"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Links importantes */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-slate-700">
              Links importantes (Drive, Figma, Contrato, etc.)
            </label>
            <button
              type="button"
              onClick={addLinkRow}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-600"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar link
            </button>
          </div>
          {importantLinks.length > 0 ? (
            <div className="space-y-2">
              {importantLinks.map((link, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    value={link.label}
                    onChange={(e) => updateLinkRow(idx, "label", e.target.value)}
                    placeholder="Nome (ex.: Pasta Drive)"
                    className="w-1/3 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                  <input
                    value={link.url}
                    onChange={(e) => updateLinkRow(idx, "url", e.target.value)}
                    placeholder="https://..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeLinkRow(idx)}
                    className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="Remover link"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Observações
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalhes comerciais, acordos ou notas importantes sobre o cliente..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <div className="sticky bottom-0 -mx-6 -mb-5 flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-6 py-3.5">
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
            {saving
              ? "Salvando..."
              : isEditing
                ? "Salvar alterações"
                : "Criar Cliente"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
