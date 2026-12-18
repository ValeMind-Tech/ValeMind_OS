/**
 * Política centralizada de controle de acesso server-side para o perfil de agente `vm_ops`.
 *
 * Princípio: DEFAULT-DENY por rota, método HTTP, recurso e campos.
 * Qualquer endpoint, método ou campo não listado expressamente abaixo é negado (HTTP 403).
 */

import type { ApiTokenAccess } from "@/db/schema";

export const INTERNAL_PATH_HEADER = "x-vm-request-path";
export const INTERNAL_METHOD_HEADER = "x-vm-request-method";

const UUID_SEGMENT =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export interface VmOpsRouteRule {
  id: string;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  pattern: RegExp;
  requiresDeletionApproval?: boolean;
  description: string;
}

export const VM_OPS_ROUTE_ALLOWLIST: readonly VmOpsRouteRule[] = [
  {
    id: "whoami",
    method: "GET",
    pattern: /^\/api\/cli\/whoami$/,
    description: "Consultar identidade e perfil do token ativo",
  },
  {
    id: "users_list",
    method: "GET",
    pattern: /^\/api\/users$/,
    description: "Listar usuários mínimos (id/nome) para atribuição de tarefas",
  },
  {
    id: "clients_list",
    method: "GET",
    pattern: /^\/api\/clients$/,
    description: "Listar dados operacionais mínimos de clientes",
  },
  {
    id: "clients_get",
    method: "GET",
    pattern: new RegExp(`^/api/clients/${UUID_SEGMENT}$`, "i"),
    description: "Ler dados operacionais mínimos de um cliente",
  },
  {
    id: "projects_list",
    method: "GET",
    pattern: /^\/api\/projects$/,
    description: "Listar projetos sem campos financeiros ou comerciais sensíveis",
  },
  {
    id: "projects_get",
    method: "GET",
    pattern: new RegExp(`^/api/projects/${UUID_SEGMENT}$`, "i"),
    description: "Ler projeto operacional sem contratos, financeiro ou cofre",
  },
  {
    id: "projects_patch",
    method: "PATCH",
    pattern: new RegExp(`^/api/projects/${UUID_SEGMENT}$`, "i"),
    description: "Atualizar apenas campos operacionais autorizados de projetos",
  },
  {
    id: "tasks_list",
    method: "GET",
    pattern: /^\/api\/tasks$/,
    description: "Listar tarefas",
  },
  {
    id: "tasks_create",
    method: "POST",
    pattern: /^\/api\/tasks$/,
    description: "Criar tarefa operacional",
  },
  {
    id: "tasks_patch",
    method: "PATCH",
    pattern: new RegExp(`^/api/tasks/${UUID_SEGMENT}$`, "i"),
    description: "Atualizar tarefa operacional",
  },
  {
    id: "tasks_delete_approved",
    method: "DELETE",
    pattern: new RegExp(`^/api/tasks/${UUID_SEGMENT}$`, "i"),
    requiresDeletionApproval: true,
    description: "Excluir tarefa somente quando houver aprovação prévia explícita",
  },
  {
    id: "meetings_list",
    method: "GET",
    pattern: /^\/api\/meetings$/,
    description: "Listar reuniões sem dados comerciais sensíveis de leads",
  },
  {
    id: "meetings_create",
    method: "POST",
    pattern: /^\/api\/meetings$/,
    description: "Criar ata/reunião operacional",
  },
  {
    id: "meetings_get",
    method: "GET",
    pattern: new RegExp(`^/api/meetings/${UUID_SEGMENT}$`, "i"),
    description: "Ler ata/reunião",
  },
  {
    id: "meetings_patch",
    method: "PATCH",
    pattern: new RegExp(`^/api/meetings/${UUID_SEGMENT}$`, "i"),
    description: "Atualizar ata, tópicos, decisões e próximas ações",
  },
  {
    id: "meetings_delete_approved",
    method: "DELETE",
    pattern: new RegExp(`^/api/meetings/${UUID_SEGMENT}$`, "i"),
    requiresDeletionApproval: true,
    description: "Excluir reunião somente quando houver aprovação prévia explícita",
  },
  {
    id: "search_operational",
    method: "GET",
    pattern: /^\/api\/search$/,
    description: "Busca global filtrada exclusivamente para entidades operacionais",
  },
];

