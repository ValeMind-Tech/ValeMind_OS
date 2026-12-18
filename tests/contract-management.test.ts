import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeContractDiagnostics,
  buildContractSnapshot,
  computeContractContentHash,
  extractUnresolvedPlaceholders,
  normalizeInstallments,
} from "../src/lib/contract-diagnostics";
import { buildStandardContractText } from "../src/lib/contract-templates";
import {
  evaluateVmOpsRouteAccess,
  evaluateVmPmoRouteAccess,
  validateVmOpsWriteFields,
  VM_PMO_CLIENT_PATCH_ALLOWED_FIELDS,
  VM_PMO_PROJECT_PATCH_ALLOWED_FIELDS,
} from "../src/lib/agent-policy";

test("1. Parcelamento 40/40/20 sobre R$ 6.300,00 (piloto Nardo e Vera) fecha 100% e R$ 6.300,00", () => {
  const norm = normalizeInstallments(
    [
      { label: "1ª Parcela — Entrada", mode: "percent", percentage: 40, milestone: "Início" },
      { label: "2ª Parcela — Homologação", mode: "percent", percentage: 40, milestone: "Entrega E4 + E6" },
      { label: "3ª Parcela — Aceite Integral", mode: "percent", percentage: 20, milestone: "Publicação final" },
    ],
    6300
  );

  assert.equal(norm.totalPercentage, 100);
  assert.equal(norm.totalAmount, 6300);
  assert.equal(norm.items[0].computedAmount, 2520);
  assert.equal(norm.items[1].computedAmount, 2520);
  assert.equal(norm.items[2].computedAmount, 1260);
});

test("2. Diagnóstico identifica divergência comercial (40/40/10 ou valor divergente) e placeholders", () => {
  const diag = analyzeContractDiagnostics({
    company: {
      legalName: "ValeMind Tecnologia LTDA",
      cnpj: "00.000.000/0001-00",
      address: "Rua A, 100",
      city: "Guaratinguetá",
      state: "SP",
      representativeName: "Brian Henrique",
      representativeCpf: "111.222.333-44",
      email: "contato@valemind.com.br",
      pixKey: "contato@valemind.com.br",
    },
    client: {
      company: "Nardo e Vera",
      name: "Diego",
      personType: "pj",
      legalName: null,
      document: null,
      address: null,
      registrationStatus: "pendente",
    },
    project: {
      name: "E-commerce Nardo e Vera",
      soldValue: "6300.00",
      monthlyFee: "550.00",
      contractTerms: {
        installments: [
          { label: "1ª", mode: "percent", percentage: 40 },
          { label: "2ª", mode: "percent", percentage: 40 },
          { label: "3ª", mode: "percent", percentage: 10 },
        ],
        maintenance: { enabled: true, monthlyFee: 550, durationMonths: 3 },
      },
    },
    contract: {
      totalValue: "5000.00",
      monthlyFee: "600.00",
      content: "CLÁUSULA 1 — [A PREENCHER: CNPJ] e [A CONFIRMAR: data].",
    },
  });

  assert.equal(diag.readyForApproval, false);
  assert.equal(diag.readyForSignature, false);
  assert.ok(diag.missingClientFields.some((i) => i.code === "CLIENT_DOCUMENT_MISSING"));
  assert.ok(diag.commercialDivergences.some((i) => i.code === "INSTALLMENTS_PERCENT_NOT_100"));
  assert.ok(diag.commercialDivergences.some((i) => i.code === "INSTALLMENTS_SUM_DIVERGENCE"));
  assert.ok(diag.commercialDivergences.some((i) => i.code === "CONTRACT_TOTAL_DIVERGENCE"));
  assert.ok(diag.commercialDivergences.some((i) => i.code === "CONTRACT_MONTHLY_DIVERGENCE"));
  assert.equal(diag.unresolvedPlaceholders.length, 2);
});

