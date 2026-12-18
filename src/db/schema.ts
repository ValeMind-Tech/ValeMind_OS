import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  integer,
  timestamp,
  numeric,
  date,
  jsonb,
  primaryKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export type ImportantLink = {
  label: string;
  url: string;
};

export type ProjectInstallment = {
  id?: string;
  label: string;
  mode: "percent" | "fixed";
  percentage?: number | null;
  amount?: number | null;
  milestone?: string | null;
  dueDate?: string | null;
  status?: "previsto" | "faturado" | "pago";
};

export type ProjectDeliverable = {
  code?: string | null;
  title: string;
  description?: string | null;
  acceptanceCriteria?: string | null;
  dueDate?: string | null;
};

export type ProjectTapData = {
  version?: string | null;
  status?: "rascunho" | "revisao" | "aprovado";
  objectives?: string | null;
  assumptions?: string | null;
  risks?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  content?: string | null;
};

export type ProjectContractTerms = {
  scopeSummary?: string | null;
  exclusions?: string[];
  deliverables?: ProjectDeliverable[];
  installments?: ProjectInstallment[];
  paymentMethod?: string | null;
  dueDay?: number | null;
  maintenance?: {
    enabled?: boolean;
    monthlyFee?: number | null;
    durationMonths?: number | null;
    startCondition?: string | null;
    postPhaseModel?: string | null;
    slaSummary?: string | null;
  } | null;
  infrastructure?: {
    includedInMonthly?: boolean;
    summary?: string | null;
    thirdPartyCosts?: string | null;
    transitionTerms?: string | null;
  } | null;
  ipMode?: "cessao_apos_quitacao" | "licenca_mensal" | null;
  ipNotes?: string | null;
  specialConditions?: string | null;
  acceptanceCriteria?: string | null;
  approverName?: string | null;
  tap?: ProjectTapData | null;
};

export type ContractAttachment = {
  id: string;
  label: string;
  kind: "anexo" | "auditoria" | "assinado" | "tap" | "outro";
  url: string;
  notes?: string | null;
  versionRef?: string | null;
  addedAt: string;
  content?: string | null;
  filename?: string | null;
  isPrivate?: boolean;
};

export type ContractSnapshotData = {
  capturedAt: string;
  company: {
    legalName: string | null;
    tradeName: string | null;
    cnpj: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    representativeName: string | null;
    representativeRole: string | null;
    representativeCpf: string | null;
    representativeDocument: string | null;
    email: string | null;
    phone: string | null;
    pixKey: string | null;
    bankDetails: string | null;
    defaultForumCity: string | null;
    defaultSignaturePlatform: string | null;
  };
  client: {
    id: string;
    name: string;
    company: string;
    personType: "pj" | "pf";
    legalName: string | null;
    tradeName: string | null;
    document: string | null;
    address: string | null;
    representativeName: string | null;
    representativeRole: string | null;
    representativeCpf: string | null;
    representativeDocument: string | null;
    email: string | null;
    officialEmail: string | null;
    phone: string | null;
    registrationStatus: "pendente" | "incompleto" | "conferido";
  };
  project: {
    id: string;
    name: string;
    description: string | null;
    soldValue: string | null;
    monthlyFee: string | null;
    startDate: string | null;
    dueDate: string | null;
    contractTerms: ProjectContractTerms | null;
  } | null;
  commercial: {
    totalValue: string | null;
    setupValue: string | null;
    monthlyFee: string | null;
    dueDay: number;
    paymentMethod: string | null;
    startDate: string | null;
    dueDate: string | null;
    ipMode: "cessao_apos_quitacao" | "licenca_mensal";
    templateType:
      | "desenvolvimento"
      | "manutencao"
      | "desenvolvimento_manutencao"
      | "personalizado";
    documentKind: "contrato" | "aditivo" | "tap" | "anexo";
  };
};

export type MrrMilestone = {
  month: string; // YYYY-MM
  label: string;
  projected: number;
  target: number;
};

export type SimulatorLeadAssumption = {
  included: boolean;
  setupValue: number;
  monthlyFee: number;
  closeMonth: string; // YYYY-MM
  recurringStartMonth: string; // YYYY-MM
};

export type SimulatorDefaults = {
  extraNewClients: number;
  avgSetupTicket: number;
  avgMonthlyFee: number;
  monthlyFixedCosts: number;
  taxRatePct: number;
  reserveTargetMonths: number;
  newClientStartMonth: string; // YYYY-MM
  selectedLeadAssumptions: Record<string, SimulatorLeadAssumption>;
};

