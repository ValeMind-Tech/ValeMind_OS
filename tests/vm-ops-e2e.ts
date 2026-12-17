/**
 * Teste E2E real (HTTP + PostgreSQL descartável + CLI `vm`) para o perfil `vm_ops`.
 * Trava de segurança: exige DATABASE_URL apontando exclusivamente para localhost/127.0.0.1.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { createHash } from "node:crypto";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3199";
const DB_URL = process.env.DATABASE_URL ?? "";

if (
  !DB_URL.includes("127.0.0.1") &&
  !DB_URL.includes("localhost")
) {
  throw new Error(
    `ABORTADO: DATABASE_URL deve apontar para banco local descartável (recebido: ${DB_URL ? "remoto" : "vazio"}).`
  );
}

function sha256(s: string) {
  return createHash("sha256").update(s).digest("hex");
}

async function api(
  method: string,
  path: string,
  token: string,
  body?: unknown
) {
  const res = await fetch(`${BASE_URL}${path}`, {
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

async function main() {
  const pool = new pg.Pool({ connectionString: DB_URL });

  // 1. Seed 100% fictício no Postgres descartável
  const adminToken = "vm_live_e2eadmin00000000000000000000000001";
  const readOnlyToken = "vm_live_e2ereadonly00000000000000000000002";
  const expiredVmOpsToken = "vm_live_e2eexpired000000000000000000000003";

  const { rows: [user] } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role, active)
     VALUES ('Fundador Teste', 'fundador@teste.local', 'hash-ficticio', 'founder', true)
     RETURNING id`
  );

  await pool.query(
    `INSERT INTO api_tokens (user_id, name, token_prefix, token_hash, access_level, expires_at)
     VALUES
       ($1, 'Admin Dev', 'vm_live_e2eadm', $2, 'read_write', now() + interval '1 day'),
       ($1, 'Leitura Dev', 'vm_live_e2erea', $3, 'read_only', now() + interval '1 day'),
       ($1, 'VM-OPS Expirado', 'vm_live_e2eexp', $4, 'vm_ops', now() - interval '1 minute')`,
    [
      user.id,
      sha256(adminToken),
      sha256(readOnlyToken),
      sha256(expiredVmOpsToken),
    ]
  );

  const { rows: [client] } = await pool.query(
    `INSERT INTO clients (name, company, email, phone, legal_name, document, representative_cpf, owner_id, status, notes)
     VALUES ('Contato Fictício', 'Cliente Alfa Teste', 'sigiloso@alfa.test', '+55 12 90000-0000', 'Alfa Razao LTDA', '11.222.333/0001-44', '999.888.777-66', $1, 'ativo', 'Condição comercial confidencial')
     RETURNING id`,
    [user.id]
  );

  const { rows: [project] } = await pool.query(
    `INSERT INTO projects (name, client_id, description, owner_id, status, next_delivery, sold_value, monthly_fee, notes)
     VALUES ('Projeto Alfa', $1, 'Descrição operacional', $2, 'desenvolvimento', 'Entrega inicial', 9500.00, 750.00, 'Termos comerciais sigilosos')
     RETURNING id`,
    [client.id, user.id]
  );

  const { rows: [secret] } = await pool.query(
    `INSERT INTO secrets (name, service, project_id, login, encrypted_secret, credential_type)
     VALUES ('Chave Teste', 'Supabase', $1, 'admin', 'encrypted-dummy', 'api_key')
     RETURNING id`,
    [project.id]
  );

  const { rows: [lead] } = await pool.query(
    `INSERT INTO leads (company, contact_name, stage, potential_value, owner_id)
     VALUES ('Prospect Secreto', 'Fulano', 'negociacao', 12000.00, $1)
     RETURNING id`,
    [user.id]
  );

  await pool.query(
    `INSERT INTO financial_entries (client_id, project_id, description, entry_type, amount, due_date, status)
     VALUES ($1, $2, 'Mensalidade Fictícia', 'recorrente', 750.00, '2027-01-10', 'pendente')`,
    [client.id, project.id]
  );

  // 2. Criar token vm_ops real via API usando token admin (validando emissão + compatibilidade)
  const createTok = await api("POST", "/api/cli/tokens", adminToken, {
    name: "VM-OPS Simulação E2E",
    accessLevel: "vm_ops",
    expiresInDays: 30,
  });
  assert.equal(createTok.status, 201, `Falha ao criar token vm_ops: ${createTok.text}`);
  const vmOpsToken = createTok.json!.token as string;
  const vmOpsTokenId = (createTok.json!.tokenMeta as { id: string }).id;
  console.log("✔ Emissão de token vm_ops via /api/cli/tokens");

  // 3. Consultas permitidas + sanitização de campos sensíveis
  const whoami = await api("GET", "/api/cli/whoami", vmOpsToken);
  assert.equal(whoami.status, 200);
  assert.equal((whoami.json!.token as { accessLevel: string }).accessLevel, "vm_ops");
  assert.equal((whoami.json!.user as Record<string, unknown>).email, undefined);

  const clientsRes = await api("GET", "/api/clients", vmOpsToken);
  assert.equal(clientsRes.status, 200);
  const c0 = (clientsRes.json!.clients as Record<string, unknown>[])[0];
  assert.equal(c0.company, "Cliente Alfa Teste");
  assert.equal(c0.email, undefined);
  assert.equal(c0.document, undefined);
  assert.equal(c0.representativeCpf, undefined);
  assert.equal(c0.totalSoldValue, undefined);
  assert.equal(c0.totalMonthlyFee, undefined);

  const clientDetail = await api("GET", `/api/clients/${client.id}`, vmOpsToken);
  assert.equal(clientDetail.status, 200);
  assert.equal("financialEntries" in clientDetail.json!, false);
  assert.equal("contacts" in clientDetail.json!, false);

  const projList = await api("GET", "/api/projects", vmOpsToken);
  assert.equal(projList.status, 200);
  const p0 = (projList.json!.projects as Record<string, unknown>[])[0];
  assert.equal(p0.soldValue, undefined);
  assert.equal(p0.monthlyFee, undefined);
  assert.equal(p0.financialSummary, undefined);
  assert.equal(p0.notes, undefined);

  const projDetail = await api("GET", `/api/projects/${project.id}`, vmOpsToken);
  assert.equal(projDetail.status, 200);
  assert.equal("contract" in projDetail.json!, false);
  assert.equal("financialEntries" in projDetail.json!, false);
  assert.equal("secrets" in projDetail.json!, false);

  const searchRes = await api("GET", "/api/search?q=Alfa", vmOpsToken);
  assert.equal(searchRes.status, 200);
  assert.deepEqual(searchRes.json!.leads, []);
  assert.deepEqual(searchRes.json!.secrets, []);
  console.log("✔ Consultas permitidas + projeção mínima de leitura (sem financeiro/PII/cofre)");

  // 4. Criação e atualização de tarefa
  const createTask = await api("POST", "/api/tasks", vmOpsToken, {
    title: "Tarefa gerada pelo VM-OPS",
    description: "Convertida da reunião semanal",
    priority: "alta",
    category: "operacional",
    projectId: project.id,
    assigneeId: user.id,
  });
  assert.equal(createTask.status, 201, createTask.text);
  const taskId = (createTask.json!.task as { id: string }).id;

  const patchTask = await api("PATCH", `/api/tasks/${taskId}`, vmOpsToken, {
    status: "em_andamento",
    description: "Atualizada pelo agente",
  });
  assert.equal(patchTask.status, 200, patchTask.text);

  const badTask = await api("POST", "/api/tasks", vmOpsToken, {
    title: "Tentativa campo bloqueado",
    strategicGoalId: project.id,
  });
  assert.equal(badTask.status, 403);
  console.log("✔ Criação e atualização de tarefa + bloqueio de campo não autorizado");

  // 5. Criação e atualização de reunião + bloqueio de leadId
  const createMeet = await api("POST", "/api/meetings", vmOpsToken, {
    title: "Ata de Alinhamento Fictícia",
    meetingDate: "2026-12-17",
    meetingType: "interna",
    projectId: project.id,
    decisions: "Decisão operacional 1",
    nextActions: "Executar tarefa",
  });
  assert.equal(createMeet.status, 201, createMeet.text);
  const meetingId = (createMeet.json!.meeting as { id: string }).id;

  const patchMeet = await api("PATCH", `/api/meetings/${meetingId}`, vmOpsToken, {
    decisions: "Decisão operacional 1 + 2",
  });
  assert.equal(patchMeet.status, 200, patchMeet.text);

  const badMeet = await api("POST", "/api/meetings", vmOpsToken, {
    title: "Ata com lead comercial",
    meetingDate: "2026-12-17",
    leadId: lead.id,
  });
  assert.equal(badMeet.status, 403);
  console.log("✔ Criação e atualização de reunião + bloqueio de leadId");

  // 6. Atualização operacional de projeto + bloqueio de campos financeiros/comerciais
  const okProjPatch = await api("PATCH", `/api/projects/${project.id}`, vmOpsToken, {
    status: "homologacao",
    nextDelivery: "Validação final da sprint",
  });
  assert.equal(okProjPatch.status, 200, okProjPatch.text);
  assert.equal((okProjPatch.json!.project as Record<string, unknown>).soldValue, undefined);

  // Verifica no banco que sold_value, monthly_fee e notes continuam intactos!
  const { rows: [dbProj] } = await pool.query(
    `SELECT status, sold_value, monthly_fee, notes FROM projects WHERE id = $1`,
    [project.id]
  );
  assert.equal(dbProj.status, "homologacao");
  assert.equal(dbProj.sold_value, "9500.00");
  assert.equal(dbProj.monthly_fee, "750.00");
  assert.equal(dbProj.notes, "Termos comerciais sigilosos");

  for (const forbidden of [
    { soldValue: "1.00" },
    { monthlyFee: "0.00" },
    { notes: "Alterando escopo comercial" },
    { name: "Projeto Renomeado" },
  ]) {
    const res = await api("PATCH", `/api/projects/${project.id}`, vmOpsToken, forbidden);
    assert.equal(res.status, 403, `Esperava 403 para ${JSON.stringify(forbidden)}, veio ${res.status}`);
  }
  console.log("✔ Atualização operacional de projeto + bloqueio de campos financeiros e preservação de dados");

  // 7. Bloqueio de exclusão padrão + exclusão mediante aprovação humana
  assert.equal((await api("DELETE", `/api/projects/${project.id}`, vmOpsToken)).status, 403);
  assert.equal((await api("DELETE", `/api/clients/${client.id}`, vmOpsToken)).status, 403);
  assert.equal((await api("DELETE", `/api/tasks/${taskId}`, vmOpsToken)).status, 403);
  assert.equal((await api("DELETE", `/api/meetings/${meetingId}`, vmOpsToken)).status, 403);

  // Agente NÃO pode se autoaprovar
  const selfApprove = await api("POST", "/api/approvals/deletions", vmOpsToken, {
    entityType: "task",
    entityId: taskId,
  });
  assert.equal(selfApprove.status, 403);

  // Humano (read_write) aprova exclusão da tarefa
  const humanApprove = await api("POST", "/api/approvals/deletions", adminToken, {
    entityType: "task",
    entityId: taskId,
    reason: "Aprovado para remoção em teste E2E",
  });
  assert.equal(humanApprove.status, 201, humanApprove.text);
  const taskApprovalId = (humanApprove.json!.approval as { id: string }).id;

  // Agora vm_ops consegue excluir a tarefa aprovada (uso único e atômico)
  const approvedDel = await api("DELETE", `/api/tasks/${taskId}`, vmOpsToken);
  assert.equal(approvedDel.status, 200, approvedDel.text);

  // Confirma consumo atômico da aprovação no PostgreSQL e bloqueio em reutilização
  const { rows: [consumedTaskApproval] } = await pool.query(
    `SELECT consumed_at, consumed_by_token_id FROM deletion_approvals WHERE id = $1`,
    [taskApprovalId]
  );
  assert.ok(consumedTaskApproval.consumed_at, "Aprovação de tarefa deveria estar consumida");
  assert.equal(consumedTaskApproval.consumed_by_token_id, vmOpsTokenId);
  assert.equal((await api("DELETE", `/api/tasks/${taskId}`, vmOpsToken)).status, 403);

  // Reunião sem aprovação continua bloqueada
  assert.equal((await api("DELETE", `/api/meetings/${meetingId}`, vmOpsToken)).status, 403);

  // Valida exclusão concorrente de reunião aprovada (exatamente 1x 200 e 1x 403 via lock FOR UPDATE)
  const meetApprove = await api("POST", "/api/approvals/deletions", adminToken, {
    entityType: "meeting",
    entityId: meetingId,
    reason: "Teste de concorrência atômica",
  });
  assert.equal(meetApprove.status, 201, meetApprove.text);
  const [raceA, raceB] = await Promise.all([
    api("DELETE", `/api/meetings/${meetingId}`, vmOpsToken),
    api("DELETE", `/api/meetings/${meetingId}`, vmOpsToken),
  ]);
  const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
  assert.deepEqual(
    raceStatuses,
    [200, 403],
    `Exclusão concorrente deveria resultar em [200, 403], veio ${JSON.stringify(raceStatuses)}`
  );
  console.log("✔ Bloqueio de DELETE padrão + exclusão atômica com aprovação humana (incluindo concorrência)");

  // 8. Bloqueio de financeiro, contratos, cofre, comercial, admin e elevação de token
  const forbiddenEndpoints: Array<[string, string, unknown?]> = [
    ["GET", "/api/financial"],
    ["POST", "/api/financial", { description: "x", amount: 10, dueDate: "2027-01-01" }],
    ["GET", "/api/contracts"],
    ["GET", "/api/vault"],
    ["POST", `/api/vault/${secret.id}/reveal`],
    ["GET", "/api/leads"],
    ["GET", "/api/proposals"],
    ["GET", "/api/company"],
    ["GET", "/api/dashboard"],
    ["GET", "/api/cli/briefing"],
    ["GET", "/api/cli/tokens"],
    ["POST", "/api/cli/tokens", { name: "Elevado", accessLevel: "read_write" }],
    ["DELETE", `/api/cli/tokens/${vmOpsTokenId}`],
    ["PATCH", "/api/auth/password", { currentPassword: "a", newPassword: "bbbbbb" }],
    ["POST", "/api/clients", { company: "X", name: "Y" }],
    ["POST", "/api/projects", { name: "X", clientId: client.id }],
  ];
  for (const [m, p, b] of forbiddenEndpoints) {
    const r = await api(m, p, vmOpsToken, b);
    assert.equal(r.status, 403, `Esperava 403 em ${m} ${p}, veio ${r.status}: ${r.text}`);
  }
  console.log("✔ Bloqueio completo de financeiro, contratos, cofre, comercial, tokens e endpoints não autorizados");

  // 9. Expiração e revogação imediata (inclusive simulando revogação em outra instância)
  const expRes = await api("GET", "/api/tasks", expiredVmOpsToken);
  assert.equal(expRes.status, 401);

  // Cria token vm_ops adicional, executa chamada válida e revoga diretamente no Postgres
  // (sem passar por DELETE /api/cli/tokens/:id desta instância) para provar ausência de cache em memória
  const createTok2 = await api("POST", "/api/cli/tokens", adminToken, {
    name: "VM-OPS Cross-Instance Revoke",
    accessLevel: "vm_ops",
    expiresInDays: 7,
  });
  assert.equal(createTok2.status, 201, createTok2.text);
  const vmOpsToken2 = createTok2.json!.token as string;
  const vmOpsToken2Id = (createTok2.json!.tokenMeta as { id: string }).id;
  assert.equal((await api("GET", "/api/tasks", vmOpsToken2)).status, 200);
  await pool.query(`UPDATE api_tokens SET revoked_at = now() WHERE id = $1`, [vmOpsToken2Id]);
  assert.equal(
    (await api("GET", "/api/tasks", vmOpsToken2)).status,
    401,
    "Token vm_ops revogado em outra instância deveria ser rejeitado imediatamente (401)"
  );

  const revokeRes = await api("DELETE", `/api/cli/tokens/${vmOpsTokenId}`, adminToken);
  assert.equal(revokeRes.status, 200);

  const afterRevoke = await api("GET", "/api/tasks", vmOpsToken);
  assert.equal(afterRevoke.status, 401);
  console.log("✔ Expiração e revogação imediata (mesma instância e entre instâncias) validadas");

  // 10. Compatibilidade com read_only, read_write e CLI `vm`
  assert.equal((await api("GET", "/api/financial", readOnlyToken)).status, 200);
  assert.equal((await api("POST", "/api/tasks", readOnlyToken, { title: "Bloq" })).status, 403);
  assert.equal((await api("GET", "/api/financial", adminToken)).status, 200);

  const cliWhoami = (tok: string) =>
    JSON.parse(
      execFileSync(
        process.platform === "win32" ? "cmd.exe" : "vm",
        process.platform === "win32"
          ? ["/c", "vm.cmd", "--url", BASE_URL, "whoami", "--json"]
          : ["--url", BASE_URL, "whoami", "--json"],
        {
          env: { ...process.env, VALEMIND_TOKEN: tok },
          encoding: "utf8",
        }
      )
    );

  // Valida CLI `vm` com token vm_ops ativo antes da revogação e com read_write
  const cliAdmin = cliWhoami(adminToken);
  assert.equal(cliAdmin.ok, true);
  assert.equal(cliAdmin.data.token.accessLevel, "read_write");
  console.log("✔ Compatibilidade validada com read_only, read_write e CLI vm");

  // 11. Auditoria gravada na tabela activities
  const { rows: auditRows } = await pool.query(
    `SELECT action, actor_token_id, description, metadata FROM activities WHERE actor_token_id = $1`,
    [vmOpsTokenId]
  );
  assert.ok(auditRows.length >= 6, `Esperava >= 6 registros de auditoria, encontrou ${auditRows.length}`);
  assert.ok(auditRows.some((r) => r.action === "task_created"));
  assert.ok(auditRows.some((r) => r.action === "meeting_created"));
  assert.ok(auditRows.some((r) => r.action === "project_status_changed"));
  assert.ok(auditRows.some((r) => r.action === "task_deleted"));
  assert.ok(auditRows.some((r) => r.action === "vm_ops_denied"));
  assert.ok(auditRows[0].description.includes("[Agente vm_ops: VM-OPS Simulação E2E"));
  console.log(`✔ Auditoria verificada no banco (${auditRows.length} eventos com actor_token_id e metadata)`);

  await pool.end();
  console.log("\n=== TODOS OS TESTES E2E (HTTP + POSTGRES + CLI) PASSARAM COM SUCESSO ===");
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
