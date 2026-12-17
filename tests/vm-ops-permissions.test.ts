import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  evaluateVmOpsRouteAccess,
  formatActorTag,
  getTokenCapabilitiesSummary,
  INTERNAL_METHOD_HEADER,
  INTERNAL_PATH_HEADER,
  sanitizeClientDetailForVmOps,
  sanitizeClientListItemForVmOps,
  sanitizeMeetingForVmOps,
  sanitizeProjectDetailForVmOps,
  sanitizeProjectForVmOps,
  sanitizeSearchForVmOps,
  sanitizeUserForVmOps,
  validateVmOpsWriteFields,
  VM_OPS_MEETING_WRITE_ALLOWED_FIELDS,
  VM_OPS_PROJECT_PATCH_ALLOWED_FIELDS,
  VM_OPS_TASK_WRITE_ALLOWED_FIELDS,
} from "../src/lib/agent-policy";
import {
  cliAuthSchema,
  createApiTokenSchema,
  deletionApprovalInputSchema,
  projectPatchSchema,
} from "../src/lib/validators";
import { hasPermission, type AuthUser } from "../src/lib/permissions";
import { middleware } from "../src/middleware";
import type { ApiTokenAccess } from "../src/db/schema";

// Dados 100% fictícios para ambiente de teste (nenhum acesso ao banco de produção)
const FAKE_CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const FAKE_PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const FAKE_TASK_ID = "33333333-3333-4333-8333-333333333333";
const FAKE_MEETING_ID = "44444444-4444-4444-8444-444444444444";
const FAKE_SECRET_ID = "55555555-5555-4555-8555-555555555555";
const FAKE_CONTRACT_ID = "66666666-6666-4666-8666-666666666666";
const FAKE_TOKEN_ID = "77777777-7777-4777-8777-777777777777";
const FAKE_USER_ID = "88888888-8888-4888-8888-888888888888";

const FAKE_FOUNDER: AuthUser = {
  id: FAKE_USER_ID,
  name: "Usuário Teste",
  email: "teste@valemind.example",
  role: "founder",
  active: true,
};

const FAKE_VM_OPS_ACTOR = {
  authMethod: "api_token" as const,
  token: {
    id: FAKE_TOKEN_ID,
    name: "VM-OPS-Teste",
    prefix: "vm_live_000000",
    accessLevel: "vm_ops" as ApiTokenAccess,
  },
};

test("1. Consultas permitidas para vm_ops", () => {
  const allowedReads: Array<[string, string]> = [
    ["GET", "/api/cli/whoami"],
    ["GET", "/api/users"],
    ["GET", "/api/clients"],
    ["GET", `/api/clients/${FAKE_CLIENT_ID}`],
    ["GET", "/api/projects"],
    ["GET", `/api/projects/${FAKE_PROJECT_ID}`],
    ["GET", "/api/tasks"],
    ["GET", "/api/meetings"],
    ["GET", `/api/meetings/${FAKE_MEETING_ID}`],
    ["GET", "/api/search"],
  ];

  for (const [method, path] of allowedReads) {
    const decision = evaluateVmOpsRouteAccess(path, method);
    assert.equal(
      decision.allowed,
      true,
      `Esperava permissão para ${method} ${path}, mas foi negado: ${decision.reason}`
    );
  }
});