export type CommercialTargets = {
  monthlyProspects: number;
  monthlyConversations: number;
  monthlyMeetings: number;
  monthlyProposals: number;
  monthlyWins: number;
};

export const userRoleEnum = pgEnum("user_role", ["founder", "member"]);

export const leadStageEnum = pgEnum("lead_stage", [
  "identificado",
  "contatado",
  "respondeu",
  "reuniao",
  "proposta",
  "negociacao",
  "fechado",
  "perdido",
]);

export const clientStatusEnum = pgEnum("client_status", [
  "ativo",
  "onboarding",
  "pausado",
  "encerrado",
]);

export const projectStatusEnum = pgEnum("project_status", [
  "planejamento",
  "desenvolvimento",
  "homologacao",
  "producao",
  "manutencao",
  "encerrado",
]);

export const activityEntityEnum = pgEnum("activity_entity", [
  "lead",
  "client",
  "project",
  "proposal",
  "task",
  "financial",
  "meeting",
  "secret",
  "contract",
  "user",
  "system",
]);

export const clientPersonTypeEnum = pgEnum("client_person_type", ["pj", "pf"]);

export const clientRegistrationStatusEnum = pgEnum(
  "client_registration_status",
  ["pendente", "incompleto", "conferido"]
);

export const contractDocStatusEnum = pgEnum("contract_doc_status", [
  "rascunho",
  "revisao",
  "aprovado",
  "enviado",
  "assinado",
  "cancelado",
]);

export const contractDocumentKindEnum = pgEnum("contract_document_kind", [
  "contrato",
  "aditivo",
  "tap",
  "anexo",
]);

export const contractTemplateTypeEnum = pgEnum("contract_template_type", [
  "desenvolvimento",
  "manutencao",
  "desenvolvimento_manutencao",
  "personalizado",
]);

export const contractIpModeEnum = pgEnum("contract_ip_mode", [
  "cessao_apos_quitacao",
  "licenca_mensal",
]);

export const financialStatusEnum = pgEnum("financial_status", [
  "previsto",
  "pendente",
  "pago",
  "atrasado",
  "cancelado",
]);

export const financialEntryTypeEnum = pgEnum("financial_entry_type", [
  "pontual",
  "recorrente",
]);

export const meetingTypeEnum = pgEnum("meeting_type", [
  "interna",
  "cliente",
  "comercial",
]);

export const credentialTypeEnum = pgEnum("credential_type", [
  "senha",
  "api_key",
  "token",
  "ssh",
  "env",
  "outro",
]);

export const proposalStatusEnum = pgEnum("proposal_status", [
  "rascunho",
  "enviada",
  "em_negociacao",
  "aprovada",
  "recusada",
  "expirada",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "a_fazer",
  "em_andamento",
  "revisao",
  "concluido",
]);

export const taskPriorityEnum = pgEnum("task_priority", [
  "baixa",
  "media",
  "alta",
  "urgente",
]);

export const taskCategoryEnum = pgEnum("task_category", [
  "comercial",
  "desenvolvimento",
  "financeiro",
  "estrategia",
  "operacional",
]);

export const strategicGoalPeriodEnum = pgEnum("strategic_goal_period", [
  "anual",
  "trimestral",
  "mensal",
]);

export const strategicGoalCategoryEnum = pgEnum("strategic_goal_category", [
  "financeiro",
  "comercial",
  "produto",
  "operacional",
  "marketing",
]);

export const strategicGoalStatusEnum = pgEnum("strategic_goal_status", [
  "nao_iniciada",
  "em_andamento",
  "em_risco",
  "concluida",
]);

export const expenseTypeEnum = pgEnum("expense_type", [
  "fixo",
  "projeto",
  "variavel",
  "imposto",
  "reserva",
]);

export const routineFrequencyEnum = pgEnum("routine_frequency", [
  "semanal",
  "mensal",
]);

export const apiTokenAccessEnum = pgEnum("api_token_access", [
  "read_write",
  "read_only",
  "vm_ops",
  "vm_pmo",
]);

