import { createHash } from "crypto";
import type {
  ClientPersonType,
  ClientRegistrationStatus,
  ContractDocStatus,
  ContractDocumentKind,
  ContractIpMode,
  ContractSnapshotData,
  ContractTemplateType,
  ProjectContractTerms,
  ProjectInstallment,
} from "@/db/schema";

export interface DiagnosticIssue {
  code: string;
  severity: "error" | "warning";
  category: "company" | "client" | "project" | "commercial" | "draft";
  field?: string;
  message: string;
}

export interface UnresolvedPlaceholder {
  token: string;
  line: number;
  excerpt: string;
}

export interface ContractDiagnosticsResult {
  missingCompanyFields: DiagnosticIssue[];
  missingClientFields: DiagnosticIssue[];
  missingProjectFields: DiagnosticIssue[];
  commercialDivergences: DiagnosticIssue[];
  unresolvedPlaceholders: UnresolvedPlaceholder[];
  readyForApproval: boolean;
  readyForSignature: boolean;
  summary: {
    errors: number;
    warnings: number;
    placeholders: number;
  };
}

export interface NormalizedInstallment extends ProjectInstallment {
  computedAmount: number;
  computedPercentage: number | null;
}

export function computeContractContentHash(content: string): string {
  return createHash("sha256")
    .update(content.replace(/\r\n/g, "\n").trim(), "utf8")
    .digest("hex");
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeInstallments(
  installments: ProjectInstallment[] | null | undefined,
  baseTotalValue: number
): {
  items: NormalizedInstallment[];
  totalAmount: number;
  totalPercentage: number;
  hasPercentItems: boolean;
} {
  if (!installments || installments.length === 0) {
    return {
      items: [],
      totalAmount: 0,
      totalPercentage: 0,
      hasPercentItems: false,
    };
  }

  let hasPercentItems = false;
  let totalAmount = 0;
  let totalPercentage = 0;

  const items: NormalizedInstallment[] = installments.map((inst) => {
    if (inst.mode === "percent") {
      hasPercentItems = true;
      const pct = Number(inst.percentage ?? 0);
      const computedAmount =
        baseTotalValue > 0
          ? roundMoney((baseTotalValue * pct) / 100)
          : roundMoney(Number(inst.amount ?? 0));
      totalPercentage = roundMoney(totalPercentage + pct);
      totalAmount = roundMoney(totalAmount + computedAmount);
      return {
        ...inst,
        computedAmount,
        computedPercentage: pct,
      };
    }

    const fixed = roundMoney(Number(inst.amount ?? 0));
    const computedPercentage =
      baseTotalValue > 0 ? roundMoney((fixed / baseTotalValue) * 100) : null;
    totalAmount = roundMoney(totalAmount + fixed);
    if (computedPercentage !== null) {
      totalPercentage = roundMoney(totalPercentage + computedPercentage);
    }
    return {
      ...inst,
      computedAmount: fixed,
      computedPercentage,
    };
  });

  return { items, totalAmount, totalPercentage, hasPercentItems };
}

export function extractUnresolvedPlaceholders(
  content: string
): UnresolvedPlaceholder[] {
  const results: UnresolvedPlaceholder[] = [];
  const lines = content.split(/\r?\n/);
  const regex =
    /\[(?:A PREENCHER|A CONFIRMAR|INSERIR|PREENCHER|PENDENTE)[^\]]*\]/gi;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx] ?? "";
    const matches = line.match(regex);
    if (!matches) continue;
    for (const token of matches) {
      results.push({
        token,
        line: idx + 1,
        excerpt: line.trim().slice(0, 140),
      });
    }
  }
  return results;
}