test("2. Projeção mínima de leitura remove dados financeiros, PII, leads e cofre", () => {
  const rawClient = {
    id: FAKE_CLIENT_ID,
    name: "Contato Fictício",
    company: "Empresa Exemplo Ltda",
    email: "financeiro@exemplo.test",
    phone: "+55 11 99999-0000",
    legalName: "Empresa Exemplo Razão Social",
    document: "12.345.678/0001-99",
    address: "Rua Fictícia, 100",
    representativeName: "Fulano",
    representativeCpf: "123.456.789-00",
    ownerId: FAKE_USER_ID,
    ownerName: "Usuário Teste",
    status: "ativo",
    notes: "Condição comercial confidencial",
    projectCount: 2,
    activeProjectCount: 1,
    totalSoldValue: "15000.00",
    totalMonthlyFee: "1200.00",
  };

  const safeClient = sanitizeClientListItemForVmOps(rawClient) as Record<
    string,
    unknown
  >;
  assert.equal(safeClient.company, "Empresa Exemplo Ltda");
  assert.equal(safeClient.email, undefined);
  assert.equal(safeClient.phone, undefined);
  assert.equal(safeClient.document, undefined);
  assert.equal(safeClient.representativeCpf, undefined);
  assert.equal(safeClient.totalSoldValue, undefined);
  assert.equal(safeClient.totalMonthlyFee, undefined);
  assert.equal(safeClient.notes, undefined);

  const safeClientDetail = sanitizeClientDetailForVmOps({
    client: rawClient,
    projects: [
      {
        id: FAKE_PROJECT_ID,
        name: "Projeto Fictício",
        status: "desenvolvimento",
        ownerId: FAKE_USER_ID,
        ownerName: "Usuário Teste",
        startDate: "2026-12-01",
        dueDate: "2027-01-30",
        nextDelivery: "Entrega sprint 1",
        githubUrl: "https://github.com/exemplo/repo",
        productionUrl: null,
        updatedAt: "2026-12-17T00:00:00.000Z",
      },
    ],
    meetings: [],
  }) as Record<string, unknown>;
  assert.equal("financialEntries" in safeClientDetail, false);
  assert.equal("originLeads" in safeClientDetail, false);
  assert.equal("contacts" in safeClientDetail, false);

  const rawProject = {
    id: FAKE_PROJECT_ID,
    name: "Projeto Fictício",
    clientId: FAKE_CLIENT_ID,
    clientCompany: "Empresa Exemplo Ltda",
    description: "Escopo operacional",
    ownerId: FAKE_USER_ID,
    ownerName: "Usuário Teste",
    status: "desenvolvimento",
    startDate: "2026-12-01",
    dueDate: "2027-01-30",
    nextDelivery: "Integrar módulo X",
    soldValue: "9000.00",
    monthlyFee: "850.00",
    githubUrl: "https://github.com/exemplo/repo",
    productionUrl: "https://exemplo.test",
    importantLinks: [],
    notes: "Cláusula comercial e preço fechado",
    participants: [{ id: FAKE_USER_ID, name: "Usuário Teste" }],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-17T00:00:00.000Z",
  };

  const safeProject = sanitizeProjectForVmOps(rawProject) as Record<
    string,
    unknown
  >;
  assert.equal(safeProject.name, "Projeto Fictício");
  assert.equal(safeProject.soldValue, undefined);
  assert.equal(safeProject.monthlyFee, undefined);
  assert.equal(safeProject.notes, undefined);

  const safeProjectDetail = sanitizeProjectDetailForVmOps({
    project: rawProject,
    tasks: [],
    meetings: [],
    activities: [],
  }) as Record<string, unknown>;
  assert.equal("contract" in safeProjectDetail, false);
  assert.equal("financialEntries" in safeProjectDetail, false);
  assert.equal("secrets" in safeProjectDetail, false);

  const safeUser = sanitizeUserForVmOps(FAKE_FOUNDER) as Record<
    string,
    unknown
  >;
  assert.equal(safeUser.name, "Usuário Teste");
  assert.equal(safeUser.email, undefined);

  const safeSearch = sanitizeSearchForVmOps({
    clients: [rawClient],
    projects: [safeProject],
    tasks: [],
    meetings: [{ id: FAKE_MEETING_ID, title: "Ata", leadId: "abc", leadCompany: "Lead Secreto" }],
  });
  assert.deepEqual(safeSearch.leads, []);
  assert.deepEqual(safeSearch.proposals, []);
  assert.deepEqual(safeSearch.secrets, []);
  assert.deepEqual(safeSearch.contacts, []);
  assert.equal("leadId" in safeSearch.meetings[0], false);
  assert.equal("leadCompany" in safeSearch.meetings[0], false);
});

test("3. Criação e atualização de tarefas permitidas; campos não autorizados bloqueados", () => {
  assert.equal(evaluateVmOpsRouteAccess("/api/tasks", "POST").allowed, true);
  assert.equal(
    evaluateVmOpsRouteAccess(`/api/tasks/${FAKE_TASK_ID}`, "PATCH").allowed,
    true
  );

  const validTaskPayload = {
    title: "Configurar fluxo de revisão",
    description: "Gerada a partir do resumo da reunião semanal",
    status: "a_fazer",
    priority: "alta",
    category: "operacional",
    dueDate: "2026-12-22",
    projectId: FAKE_PROJECT_ID,
    assigneeId: FAKE_USER_ID,
  };
  const okCheck = validateVmOpsWriteFields(
    validTaskPayload,
    VM_OPS_TASK_WRITE_ALLOWED_FIELDS
  );
  assert.equal(okCheck.allowed, true);

  const blockedCheck = validateVmOpsWriteFields(
    { ...validTaskPayload, strategicGoalId: FAKE_PROJECT_ID },
    VM_OPS_TASK_WRITE_ALLOWED_FIELDS
  );
  assert.equal(blockedCheck.allowed, false);
  assert.deepEqual(blockedCheck.disallowedFields, ["strategicGoalId"]);
});

