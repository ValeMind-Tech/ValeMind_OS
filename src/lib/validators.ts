import { z } from "zod";
import {
  apiTokenAccessEnum,
  clientPersonTypeEnum,
  clientRegistrationStatusEnum,
  clientStatusEnum,
  contractDocStatusEnum,
  contractDocumentKindEnum,
  contractIpModeEnum,
  contractTemplateTypeEnum,
  credentialTypeEnum,
  deletionApprovalEntityEnum,
  expenseTypeEnum,
  financialEntryTypeEnum,
  financialStatusEnum,
  leadStageEnum,
  meetingTypeEnum,
  projectStatusEnum,
  proposalStatusEnum,
  routineFrequencyEnum,
  strategicGoalCategoryEnum,
  strategicGoalPeriodEnum,
  strategicGoalStatusEnum,
  taskCategoryEnum,
  taskPriorityEnum,
  taskStatusEnum,
} from "@/db/schema";

const optionalString = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null));

const patchOptionalString = z
  .string()
  .trim()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .optional();

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine(
    (val) =>
      val === null ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val),
    "ID inválido"
  );

const patchOptionalUuid = z
  .string()
  .trim()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine(
    (val) =>
      val === null ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val),
    "ID inválido"
  )
  .optional();

export const importantLinkSchema = z.object({
  label: z.string().trim().min(1, "Informe o rótulo do link"),
  url: z.string().trim().min(1, "Informe a URL"),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido"),
  password: z.string().min(1, "Informe a senha"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Informe a senha atual"),
  newPassword: z.string().min(6, "A nova senha deve ter pelo menos 6 caracteres"),
});

export const leadInputSchema = z.object({
  company: z.string().trim().min(1, "Empresa é obrigatória"),
  contactName: z.string().trim().min(1, "Nome do contato é obrigatório"),
  phone: optionalString,
  email: optionalString,
  website: optionalString,
  instagram: optionalString,
  source: optionalString,
  segment: optionalString,
  region: optionalString,
  ownerId: optionalUuid,
  portfolioCategoryId: optionalUuid,
  existingClientId: optionalUuid,
  stage: z.enum(leadStageEnum.enumValues).default("identificado"),
  lastContactAt: optionalString,
  nextAction: optionalString,
  nextFollowUpAt: optionalString,
  potentialValue: z.union([z.string(), z.number()]).optional().nullable(),
  potentialSetupValue: z.union([z.string(), z.number()]).optional().nullable(),
  potentialMonthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
  probability: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n)) return null;
      return Math.min(100, Math.max(0, Math.round(n)));
    }),
  expectedCloseDate: optionalString,
  expectedRecurringStartDate: optionalString,
  notes: optionalString,
});

export const leadPatchSchema = leadInputSchema.partial();

export const leadInteractionSchema = z.object({
  channel: z.string().trim().min(1).default("WhatsApp"),
  summary: z.string().trim().min(1, "Descreva a interação realizada"),
  nextStep: optionalString,
  interactionDate: optionalString,
});

export const convertLeadSchema = z
  .object({
    existingClientId: optionalUuid,
    clientName: optionalString,
    clientCompany: optionalString,
    clientStatus: z.enum(clientStatusEnum.enumValues).default("onboarding"),
    ownerId: optionalUuid,
    portfolioCategoryId: optionalUuid,
    createProject: z.boolean().default(true),
    projectName: optionalString,
    projectDescription: optionalString,
    projectStatus: z.enum(projectStatusEnum.enumValues).default("planejamento"),
    soldValue: z.union([z.string(), z.number()]).optional().nullable(),
    monthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
    startDate: optionalString,
    dueDate: optionalString,
    nextDelivery: optionalString,
  })
  .refine(
    (d) =>
      Boolean(
        d.existingClientId || (d.clientName && d.clientCompany)
      ),
    {
      message: "Selecione um cliente existente ou informe empresa e contato do novo cliente",
      path: ["clientCompany"],
    }
  );