export function buildContractSnapshot(params: {
  company: {
    legalName?: string | null;
    tradeName?: string | null;
    cnpj?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    representativeName?: string | null;
    representativeRole?: string | null;
    representativeCpf?: string | null;
    representativeDocument?: string | null;
    email?: string | null;
    phone?: string | null;
    pixKey?: string | null;
    bankDetails?: string | null;
    defaultForumCity?: string | null;
    defaultSignaturePlatform?: string | null;
  } | null;
  client: {
    id: string;
    name: string;
    company: string;
    personType?: ClientPersonType | null;
    legalName?: string | null;
    tradeName?: string | null;
    document?: string | null;
    address?: string | null;
    representativeName?: string | null;
    representativeRole?: string | null;
    representativeCpf?: string | null;
    representativeDocument?: string | null;
    email?: string | null;
    officialEmail?: string | null;
    phone?: string | null;
    registrationStatus?: ClientRegistrationStatus | null;
  };
  project?: {
    id: string;
    name: string;
    description?: string | null;
    soldValue?: string | null;
    monthlyFee?: string | null;
    startDate?: string | null;
    dueDate?: string | null;
    contractTerms?: ProjectContractTerms | null;
  } | null;
  commercial: {
    totalValue?: string | null;
    setupValue?: string | null;
    monthlyFee?: string | null;
    dueDay?: number | null;
    paymentMethod?: string | null;
    startDate?: string | null;
    dueDate?: string | null;
    ipMode: ContractIpMode;
    templateType: ContractTemplateType;
    documentKind: ContractDocumentKind;
  };
}): ContractSnapshotData {
  return {
    capturedAt: new Date().toISOString(),
    company: {
      legalName: params.company?.legalName ?? null,
      tradeName: params.company?.tradeName ?? null,
      cnpj: params.company?.cnpj ?? null,
      address: params.company?.address ?? null,
      city: params.company?.city ?? null,
      state: params.company?.state ?? null,
      representativeName: params.company?.representativeName ?? null,
      representativeRole: params.company?.representativeRole ?? null,
      representativeCpf: params.company?.representativeCpf ?? null,
      representativeDocument: params.company?.representativeDocument ?? null,
      email: params.company?.email ?? null,
      phone: params.company?.phone ?? null,
      pixKey: params.company?.pixKey ?? null,
      bankDetails: params.company?.bankDetails ?? null,
      defaultForumCity: params.company?.defaultForumCity ?? null,
      defaultSignaturePlatform: params.company?.defaultSignaturePlatform ?? null,
    },
    client: {
      id: params.client.id,
      name: params.client.name,
      company: params.client.company,
      personType: params.client.personType ?? "pj",
      legalName: params.client.legalName ?? null,
      tradeName: params.client.tradeName ?? null,
      document: params.client.document ?? null,
      address: params.client.address ?? null,
      representativeName: params.client.representativeName ?? null,
      representativeRole: params.client.representativeRole ?? null,
      representativeCpf: params.client.representativeCpf ?? null,
      representativeDocument: params.client.representativeDocument ?? null,
      email: params.client.email ?? null,
      officialEmail: params.client.officialEmail ?? null,
      phone: params.client.phone ?? null,
      registrationStatus: params.client.registrationStatus ?? "pendente",
    },
    project: params.project
      ? {
          id: params.project.id,
          name: params.project.name,
          description: params.project.description ?? null,
          soldValue: params.project.soldValue ?? null,
          monthlyFee: params.project.monthlyFee ?? null,
          startDate: params.project.startDate ?? null,
          dueDate: params.project.dueDate ?? null,
          contractTerms: params.project.contractTerms
            ? JSON.parse(JSON.stringify(params.project.contractTerms))
            : null,
        }
      : null,
    commercial: {
      totalValue: params.commercial.totalValue ?? null,
      setupValue: params.commercial.setupValue ?? null,
      monthlyFee: params.commercial.monthlyFee ?? null,
      dueDay: params.commercial.dueDay ?? 10,
      paymentMethod: params.commercial.paymentMethod ?? null,
      startDate: params.commercial.startDate ?? null,
      dueDate: params.commercial.dueDate ?? null,
      ipMode: params.commercial.ipMode,
      templateType: params.commercial.templateType,
      documentKind: params.commercial.documentKind,
    },
  };
}

function isBlank(v: string | null | undefined): boolean {
  return !v || !v.trim();
}