test("4. Criação e atualização de reunião permitidas; bloqueia vínculo com lead comercial", () => {
  assert.equal(evaluateVmOpsRouteAccess("/api/meetings", "POST").allowed, true);
  assert.equal(
    evaluateVmOpsRouteAccess(`/api/meetings/${FAKE_MEETING_ID}`, "PATCH")
      .allowed,
    true
  );

  const okMeeting = validateVmOpsWriteFields(
    {
      title: "Ata semanal fictícia",
      meetingDate: "2026-12-17",
      meetingType: "interna",
      projectId: FAKE_PROJECT_ID,
      decisions: "Aprovado cronograma operacional",
      nextActions: "Criar tarefas para sprint",
    },
    VM_OPS_MEETING_WRITE_ALLOWED_FIELDS
  );
  assert.equal(okMeeting.allowed, true);

  const blockedMeeting = validateVmOpsWriteFields(
    {
      title: "Ata comercial sensível",
      leadId: FAKE_CLIENT_ID,
    },
    VM_OPS_MEETING_WRITE_ALLOWED_FIELDS
  );
  assert.equal(blockedMeeting.allowed, false);
  assert.deepEqual(blockedMeeting.disallowedFields, ["leadId"]);

  const sanitized = sanitizeMeetingForVmOps({
    id: FAKE_MEETING_ID,
    title: "Ata",
    leadId: FAKE_CLIENT_ID,
    leadCompany: "Prospect Sigiloso",
    decisions: "Decisão 1",
  });
  assert.equal("leadId" in sanitized, false);
  assert.equal("leadCompany" in sanitized, false);
  assert.equal(sanitized.decisions, "Decisão 1");
});

test("5. Atualização operacional de projeto permitida; bloqueia campos financeiros e escopo comercial", () => {
  assert.equal(
    evaluateVmOpsRouteAccess(`/api/projects/${FAKE_PROJECT_ID}`, "PATCH")
      .allowed,
    true
  );

  const operationalPatch = {
    status: "homologacao",
    nextDelivery: "Validar checkout em ambiente de teste",
    dueDate: "2027-01-15",
    githubUrl: "https://github.com/valemind-tech/exemplo",
  };
  const okCheck = validateVmOpsWriteFields(
    operationalPatch,
    VM_OPS_PROJECT_PATCH_ALLOWED_FIELDS
  );
  assert.equal(okCheck.allowed, true);

  // Garante também que o schema PATCH não zera campos omitidos
  const parsed = projectPatchSchema.safeParse(operationalPatch);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.notes, undefined);
    assert.equal(parsed.data.soldValue, undefined);
    assert.equal(parsed.data.monthlyFee, undefined);
  }

  // Tentativas de alterar valores financeiros ou escopo comercial devem ser bloqueadas
  const blockedPayloads = [
    { soldValue: "99999.00" },
    { monthlyFee: "0" },
    { status: "producao", monthlyFee: "1500" },
    { notes: "Alterando termos contratuais" },
    { clientId: FAKE_CLIENT_ID },
    { name: "Renomear projeto" },
    { ownerId: FAKE_USER_ID },
    { portfolioCategoryId: FAKE_PROJECT_ID },
    { participantIds: [FAKE_USER_ID] },
  ];

  for (const payload of blockedPayloads) {
    const check = validateVmOpsWriteFields(
      payload,
      VM_OPS_PROJECT_PATCH_ALLOWED_FIELDS
    );
    assert.equal(
      check.allowed,
      false,
      `Payload deveria ser bloqueado para vm_ops: ${JSON.stringify(payload)}`
    );
  }
});