test("3. Geração do contrato padrão Nardo e Vera inclui tabela 40/40/20, 3x R$ 550,00 e R$ 7.950,00 sem placeholders", () => {
  const text = buildStandardContractText({
    documentKind: "contrato",
    templateType: "desenvolvimento_manutencao",
    ipMode: "licenca_mensal",
    company: {
      legalName: "ValeMind Tecnologia LTDA",
      tradeName: "ValeMind",
      cnpj: "12.345.678/0001-90",
      address: "Av. Principal, 100, Guaratinguetá/SP",
      city: "Guaratinguetá",
      state: "SP",
      representativeName: "Brian Henrique",
      representativeRole: "Sócio-Administrador",
      representativeCpf: "111.222.333-44",
      email: "contato@valemind.com.br",
      pixKey: "12.345.678/0001-90",
      defaultForumCity: "Guaratinguetá/SP",
      defaultSignaturePlatform: "Gov.br",
    },
    client: {
      company: "Nardo e Vera",
      name: "Diego",
      personType: "pj",
      legalName: "Nardo e Vera Comércio LTDA",
      tradeName: "Nardo e Vera",
      document: "98.765.432/0001-10",
      address: "Rua das Flores, 200, São Paulo/SP",
      representativeName: "Diego Nardo",
      representativeRole: "Sócio-Administrador",
      representativeCpf: "555.666.777-88",
      officialEmail: "diego@nardoevera.com.br",
    },
    projectName: "Loja Virtual Nardo e Vera",
    totalValue: "6300.00",
    monthlyFee: "550.00",
    paymentMethod: "PIX",
    startDate: "2026-12-11",
    dueDate: "2027-01-31",
    contractTerms: {
      scopeSummary: "Loja virtual completa com painel admin, vitrine em vídeo, Área do Cliente e Mercado Pago.",
      deliverables: [
        { code: "E1", title: "Loja virtual", description: "Catálogo, carrinho e checkout", acceptanceCriteria: "Roteiro E1" },
      ],
      exclusions: ["Produção e gravação de vídeos", "Cadastro em massa de produtos"],
      installments: [
        { label: "Entrada", mode: "percent", percentage: 40, milestone: "Início do projeto", status: "pago" },
        { label: "Homologação", mode: "percent", percentage: 40, milestone: "Entrega E4 e E6", status: "previsto" },
        { label: "Aceite Integral", mode: "percent", percentage: 20, milestone: "Publicação final", status: "previsto" },
      ],
      maintenance: {
        enabled: true,
        monthlyFee: 550,
        durationMonths: 3,
        startCondition: "a partir do Aceite Integral",
        postPhaseModel: "Manutenção sob demanda ou Transição",
      },
      infrastructure: {
        includedInMonthly: true,
        summary: "Servidor, banco de dados, APIs e armazenamento de vídeos",
        thirdPartyCosts: "Domínio próprio e taxas do Mercado Pago por conta da Contratante",
      },
      ipMode: "licenca_mensal",
      ipNotes: "Licença não exclusiva válida inclusive após transição para infraestrutura própria.",
      acceptanceCriteria: "Homologação por evidências e registro escrito do Aprovador.",
      approverName: "Diego Nardo",
    },
  });

  assert.equal(extractUnresolvedPlaceholders(text).length, 0);
  assert.ok(text.includes("40%"));
  assert.ok(text.includes("20%"));
  assert.ok(text.includes("2.520,00"));
  assert.ok(text.includes("1.260,00"));
  assert.ok(text.includes("550,00"));
  assert.ok(text.includes("7.950,00"));
  assert.ok(text.includes("Nardo e Vera Comércio LTDA"));
  assert.equal(computeContractContentHash(text).length, 64);
});

