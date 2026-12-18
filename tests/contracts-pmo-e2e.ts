/**
 * Teste E2E completo da Gestão Contratual + Equipe PMO (OpenBot) + Piloto Nardo e Vera.
 * Valida migration 0009, dados contratuais de cliente/empresa/projeto (40/40/20 sobre R$ 6.300 + 3x R$ 550),
 * diagnósticos, versões imutáveis com snapshot preservado, bloqueio 409 de assinados, aditivos,
 * permissões vm_pmo vs vm_ops, revogação imediata entre instâncias e CLI `vm`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { createHash } from "node:crypto";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3198";
const DB_URL = process.env.DATABASE_URL ?? "";
const CLI_ENTRY =
  process.env.VALEMIND_CLI_BIN ??
  path.join("C:", "Users", "Brian", "Desktop", "valemind-cli", "dist", "index.js");

if (!DB_URL.includes("127.0.0.1") && !DB_URL.includes("localhost")) {
  throw new Error("ABORTADO: DATABASE_URL deve apontar exclusivamente para banco local descartável.");
}

function sha256(s: string) {
  return createHash("sha256").update(s).digest("hex");
}

async function api(method: string, route: string, token: string, body?: unknown) {
  const res = await fetch(`${BASE_URL}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

function runCli(args: string[], token: string) {
  const out = execFileSync(process.execPath, [CLI_ENTRY, "--url", BASE_URL, ...args, "--json"], {
    env: { ...process.env, VALEMIND_TOKEN: token },
    encoding: "utf8",
  });
  return JSON.parse(out) as { ok: boolean; data?: Record<string, unknown>; error?: string };
}

async function main() {
  const pool = new pg.Pool({ connectionString: DB_URL });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vm-pmo-pilot-"));

  try {
    const adminToken = "vm_live_pmoadmin000000000000000000000001";
    const { rows: [user] } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, active)
       VALUES ('Brian Henrique', 'brian@teste.local', 'hash-dummy', 'founder', true)
       RETURNING id`
    );
    await pool.query(
      `INSERT INTO api_tokens (user_id, name, token_prefix, token_hash, access_level, expires_at)
       VALUES ($1, 'Admin Piloto', 'vm_live_pmoadm', $2, 'read_write', now() + interval '1 day')`,
      [user.id, sha256(adminToken)]
    );

    // 1. Emitir tokens dedicados vm_pmo e vm_ops via API
    const pmoTokRes = await api("POST", "/api/cli/tokens", adminToken, {
      name: "VM-PMO Piloto",
      accessLevel: "vm_pmo",
      expiresInDays: 30,
    });
    assert.equal(pmoTokRes.status, 201, pmoTokRes.text);
    const pmoToken = pmoTokRes.json!.token as string;
    const pmoTokenId = (pmoTokRes.json!.tokenMeta as { id: string }).id;

    const opsTokRes = await api("POST", "/api/cli/tokens", adminToken, {
      name: "VM-OPS Isolamento",
      accessLevel: "vm_ops",
      expiresInDays: 30,
    });
    assert.equal(opsTokRes.status, 201, opsTokRes.text);
    const opsToken = opsTokRes.json!.token as string;
    console.log("✔ Tokens vm_pmo e vm_ops emitidos com validade definida");

    // 2. Centralizar dados jurídicos da Contratada (ValeMind) via admin
    const compRes = await api("PUT", "/api/company", adminToken, {
      legalName: "ValeMind Tecnologia e Software LTDA",
      tradeName: "ValeMind",
      cnpj: "54.321.987/0001-10",
      address: "Rua Coronel Tamarindo, 250, Centro, Guaratinguetá/SP, CEP 12500-000",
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
    });
    assert.equal(compRes.status, 200, compRes.text);

    // Confirmar que vm_pmo lê /api/company via CLI mas é bloqueado em PUT
    const cliComp = runCli(["company"], pmoToken);
    assert.equal(cliComp.ok, true);
    assert.equal((cliComp.data!.company as { cnpj: string }).cnpj, "54.321.987/0001-10");
    assert.equal((await api("PUT", "/api/company", pmoToken, { legalName: "Hack", tradeName: "Hack" })).status, 403);
    console.log("✔ Dados jurídicos da Contratada centralizados (leitura vm_pmo OK, escrita bloqueada 403)");

    // 3. Cadastrar piloto Nardo e Vera (cliente + projeto com 40/40/20 sobre R$ 6.300 + 3x R$ 550)
    const cliCreate = await api("POST", "/api/clients", adminToken, {
      company: "Nardo e Vera",
      name: "Diego",
      personType: "pj",
      legalName: "Nardo e Vera Comércio de Acessórios LTDA",
      tradeName: "Nardo e Vera",
      document: "41.222.333/0001-88",
      address: "Av. Paulista, 1000, Bela Vista, São Paulo/SP, CEP 01310-100",
      representativeName: "Diego Nardo",
      representativeRole: "Sócio-Administrador",
      representativeCpf: "321.654.987-00",
      representativeDocument: "RG 33.444.555-6 SSP/SP",
      officialEmail: "diego@nardoevera.com.br",
      registrationStatus: "conferido",
      registrationNotes: "Cadastro conferido com cartão CNPJ piloto",
    });
    assert.equal(cliCreate.status, 201, cliCreate.text);
    const clientId = (cliCreate.json!.client as { id: string }).id;

    const projCreate = await api("POST", "/api/projects", adminToken, {
      name: "E-commerce Nardo e Vera",
      clientId,
      status: "desenvolvimento",
      startDate: "2026-12-11",
      dueDate: "2027-01-31",
      soldValue: "6300.00",
      monthlyFee: "550.00",
      description: "Loja virtual completa com vitrine em vídeo, Área do Cliente e Mercado Pago.",
    });
    assert.equal(projCreate.status, 201, projCreate.text);
    const projectId = (projCreate.json!.project as { id: string }).id;

    // 4. Via CLI `vm projects terms` com token vm_pmo: estruturar escopo, entregáveis, 40/40/20 e 3x R$ 550 + TAP
    const termsPath = path.join(tmpDir, "nardo-e-vera-terms.json");
    fs.writeFileSync(
      termsPath,
      JSON.stringify(
        {
          scopeSummary:
            "Desenvolvimento, publicação e manutenção inicial da loja virtual Nardo e Vera com painel administrativo, vitrine em vídeo, Área do Cliente e pagamento online via Mercado Pago.",
          exclusions: [
            "Projetos adicionais (como personalizador de capinhas)",
            "Produção, gravação e edição de vídeos",
            "Cadastro em massa de produtos e gestão de tráfego pago",
          ],
          deliverables: [
            { code: "E1", title: "Loja virtual", description: "Catálogo, busca, filtros, variações, carrinho, cupons e checkout", acceptanceCriteria: "Pedido de teste completo" },
            { code: "E2", title: "Painel administrativo", description: "Gestão de produtos, categorias, cupons, vídeos e pedidos", acceptanceCriteria: "Checklist de módulos" },
            { code: "E3", title: "Vitrine em vídeo", description: "Página de vídeos, destaque inicial e reprodutor", acceptanceCriteria: "Reprodução mobile e desktop" },
            { code: "E4", title: "Área do Cliente", description: "Cadastro, login, recuperação de senha, endereços e histórico", acceptanceCriteria: "Roteiro com conta de teste" },
            { code: "E5", title: "Vídeos da loja", description: "Substituição dos vídeos demonstrativos pelos oficiais", acceptanceCriteria: "Sem vídeos demo remanescentes" },
            { code: "E6", title: "Pagamento online Mercado Pago", description: "Checkout integrado na conta da Contratante", acceptanceCriteria: "Transações de teste aprovada e recusada" },
            { code: "E7", title: "Publicação HTTPS", description: "Publicação em produção no endereço final", acceptanceCriteria: "HTTPS ativo com E4 e E6 funcionando" },
          ],
          installments: [
            { label: "1ª Parcela — Entrada (40%)", mode: "percent", percentage: 40, milestone: "Início das atividades (11/12/2026)", status: "pago" },
            { label: "2ª Parcela — Homologação (40%)", mode: "percent", percentage: 40, milestone: "Entrega da loja em homologação (E1 a E6)", status: "previsto" },
            { label: "3ª Parcela — Entrega Final (20%)", mode: "percent", percentage: 20, milestone: "Publicação final e Aceite Integral (E1 a E7)", status: "previsto" },
          ],
          paymentMethod: "PIX",
          dueDay: 10,
          maintenance: {
            enabled: true,
            monthlyFee: 550,
            durationMonths: 3,
            startCondition: "a partir do Aceite Integral",
            postPhaseModel: "Manutenção sob demanda ou Transição para infraestrutura própria",
            slaSummary: "Atendimento em dias úteis pelos canais oficiais",
          },
          infrastructure: {
            includedInMonthly: true,
            summary: "Servidor, banco de dados, APIs e armazenamento de vídeos",
            thirdPartyCosts: "Domínio próprio, e-mail transacional e taxas Mercado Pago sob responsabilidade da Contratante",
            transitionTerms: "Entrega de pacote técnico completo (código, banco, mídia e roteiro com hash SHA-256) ao fim da Fase Mensal",
          },
          ipMode: "licenca_mensal",
          ipNotes: "Licença não exclusiva válida em território nacional, incluindo direito de operação em infraestrutura própria após a Transição.",
          specialConditions: "Atividades iniciadas em 11/12/2026 e entrada de R$ 2.520,00 (40%) já recebida passam a ser regidas integralmente por este contrato.",
          acceptanceCriteria: "Aceite Integral formalizado por escrito pelo Aprovador após conferência objetiva dos entregáveis E1 a E7.",
          approverName: "Diego Nardo",
          tap: {
            version: "v1.0",
            status: "aprovado",
            objectives: "Colocar em operação o e-commerce Nardo e Vera com vitrine em vídeo e pagamento online.",
            assumptions: "Envio tempestivo de catálogo, vídeos oficiais e credenciais do Mercado Pago.",
            risks: "Atraso no envio de vídeos ou conta Mercado Pago prorroga o cronograma.",
            approvedBy: "Brian Henrique",
          },
        },
        null,
        2
      ),
      "utf8"
    );

    const cliTerms = runCli(["projects", "terms", projectId, "--file", termsPath], pmoToken);
    assert.equal(cliTerms.ok, true);

    const cliProjCheck = runCli(["contracts", "check", projectId, "--project"], pmoToken);
    assert.equal(cliProjCheck.ok, true);
    const pDiag = cliProjCheck.data!.diagnostics as { summary: { errors: number } };
    assert.equal(pDiag.summary.errors, 0, `Projeto piloto não deveria ter erros: ${JSON.stringify(pDiag)}`);
    console.log("✔ Projeto piloto Nardo e Vera estruturado via CLI (40/40/20 = R$ 6.300 + 3x R$ 550, 0 erros)");

    // 5. Criar minuta via OpenBot PMO (CLI `vm contracts create --auto --source openbot`)
    const cliCreateContract = runCli(
      [
        "contracts",
        "create",
        "--client-id",
        clientId,
        "--project-id",
        projectId,
        "--title",
        "Contrato de Prestação de Serviços — Loja Virtual Nardo e Vera",
        "--source",
        "openbot",
        "--auto",
        "--total",
        "6300.00",
        "--monthly",
        "550.00",
        "--ip-mode",
        "licenca_mensal",
        "--label",
        "v1.0 — Minuta Piloto 40/40/20",
        "--audit",
        "Auditoria PMO: parcelamento 40/40/20 conferido (R$ 2.520 + R$ 2.520 + R$ 1.260) + 3 mensalidades de R$ 550.",
      ],
      pmoToken
    );
    assert.equal(cliCreateContract.ok, true);
    const contractId = (cliCreateContract.data!.contract as { id: string }).id;
    const contractNumber = (cliCreateContract.data!.contract as { contractNumber: string }).contractNumber;
    const createdDiag = cliCreateContract.data!.diagnostics as {
      readyForApproval: boolean;
      readyForSignature: boolean;
    };
    assert.equal(createdDiag.readyForApproval, true);
    assert.equal(createdDiag.readyForSignature, true);
    console.log(`✔ Contrato piloto ${contractNumber} criado via CLI vm_pmo (v1, pronto para assinatura)`);

    // 6. Alterar endereço do cliente depois de v1 e confirmar que v1 preservou o snapshot original + alerta drift
    const cliUpdateClient = runCli(
      ["clients", "update", clientId, "--address", "Av. Brigadeiro Faria Lima, 500, São Paulo/SP"],
      pmoToken
    );
    assert.equal(cliUpdateClient.ok, true);

    const detailAfterDrift = runCli(["contracts", "get", contractId], pmoToken);
    const v1List = detailAfterDrift.data!.versions as Array<{
      versionNumber: number;
      snapshotData: { client: { address: string } };
    }>;
    assert.equal(v1List[0].snapshotData.client.address, "Av. Paulista, 1000, Bela Vista, São Paulo/SP, CEP 01310-100");
    const driftDiag = detailAfterDrift.data!.diagnostics as {
      commercialDivergences: Array<{ code: string }>;
    };
    assert.ok(driftDiag.commercialDivergences.some((d) => d.code === "SNAPSHOT_CLIENT_DRIFT"));
    console.log("✔ Snapshot de v1 preservado após edição do cliente + drift detectado automaticamente");

    // 7. Criar versão v2 via CLI `vm contracts update --file` + vincular anexo
    const v2File = path.join(tmpDir, "minuta-v2.md");
    const originalContent = (detailAfterDrift.data!.contract as { content: string }).content;
    fs.writeFileSync(
      v2File,
      originalContent.replace(
        "Av. Paulista, 1000, Bela Vista, São Paulo/SP, CEP 01310-100",
        "Av. Brigadeiro Faria Lima, 500, São Paulo/SP"
      ),
      "utf8"
    );
    const cliV2 = runCli(
      [
        "contracts",
        "update",
        contractNumber,
        "--file",
        v2File,
        "--status",
        "revisao",
        "--label",
        "v2.0 — Endereço atualizado",
        "--summary",
        "Atualizado endereço da Contratante conforme conferência PMO",
      ],
      pmoToken
    );
    assert.equal(cliV2.ok, true);
    assert.equal((cliV2.data!.contract as { currentVersion: number }).currentVersion, 2);

    const cliAttach = runCli(
      [
        "contracts",
        "attach",
        contractNumber,
        "--label",
        "Anexo A — Escopo e Critérios de Aceite v1.0",
        "--kind",
        "anexo",
        "--link",
        "https://drive.google.com/file/d/anexo-a-piloto",
      ],
      pmoToken
    );
    assert.equal(cliAttach.ok, true);

    const cliVersions = runCli(["contracts", "versions", contractNumber], pmoToken);
    const vers = cliVersions.data!.versions as Array<{ versionNumber: number }>;
    assert.equal(vers.length, 2);
    console.log("✔ Versionamento v1 -> v2 + anexo vinculados via CLI");

    // 8. Validar que vm_pmo NÃO pode aprovar/assinar, nem acessar financeiro/cofre/tokens/DELETE
    const pmoSignAttempt = await api("PATCH", `/api/contracts/${contractId}`, pmoToken, {
      status: "assinado",
    });
    assert.equal(pmoSignAttempt.status, 403);
    for (const [m, r] of [
      ["GET", "/api/financial"],
      ["GET", "/api/vault"],
      ["GET", "/api/cli/tokens"],
      ["GET", "/api/leads"],
      ["DELETE", `/api/contracts/${contractId}`],
      ["DELETE", `/api/clients/${clientId}`],
    ] as const) {
      assert.equal((await api(m, r, pmoToken)).status, 403, `vm_pmo deveria tomar 403 em ${m} ${r}`);
    }

    // Validar que vm_ops CONTINUA bloqueado em contratos, empresa e sem contractTerms/PII
    assert.equal((await api("GET", "/api/contracts", opsToken)).status, 403);
    assert.equal((await api("GET", "/api/company", opsToken)).status, 403);
    const opsProj = await api("GET", `/api/projects/${projectId}`, opsToken);
    assert.equal(opsProj.status, 200);
    assert.equal("contractTerms" in (opsProj.json!.project as Record<string, unknown>), false);
    assert.equal("contractDocuments" in opsProj.json!, false);
    const opsClient = await api("GET", `/api/clients/${clientId}`, opsToken);
    assert.equal(opsClient.status, 200);
    assert.equal("document" in (opsClient.json!.client as Record<string, unknown>), false);
    console.log("✔ Segregação vm_pmo (sem financeiro/cofre/assinatura) e vm_ops (sem contratos/PII) validada");

    // 9. Fluxo humano: aprovado -> enviado -> assinado + bloqueio 409 contra alteração silenciosa + Aditivo
    assert.equal((await api("PATCH", `/api/contracts/${contractId}`, adminToken, { status: "aprovado" })).status, 200);
    assert.equal((await api("PATCH", `/api/contracts/${contractId}`, adminToken, { status: "enviado" })).status, 200);
    assert.equal(
      (
        await api("PATCH", `/api/contracts/${contractId}`, adminToken, {
          status: "assinado",
          signedUrl: "https://assinador.gov.br/doc/nardo-e-vera-piloto",
          signatureProvider: "Gov.br",
        })
      ).status,
      200
    );

    // Tentativa de alteração silenciosa no texto ou valor de contrato assinado -> 409 CONFLICT
    const silentEdit = await api("PATCH", `/api/contracts/${contractId}`, adminToken, {
      content: "Texto adulterado silenciosamente após assinatura...",
    });
    assert.equal(silentEdit.status, 409);
    assert.equal(silentEdit.json!.code, "SIGNED_CONTRACT_IMMUTABLE");

    const silentValueEdit = await api("PATCH", `/api/contracts/${contractId}`, adminToken, {
      totalValue: "9999.00",
    });
    assert.equal(silentValueEdit.status, 409);

    const deleteSigned = await api("DELETE", `/api/contracts/${contractId}`, adminToken);
    assert.equal(deleteSigned.status, 409);

    // Criar Termo Aditivo vinculado ao contrato assinado -> 201 OK
    const addendum = await api("POST", "/api/contracts", pmoToken, {
      clientId,
      projectId,
      parentContractId: contractId,
      documentKind: "aditivo",
      title: "1º Termo Aditivo — Módulo Extra",
      autoGenerate: true,
      totalValue: "1200.00",
    });
    assert.equal(addendum.status, 201, addendum.text);
    console.log("✔ Fluxo completo até Assinado, bloqueio 409 contra edição/exclusão silenciosa e emissão de Aditivo validados");

    // 10. Revogação imediata cross-instance do token vm_pmo (update direto no Postgres)
    assert.equal((await api("GET", "/api/contracts", pmoToken)).status, 200);
    await pool.query(`UPDATE api_tokens SET revoked_at = now() WHERE id = $1`, [pmoTokenId]);
    assert.equal((await api("GET", "/api/contracts", pmoToken)).status, 401);
    console.log("✔ Revogação imediata cross-instance de vm_pmo validada (401)");

    console.log("\n=== PILOTO NARDO E VERA + GESTÃO CONTRATUAL PMO E2E: 100% APROVADO ===");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await pool.end();
  }
}

main().catch((err) => {
  console.error("E2E CONTRACTS FAILED:", err);
  process.exit(1);
});