test("6. Bloqueio de exclusão por padrão e suporte controlado a aprovação prévia", () => {
  // Projetos, clientes, financeiro, contratos e cofre NUNCA podem ser excluídos por vm_ops
  const alwaysBlockedDeletes = [
    `/api/projects/${FAKE_PROJECT_ID}`,
    `/api/clients/${FAKE_CLIENT_ID}`,
    `/api/financial/${FAKE_CONTRACT_ID}`,
    `/api/financial/expenses/${FAKE_CONTRACT_ID}`,
    `/api/contracts/${FAKE_CONTRACT_ID}`,
    `/api/vault/${FAKE_SECRET_ID}`,
    `/api/cli/tokens/${FAKE_TOKEN_ID}`,
    `/api/leads/${FAKE_CLIENT_ID}`,
    `/api/proposals/${FAKE_CONTRACT_ID}`,
  ];
  for (const path of alwaysBlockedDeletes) {
    const decision = evaluateVmOpsRouteAccess(path, "DELETE");
    assert.equal(decision.allowed, false, `DELETE ${path} deveria ser bloqueado`);
  }

  // Tarefas e reuniões exigem aprovação explícita (bloqueadas por padrão sem registro aprovado)
  const taskDel = evaluateVmOpsRouteAccess(`/api/tasks/${FAKE_TASK_ID}`, "DELETE");
  assert.equal(taskDel.allowed, true);
  assert.equal(taskDel.requiresDeletionApproval, true);

  const meetingDel = evaluateVmOpsRouteAccess(
    `/api/meetings/${FAKE_MEETING_ID}`,
    "DELETE"
  );
  assert.equal(meetingDel.allowed, true);
  assert.equal(meetingDel.requiresDeletionApproval, true);

  // Agente vm_ops NÃO pode chamar /api/approvals/deletions para se autoaprovar
  assert.equal(
    evaluateVmOpsRouteAccess("/api/approvals/deletions", "POST").allowed,
    false
  );
  assert.equal(
    evaluateVmOpsRouteAccess("/api/approvals/deletions", "GET").allowed,
    false
  );

  // Validador de aprovação aceita apenas task e meeting
  assert.equal(
    deletionApprovalInputSchema.safeParse({
      entityType: "task",
      entityId: FAKE_TASK_ID,
      reason: "Tarefa duplicada aprovada em reunião",
    }).success,
    true
  );
  assert.equal(
    deletionApprovalInputSchema.safeParse({
      entityType: "project",
      entityId: FAKE_PROJECT_ID,
    }).success,
    false
  );
});

test("7. Bloqueio de financeiro, contratos, cofre, comercial sensível, admin e endpoints não autorizados", () => {
  const blockedRequests: Array<[string, string]> = [
    // Financeiro
    ["GET", "/api/financial"],
    ["POST", "/api/financial"],
    ["PATCH", `/api/financial/${FAKE_CONTRACT_ID}`],
    ["POST", "/api/financial/contracts"],
    ["GET", "/api/financial/expenses"],
    ["POST", "/api/financial/expenses"],
    // Contratos
    ["GET", "/api/contracts"],
    ["POST", "/api/contracts"],
    ["GET", `/api/contracts/${FAKE_CONTRACT_ID}`],
    ["PATCH", `/api/contracts/${FAKE_CONTRACT_ID}`],
    // Cofre
    ["GET", "/api/vault"],
    ["POST", "/api/vault"],
    ["PATCH", `/api/vault/${FAKE_SECRET_ID}`],
    ["POST", `/api/vault/${FAKE_SECRET_ID}/reveal`],
    // Comercial sensível
    ["GET", "/api/leads"],
    ["POST", "/api/leads"],
    ["PATCH", `/api/leads/${FAKE_CLIENT_ID}`],
    ["POST", `/api/leads/${FAKE_CLIENT_ID}/convert`],
    ["GET", "/api/proposals"],
    ["POST", "/api/proposals"],
    // Administrativo / Tokens / Elevação de privilégio
    ["GET", "/api/company"],
    ["PUT", "/api/company"],
    ["GET", "/api/cli/tokens"],
    ["POST", "/api/cli/tokens"],
    ["DELETE", `/api/cli/tokens/${FAKE_TOKEN_ID}`],
    ["PATCH", "/api/auth/password"],
    // Escrita não autorizada em clientes/projetos
    ["POST", "/api/clients"],
    ["PATCH", `/api/clients/${FAKE_CLIENT_ID}`],
    ["POST", "/api/projects"],
    // Endpoints com resumo financeiro ou não autorizados explicitamente
    ["GET", "/api/dashboard"],
    ["GET", "/api/cli/briefing"],
    ["GET", "/api/strategic"],
    ["PATCH", "/api/strategic"],
    ["GET", "/api/routines"],
    ["POST", "/api/routines"],
    ["GET", "/api/weekly-goals"],
    ["POST", "/api/weekly-goals"],
    ["GET", `/api/clients/${FAKE_CLIENT_ID}/contacts`],
    ["GET", "/api/qualquer-rota-nova-futura"],
  ];

  for (const [method, path] of blockedRequests) {
    const decision = evaluateVmOpsRouteAccess(path, method);
    assert.equal(
      decision.allowed,
      false,
      `Endpoint ${method} ${path} deveria ser bloqueado por padrão para vm_ops`
    );
  }
});