/**
 * Política DEFAULT-DENY para o perfil `vm_pmo` (Equipe PMO / Gestão Contratual no OpenBot).
 * Permite consultas cadastrais, condições comerciais do projeto, diagnósticos e criação/edição
 * de minutas contratuais, mantendo bloqueados financeiro, cofre, tokens e exclusões.
 */
export const VM_PMO_ROUTE_ALLOWLIST: readonly VmOpsRouteRule[] = [
  {
    id: "whoami",
    method: "GET",
    pattern: /^\/api\/cli\/whoami$/,
    description: "Consultar identidade e capacidades do token vm_pmo",
  },
  {
    id: "users_list",
    method: "GET",
    pattern: /^\/api\/users$/,
    description: "Listar usuários mínimos da equipe",
  },
  {
    id: "company_get",
    method: "GET",
    pattern: /^\/api\/company$/,
    description: "Ler dados jurídicos da contratada (ValeMind)",
  },
  {
    id: "clients_list",
    method: "GET",
    pattern: /^\/api\/clients$/,
    description: "Consultar cadastro e dados contratuais de clientes",
  },
  {
    id: "clients_get",
    method: "GET",
    pattern: new RegExp(`^/api/clients/${UUID_SEGMENT}$`, "i"),
    description: "Consultar ficha cadastral e contratual completa de um cliente",
  },
  {
    id: "clients_patch_contractual",
    method: "PATCH",
    pattern: new RegExp(`^/api/clients/${UUID_SEGMENT}$`, "i"),
    description: "Atualizar campos contratuais e conferência cadastral do cliente",
  },
  {
    id: "projects_list",
    method: "GET",
    pattern: /^\/api\/projects$/,
    description: "Listar projetos e condições comerciais/contratuais",
  },
  {
    id: "projects_get",
    method: "GET",
    pattern: new RegExp(`^/api/projects/${UUID_SEGMENT}$`, "i"),
    description: "Ler projeto, escopo, parcelamento, TAP e contratos vinculados (sem cofre/financeiro)",
  },
  {
    id: "projects_patch_contractual",
    method: "PATCH",
    pattern: new RegExp(`^/api/projects/${UUID_SEGMENT}$`, "i"),
    description: "Atualizar escopo, condições comerciais estruturadas e TAP do projeto",
  },
  {
    id: "contracts_list",
    method: "GET",
    pattern: /^\/api\/contracts$/,
    description: "Listar contratos, aditivos, anexos e TAPs",
  },
  {
    id: "contracts_create",
    method: "POST",
    pattern: /^\/api\/contracts$/,
    description: "Criar minuta contratual, aditivo ou TAP (em rascunho/revisão)",
  },
  {
    id: "contracts_get",
    method: "GET",
    pattern: new RegExp(`^/api/contracts/${UUID_SEGMENT}$`, "i"),
    description: "Ler minuta contratual, versões, snapshot e diagnóstico de pendências",
  },
  {
    id: "contracts_patch",
    method: "PATCH",
    pattern: new RegExp(`^/api/contracts/${UUID_SEGMENT}$`, "i"),
    description: "Editar minuta não assinada, anexos e auditoria interna (bloqueado se assinado)",
  },
  {
    id: "contracts_versions_list",
    method: "GET",
    pattern: new RegExp(`^/api/contracts/${UUID_SEGMENT}/versions$`, "i"),
    description: "Listar histórico de versões e snapshots preservados do contrato",
  },
  {
    id: "contracts_versions_create",
    method: "POST",
    pattern: new RegExp(`^/api/contracts/${UUID_SEGMENT}/versions$`, "i"),
    description: "Registrar nova versão de minuta contratual não assinada",
  },
  {
    id: "contracts_attachment_get",
    method: "GET",
    pattern: new RegExp(`^/api/contracts/${UUID_SEGMENT}/attachments/[^/]+$`, "i"),
    description: "Consultar ou baixar anexo vinculado a um contrato",
  },
  {
    id: "proposals_list",
    method: "GET",
    pattern: /^\/api\/proposals$/,
    description: "Consultar propostas comerciais (somente leitura) para conferência de divergências",
  },
  {
    id: "meetings_list",
    method: "GET",
    pattern: /^\/api\/meetings$/,
    description: "Consultar atas de reuniões (somente leitura)",
  },
  {
    id: "meetings_get",
    method: "GET",
    pattern: new RegExp(`^/api/meetings/${UUID_SEGMENT}$`, "i"),
    description: "Ler ata de reunião específica (somente leitura)",
  },
  {
    id: "search_pmo",
    method: "GET",
    pattern: /^\/api\/search$/,
    description: "Busca filtrada para clientes, projetos, reuniões e contratos (sem cofre/leads)",
  },
];