export const deletionApprovalEntityEnum = pgEnum("deletion_approval_entity", [
  "task",
  "meeting",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRoleEnum("role").notNull().default("founder"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)]
);

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    accessLevel: apiTokenAccessEnum("access_level")
      .notNull()
      .default("read_write"),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("api_tokens_user_id_idx").on(table.userId),
    index("api_tokens_revoked_idx").on(table.revokedAt),
  ]
);

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    company: text("company").notNull(),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    instagram: text("instagram"),
    legalName: text("legal_name"),
    personType: clientPersonTypeEnum("person_type").notNull().default("pj"),
    tradeName: text("trade_name"),
    document: text("document"),
    address: text("address"),
    representativeName: text("representative_name"),
    representativeRole: text("representative_role"),
    representativeCpf: text("representative_cpf"),
    representativeDocument: text("representative_document"),
    officialEmail: text("official_email"),
    registrationStatus: clientRegistrationStatusEnum("registration_status")
      .notNull()
      .default("pendente"),
    registrationCheckedAt: timestamp("registration_checked_at", {
      withTimezone: true,
    }),
    registrationNotes: text("registration_notes"),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    status: clientStatusEnum("status").notNull().default("ativo"),
    importantLinks: jsonb("important_links")
      .$type<ImportantLink[]>()
      .notNull()
      .default([]),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("clients_owner_id_idx").on(table.ownerId),
    index("clients_status_idx").on(table.status),
  ]
);

export const strategicPortfolio = pgTable(
  "strategic_portfolio",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    priority2027: boolean("priority_2027").notNull().default(false),
    reusableProduct: boolean("reusable_product").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  }
);

export const strategicGoals = pgTable(
  "strategic_goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").unique(),
    title: text("title").notNull(),
    description: text("description"),
    year: integer("year").notNull().default(2027),
    periodType: strategicGoalPeriodEnum("period_type").notNull().default("anual"),
    quarter: integer("quarter"),
    month: integer("month"),
    category: strategicGoalCategoryEnum("category").notNull().default("operacional"),
    metricKey: text("metric_key"),
    unit: text("unit").notNull().default("un"),
    targetValue: numeric("target_value", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    currentValue: numeric("current_value", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    status: strategicGoalStatusEnum("status").notNull().default("em_andamento"),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("strategic_goals_year_period_idx").on(table.year, table.periodType),
    index("strategic_goals_quarter_idx").on(table.quarter),
  ]
);