export const clientInputSchema = z.object({
  name: z.string().trim().min(1, "Nome do cliente é obrigatório"),
  company: z.string().trim().min(1, "Empresa é obrigatória"),
  email: optionalString,
  phone: optionalString,
  website: optionalString,
  instagram: optionalString,
  personType: z.enum(clientPersonTypeEnum.enumValues).optional().default("pj"),
  legalName: optionalString,
  tradeName: optionalString,
  document: optionalString,
  address: optionalString,
  representativeName: optionalString,
  representativeRole: optionalString,
  representativeCpf: optionalString,
  representativeDocument: optionalString,
  officialEmail: optionalString,
  registrationStatus: z
    .enum(clientRegistrationStatusEnum.enumValues)
    .optional()
    .default("pendente"),
  registrationNotes: optionalString,
  ownerId: optionalUuid,
  status: z.enum(clientStatusEnum.enumValues).default("ativo"),
  importantLinks: z.array(importantLinkSchema).optional().default([]),
  notes: optionalString,
});

export const clientPatchSchema = z.object({
  name: z.string().trim().min(1, "Nome do cliente é obrigatório").optional(),
  company: z.string().trim().min(1, "Empresa é obrigatória").optional(),
  email: patchOptionalString,
  phone: patchOptionalString,
  website: patchOptionalString,
  instagram: patchOptionalString,
  personType: z.enum(clientPersonTypeEnum.enumValues).optional(),
  legalName: patchOptionalString,
  tradeName: patchOptionalString,
  document: patchOptionalString,
  address: patchOptionalString,
  representativeName: patchOptionalString,
  representativeRole: patchOptionalString,
  representativeCpf: patchOptionalString,
  representativeDocument: patchOptionalString,
  officialEmail: patchOptionalString,
  registrationStatus: z.enum(clientRegistrationStatusEnum.enumValues).optional(),
  registrationNotes: patchOptionalString,
  ownerId: patchOptionalUuid,
  status: z.enum(clientStatusEnum.enumValues).optional(),
  importantLinks: z.array(importantLinkSchema).optional(),
  notes: patchOptionalString,
});

export const contactInputSchema = z.object({
  name: z.string().trim().min(1, "Nome do contato é obrigatório"),
  role: optionalString,
  email: optionalString,
  phone: optionalString,
  isPrimary: z.boolean().optional().default(false),
  notes: optionalString,
});

export const inlineClientSchema = z.object({
  company: z.string().trim().min(1, "Informe a empresa do cliente"),
  name: optionalString,
  email: optionalString,
  phone: optionalString,
});

export const projectInstallmentSchema = z.object({
  id: z.string().trim().optional(),
  label: z.string().trim().min(1, "Informe a descrição da parcela"),
  mode: z.enum(["percent", "fixed"]).default("percent"),
  percentage: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) =>
      v === null || v === undefined || v === "" ? null : Number(v)
    ),
  amount: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) =>
      v === null || v === undefined || v === "" ? null : Number(v)
    ),
  milestone: optionalString,
  dueDate: optionalString,
  status: z.enum(["previsto", "faturado", "pago"]).optional().default("previsto"),
});

export const projectDeliverableSchema = z.object({
  code: optionalString,
  title: z.string().trim().min(1, "Informe o título do entregável"),
  description: optionalString,
  acceptanceCriteria: optionalString,
  dueDate: optionalString,
});

export const projectTapSchema = z.object({
  version: optionalString,
  status: z.enum(["rascunho", "revisao", "aprovado"]).optional().default("rascunho"),
  objectives: optionalString,
  assumptions: optionalString,
  risks: optionalString,
  approvedBy: optionalString,
  approvedAt: optionalString,
  content: optionalString,
});