export const VM_PMO_CLIENT_PATCH_ALLOWED_FIELDS = new Set<string>([
  "personType",
  "legalName",
  "tradeName",
  "document",
  "address",
  "representativeName",
  "representativeRole",
  "representativeCpf",
  "representativeDocument",
  "officialEmail",
  "registrationStatus",
  "registrationNotes",
]);

export const VM_PMO_PROJECT_PATCH_ALLOWED_FIELDS = new Set<string>([
  "description",
  "startDate",
  "dueDate",
  "soldValue",
  "monthlyFee",
  "contractTerms",
]);

export const VM_PMO_ALLOWED_CONTRACT_STATUSES = new Set<string>([
  "rascunho",
  "revisao",
]);

/**
 * Campos expressamente autorizados para escrita pelo perfil `vm_ops`.
 * Qualquer campo fora destas listas resulta em HTTP 403.
 */
export const VM_OPS_PROJECT_PATCH_ALLOWED_FIELDS = new Set<string>([
  "status",
  "nextDelivery",
  "dueDate",
  "startDate",
  "description",
  "githubUrl",
  "productionUrl",
  "importantLinks",
]);

export const VM_OPS_TASK_WRITE_ALLOWED_FIELDS = new Set<string>([
  "title",
  "description",
  "status",
  "priority",
  "category",
  "dueDate",
  "projectId",
  "clientId",
  "assigneeId",
]);

export const VM_OPS_MEETING_WRITE_ALLOWED_FIELDS = new Set<string>([
  "title",
  "meetingDate",
  "meetingType",
  "template",
  "clientId",
  "projectId",
  "participants",
  "content",
  "topicsDiscussed",
  "decisions",
  "nextActions",
  "responsibles",
  "dueDate",
  "externalUrl",
  "notes",
]);

export interface RoutePolicyDecision {
  allowed: boolean;
  ruleId?: string;
  requiresDeletionApproval?: boolean;
  reason?: string;
}

export function normalizeApiPathname(rawPath: string): string {
  const withoutQuery = rawPath.split("?")[0] ?? rawPath;
  const trimmed = withoutQuery.trim();
  if (trimmed.length > 1 && trimmed.endsWith("/")) {
    return trimmed.slice(0, -1);
  }
  return trimmed;
}

export function evaluateVmOpsRouteAccess(
  pathname: string | null | undefined,
  method: string | null | undefined
): RoutePolicyDecision {
  if (!pathname || !method) {
    return {
      allowed: false,
      reason: "Contexto de rota/método ausente para validar perfil vm_ops.",
    };
  }

  const normalizedPath = normalizeApiPathname(pathname);
  const normalizedMethod = method.toUpperCase();

  for (const rule of VM_OPS_ROUTE_ALLOWLIST) {
    if (rule.method === normalizedMethod && rule.pattern.test(normalizedPath)) {
      return {
        allowed: true,
        ruleId: rule.id,
        requiresDeletionApproval: Boolean(rule.requiresDeletionApproval),
      };
    }
  }

  return {
    allowed: false,
    reason: `Operação ${normalizedMethod} ${normalizedPath} não autorizada para o perfil vm_ops.`,
  };
}

export function evaluateVmPmoRouteAccess(
  pathname: string | null | undefined,
  method: string | null | undefined
): RoutePolicyDecision {
  if (!pathname || !method) {
    return {
      allowed: false,
      reason: "Contexto de rota/método ausente para validar perfil vm_pmo.",
    };
  }

  const normalizedPath = normalizeApiPathname(pathname);
  const normalizedMethod = method.toUpperCase();

  for (const rule of VM_PMO_ROUTE_ALLOWLIST) {
    if (rule.method === normalizedMethod && rule.pattern.test(normalizedPath)) {
      return {
        allowed: true,
        ruleId: rule.id,
        requiresDeletionApproval: false,
      };
    }
  }

  return {
    allowed: false,
    reason: `Operação ${normalizedMethod} ${normalizedPath} não autorizada para o perfil vm_pmo.`,
  };
}