export const strategicPlanningConfig = pgTable("strategic_planning_config", {
  id: uuid("id").defaultRandom().primaryKey(),
  year: integer("year").notNull().unique().default(2027),
  mrrMilestones: jsonb("mrr_milestones")
    .$type<MrrMilestone[]>()
    .notNull()
    .default([]),
  simulatorDefaults: jsonb("simulator_defaults")
    .$type<SimulatorDefaults>()
    .notNull(),
  commercialTargets: jsonb("commercial_targets")
    .$type<CommercialTargets>()
    .notNull(),
  prioritySegments: jsonb("priority_segments")
    .$type<string[]>()
    .notNull()
    .default([]),
  priorityRegions: jsonb("priority_regions")
    .$type<string[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    company: text("company").notNull(),
    contactName: text("contact_name").notNull(),
    phone: text("phone"),
    email: text("email"),
    website: text("website"),
    instagram: text("instagram"),
    source: text("source"),
    segment: text("segment"),
    region: text("region"),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    portfolioCategoryId: uuid("portfolio_category_id").references(
      () => strategicPortfolio.id,
      { onDelete: "set null" }
    ),
    existingClientId: uuid("existing_client_id").references(() => clients.id, {
      onDelete: "set null",
    }),
    stage: leadStageEnum("stage").notNull().default("identificado"),
    lastContactAt: timestamp("last_contact_at", { withTimezone: true }),
    nextAction: text("next_action"),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    potentialValue: numeric("potential_value", { precision: 12, scale: 2 }),
    potentialSetupValue: numeric("potential_setup_value", { precision: 12, scale: 2 }),
    potentialMonthlyFee: numeric("potential_monthly_fee", { precision: 12, scale: 2 }),
    probability: integer("probability"),
    expectedCloseDate: date("expected_close_date"),
    expectedRecurringStartDate: date("expected_recurring_start_date"),
    notes: text("notes"),
    convertedClientId: uuid("converted_client_id").references(() => clients.id, {
      onDelete: "set null",
    }),
    convertedAt: timestamp("converted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("leads_stage_idx").on(table.stage),
    index("leads_owner_id_idx").on(table.ownerId),
    index("leads_converted_client_id_idx").on(table.convertedClientId),
    index("leads_existing_client_id_idx").on(table.existingClientId),
    index("leads_portfolio_category_id_idx").on(table.portfolioCategoryId),
  ]
);

export const leadInteractions = pgTable(
  "lead_interactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    channel: text("channel").notNull().default("WhatsApp"),
    summary: text("summary").notNull(),
    nextStep: text("next_step"),
    interactionDate: timestamp("interaction_date", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("lead_interactions_lead_id_idx").on(table.leadId),
    index("lead_interactions_date_idx").on(table.interactionDate),
  ]
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    role: text("role"),
    email: text("email"),
    phone: text("phone"),
    isPrimary: boolean("is_primary").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("contacts_client_id_idx").on(table.clientId)]
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    description: text("description"),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    portfolioCategoryId: uuid("portfolio_category_id").references(
      () => strategicPortfolio.id,
      { onDelete: "set null" }
    ),
    status: projectStatusEnum("status").notNull().default("planejamento"),
    startDate: date("start_date"),
    dueDate: date("due_date"),
    nextDelivery: text("next_delivery"),
    soldValue: numeric("sold_value", { precision: 12, scale: 2 }),
    monthlyFee: numeric("monthly_fee", { precision: 12, scale: 2 }),
    githubUrl: text("github_url"),
    productionUrl: text("production_url"),
    importantLinks: jsonb("important_links")
      .$type<ImportantLink[]>()
      .notNull()
      .default([]),
    contractTerms: jsonb("contract_terms").$type<ProjectContractTerms | null>(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("projects_client_id_idx").on(table.clientId),
    index("projects_owner_id_idx").on(table.ownerId),
    index("projects_status_idx").on(table.status),
  ]
);

export const projectParticipants = pgTable(
  "project_participants",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.userId] })]
);

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    actorTokenId: uuid("actor_token_id").references(() => apiTokens.id, {
      onDelete: "set null",
    }),
    entityType: activityEntityEnum("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(),
    description: text("description").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("activities_entity_idx").on(table.entityType, table.entityId),
    index("activities_created_at_idx").on(table.createdAt),
    index("activities_actor_token_idx").on(table.actorTokenId),
  ]
);

export const deletionApprovals = pgTable(
  "deletion_approvals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entityType: deletionApprovalEntityEnum("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    approvedById: uuid("approved_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reason: text("reason"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    consumedByTokenId: uuid("consumed_by_token_id").references(
      () => apiTokens.id,
      { onDelete: "set null" }
    ),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("deletion_approvals_entity_idx").on(table.entityType, table.entityId),
    index("deletion_approvals_expires_idx").on(table.expiresAt),
  ]
);

export const proposals = pgTable(
  "proposals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    clientId: uuid("client_id").references(() => clients.id, {
      onDelete: "set null",
    }),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    status: proposalStatusEnum("status").notNull().default("rascunho"),
    totalValue: numeric("total_value", { precision: 12, scale: 2 }),
    setupValue: numeric("setup_value", { precision: 12, scale: 2 }),
    monthlyFee: numeric("monthly_fee", { precision: 12, scale: 2 }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    validUntil: date("valid_until"),
    documentUrl: text("document_url"),
    scope: text("scope"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("proposals_lead_id_idx").on(table.leadId),
    index("proposals_client_id_idx").on(table.clientId),
    index("proposals_status_idx").on(table.status),
  ]
);