export const projectContractTermsSchema = z.object({
  scopeSummary: optionalString,
  exclusions: z.array(z.string().trim().min(1)).optional().default([]),
  deliverables: z.array(projectDeliverableSchema).optional().default([]),
  installments: z.array(projectInstallmentSchema).optional().default([]),
  paymentMethod: optionalString,
  dueDay: z.coerce.number().int().min(1).max(31).optional().nullable(),
  maintenance: z
    .object({
      enabled: z.boolean().optional().default(false),
      monthlyFee: z
        .union([z.number(), z.string()])
        .optional()
        .nullable()
        .transform((v) =>
          v === null || v === undefined || v === "" ? null : Number(v)
        ),
      durationMonths: z
        .union([z.number(), z.string()])
        .optional()
        .nullable()
        .transform((v) =>
          v === null || v === undefined || v === "" ? null : Math.round(Number(v))
        ),
      startCondition: optionalString,
      postPhaseModel: optionalString,
      slaSummary: optionalString,
    })
    .optional()
    .nullable(),
  infrastructure: z
    .object({
      includedInMonthly: z.boolean().optional().default(false),
      summary: optionalString,
      thirdPartyCosts: optionalString,
      transitionTerms: optionalString,
    })
    .optional()
    .nullable(),
  ipMode: z.enum(contractIpModeEnum.enumValues).optional().nullable(),
  ipNotes: optionalString,
  specialConditions: optionalString,
  acceptanceCriteria: optionalString,
  approverName: optionalString,
  tap: projectTapSchema.optional().nullable(),
});

export const projectInputSchema = z
  .object({
    name: z.string().trim().min(1, "Nome do projeto é obrigatório"),
    clientId: optionalUuid,
    newClient: inlineClientSchema.optional().nullable(),
    description: optionalString,
    ownerId: optionalUuid,
    portfolioCategoryId: optionalUuid,
    participantIds: z.array(z.string().uuid()).optional().default([]),
    status: z.enum(projectStatusEnum.enumValues).default("planejamento"),
    startDate: optionalString,
    dueDate: optionalString,
    nextDelivery: optionalString,
    soldValue: z.union([z.string(), z.number()]).optional().nullable(),
    monthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
    githubUrl: optionalString,
    productionUrl: optionalString,
    importantLinks: z.array(importantLinkSchema).optional().default([]),
    contractTerms: projectContractTermsSchema.optional().nullable(),
    notes: optionalString,
  })
  .refine((data) => Boolean(data.clientId || data.newClient?.company), {
    message: "Selecione um cliente existente ou informe o nome do novo cliente",
    path: ["clientId"],
  });

export const projectPatchSchema = z.object({
  name: z.string().trim().min(1, "Nome do projeto é obrigatório").optional(),
  clientId: z.string().uuid("Selecione um cliente válido").optional(),
  description: patchOptionalString,
  ownerId: patchOptionalUuid,
  portfolioCategoryId: patchOptionalUuid,
  participantIds: z.array(z.string().uuid()).optional(),
  status: z.enum(projectStatusEnum.enumValues).optional(),
  startDate: patchOptionalString,
  dueDate: patchOptionalString,
  nextDelivery: patchOptionalString,
  soldValue: z.union([z.string(), z.number()]).optional().nullable(),
  monthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
  githubUrl: patchOptionalString,
  productionUrl: patchOptionalString,
  importantLinks: z.array(importantLinkSchema).optional(),
  contractTerms: projectContractTermsSchema.optional().nullable(),
  notes: patchOptionalString,
});

export const proposalInputSchema = z.object({
  title: z.string().trim().min(1, "Título da proposta é obrigatório"),
  leadId: optionalUuid,
  clientId: optionalUuid,
  ownerId: optionalUuid,
  status: z.enum(proposalStatusEnum.enumValues).default("rascunho"),
  totalValue: z.union([z.string(), z.number()]).optional().nullable(),
  setupValue: z.union([z.string(), z.number()]).optional().nullable(),
  monthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
  sentAt: optionalString,
  validUntil: optionalString,
  documentUrl: optionalString,
  scope: optionalString,
  notes: optionalString,
});

export const proposalPatchSchema = proposalInputSchema.partial();

export const taskInputSchema = z.object({
  title: z.string().trim().min(1, "Título da tarefa é obrigatório"),
  projectId: optionalUuid,
  clientId: optionalUuid,
  assigneeId: optionalUuid,
  category: z.enum(taskCategoryEnum.enumValues).optional().default("operacional"),
  strategicGoalId: optionalUuid,
  priority: z.enum(taskPriorityEnum.enumValues).default("media"),
  dueDate: optionalString,
  status: z.enum(taskStatusEnum.enumValues).default("a_fazer"),
  description: optionalString,
});

export const taskPatchSchema = taskInputSchema.partial();