export interface FieldValidationResult {
  allowed: boolean;
  disallowedFields: string[];
  allowedFieldsUsed: string[];
}

export function validateVmOpsWriteFields(
  body: unknown,
  allowedFields: ReadonlySet<string>
): FieldValidationResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { allowed: true, disallowedFields: [], allowedFieldsUsed: [] };
  }

  const keys = Object.keys(body as Record<string, unknown>);
  const disallowedFields = keys.filter((key) => !allowedFields.has(key));
  const allowedFieldsUsed = keys.filter((key) => allowedFields.has(key));

  return {
    allowed: disallowedFields.length === 0,
    disallowedFields,
    allowedFieldsUsed,
  };
}

/**
 * Projeções mínimas de leitura para `vm_ops` (remove campos financeiros, comerciais sensíveis,
 * documentos fiscais/PII e credenciais do cofre).
 */
export function sanitizeUserForVmOps<
  T extends { id: string; name: string; role: string; active: boolean },
>(user: T) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    active: user.active,
  };
}

export function sanitizeClientListItemForVmOps<
  T extends {
    id: string;
    name: string;
    company: string;
    status: string;
    ownerId: string | null;
    ownerName: string | null;
    projectCount?: number;
    activeProjectCount?: number;
  },
>(client: T) {
  return {
    id: client.id,
    name: client.name,
    company: client.company,
    status: client.status,
    ownerId: client.ownerId,
    ownerName: client.ownerName,
    projectCount: client.projectCount ?? 0,
    activeProjectCount: client.activeProjectCount ?? 0,
  };
}

export function sanitizeClientDetailForVmOps(payload: {
  client: {
    id: string;
    name: string;
    company: string;
    status: string;
    ownerId: string | null;
    ownerName: string | null;
  };
  projects: Array<{
    id: string;
    name: string;
    status: string;
    ownerId: string | null;
    ownerName: string | null;
    startDate: string | null;
    dueDate: string | null;
    nextDelivery: string | null;
    githubUrl: string | null;
    productionUrl: string | null;
    updatedAt: Date | string;
  }>;
  meetings: Array<{
    id: string;
    title: string;
    meetingDate: Date | string;
    decisions: string | null;
    nextActions: string | null;
  }>;
}) {
  return {
    client: {
      id: payload.client.id,
      name: payload.client.name,
      company: payload.client.company,
      status: payload.client.status,
      ownerId: payload.client.ownerId,
      ownerName: payload.client.ownerName,
    },
    projects: payload.projects.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      ownerId: p.ownerId,
      ownerName: p.ownerName,
      startDate: p.startDate,
      dueDate: p.dueDate,
      nextDelivery: p.nextDelivery,
      githubUrl: p.githubUrl,
      productionUrl: p.productionUrl,
      updatedAt: p.updatedAt,
    })),
    meetings: payload.meetings,
  };
}

export function sanitizeProjectForVmOps<
  T extends {
    id: string;
    name: string;
    clientId: string;
    clientCompany?: string;
    clientName?: string;
    description: string | null;
    ownerId: string | null;
    ownerName?: string | null;
    status: string;
    startDate: string | null;
    dueDate: string | null;
    nextDelivery: string | null;
    githubUrl: string | null;
    productionUrl: string | null;
    importantLinks: unknown;
    participants?: Array<{ id: string; name: string }>;
    createdAt: Date | string;
    updatedAt: Date | string;
  },