export const recurringTaskRoutines = pgTable(
  "recurring_task_routines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").unique(),
    title: text("title").notNull(),
    description: text("description"),
    category: taskCategoryEnum("category").notNull().default("operacional"),
    priority: taskPriorityEnum("priority").notNull().default("media"),
    frequency: routineFrequencyEnum("frequency").notNull().default("semanal"),
    dayOfWeek: integer("day_of_week"),
    dayOfMonth: integer("day_of_month"),
    assigneeId: uuid("assignee_id").references(() => users.id, {
      onDelete: "set null",
    }),
    strategicGoalId: uuid("strategic_goal_id").references(
      () => strategicGoals.id,
      { onDelete: "set null" }
    ),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  }
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    clientId: uuid("client_id").references(() => clients.id, {
      onDelete: "set null",
    }),
    assigneeId: uuid("assignee_id").references(() => users.id, {
      onDelete: "set null",
    }),
    category: taskCategoryEnum("category").notNull().default("operacional"),
    strategicGoalId: uuid("strategic_goal_id").references(
      () => strategicGoals.id,
      { onDelete: "set null" }
    ),
    routineId: uuid("routine_id").references(() => recurringTaskRoutines.id, {
      onDelete: "set null",
    }),
    occurrenceKey: text("occurrence_key").unique(),
    priority: taskPriorityEnum("priority").notNull().default("media"),
    dueDate: date("due_date"),
    status: taskStatusEnum("status").notNull().default("a_fazer"),
    description: text("description"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("tasks_project_id_idx").on(table.projectId),
    index("tasks_client_id_idx").on(table.clientId),
    index("tasks_assignee_id_idx").on(table.assigneeId),
    index("tasks_status_idx").on(table.status),
    index("tasks_due_date_idx").on(table.dueDate),
    index("tasks_category_idx").on(table.category),
    index("tasks_strategic_goal_id_idx").on(table.strategicGoalId),
  ]
);

export const recurringPayments = pgTable(
  "recurring_payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    totalSoldValue: numeric("total_sold_value", { precision: 12, scale: 2 }),
    setupValue: numeric("setup_value", { precision: 12, scale: 2 }),
    monthlyFee: numeric("monthly_fee", { precision: 12, scale: 2 }),
    billingStartDate: date("billing_start_date"),
    dueDay: integer("due_day").notNull().default(10),
    secondDueDay: integer("second_due_day"),
    paymentMethod: text("payment_method"),
    installmentsCount: integer("installments_count").notNull().default(1),
    active: boolean("active").notNull().default(true),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("recurring_payments_project_id_uidx").on(table.projectId),
    index("recurring_payments_client_id_idx").on(table.clientId),
  ]
);

export const financialEntries = pgTable(
  "financial_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    recurringPaymentId: uuid("recurring_payment_id").references(
      () => recurringPayments.id,
      { onDelete: "set null" }
    ),
    description: text("description").notNull(),
    entryType: financialEntryTypeEnum("entry_type").notNull().default("pontual"),
    referenceMonth: text("reference_month"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    dueDate: date("due_date").notNull(),
    paidAt: date("paid_at"),
    status: financialStatusEnum("status").notNull().default("pendente"),
    paymentMethod: text("payment_method"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("financial_entries_client_id_idx").on(table.clientId),
    index("financial_entries_project_id_idx").on(table.projectId),
    index("financial_entries_status_idx").on(table.status),
    index("financial_entries_due_date_idx").on(table.dueDate),
    uniqueIndex("financial_entries_recurring_month_uidx").on(
      table.recurringPaymentId,
      table.referenceMonth
    ),
  ]
);

export const financialExpenses = pgTable(
  "financial_expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    description: text("description").notNull(),
    expenseType: expenseTypeEnum("expense_type").notNull().default("fixo"),
    category: text("category"),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    dueDate: date("due_date").notNull(),
    paidAt: date("paid_at"),
    status: financialStatusEnum("status").notNull().default("pendente"),
    recurring: boolean("recurring").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("financial_expenses_type_idx").on(table.expenseType),
    index("financial_expenses_project_id_idx").on(table.projectId),
    index("financial_expenses_due_date_idx").on(table.dueDate),
    index("financial_expenses_status_idx").on(table.status),
  ]
);

export const meetings = pgTable(
  "meetings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    meetingDate: timestamp("meeting_date", { withTimezone: true }).notNull(),
    meetingType: meetingTypeEnum("meeting_type").notNull().default("cliente"),
    template: text("template").notNull().default("em_branco"),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    clientId: uuid("client_id").references(() => clients.id, {
      onDelete: "set null",
    }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    participants: text("participants"),
    content: text("content").notNull().default(""),
    topicsDiscussed: text("topics_discussed"),
    decisions: text("decisions"),
    nextActions: text("next_actions"),
    responsibles: text("responsibles"),
    dueDate: date("due_date"),
    externalUrl: text("external_url"),
    notes: text("notes"),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("meetings_lead_id_idx").on(table.leadId),
    index("meetings_client_id_idx").on(table.clientId),
    index("meetings_project_id_idx").on(table.projectId),
    index("meetings_date_idx").on(table.meetingDate),
  ]
);

export const weeklyGoals = pgTable(
  "weekly_goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    weekStart: date("week_start").notNull(),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    completed: boolean("completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("weekly_goals_week_start_idx").on(table.weekStart)]
);