export const strategicGoalSchema = z.object({
  title: z.string().trim().min(1, "Título da meta é obrigatório"),
  description: optionalString,
  year: z.coerce.number().int().min(2024).max(2035).default(2027),
  periodType: z.enum(strategicGoalPeriodEnum.enumValues).default("anual"),
  quarter: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return n >= 1 && n <= 4 ? n : null;
    }),
  month: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return n >= 1 && n <= 12 ? n : null;
    }),
  category: z.enum(strategicGoalCategoryEnum.enumValues).default("operacional"),
  metricKey: optionalString,
  unit: z.string().trim().min(1).default("un"),
  targetValue: z.union([z.string(), z.number()]).default(0),
  currentValue: z.union([z.string(), z.number()]).optional().default(0),
  status: z.enum(strategicGoalStatusEnum.enumValues).default("em_andamento"),
  ownerId: optionalUuid,
  sortOrder: z.coerce.number().int().optional().default(0),
});

export const strategicGoalPatchSchema = strategicGoalSchema.partial();

export const strategicPortfolioSchema = z.object({
  name: z.string().trim().min(1, "Nome da linha é obrigatório"),
  description: optionalString,
  priority2027: z.boolean().optional(),
  reusableProduct: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const financialExpenseSchema = z.object({
  description: z.string().trim().min(1, "Descrição da despesa é obrigatória"),
  expenseType: z.enum(expenseTypeEnum.enumValues).default("fixo"),
  category: optionalString,
  projectId: optionalUuid,
  amount: z.union([z.string(), z.number()]),
  dueDate: z.string().trim().min(8, "Data de vencimento é obrigatória"),
  paidAt: optionalString,
  status: z.enum(financialStatusEnum.enumValues).default("pendente"),
  recurring: z.boolean().optional().default(false),
  notes: optionalString,
});

export const financialExpensePatchSchema = financialExpenseSchema.partial();

export const recurringRoutineSchema = z.object({
  title: z.string().trim().min(1, "Título da rotina é obrigatório"),
  description: optionalString,
  category: z.enum(taskCategoryEnum.enumValues).default("operacional"),
  priority: z.enum(taskPriorityEnum.enumValues).default("media"),
  frequency: z.enum(routineFrequencyEnum.enumValues).default("semanal"),
  dayOfWeek: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return n >= 0 && n <= 6 ? n : null;
    }),
  dayOfMonth: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return n >= 1 && n <= 28 ? n : null;
    }),
  assigneeId: optionalUuid,
  strategicGoalId: optionalUuid,
  active: z.boolean().optional().default(true),
});

export const recurringRoutinePatchSchema = recurringRoutineSchema.partial();

export const cliAuthSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido"),
  password: z.string().min(1, "Informe a senha"),
  deviceName: z
    .string()
    .trim()
    .min(1, "Informe o nome do dispositivo")
    .max(80)
    .optional()
    .default("ValeMind CLI"),
  accessLevel: z.enum(apiTokenAccessEnum.enumValues).optional().default("read_write"),
  expiresInDays: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return 90;
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 3650 ? n : 90;
    }),
});

export const createApiTokenSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe um nome para identificar o token")
    .max(80),
  accessLevel: z.enum(apiTokenAccessEnum.enumValues).optional().default("read_write"),
  expiresInDays: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "" || v === "never" || v === 0) {
        return null;
      }
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 3650 ? n : null;
    }),
});

export const projectContractSchema = z
  .object({
    projectId: optionalUuid,
    newProject: z
      .object({
        name: z.string().trim().min(1, "Informe o nome do projeto"),
        clientId: optionalUuid,
        clientCompany: optionalString,
      })
      .optional()
      .nullable(),
    totalSoldValue: z.union([z.string(), z.number()]).optional().nullable(),
    setupValue: z.union([z.string(), z.number()]).optional().nullable(),
    monthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
    billingStartDate: optionalString,
    dueDay: z.coerce.number().int().min(1).max(31).default(10),
    secondDueDay: z
      .union([z.string(), z.number()])
      .optional()
      .nullable()
      .transform((v) => {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
      }),
    paymentMethod: optionalString,
    installmentsCount: z.coerce.number().int().min(1).max(48).default(1),
    active: z.boolean().default(true),
    generateInstallments: z.boolean().optional().default(false),
    notes: optionalString,
  })
  .refine(
    (d) =>
      Boolean(
        d.projectId ||
          (d.newProject?.name &&
            (d.newProject.clientId || d.newProject.clientCompany))
      ),
    {
      message:
        "Selecione um projeto existente ou informe o projeto e o cliente",
      path: ["projectId"],
    }
  );