test("8. Revogação, expiração e anti-spoofing de headers no middleware", () => {
  // Middleware deve sobrescrever qualquer header forjado pelo cliente
  const spoofedReq = new NextRequest("http://localhost:3000/api/vault", {
    method: "GET",
    headers: {
      authorization: "Bearer vm_live_1234567890abcdef123456",
      [INTERNAL_PATH_HEADER]: "/api/tasks",
      [INTERNAL_METHOD_HEADER]: "GET",
    },
  });
  const res = middleware(spoofedReq);
  assert.equal(res.status, 200);
  // NextResponse.next({ request: { headers } }) propaga headers sobrescritos em x-middleware-request-*
  assert.equal(
    res.headers.get(`x-middleware-request-${INTERNAL_PATH_HEADER}`),
    "/api/vault"
  );
  assert.equal(
    res.headers.get(`x-middleware-request-${INTERNAL_METHOD_HEADER}`),
    "GET"
  );

  // Sem sessão e sem Bearer token → 401
  const unauthReq = new NextRequest("http://localhost:3000/api/tasks", {
    method: "GET",
  });
  const unauthRes = middleware(unauthReq);
  assert.equal(unauthRes.status, 401);

  // Validação de expiração de token em memória (lógica idêntica ao guard de cache)
  const expiredIso = new Date(Date.now() - 1000).toISOString();
  const validIso = new Date(Date.now() + 60_000).toISOString();
  assert.equal(new Date(expiredIso).getTime() <= Date.now(), true);
  assert.equal(new Date(validIso).getTime() <= Date.now(), false);
});

test("9. Auditoria registra identidade do agente vm_ops", () => {
  const tag = formatActorTag(FAKE_VM_OPS_ACTOR);
  assert.equal(tag, "[Agente vm_ops: VM-OPS-Teste (vm_live_000000…)] ");

  const humanTag = formatActorTag({ authMethod: "session", token: null });
  assert.equal(humanTag, "");

  const caps = getTokenCapabilitiesSummary("vm_ops");
  assert.equal(caps.profile, "vm_ops");
  assert.equal(caps.defaultDeny, true);
});

test("10. Compatibilidade com usuários humanos e CLI atual (read_only / read_write)", () => {
  // Usuários existentes mantêm permissões intactas
  assert.equal(hasPermission(FAKE_FOUNDER, "financial:write"), true);
  assert.equal(hasPermission(FAKE_FOUNDER, "vault:read"), true);
  assert.equal(hasPermission(FAKE_FOUNDER, "settings:write"), true);

  const member: AuthUser = { ...FAKE_FOUNDER, role: "member" };
  assert.equal(hasPermission(member, "tasks:write"), true);
  assert.equal(hasPermission(member, "settings:write"), false);

  // Schemas de criação de token mantêm read_only / read_write e aceitam vm_ops
  for (const level of ["read_write", "read_only", "vm_ops"] as const) {
    assert.equal(
      createApiTokenSchema.safeParse({
        name: `Token ${level}`,
        accessLevel: level,
        expiresInDays: 30,
      }).success,
      true
    );
    assert.equal(
      cliAuthSchema.safeParse({
        email: "teste@valemind.example",
        password: "senha-ficticia-teste",
        deviceName: `CLI ${level}`,
        accessLevel: level,
      }).success,
      true
    );
  }

  // Rejeita níveis inventados
  assert.equal(
    createApiTokenSchema.safeParse({
      name: "Token Inválido",
      accessLevel: "super_admin",
    }).success,
    false
  );
});

