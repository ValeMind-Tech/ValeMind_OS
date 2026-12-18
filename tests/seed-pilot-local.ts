/**
 * Seed do piloto Nardo e Vera (40/40/20 sobre R$ 6.300 + 3x R$ 550) exclusivamente
 * em banco local descartável (localhost/127.0.0.1) para validação de UI e PDF.
 */
import pg from "pg";
import { hashPassword } from "../src/lib/password";
import { buildStandardContractText } from "../src/lib/contract-templates";
import {
  buildContractSnapshot,
  computeContractContentHash,
} from "../src/lib/contract-diagnostics";

const DB_URL = process.env.DATABASE_URL ?? "";
if (!DB_URL.includes("127.0.0.1") && !DB_URL.includes("localhost")) {
  throw new Error("ABORTADO: seed-pilot-local exige banco local descartável.");
}

async function main() {
  const pool = new pg.Pool({ connectionString: DB_URL });
  const pwHash = hashPassword("piloto123");
  const {
    rows: [user],
  } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role, active)
     VALUES ('Brian Henrique', 'brian@piloto.local', $1, 'founder', true)
     RETURNING id`,
    [pwHash]
  );

  const company = {
    legalName: "ValeMind Tecnologia e Software LTDA",
    tradeName: "ValeMind",
    cnpj: "54.321.987/0001-10",
    address:
      "Rua Coronel Tamarindo, 250, Centro, Guaratinguetá/SP, CEP 12500-000",
    city: "Guaratinguetá",
    state: "SP",
    representativeName: "Brian Henrique",
    representativeRole: "Sócio-Administrador",
    representativeCpf: "123.456.789-00",
    representativeDocument: "RG 45.678.901-2 SSP/SP",
    email: "contato@valemind.com.br",
    phone: "(12) 99999-0000",
    pixKey: "54.321.987/0001-10",
    bankDetails: "Banco Inter · Ag 0001 · CC 123456-7",
    defaultForumCity: "Guaratinguetá/SP",
    defaultSignaturePlatform: "Gov.br",
    legalNotes: "Emissão de documento fiscal vinculada à quitação das parcelas.",
  };

  await pool.query(
    `INSERT INTO company_settings (legal_name, trade_name, cnpj, address, city, state, representative_name, representative_role, representative_cpf, representative_document, email, phone, pix_key, bank_details, default_forum_city, default_signature_platform, legal_notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    Object.values(company)
  );

  const {
    rows: [client],
  } = await pool.query(
    `INSERT INTO clients (name, company, email, phone, person_type, legal_name, trade_name, document, address, representative_name, representative_role, representative_cpf, representative_document, official_email, registration_status, registration_checked_at, owner_id, status)
     VALUES ('Diego Nardo', 'Nardo e Vera', 'diego@nardoevera.com.br', '(11) 99999-1111', 'pj', 'Nardo e Vera Comércio de Acessórios LTDA', 'Nardo e Vera', '41.222.333/0001-88', 'Av. Paulista, 1000, Bela Vista, São Paulo/SP, CEP 01310-100', 'Diego Nardo', 'Sócio-Administrador', '321.654.987-00', 'RG 33.444.555-6 SSP/SP', 'diego@nardoevera.com.br', 'conferido', now(), $1, 'ativo')
     RETURNING *`,
    [user.id]
  );

  const contractTerms = {
    scopeSummary:
      "Desenvolvimento, publicação e manutenção inicial da loja virtual Nardo e Vera com painel administrativo, vitrine em vídeo, Área do Cliente e pagamento online via Mercado Pago.",
    exclusions: [
      "Projetos adicionais (como personalizador de capinhas de celular)",
      "Produção, gravação e edição de vídeos",
      "Cadastro em massa de produtos e gestão de tráfego pago",
    ],
    deliverables: [
      {
        code: "E1",
        title: "Loja virtual",
        description:
          "Catálogo, busca, filtros, variações, carrinho, cupons e checkout",
        acceptanceCriteria: "Pedido de teste completo",
      },
      {
        code: "E2",
        title: "Painel administrativo",
        description:
          "Gestão de produtos, categorias, cupons, vídeos e pedidos",
        acceptanceCriteria: "Checklist de módulos",
      },
      {
        code: "E3",
        title: "Vitrine em vídeo",
        description: "Página de vídeos, destaque inicial e reprodutor",
        acceptanceCriteria: "Reprodução mobile e desktop",
      },
      {
        code: "E4",
        title: "Área do Cliente",
        description:
          "Cadastro, login, recuperação de senha, endereços e histórico",
        acceptanceCriteria: "Roteiro com conta de teste",
      },
      {
        code: "E5",
        title: "Vídeos da loja",
        description:
          "Substituição dos vídeos demonstrativos pelos oficiais",
        acceptanceCriteria: "Sem vídeos demo remanescentes",
      },
      {
        code: "E6",
        title: "Pagamento online Mercado Pago",
        description: "Checkout integrado na conta da Contratante",
        acceptanceCriteria: "Transações de teste aprovada e recusada",
      },
      {
        code: "E7",
        title: "Publicação HTTPS",
        description: "Publicação em produção no endereço final",
        acceptanceCriteria: "HTTPS ativo com E4 e E6 funcionando",
      },
    ],
    installments: [
      {
        label: "1ª Parcela — Entrada",
        mode: "percent" as const,
        percentage: 40,
        amount: 2520,
        milestone: "Início das atividades (11/12/2026)",
        status: "pago" as const,
      },
      {
        label: "2ª Parcela — Homologação",
        mode: "percent" as const,
        percentage: 40,
        amount: 2520,
        milestone: "Entrega da loja em homologação (E1 a E6)",
        status: "previsto" as const,
      },
      {
        label: "3ª Parcela — Entrega Final",
        mode: "percent" as const,
        percentage: 20,
        amount: 1260,
        milestone: "Publicação final e Aceite Integral (E1 a E7)",
        status: "previsto" as const,
      },
    ],
    paymentMethod: "PIX",
    dueDay: 10,
    maintenance: {
      enabled: true,
      monthlyFee: 550,
      durationMonths: 3,
      startCondition: "a partir do Aceite Integral",
      postPhaseModel:
        "Manutenção sob demanda ou Transição para infraestrutura própria",
    },
    infrastructure: {
      includedInMonthly: true,
      summary:
        "Servidor, banco de dados, APIs e armazenamento de vídeos",
      thirdPartyCosts:
        "Domínio próprio, e-mail transacional e taxas Mercado Pago sob responsabilidade da Contratante",
      transitionTerms:
        "Entrega de pacote técnico completo (código, banco, mídia e roteiro com hash SHA-256) ao fim da Fase Mensal",
    },
    ipMode: "licenca_mensal" as const,
    ipNotes:
      "Licença não exclusiva válida em território nacional, incluindo direito de operação em infraestrutura própria após a Transição.",
    specialConditions:
      "Atividades iniciadas em 11/12/2026 e entrada de R$ 2.520,00 (40%) já recebida passam a ser regidas integralmente por este contrato.",
    acceptanceCriteria:
      "Aceite Integral formalizado por escrito pelo Aprovador após conferência objetiva dos entregáveis E1 a E7.",
    approverName: "Diego Nardo",
    tap: {
      version: "v1.0",
      status: "aprovado" as const,
      objectives:
        "Colocar em operação o e-commerce Nardo e Vera com vitrine em vídeo e pagamento online.",
      assumptions:
        "Envio tempestivo de catálogo, vídeos oficiais e credenciais do Mercado Pago.",
      risks:
        "Atraso no envio de vídeos ou conta Mercado Pago prorroga o cronograma.",
      approvedBy: "Brian Henrique",
    },
  };

  const {
    rows: [project],
  } = await pool.query(
    `INSERT INTO projects (name, client_id, description, owner_id, status, start_date, due_date, next_delivery, sold_value, monthly_fee, contract_terms)
     VALUES ('E-commerce Nardo e Vera', $1, $2, $3, 'desenvolvimento', '2026-12-11', '2027-01-31', 'Homologação E4 e E6', 6300.00, 550.00, $4::jsonb)
     RETURNING *`,
    [client.id, contractTerms.scopeSummary, user.id, JSON.stringify(contractTerms)]
  );

  const content = buildStandardContractText({
    documentKind: "contrato",
    templateType: "desenvolvimento_manutencao",
    ipMode: "licenca_mensal",
    company,
    client: {
      company: client.company,
      name: client.name,
      personType: "pj",
      legalName: client.legal_name,
      tradeName: client.trade_name,
      document: client.document,
      address: client.address,
      representativeName: client.representative_name,
      representativeRole: client.representative_role,
      representativeCpf: client.representative_cpf,
      representativeDocument: client.representative_document,
      email: client.email,
      officialEmail: client.official_email,
    },
    projectName: project.name,
    contractTerms,
    totalValue: "6300.00",
    monthlyFee: "550.00",
    dueDay: 10,
    paymentMethod: "PIX",
    startDate: "2026-12-11",
    dueDate: "2027-01-31",
  });

  const contentHash = computeContractContentHash(content);
  const snapshot = buildContractSnapshot({
    company,
    client: {
      id: client.id,
      name: client.name,
      company: client.company,
      personType: "pj",
      legalName: client.legal_name,
      tradeName: client.trade_name,
      document: client.document,
      address: client.address,
      representativeName: client.representative_name,
      representativeRole: client.representative_role,
      representativeCpf: client.representative_cpf,
      representativeDocument: client.representative_document,
      email: client.email,
      officialEmail: client.official_email,
      registrationStatus: "conferido",
    },
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      soldValue: "6300.00",
      monthlyFee: "550.00",
      startDate: "2026-12-11",
      dueDate: "2027-01-31",
      contractTerms,
    },
    commercial: {
      totalValue: "6300.00",
      monthlyFee: "550.00",
      dueDay: 10,
      paymentMethod: "PIX",
      startDate: "2026-12-11",
      dueDate: "2027-01-31",
      ipMode: "licenca_mensal",
      templateType: "desenvolvimento_manutencao",
      documentKind: "contrato",
    },
  });

  const {
    rows: [doc],
  } = await pool.query(
    `INSERT INTO contract_documents (contract_number, title, document_kind, template_type, source, current_version, client_id, project_id, status, total_value, monthly_fee, due_day, payment_method, start_date, due_date, ip_mode, content, content_hash, snapshot_data, internal_audit_notes, signature_provider, created_by_id)
     VALUES ('VM-2026-001', 'Contrato de Prestação de Serviços — Loja Virtual Nardo e Vera', 'contrato', 'desenvolvimento_manutencao', 'openbot', 1, $1, $2, 'aprovado', 6300.00, 550.00, 10, 'PIX', '2026-12-11', '2027-01-31', 'licenca_mensal', $3, $4, $5::jsonb, 'Parecer PMO: parcelamento 40/40/20 (R$ 2.520 + R$ 2.520 + R$ 1.260) e 3x R$ 550 conferidos.', 'Gov.br', $6)
     RETURNING id, contract_number`,
    [
      client.id,
      project.id,
      content,
      contentHash,
      JSON.stringify(snapshot),
      user.id,
    ]
  );

  await pool.query(
    `INSERT INTO contract_versions (contract_id, version_number, label, source, status_at_version, content, content_hash, snapshot_data, change_summary, created_by_id)
     VALUES ($1, 1, 'v1.0 — Minuta Piloto 40/40/20', 'openbot', 'aprovado', $2, $3, $4::jsonb, 'Emissão piloto Nardo e Vera', $5)`,
    [doc.id, content, contentHash, JSON.stringify(snapshot), user.id]
  );

  console.log(
    JSON.stringify({
      clientId: client.id,
      projectId: project.id,
      contractId: doc.id,
      contractNumber: doc.contract_number,
    })
  );
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