export const financialEntrySchema = z
  .object({
    clientId: optionalUuid,
    newClient: inlineClientSchema.optional().nullable(),
    projectId: optionalUuid,
    description: z.string().trim().min(1, "Descrição é obrigatória"),
    entryType: z.enum(financialEntryTypeEnum.enumValues).default("pontual"),
    amount: z.union([z.string(), z.number()]),
    dueDate: z.string().trim().min(8, "Data de vencimento é obrigatória"),
    paidAt: optionalString,
    status: z.enum(financialStatusEnum.enumValues).default("pendente"),
    paymentMethod: optionalString,
    notes: optionalString,
  })
  .refine((d) => Boolean(d.clientId || d.newClient?.company), {
    message: "Selecione um cliente existente ou informe o nome do cliente",
    path: ["clientId"],
  });

export const financialEntryPatchSchema = z.object({
  clientId: z.string().uuid("Selecione um cliente válido").optional(),
  projectId: patchOptionalUuid,
  description: z.string().trim().min(1, "Descrição é obrigatória").optional(),
  entryType: z.enum(financialEntryTypeEnum.enumValues).optional(),
  amount: z.union([z.string(), z.number()]).optional(),
  dueDate: z.string().trim().min(8, "Data de vencimento é obrigatória").optional(),
  paidAt: patchOptionalString,
  status: z.enum(financialStatusEnum.enumValues).optional(),
  paymentMethod: patchOptionalString,
  notes: patchOptionalString,
});

export const meetingInputSchema = z.object({
  title: z.string().trim().min(1, "Título da reunião é obrigatório"),
  meetingDate: z.string().trim().min(8, "Data da reunião é obrigatória"),
  meetingType: z.enum(meetingTypeEnum.enumValues).default("cliente"),
  template: z
    .enum(["comercial", "cliente_alinhamento", "semanal_interna", "em_branco"])
    .optional()
    .default("em_branco"),
  leadId: optionalUuid,
  clientId: optionalUuid,
  projectId: optionalUuid,
  participants: optionalString,
  content: z.string().optional().default(""),
  topicsDiscussed: optionalString,
  decisions: optionalString,
  nextActions: optionalString,
  responsibles: optionalString,
  dueDate: optionalString,
  externalUrl: optionalString,
  notes: optionalString,
});

export const meetingPatchSchema = meetingInputSchema.partial();

export const weeklyGoalSchema = z.object({
  title: z.string().trim().min(1, "Título da meta é obrigatório"),
  weekStart: optionalString,
  ownerId: optionalUuid,
  projectId: optionalUuid,
  completed: z.boolean().optional().default(false),
  notes: optionalString,
});

export const weeklyGoalPatchSchema = weeklyGoalSchema.partial();

export const secretInputSchema = z.object({
  name: z.string().trim().min(1, "Nome da credencial é obrigatório"),
  service: z.string().trim().min(1, "Serviço é obrigatório"),
  projectId: optionalUuid,
  url: optionalString,
  login: optionalString,
  secretValue: z.string().min(1, "Senha, token ou chave é obrigatória"),
  credentialType: z.enum(credentialTypeEnum.enumValues).default("senha"),
  notes: optionalString,
});

export const secretPatchSchema = secretInputSchema.partial().extend({
  secretValue: z.string().optional(),
});

export const companySettingsSchema = z.object({
  legalName: z.string().trim().min(1, "Razão Social é obrigatória"),
  tradeName: z.string().trim().min(1, "Nome Fantasia é obrigatório"),
  cnpj: optionalString,
  address: optionalString,
  city: optionalString,
  state: optionalString,
  representativeName: optionalString,
  representativeRole: optionalString,
  representativeCpf: optionalString,
  representativeDocument: optionalString,
  email: optionalString,
  phone: optionalString,
  pixKey: optionalString,
  bankDetails: optionalString,
  defaultForumCity: optionalString,
  defaultSignaturePlatform: optionalString,
  legalNotes: optionalString,
});