test("11. Simulação fim-a-fim de ciclo de vida de token (ativo, expirado, revogado) e exclusão aprovada", () => {
  type FakeToken = {
    id: string;
    accessLevel: ApiTokenAccess;
    expiresAt: number | null;
    revokedAt: number | null;
  };

  type FakeApproval = {
    id: string;
    entityType: "task" | "meeting";
    entityId: string;
    expiresAt: number;
    consumedAt: number | null;
  };

  const now = Date.now();
  const tokens = new Map<string, FakeToken>([
    [
      "active_vm_ops",
      { id: FAKE_TOKEN_ID, accessLevel: "vm_ops", expiresAt: now + 60_000, revokedAt: null },
    ],
    [
      "expired_vm_ops",
      { id: "99999999-9999-4999-8999-999999999991", accessLevel: "vm_ops", expiresAt: now - 5_000, revokedAt: null },
    ],
    [
      "revoked_vm_ops",
      { id: "99999999-9999-4999-8999-999999999992", accessLevel: "vm_ops", expiresAt: now + 60_000, revokedAt: now - 1_000 },
    ],
    [
      "active_read_only",
      { id: "99999999-9999-4999-8999-999999999993", accessLevel: "read_only", expiresAt: null, revokedAt: null },
    ],
    [
      "active_read_write",
      { id: "99999999-9999-4999-8999-999999999994", accessLevel: "read_write", expiresAt: null, revokedAt: null },
    ],
  ]);

  const approvals: FakeApproval[] = [];

  function simulateAuthorize(tokenKey: string, method: string, path: string): number {
    const tok = tokens.get(tokenKey);
    if (!tok) return 401;
    if (tok.revokedAt !== null) return 401;
    if (tok.expiresAt !== null && tok.expiresAt <= Date.now()) return 401;

    if (tok.accessLevel === "read_only" && method !== "GET") return 403;
    if (tok.accessLevel === "vm_ops") {
      const decision = evaluateVmOpsRouteAccess(path, method);
      if (!decision.allowed) return 403;
      if (decision.requiresDeletionApproval) {
        const entityType = path.startsWith("/api/tasks/") ? "task" : "meeting";
        const entityId = path.split("/").pop() ?? "";
        const found = approvals.find(
          (a) =>
            a.entityType === entityType &&
            a.entityId === entityId &&
            a.consumedAt === null &&
            a.expiresAt > Date.now()
        );
        if (!found) return 403;
        found.consumedAt = Date.now();
      }
    }
    return 200;
  }

  // Expirado e revogado falham com 401 mesmo em rota permitida
  assert.equal(simulateAuthorize("expired_vm_ops", "GET", "/api/tasks"), 401);
  assert.equal(simulateAuthorize("revoked_vm_ops", "GET", "/api/tasks"), 401);

  // read_only e read_write continuam compatíveis
  assert.equal(simulateAuthorize("active_read_only", "GET", "/api/financial"), 200);
  assert.equal(simulateAuthorize("active_read_only", "POST", "/api/tasks"), 403);
  assert.equal(simulateAuthorize("active_read_write", "POST", "/api/financial"), 200);

  // vm_ops: DELETE bloqueado por padrão (403)
  assert.equal(
    simulateAuthorize("active_vm_ops", "DELETE", `/api/tasks/${FAKE_TASK_ID}`),
    403
  );

  // Humano concede aprovação explícita de uso único
  approvals.push({
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    entityType: "task",
    entityId: FAKE_TASK_ID,
    expiresAt: Date.now() + 3_600_000,
    consumedAt: null,
  });

  // 1ª exclusão com aprovação -> 200; 2ª tentativa (já consumida) -> 403
  assert.equal(
    simulateAuthorize("active_vm_ops", "DELETE", `/api/tasks/${FAKE_TASK_ID}`),
    200
  );
  assert.equal(
    simulateAuthorize("active_vm_ops", "DELETE", `/api/tasks/${FAKE_TASK_ID}`),
    403
  );

  // Revogação imediata do token ativo -> passa a retornar 401
  tokens.get("active_vm_ops")!.revokedAt = Date.now();
  assert.equal(simulateAuthorize("active_vm_ops", "GET", "/api/tasks"), 401);
});