export function analyzeContractDiagnostics(params: {
  company: {
    legalName?: string | null;
    tradeName?: string | null;
    cnpj?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    representativeName?: string | null;
    representativeRole?: string | null;
    representativeCpf?: string | null;
    email?: string | null;
    pixKey?: string | null;
    bankDetails?: string | null;
    defaultForumCity?: string | null;
  } | null;
  client: {
    name?: string | null;
    company?: string | null;
    personType?: ClientPersonType | null;
    legalName?: string | null;
    tradeName?: string | null;
    document?: string | null;
    address?: string | null;
    representativeName?: string | null;
    representativeRole?: string | null;
    representativeCpf?: string | null;
    email?: string | null;
    officialEmail?: string | null;
    registrationStatus?: ClientRegistrationStatus | null;
  } | null;
  project?: {
    name?: string | null;
    description?: string | null;
    soldValue?: string | number | null;
    monthlyFee?: string | number | null;
    contractTerms?: ProjectContractTerms | null;
  } | null;
  contract?: {
    status?: ContractDocStatus;
    totalValue?: string | number | null;
    setupValue?: string | number | null;
    monthlyFee?: string | number | null;
    content?: string | null;
    snapshotData?: ContractSnapshotData | null;
  } | null;
}): ContractDiagnosticsResult {
  const missingCompanyFields: DiagnosticIssue[] = [];
  const missingClientFields: DiagnosticIssue[] = [];
  const missingProjectFields: DiagnosticIssue[] = [];
  const commercialDivergences: DiagnosticIssue[] = [];

  const co = params.company;
  if (!co || isBlank(co.legalName)) {
    missingCompanyFields.push({
      code: "COMPANY_LEGAL_NAME_MISSING",
      severity: "error",
      category: "company",
      field: "legalName",
      message: "Razão social da Contratada (ValeMind) não preenchida em Configurações.",
    });
  }
  if (!co || isBlank(co.cnpj)) {
    missingCompanyFields.push({
      code: "COMPANY_CNPJ_MISSING",
      severity: "error",
      category: "company",
      field: "cnpj",
      message: "CNPJ da Contratada (ValeMind) não preenchido em Configurações.",
    });
  }
  if (!co || isBlank(co.address)) {
    missingCompanyFields.push({
      code: "COMPANY_ADDRESS_MISSING",
      severity: "error",
      category: "company",
      field: "address",
      message: "Endereço da Contratada não preenchido em Configurações.",
    });
  }
  if (!co || (isBlank(co.defaultForumCity) && isBlank(co.city))) {
    missingCompanyFields.push({
      code: "COMPANY_FORUM_MISSING",
      severity: "error",
      category: "company",
      field: "city",
      message: "Cidade/UF (Foro) da Contratada não configurada.",
    });
  }
  if (!co || isBlank(co.representativeName)) {
    missingCompanyFields.push({
      code: "COMPANY_REP_MISSING",
      severity: "error",
      category: "company",
      field: "representativeName",
      message: "Representante legal da Contratada não informado.",
    });
  }
  if (!co || isBlank(co.representativeCpf)) {
    missingCompanyFields.push({
      code: "COMPANY_REP_CPF_MISSING",
      severity: "warning",
      category: "company",
      field: "representativeCpf",
      message: "CPF do representante legal da Contratada não informado.",
    });
  }
  if (!co || isBlank(co.email)) {
    missingCompanyFields.push({
      code: "COMPANY_EMAIL_MISSING",
      severity: "warning",
      category: "company",
      field: "email",
      message: "E-mail oficial da Contratada para notificações não informado.",
    });
  }
  if (!co || (isBlank(co.pixKey) && isBlank(co.bankDetails))) {
    missingCompanyFields.push({
      code: "COMPANY_PAYMENT_MISSING",
      severity: "warning",
      category: "company",
      field: "pixKey",
      message: "Chave PIX / dados bancários da Contratada não informados.",
    });
  }

  const cl = params.client;
  if (cl) {
    const isPj = (cl.personType ?? "pj") === "pj";
    if (isBlank(cl.legalName)) {
      missingClientFields.push({
        code: "CLIENT_LEGAL_NAME_MISSING",
        severity: "error",
        category: "client",
        field: "legalName",
        message: isPj
          ? "Razão social do cliente não preenchida."
          : "Nome civil completo do cliente (PF) não preenchido.",
      });
    }
    if (isBlank(cl.document)) {
      missingClientFields.push({
        code: "CLIENT_DOCUMENT_MISSING",
        severity: "error",
        category: "client",
        field: "document",
        message: isPj
          ? "CNPJ do cliente não informado."
          : "CPF do cliente não informado.",
      });
    }
    if (isBlank(cl.address)) {
      missingClientFields.push({
        code: "CLIENT_ADDRESS_MISSING",
        severity: "error",
        category: "client",
        field: "address",
        message: "Endereço completo do cliente não preenchido.",
      });
    }
    if (isBlank(cl.officialEmail) && isBlank(cl.email)) {
      missingClientFields.push({
        code: "CLIENT_EMAIL_MISSING",
        severity: "error",
        category: "client",
        field: "officialEmail",
        message: "E-mail oficial do cliente para notificações e assinatura não preenchido.",
      });
    }
    if (isPj && isBlank(cl.representativeName)) {
      missingClientFields.push({
        code: "CLIENT_REP_NAME_MISSING",
        severity: "error",
        category: "client",
        field: "representativeName",
        message: "Representante legal da contratante (PJ) não informado.",
      });
    }
    if (isPj && isBlank(cl.representativeCpf)) {
      missingClientFields.push({
        code: "CLIENT_REP_CPF_MISSING",
        severity: "warning",
        category: "client",
        field: "representativeCpf",
        message: "CPF do representante legal da contratante não informado.",
      });
    }
    if (isPj && isBlank(cl.representativeRole)) {
      missingClientFields.push({
        code: "CLIENT_REP_ROLE_MISSING",
        severity: "warning",
        category: "client",
        field: "representativeRole",
        message: "Cargo do representante legal da contratante não informado.",
      });
    }
    if ((cl.registrationStatus ?? "pendente") !== "conferido") {
      missingClientFields.push({
        code: "CLIENT_REGISTRATION_UNCHECKED",
        severity: "warning",
        category: "client",
        field: "registrationStatus",
        message: `Conferência cadastral do cliente ainda está como "${cl.registrationStatus ?? "pendente"}".`,
      });
    }
  }

  const pr = params.project;
  const terms = pr?.contractTerms ?? null;
  if (pr) {
    if (isBlank(terms?.scopeSummary) && isBlank(pr.description)) {
      missingProjectFields.push({
        code: "PROJECT_SCOPE_MISSING",
        severity: "warning",
        category: "project",
        field: "scopeSummary",
        message: "Escopo do projeto não estruturado.",
      });
    }
    if (!terms?.deliverables || terms.deliverables.length === 0) {
      missingProjectFields.push({
        code: "PROJECT_DELIVERABLES_MISSING",
        severity: "warning",
        category: "project",
        field: "deliverables",
        message: "Entregáveis do projeto ainda não foram estruturados.",
      });
    }
    if (!terms?.installments || terms.installments.length === 0) {
      missingProjectFields.push({
        code: "PROJECT_INSTALLMENTS_MISSING",
        severity: "warning",
        category: "project",
        field: "installments",
        message: "Parcelamento e marcos de pagamento ainda não foram estruturados no projeto.",
      });
    }

    const soldVal = Number(pr.soldValue ?? 0);
    const projMonthly = Number(pr.monthlyFee ?? 0);

    // Verificar parcelamento
    if (terms?.installments && terms.installments.length > 0 && soldVal > 0) {
      const norm = normalizeInstallments(terms.installments, soldVal);
      if (
        norm.hasPercentItems &&
        terms.installments.every((i) => i.mode === "percent") &&
        Math.abs(norm.totalPercentage - 100) > 0.01
      ) {
        commercialDivergences.push({
          code: "INSTALLMENTS_PERCENT_NOT_100",
          severity: "error",
          category: "commercial",
          field: "installments",
          message: `A soma dos percentuais do parcelamento é ${norm.totalPercentage}% (esperado: 100%).`,
        });
      }
      if (Math.abs(norm.totalAmount - soldVal) > 0.05) {
        commercialDivergences.push({
          code: "INSTALLMENTS_SUM_DIVERGENCE",
          severity: "error",
          category: "commercial",
          field: "installments",
          message: `A soma das parcelas (R$ ${norm.totalAmount.toFixed(2)}) diverge do valor de desenvolvimento do projeto (R$ ${soldVal.toFixed(2)}).`,
        });
      }
    }

    // Verificar divergência entre mensalidade do projeto e maintenance.monthlyFee
    const maintFee = Number(terms?.maintenance?.monthlyFee ?? 0);
    if (
      terms?.maintenance?.enabled &&
      projMonthly > 0 &&
      maintFee > 0 &&
      Math.abs(projMonthly - maintFee) > 0.05
    ) {
      commercialDivergences.push({
        code: "MAINTENANCE_FEE_DIVERGENCE",
        severity: "warning",
        category: "commercial",
        field: "maintenance.monthlyFee",
        message: `Mensalidade em manutenção (R$ ${maintFee.toFixed(2)}) diverge da mensalidade do projeto (R$ ${projMonthly.toFixed(2)}).`,
      });
    }

    // Verificar divergências entre contrato e projeto
    if (params.contract) {
      const cTotal = Number(params.contract.totalValue ?? 0);
      const cMonthly = Number(params.contract.monthlyFee ?? 0);
      const maintMonths = Number(terms?.maintenance?.durationMonths ?? 0);
      const effectiveMonthly = maintFee || projMonthly;
      const minTotalWithMaintenance =
        soldVal > 0 && maintMonths > 0 && effectiveMonthly > 0
          ? roundMoney(soldVal + maintMonths * effectiveMonthly)
          : null;

      if (
        soldVal > 0 &&
        cTotal > 0 &&
        Math.abs(cTotal - soldVal) > 0.05 &&
        (minTotalWithMaintenance === null ||
          Math.abs(cTotal - minTotalWithMaintenance) > 0.05)
      ) {
        commercialDivergences.push({
          code: "CONTRACT_TOTAL_DIVERGENCE",
          severity: "error",
          category: "commercial",
          field: "totalValue",
          message: `Valor total do contrato (R$ ${cTotal.toFixed(2)}) diverge do projeto (desenvolvimento R$ ${soldVal.toFixed(2)}${minTotalWithMaintenance ? ` / mínimo com manutenção R$ ${minTotalWithMaintenance.toFixed(2)}` : ""}).`,
        });
      }

      if (
        effectiveMonthly > 0 &&
        cMonthly > 0 &&
        Math.abs(cMonthly - effectiveMonthly) > 0.05
      ) {
        commercialDivergences.push({
          code: "CONTRACT_MONTHLY_DIVERGENCE",
          severity: "error",
          category: "commercial",
          field: "monthlyFee",
          message: `Mensalidade do contrato (R$ ${cMonthly.toFixed(2)}) diverge da mensalidade do projeto (R$ ${effectiveMonthly.toFixed(2)}).`,
        });
      }
    }
  }

  // Verificar divergência entre snapshot congelado e cadastro atual do cliente/empresa
  const snap = params.contract?.snapshotData;
  if (snap && cl) {
    if (
      (snap.client.legalName ?? "") !== (cl.legalName ?? "") ||
      (snap.client.document ?? "") !== (cl.document ?? "") ||
      (snap.client.address ?? "") !== (cl.address ?? "")
    ) {
      commercialDivergences.push({
        code: "SNAPSHOT_CLIENT_DRIFT",
        severity: "warning",
        category: "commercial",
        field: "snapshotData",
        message:
          "O cadastro atual do cliente foi alterado após esta versão do contrato. Os dados originais desta versão permanecem preservados no snapshot.",
      });
    }
  }
  if (snap && co) {
    if (
      (snap.company.legalName ?? "") !== (co.legalName ?? "") ||
      (snap.company.cnpj ?? "") !== (co.cnpj ?? "")
    ) {
      commercialDivergences.push({
        code: "SNAPSHOT_COMPANY_DRIFT",
        severity: "warning",
        category: "commercial",
        field: "snapshotData",
        message:
          "Os dados jurídicos da ValeMind foram alterados após esta versão do contrato. Gere uma nova versão se desejar refletir a atualização.",
      });
    }
  }

  const unresolvedPlaceholders = params.contract?.content
    ? extractUnresolvedPlaceholders(params.contract.content)
    : [];

  const allIssues = [
    ...missingCompanyFields,
    ...missingClientFields,
    ...missingProjectFields,
    ...commercialDivergences,
  ];
  const errors = allIssues.filter((i) => i.severity === "error").length;
  const warnings = allIssues.filter((i) => i.severity === "warning").length;

  return {
    missingCompanyFields,
    missingClientFields,
    missingProjectFields,
    commercialDivergences,
    unresolvedPlaceholders,
    readyForApproval: errors === 0,
    readyForSignature: errors === 0 && unresolvedPlaceholders.length === 0,
    summary: {
      errors,
      warnings,
      placeholders: unresolvedPlaceholders.length,
    },
  };
}