export const secrets = pgTable(
  "secrets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    service: text("service").notNull(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    url: text("url"),
    login: text("login"),
    encryptedSecret: text("encrypted_secret").notNull(),
    credentialType: credentialTypeEnum("credential_type")
      .notNull()
      .default("senha"),
    notes: text("notes"),
    updatedById: uuid("updated_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("secrets_project_id_idx").on(table.projectId),
    index("secrets_service_idx").on(table.service),
  ]
);

export const companySettings = pgTable("company_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  legalName: text("legal_name").notNull().default("ValeMind"),
  tradeName: text("trade_name").notNull().default("ValeMind"),
  cnpj: text("cnpj"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  representativeName: text("representative_name"),
  representativeRole: text("representative_role"),
  representativeCpf: text("representative_cpf"),
  representativeDocument: text("representative_document"),
  email: text("email"),
  phone: text("phone"),
  pixKey: text("pix_key"),
  bankDetails: text("bank_details"),
  defaultForumCity: text("default_forum_city"),
  defaultSignaturePlatform: text("default_signature_platform"),
  legalNotes: text("legal_notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const contractDocuments = pgTable(
  "contract_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractNumber: text("contract_number").notNull().unique(),
    title: text("title").notNull(),
    documentKind: contractDocumentKindEnum("document_kind")
      .notNull()
      .default("contrato"),
    parentContractId: uuid("parent_contract_id"),
    templateType: contractTemplateTypeEnum("template_type")
      .notNull()
      .default("desenvolvimento_manutencao"),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    status: contractDocStatusEnum("status").notNull().default("rascunho"),
    currentVersion: integer("current_version").notNull().default(1),
    source: text("source").notNull().default("template"),
    totalValue: numeric("total_value", { precision: 12, scale: 2 }),
    setupValue: numeric("setup_value", { precision: 12, scale: 2 }),
    monthlyFee: numeric("monthly_fee", { precision: 12, scale: 2 }),
    dueDay: integer("due_day").notNull().default(10),
    paymentMethod: text("payment_method"),
    startDate: date("start_date"),
    dueDate: date("due_date"),
    ipMode: contractIpModeEnum("ip_mode")
      .notNull()
      .default("cessao_apos_quitacao"),
    content: text("content").notNull(),
    contentHash: text("content_hash"),
    snapshotData: jsonb("snapshot_data").$type<ContractSnapshotData | null>(),
    attachments: jsonb("attachments")
      .$type<ContractAttachment[]>()
      .notNull()
      .default([]),
    internalAuditNotes: text("internal_audit_notes"),
    signatureProvider: text("signature_provider"),
    signedUrl: text("signed_url"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedById: uuid("approved_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("contract_documents_client_id_idx").on(table.clientId),
    index("contract_documents_project_id_idx").on(table.projectId),
    index("contract_documents_parent_id_idx").on(table.parentContractId),
    index("contract_documents_status_idx").on(table.status),
  ]
);

export const contractVersions = pgTable(
  "contract_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => contractDocuments.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    label: text("label"),
    source: text("source").notNull().default("manual"),
    statusAtVersion: contractDocStatusEnum("status_at_version")
      .notNull()
      .default("rascunho"),
    content: text("content").notNull(),
    contentHash: text("content_hash").notNull(),
    snapshotData: jsonb("snapshot_data").$type<ContractSnapshotData>().notNull(),
    attachmentsSnapshot: jsonb("attachments_snapshot")
      .$type<ContractAttachment[]>()
      .notNull()
      .default([]),
    internalAuditNotes: text("internal_audit_notes"),
    changeSummary: text("change_summary"),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByTokenId: uuid("created_by_token_id").references(() => apiTokens.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("contract_versions_contract_ver_uidx").on(
      table.contractId,
      table.versionNumber
    ),
    index("contract_versions_contract_id_idx").on(table.contractId),
  ]
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  ownedLeads: many(leads),
  ownedClients: many(clients),
  ownedProjects: many(projects),
  participatingProjects: many(projectParticipants),
  activities: many(activities),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const clientsRelations = relations(clients, ({ one, many }) => ({
  owner: one(users, {
    fields: [clients.ownerId],
    references: [users.id],
  }),
  contacts: many(contacts),
  projects: many(projects),
  originLeads: many(leads),
}));

export const leadsRelations = relations(leads, ({ one }) => ({
  owner: one(users, {
    fields: [leads.ownerId],
    references: [users.id],
  }),
  convertedClient: one(clients, {
    fields: [leads.convertedClientId],
    references: [clients.id],
  }),
}));

export const contactsRelations = relations(contacts, ({ one }) => ({
  client: one(clients, {
    fields: [contacts.clientId],
    references: [clients.id],
  }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  client: one(clients, {
    fields: [projects.clientId],
    references: [clients.id],
  }),
  owner: one(users, {
    fields: [projects.ownerId],
    references: [users.id],
  }),
  participants: many(projectParticipants),
}));

export const projectParticipantsRelations = relations(
  projectParticipants,
  ({ one }) => ({
    project: one(projects, {
      fields: [projectParticipants.projectId],
      references: [projects.id],
    }),
    user: one(users, {
      fields: [projectParticipants.userId],
      references: [users.id],
    }),
  })
);

export const activitiesRelations = relations(activities, ({ one }) => ({
  user: one(users, {
    fields: [activities.userId],
    references: [users.id],
  }),
}));

export type User = typeof users.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Proposal = typeof proposals.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type RecurringPayment = typeof recurringPayments.$inferSelect;
export type FinancialEntry = typeof financialEntries.$inferSelect;
export type Meeting = typeof meetings.$inferSelect;
export type WeeklyGoal = typeof weeklyGoals.$inferSelect;
export type Secret = typeof secrets.$inferSelect;
export type CompanySettings = typeof companySettings.$inferSelect;
export type ContractDocument = typeof contractDocuments.$inferSelect;
export type ContractVersion = typeof contractVersions.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type ClientPersonType = (typeof clientPersonTypeEnum.enumValues)[number];
export type ClientRegistrationStatus =
  (typeof clientRegistrationStatusEnum.enumValues)[number];
export type ContractDocumentKind =
  (typeof contractDocumentKindEnum.enumValues)[number];
export type LeadStage = (typeof leadStageEnum.enumValues)[number];
export type ClientStatus = (typeof clientStatusEnum.enumValues)[number];
export type ProjectStatus = (typeof projectStatusEnum.enumValues)[number];
export type ProposalStatus = (typeof proposalStatusEnum.enumValues)[number];
export type TaskStatus = (typeof taskStatusEnum.enumValues)[number];
export type TaskPriority = (typeof taskPriorityEnum.enumValues)[number];
export type FinancialStatus = (typeof financialStatusEnum.enumValues)[number];
export type FinancialEntryType = (typeof financialEntryTypeEnum.enumValues)[number];
export type MeetingType = (typeof meetingTypeEnum.enumValues)[number];
export type CredentialType = (typeof credentialTypeEnum.enumValues)[number];
export type ContractDocStatus = (typeof contractDocStatusEnum.enumValues)[number];
export type ContractTemplateType = (typeof contractTemplateTypeEnum.enumValues)[number];
export type ContractIpMode = (typeof contractIpModeEnum.enumValues)[number];
export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type TaskCategory = (typeof taskCategoryEnum.enumValues)[number];
export type StrategicGoalPeriod = (typeof strategicGoalPeriodEnum.enumValues)[number];
export type StrategicGoalCategory = (typeof strategicGoalCategoryEnum.enumValues)[number];
export type StrategicGoalStatus = (typeof strategicGoalStatusEnum.enumValues)[number];
export type ExpenseType = (typeof expenseTypeEnum.enumValues)[number];
export type RoutineFrequency = (typeof routineFrequencyEnum.enumValues)[number];
export type StrategicPortfolioItem = typeof strategicPortfolio.$inferSelect;
export type StrategicGoal = typeof strategicGoals.$inferSelect;
export type StrategicPlanningConfig = typeof strategicPlanningConfig.$inferSelect;
export type FinancialExpense = typeof financialExpenses.$inferSelect;
export type RecurringTaskRoutine = typeof recurringTaskRoutines.$inferSelect;
export type LeadInteraction = typeof leadInteractions.$inferSelect;
export type ApiTokenAccess = (typeof apiTokenAccessEnum.enumValues)[number];
export type ApiToken = typeof apiTokens.$inferSelect;
export type DeletionApprovalEntity =
  (typeof deletionApprovalEntityEnum.enumValues)[number];
export type DeletionApproval = typeof deletionApprovals.$inferSelect;