>(project: T) {
  return {
    id: project.id,
    name: project.name,
    clientId: project.clientId,
    ...(project.clientCompany !== undefined
      ? { clientCompany: project.clientCompany }
      : {}),
    ...(project.clientName !== undefined
      ? { clientName: project.clientName }
      : {}),
    description: project.description,
    ownerId: project.ownerId,
    ...(project.ownerName !== undefined
      ? { ownerName: project.ownerName }
      : {}),
    status: project.status,
    startDate: project.startDate,
    dueDate: project.dueDate,
    nextDelivery: project.nextDelivery,
    githubUrl: project.githubUrl,
    productionUrl: project.productionUrl,
    importantLinks: project.importantLinks,
    ...(project.participants !== undefined
      ? {
          participants: project.participants.map((p) => ({
            id: p.id,
            name: p.name,
          })),
        }
      : {}),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

export function sanitizeProjectDetailForVmOps<
  TProject extends Parameters<typeof sanitizeProjectForVmOps>[0],
>(payload: {
  project: TProject;
  tasks: unknown[];
  meetings: unknown[];
  activities: unknown[];
}) {
  return {
    project: sanitizeProjectForVmOps(payload.project),
    tasks: payload.tasks,
    meetings: payload.meetings,
    activities: payload.activities,
  };
}

export function sanitizeMeetingForVmOps<T extends Record<string, unknown>>(
  meeting: T
): Omit<T, "leadId" | "leadCompany"> {
  const clone = { ...meeting };
  delete clone.leadId;
  delete clone.leadCompany;
  return clone as Omit<T, "leadId" | "leadCompany">;
}

export function sanitizeSearchForVmOps<
  T extends {
    clients: Array<{ id: string; name: string; company: string; status: string }>;
    projects: unknown[];
    tasks: unknown[];
    meetings: Array<Record<string, unknown>>;
  },
>(payload: T) {
  return {
    leads: [],
    proposals: [],
    clients: payload.clients.map((c) => ({
      id: c.id,
      name: c.name,
      company: c.company,
      status: c.status,
    })),
    projects: payload.projects,
    tasks: payload.tasks,
    meetings: payload.meetings.map((m) => sanitizeMeetingForVmOps(m)),
    contracts: [],
    secrets: [],
    contacts: [],
  };
}

export function sanitizeSearchForVmPmo<
  T extends {
    clients: unknown[];
    projects: unknown[];
    meetings: Array<Record<string, unknown>>;
    contracts?: unknown[];
  },
>(payload: T) {
  return {
    leads: [],
    proposals: [],
    clients: payload.clients,
    projects: payload.projects,
    tasks: [],
    meetings: payload.meetings.map((m) => sanitizeMeetingForVmOps(m)),
    contracts: payload.contracts ?? [],
    secrets: [],
    contacts: [],
  };
}

export interface ActivityActorMeta {
  authMethod: "session" | "api_token";
  token?: {
    id: string;
    name: string;
    prefix: string;
    accessLevel: string;
  } | null;
}

export function formatActorTag(actor?: ActivityActorMeta | null): string {
  if (!actor || actor.authMethod !== "api_token" || !actor.token) {
    return "";
  }
  const label =
    actor.token.accessLevel === "vm_ops"
      ? "Agente vm_ops"
      : actor.token.accessLevel === "vm_pmo"
        ? "Agente vm_pmo"
        : `CLI ${actor.token.accessLevel}`;
  return `[${label}: ${actor.token.name} (${actor.token.prefix}…)] `;
}

export function getTokenCapabilitiesSummary(accessLevel: ApiTokenAccess) {
  if (accessLevel === "vm_ops") {
    return {
      profile: "vm_ops",
      defaultDeny: true,
      allowedOperations: VM_OPS_ROUTE_ALLOWLIST.map((r) => ({
        id: r.id,
        method: r.method,
        requiresDeletionApproval: Boolean(r.requiresDeletionApproval),
        description: r.description,
      })),
      allowedProjectWriteFields: Array.from(VM_OPS_PROJECT_PATCH_ALLOWED_FIELDS),
      allowedTaskWriteFields: Array.from(VM_OPS_TASK_WRITE_ALLOWED_FIELDS),
      allowedMeetingWriteFields: Array.from(VM_OPS_MEETING_WRITE_ALLOWED_FIELDS),
    };
  }
  if (accessLevel === "vm_pmo") {
    return {
      profile: "vm_pmo",
      defaultDeny: true,
      allowedOperations: VM_PMO_ROUTE_ALLOWLIST.map((r) => ({
        id: r.id,
        method: r.method,
        requiresDeletionApproval: false,
        description: r.description,
      })),
      allowedClientWriteFields: Array.from(VM_PMO_CLIENT_PATCH_ALLOWED_FIELDS),
      allowedProjectWriteFields: Array.from(VM_PMO_PROJECT_PATCH_ALLOWED_FIELDS),
      allowedContractStatuses: Array.from(VM_PMO_ALLOWED_CONTRACT_STATUSES),
    };
  }
  if (accessLevel === "read_only") {
    return {
      profile: "read_only",
      defaultDeny: false,
      readOnly: true,
    };
  }
  return {
    profile: "read_write",
    defaultDeny: false,
    fullOperationalAccess: true,
  };
}