test("4. Snapshot congelado preserva dados originais e detecta alteração posterior do cliente", () => {
  const snap = buildContractSnapshot({
    company: { legalName: "ValeMind LTDA", cnpj: "12.345.678/0001-90" },
    client: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Diego",
      company: "Nardo e Vera",
      legalName: "Nardo e Vera Antiga LTDA",
      document: "11.111.111/0001-11",
      address: "Rua Velha, 10",
    },
    commercial: {
      totalValue: "6300.00",
      monthlyFee: "550.00",
      ipMode: "licenca_mensal",
      templateType: "desenvolvimento_manutencao",
      documentKind: "contrato",
    },
  });

  const diag = analyzeContractDiagnostics({
    company: {
      legalName: "ValeMind LTDA",
      cnpj: "12.345.678/0001-90",
      address: "Rua A",
      city: "Guaratinguetá",
      representativeName: "Brian",
    },
    client: {
      company: "Nardo e Vera",
      legalName: "Nardo e Vera Nova LTDA",
      document: "11.111.111/0001-11",
      address: "Rua Nova, 99",
      representativeName: "Diego",
      officialEmail: "diego@nardoevera.com.br",
      registrationStatus: "conferido",
    },
    contract: {
      totalValue: "6300.00",
      monthlyFee: "550.00",
      content: "Contrato sem placeholders",
      snapshotData: snap,
    },
  });

  assert.equal(snap.client.legalName, "Nardo e Vera Antiga LTDA");
  assert.ok(diag.commercialDivergences.some((d) => d.code === "SNAPSHOT_CLIENT_DRIFT"));
});

test("5. Permissões vm_pmo vs vm_ops: PMO tem acesso contratual sem financeiro/cofre; VM-OPS continua bloqueado em contratos", () => {
  const uuid = "11111111-1111-4111-8111-111111111111";

  // VM-PMO permitido
  assert.equal(evaluateVmPmoRouteAccess("/api/company", "GET").allowed, true);
  assert.equal(evaluateVmPmoRouteAccess("/api/clients", "GET").allowed, true);
  assert.equal(evaluateVmPmoRouteAccess(`/api/clients/${uuid}`, "PATCH").allowed, true);
  assert.equal(evaluateVmPmoRouteAccess(`/api/projects/${uuid}`, "PATCH").allowed, true);
  assert.equal(evaluateVmPmoRouteAccess("/api/contracts", "GET").allowed, true);
  assert.equal(evaluateVmPmoRouteAccess("/api/contracts", "POST").allowed, true);
  assert.equal(evaluateVmPmoRouteAccess(`/api/contracts/${uuid}`, "PATCH").allowed, true);
  assert.equal(evaluateVmPmoRouteAccess(`/api/contracts/${uuid}/versions`, "POST").allowed, true);

  // VM-PMO bloqueado (financeiro, cofre, tokens, DELETE, PUT company)
  assert.equal(evaluateVmPmoRouteAccess("/api/financial", "GET").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess("/api/financial/expenses", "GET").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess("/api/vault", "GET").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess(`/api/vault/${uuid}/reveal`, "POST").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess("/api/cli/tokens", "GET").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess("/api/company", "PUT").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess(`/api/contracts/${uuid}`, "DELETE").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess(`/api/clients/${uuid}`, "DELETE").allowed, false);
  assert.equal(evaluateVmPmoRouteAccess("/api/leads", "GET").allowed, false);

  // VM-OPS continua 100% bloqueado em contratos e empresa
  assert.equal(evaluateVmOpsRouteAccess("/api/contracts", "GET").allowed, false);
  assert.equal(evaluateVmOpsRouteAccess("/api/contracts", "POST").allowed, false);
  assert.equal(evaluateVmOpsRouteAccess("/api/company", "GET").allowed, false);

  // Allowlists de campos do VM-PMO
  assert.equal(
    validateVmOpsWriteFields(
      { legalName: "X", document: "Y", registrationStatus: "conferido" },
      VM_PMO_CLIENT_PATCH_ALLOWED_FIELDS
    ).allowed,
    true
  );
  assert.equal(
    validateVmOpsWriteFields(
      { ownerId: uuid },
      VM_PMO_CLIENT_PATCH_ALLOWED_FIELDS
    ).allowed,
    false
  );
  assert.equal(
    validateVmOpsWriteFields(
      { contractTerms: { scopeSummary: "OK" }, soldValue: "6300.00" },
      VM_PMO_PROJECT_PATCH_ALLOWED_FIELDS
    ).allowed,
    true
  );
  assert.equal(
    validateVmOpsWriteFields(
      { status: "encerrado" },
      VM_PMO_PROJECT_PATCH_ALLOWED_FIELDS
    ).allowed,
    false
  );
});