export const contractAttachmentSchema = z.object({
  id: z.string().trim().optional(),
  label: z.string().trim().min(1, "Informe o nome do anexo"),
  kind: z
    .enum(["anexo", "auditoria", "assinado", "tap", "outro"])
    .default("anexo"),
  url: z.string().trim().min(1, "Informe a URL ou referência do anexo"),
  notes: optionalString,
  versionRef: optionalString,
  addedAt: z.string().optional(),
  content: z.string().optional().nullable(),
  filename: optionalString,
  isPrivate: z.boolean().optional(),
});

export const contractDocumentSchema = z.object({
  title: z.string().trim().min(1, "Título do contrato é obrigatório"),
  documentKind: z
    .enum(contractDocumentKindEnum.enumValues)
    .optional()
    .default("contrato"),
  parentContractId: optionalUuid,
  templateType: z
    .enum(contractTemplateTypeEnum.enumValues)
    .default("desenvolvimento_manutencao"),
  source: z.enum(["template", "manual", "openbot"]).optional().default("template"),
  clientId: z.string().uuid("Selecione um cliente válido"),
  projectId: optionalUuid,
  status: z.enum(contractDocStatusEnum.enumValues).default("rascunho"),
  totalValue: z.union([z.string(), z.number()]).optional().nullable(),
  setupValue: z.union([z.string(), z.number()]).optional().nullable(),
  monthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
  dueDay: z.coerce.number().int().min(1).max(31).default(10),
  paymentMethod: optionalString,
  startDate: optionalString,
  dueDate: optionalString,
  ipMode: z.enum(contractIpModeEnum.enumValues).default("cessao_apos_quitacao"),
  autoGenerate: z.boolean().optional().default(false),
  content: z.string().optional().default(""),
  attachments: z.array(contractAttachmentSchema).optional().default([]),
  internalAuditNotes: optionalString,
  signatureProvider: optionalString,
  signedUrl: optionalString,
  versionLabel: optionalString,
  changeSummary: optionalString,
});

export const contractDocumentPatchSchema = z.object({
  title: z.string().trim().min(1, "Título do contrato é obrigatório").optional(),
  documentKind: z.enum(contractDocumentKindEnum.enumValues).optional(),
  parentContractId: patchOptionalUuid,
  templateType: z.enum(contractTemplateTypeEnum.enumValues).optional(),
  source: z.enum(["template", "manual", "openbot"]).optional(),
  clientId: z.string().uuid("Selecione um cliente válido").optional(),
  projectId: patchOptionalUuid,
  status: z.enum(contractDocStatusEnum.enumValues).optional(),
  totalValue: z.union([z.string(), z.number()]).optional().nullable(),
  setupValue: z.union([z.string(), z.number()]).optional().nullable(),
  monthlyFee: z.union([z.string(), z.number()]).optional().nullable(),
  dueDay: z.coerce.number().int().min(1).max(31).optional(),
  paymentMethod: patchOptionalString,
  startDate: patchOptionalString,
  dueDate: patchOptionalString,
  ipMode: z.enum(contractIpModeEnum.enumValues).optional(),
  content: z.string().min(20, "Conteúdo do contrato é obrigatório").optional(),
  attachments: z.array(contractAttachmentSchema).optional(),
  internalAuditNotes: patchOptionalString,
  signatureProvider: patchOptionalString,
  signedUrl: patchOptionalString,
  createVersion: z.boolean().optional(),
  versionLabel: patchOptionalString,
  changeSummary: patchOptionalString,
});

export const contractVersionCreateSchema = z.object({
  content: z.string().trim().min(20, "Conteúdo da versão é obrigatório"),
  label: optionalString,
  source: z.enum(["template", "manual", "openbot"]).optional().default("manual"),
  changeSummary: optionalString,
  internalAuditNotes: optionalString,
  attachments: z.array(contractAttachmentSchema).optional(),
});

export const deletionApprovalInputSchema = z.object({
  entityType: z.enum(deletionApprovalEntityEnum.enumValues),
  entityId: z.string().uuid("ID da entidade inválido"),
  reason: optionalString,
  expiresInHours: z.coerce.number().int().min(1).max(168).optional().default(24),
});
