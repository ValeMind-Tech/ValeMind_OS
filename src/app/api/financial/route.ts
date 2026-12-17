import { NextResponse } from "next/server";
import { and, asc, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  contacts,
  financialEntries,
  financialEntryTypeEnum,
  financialExpenses,
  financialStatusEnum,
  leads,
  projects,
  recurringPayments,
} from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { financialEntrySchema } from "@/lib/validators";
import { parseNumericInput } from "@/lib/format";
import { getTodayYmd, syncRecurringFinancialEntries } from "@/lib/finance";
import { getOrCreatePlanningConfig } from "@/lib/strategic";
import { logActivity } from "@/lib/activity";
import {
  parseJsonBody,
  validateEnumFilter,
  validateUuidFilter,
} from "@/lib/api-utils";

export async function GET(request: Request) {
  const auth = await requireApiAuth("financial:read", {
    pathname: "/api/financial",
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  await syncRecurringFinancialEntries();

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "").trim();
  const entryType = (searchParams.get("entryType") ?? "").trim();
  const clientId = (searchParams.get("clientId") ?? "").trim();
  const projectId = (searchParams.get("projectId") ?? "").trim();

  const conditions = [];
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        ilike(financialEntries.description, pattern),
        ilike(clients.company, pattern),
        ilike(projects.name, pattern)
      )
    );
  }
  const statusCheck = validateEnumFilter(
    status,
    financialStatusEnum.enumValues,
    "status"
  );
  if (!statusCheck.ok) return statusCheck.response;
  if (statusCheck.value) {
    conditions.push(eq(financialEntries.status, statusCheck.value));
  }

  const typeCheck = validateEnumFilter(
    entryType,
    financialEntryTypeEnum.enumValues,
    "entryType"
  );
  if (!typeCheck.ok) return typeCheck.response;
  if (typeCheck.value) {
    conditions.push(eq(financialEntries.entryType, typeCheck.value));
  }

  const clientCheck = validateUuidFilter(clientId, "clientId");
  if (!clientCheck.ok) return clientCheck.response;
  if (clientCheck.value) {
    conditions.push(eq(financialEntries.clientId, clientCheck.value));
  }

  const projectCheck = validateUuidFilter(projectId, "projectId");
  if (!projectCheck.ok) return projectCheck.response;
  if (projectCheck.value) {
    conditions.push(eq(financialEntries.projectId, projectCheck.value));
  }

  const entriesQuery = db
    .select({
      id: financialEntries.id,
      clientId: financialEntries.clientId,
      clientCompany: clients.company,
      projectId: financialEntries.projectId,
      projectName: projects.name,
      recurringPaymentId: financialEntries.recurringPaymentId,
      description: financialEntries.description,
      entryType: financialEntries.entryType,
      referenceMonth: financialEntries.referenceMonth,
      amount: financialEntries.amount,
      dueDate: financialEntries.dueDate,
      paidAt: financialEntries.paidAt,
      status: financialEntries.status,
      paymentMethod: financialEntries.paymentMethod,
      notes: financialEntries.notes,
      createdAt: financialEntries.createdAt,
    })
    .from(financialEntries)
    .innerJoin(clients, eq(financialEntries.clientId, clients.id))
    .leftJoin(projects, eq(financialEntries.projectId, projects.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(financialEntries.dueDate), desc(financialEntries.createdAt));

  const [entries, extraAllEntries, contracts, expenses, openLeadRows, planningConfig] =
    await Promise.all([
      entriesQuery,
      conditions.length > 0
        ? db
            .select({
              id: financialEntries.id,
              projectId: financialEntries.projectId,
              projectName: projects.name,
              clientCompany: clients.company,
              entryType: financialEntries.entryType,
              amount: financialEntries.amount,
              dueDate: financialEntries.dueDate,
              paidAt: financialEntries.paidAt,
              status: financialEntries.status,
            })
            .from(financialEntries)
            .innerJoin(clients, eq(financialEntries.clientId, clients.id))
            .leftJoin(projects, eq(financialEntries.projectId, projects.id))
        : Promise.resolve(null),
      db
        .select({
          id: recurringPayments.id,
          projectId: recurringPayments.projectId,
          projectName: projects.name,
          projectStatus: projects.status,
          clientId: recurringPayments.clientId,
          clientCompany: clients.company,
          totalSoldValue: recurringPayments.totalSoldValue,
          setupValue: recurringPayments.setupValue,
          monthlyFee: recurringPayments.monthlyFee,
          billingStartDate: recurringPayments.billingStartDate,
          dueDay: recurringPayments.dueDay,
          secondDueDay: recurringPayments.secondDueDay,
          paymentMethod: recurringPayments.paymentMethod,
          installmentsCount: recurringPayments.installmentsCount,
          active: recurringPayments.active,
          notes: recurringPayments.notes,
        })
        .from(recurringPayments)
        .innerJoin(projects, eq(recurringPayments.projectId, projects.id))
        .innerJoin(clients, eq(recurringPayments.clientId, clients.id))
        .orderBy(desc(recurringPayments.updatedAt)),
      db
        .select({
          id: financialExpenses.id,
          description: financialExpenses.description,
          expenseType: financialExpenses.expenseType,
          category: financialExpenses.category,
          projectId: financialExpenses.projectId,
          projectName: projects.name,
          amount: financialExpenses.amount,
          dueDate: financialExpenses.dueDate,
          paidAt: financialExpenses.paidAt,
          status: financialExpenses.status,
          recurring: financialExpenses.recurring,
          notes: financialExpenses.notes,
          createdAt: financialExpenses.createdAt,
        })
        .from(financialExpenses)
        .leftJoin(projects, eq(financialExpenses.projectId, projects.id))
        .orderBy(asc(financialExpenses.dueDate), desc(financialExpenses.createdAt)),
      db
        .select({
          id: leads.id,
          company: leads.company,
          contactName: leads.contactName,
          stage: leads.stage,
          potentialValue: leads.potentialValue,
          potentialSetupValue: leads.potentialSetupValue,
          potentialMonthlyFee: leads.potentialMonthlyFee,
          probability: leads.probability,
          expectedCloseDate: leads.expectedCloseDate,
          expectedRecurringStartDate: leads.expectedRecurringStartDate,
          existingClientId: leads.existingClientId,
        })
        .from(leads)
        .orderBy(desc(leads.updatedAt)),
      getOrCreatePlanningConfig(2027),
    ]);

  const allEntries = extraAllEntries ?? entries;
  const openLeads = openLeadRows.filter(
    (l) => l.stage !== "fechado" && l.stage !== "perdido"
  );

  const today = getTodayYmd();
  const currentMonthPrefix = today.slice(0, 7);

  let receivedThisMonth = 0;
  let totalReceivedAllTime = 0;
  let forecastThisMonth = 0;
  let futureForecast = 0;
  let pendingAmount = 0;
  let overdueAmount = 0;
  let oneTimeReceived = 0;
  let recurringReceived = 0;
  let oneTimeTotal = 0;
  let recurringTotal = 0;

  const byProjectMap = new Map<
    string,
    {
      projectId: string;
      projectName: string;
      clientCompany: string;
      setupContracted: number;
      received: number;
      receivable: number;
      monthlyFee: number;
      projectCosts: number;
      marginValue: number;
      marginPct: number;
    }
  >();

  let setupContractedTotal = 0;

  for (const c of contracts) {
    const setupAmt = Number(c.setupValue ?? c.totalSoldValue ?? 0);
    setupContractedTotal += setupAmt;
    byProjectMap.set(c.projectId, {
      projectId: c.projectId,
      projectName: c.projectName,
      clientCompany: c.clientCompany,
      setupContracted: setupAmt,
      received: 0,
      receivable: 0,
      monthlyFee:
        c.active && c.projectStatus !== "encerrado"
          ? Number(c.monthlyFee ?? 0)
          : 0,
      projectCosts: 0,
      marginValue: 0,
      marginPct: 0,
    });
  }

  for (const e of allEntries) {
    if (e.status === "cancelado") continue;
    const amt = Number(e.amount ?? 0);

    if (e.entryType === "pontual") oneTimeTotal += amt;
    else recurringTotal += amt;

    if (e.status === "pago") {
      totalReceivedAllTime += amt;
      if (e.entryType === "pontual") oneTimeReceived += amt;
      else recurringReceived += amt;

      const refDate = e.paidAt || e.dueDate;
      if (refDate?.startsWith(currentMonthPrefix)) {
        receivedThisMonth += amt;
      }
    } else {
      if (e.status === "atrasado") {
        overdueAmount += amt;
      } else {
        pendingAmount += amt;
      }
      if (e.dueDate?.startsWith(currentMonthPrefix)) {
        forecastThisMonth += amt;
      }
      if (e.dueDate && e.dueDate >= today) {
        futureForecast += amt;
      }
    }

    if (e.projectId) {
      const existing = byProjectMap.get(e.projectId) ?? {
        projectId: e.projectId,
        projectName: e.projectName ?? "Projeto",
        clientCompany: e.clientCompany,
        setupContracted: 0,
        received: 0,
        receivable: 0,
        monthlyFee: 0,
        projectCosts: 0,
        marginValue: 0,
        marginPct: 0,
      };
      if (e.status === "pago") existing.received += amt;
      else existing.receivable += amt;
      byProjectMap.set(e.projectId, existing);
    }
  }

  // Despesas, custos fixos, custos por projeto e reserva empresarial
  let expensesPaidThisMonth = 0;
  let expensesPaidAllTime = 0;
  let expensesPending = 0;
  let fixedCostsThisMonth = 0;
  let fixedRecurringBaseline = 0;
  let projectCostsTotal = 0;
  let reserveBalance = 0;

  for (const ex of expenses) {
    if (ex.status === "cancelado") continue;
    const amt = Number(ex.amount ?? 0);

    if (ex.expenseType === "reserva") {
      if (ex.status === "pago") reserveBalance += amt;
      continue;
    }

    if (ex.expenseType === "fixo") {
      if (ex.recurring) fixedRecurringBaseline += amt;
      if (ex.dueDate.startsWith(currentMonthPrefix)) fixedCostsThisMonth += amt;
    }

    if (ex.expenseType === "projeto") {
      projectCostsTotal += amt;
      if (ex.projectId && byProjectMap.has(ex.projectId)) {
        const projItem = byProjectMap.get(ex.projectId)!;
        projItem.projectCosts += amt;
      }
    }

    if (ex.status === "pago") {
      expensesPaidAllTime += amt;
      const refDate = ex.paidAt || ex.dueDate;
      if (refDate?.startsWith(currentMonthPrefix)) expensesPaidThisMonth += amt;
    } else {
      expensesPending += amt;
    }
  }

  for (const item of byProjectMap.values()) {
    const baseRevenue = Math.max(
      item.received + item.receivable,
      item.setupContracted
    );
    item.marginValue = baseRevenue - item.projectCosts;
    item.marginPct =
      baseRevenue > 0 ? Math.round((item.marginValue / baseRevenue) * 100) : 0;
  }

  const mrr = contracts
    .filter((c) => c.active && c.projectStatus !== "encerrado")
    .reduce((acc, c) => acc + Number(c.monthlyFee ?? 0), 0);

  const effectiveMonthlyFixedCost =
    fixedCostsThisMonth > 0
      ? fixedCostsThisMonth
      : fixedRecurringBaseline > 0
        ? fixedRecurringBaseline
        : planningConfig.simulatorDefaults.monthlyFixedCosts || 500;

  const reserveTargetMonths =
    planningConfig.simulatorDefaults.reserveTargetMonths || 6;
  const reserveTargetAmount = effectiveMonthlyFixedCost * reserveTargetMonths;
  const reserveMonthsCovered =
    effectiveMonthlyFixedCost > 0
      ? Number((reserveBalance / effectiveMonthlyFixedCost).toFixed(2))
      : 0;

  // Potencial comercial em aberto (leads abertos — NUNCA contabilizado como realizado)
  let potentialPipelineTotal = 0;
  let potentialPipelineSetup = 0;
  let potentialPipelineMonthly = 0;
  for (const l of openLeads) {
    const pot = Number(l.potentialValue ?? 0);
    const setup = Number(l.potentialSetupValue ?? pot);
    const monthly = Number(l.potentialMonthlyFee ?? 0);
    potentialPipelineTotal += pot > 0 ? pot : setup + monthly * 12;
    potentialPipelineSetup += setup;
    potentialPipelineMonthly += monthly;
  }

  // Evolução mensal do Fluxo de Caixa (últimos 2 meses + 12 meses de 2027)
  const monthsTimeline: string[] = [
    "2026-11",
    "2026-12",
    "2027-01",
    "2027-02",
    "2027-03",
    "2027-04",
    "2027-05",
    "2027-06",
    "2027-07",
    "2027-08",
    "2027-09",
    "2027-10",
    "2027-11",
    "2027-12",
  ];
  const monthNamesShort = [
    "Jan",
    "Fev",
    "Mar",
    "Abr",
    "Mai",
    "Jun",
    "Jul",
    "Ago",
    "Set",
    "Out",
    "Nov",
    "Dez",
  ];

  const monthlyCashflow = monthsTimeline.map((ym) => {
    const [yStr, mStr] = ym.split("-");
    const label = `${monthNamesShort[Number(mStr) - 1]}/${yStr.slice(2)}`;

    let realizedIn = 0;
    let scheduledIn = 0;
    for (const e of allEntries) {
      if (e.status === "cancelado") continue;
      const amt = Number(e.amount ?? 0);
      if (e.status === "pago") {
        if ((e.paidAt || e.dueDate).startsWith(ym)) realizedIn += amt;
      } else {
        if (e.dueDate.startsWith(ym)) scheduledIn += amt;
      }
    }

    // Para meses futuros de 2027 ainda sem parcelas geradas, projeta o MRR contratado ativo
    const projectedIn =
      scheduledIn > 0
        ? scheduledIn
        : ym > currentMonthPrefix && ym.startsWith("2027-")
          ? mrr
          : 0;

    let realizedOut = 0;
    let scheduledOut = 0;
    for (const ex of expenses) {
      if (ex.status === "cancelado" || ex.expenseType === "reserva") continue;
      const amt = Number(ex.amount ?? 0);
      if (ex.status === "pago") {
        if ((ex.paidAt || ex.dueDate).startsWith(ym)) realizedOut += amt;
      } else {
        if (ex.dueDate.startsWith(ym)) scheduledOut += amt;
      }
    }

    const projectedOut =
      scheduledOut > 0
        ? scheduledOut
        : ym >= currentMonthPrefix
          ? fixedRecurringBaseline
          : 0;

    return {
      month: ym,
      label,
      realizedIn,
      projectedIn,
      realizedOut,
      projectedOut,
      netRealized: realizedIn - realizedOut,
      netProjected: realizedIn + projectedIn - (realizedOut + projectedOut),
    };
  });

  return NextResponse.json({
    entries,
    contracts,
    expenses,
    openLeads,
    simulatorDefaults: planningConfig.simulatorDefaults,
    summary: {
      receivedThisMonth,
      totalReceivedAllTime,
      forecastThisMonth: forecastThisMonth + receivedThisMonth,
      futureForecast,
      pendingAmount,
      overdueAmount,
      mrr,
      setupContractedTotal,
      oneTimeReceived,
      recurringReceived,
      oneTimeTotal,
      recurringTotal,
      contractedTotal: setupContractedTotal + mrr * 12,
      potentialPipelineTotal,
      potentialPipelineSetup,
      potentialPipelineMonthly,
      expensesPaidThisMonth,
      expensesPaidAllTime,
      expensesPending,
      effectiveMonthlyFixedCost,
      projectCostsTotal,
      reserveBalance,
      reserveTargetAmount,
      reserveTargetMonths,
      reserveMonthsCovered,
      monthlyCashflow,
      byProject: Array.from(byProjectMap.values()).sort(
        (a, b) =>
          b.received +
          b.receivable +
          b.setupContracted -
          (a.received + a.receivable + a.setupContracted)
      ),
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth("financial:write", {
    pathname: "/api/financial",
    method: "POST",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  try {
    const parsed = financialEntrySchema.safeParse(parsedBody.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const amount = parseNumericInput(d.amount);
    if (!amount || Number(amount) <= 0) {
      return NextResponse.json(
        { error: "Informe um valor maior que zero" },
        { status: 400 }
      );
    }

    const paidAt =
      d.status === "pago" ? d.paidAt || getTodayYmd() : d.paidAt || null;

    const created = await db.transaction(async (tx) => {
      let resolvedClientId = d.clientId ?? null;

      if (!resolvedClientId && d.newClient) {
        const contactName = d.newClient.name || d.newClient.company;
        const [newClientRow] = await tx
          .insert(clients)
          .values({
            company: d.newClient.company,
            name: contactName,
            email: d.newClient.email,
            phone: d.newClient.phone,
            ownerId: authUser.id,
            status: "ativo",
          })
          .returning({ id: clients.id });

        await tx.insert(contacts).values({
          clientId: newClientRow.id,
          name: contactName,
          role: "Contato Principal",
          email: d.newClient.email,
          phone: d.newClient.phone,
          isPrimary: true,
        });

        resolvedClientId = newClientRow.id;
      }

      if (!resolvedClientId) {
        throw new Error("Cliente obrigatório");
      }

      const [entry] = await tx
        .insert(financialEntries)
        .values({
          clientId: resolvedClientId,
          projectId: d.projectId ?? null,
          description: d.description,
          entryType: d.entryType,
          amount,
          dueDate: d.dueDate,
          paidAt,
          status: d.status,
          paymentMethod: d.paymentMethod,
          notes: d.notes,
        })
        .returning();

      return entry;
    });

    await logActivity({
      userId: authUser.id,
      entityType: created.projectId ? "project" : "financial",
      entityId: created.projectId ?? created.id,
      action: "financial_entry_created",
      description: `Lançamento financeiro "${created.description}" (R$ ${created.amount}) registrado.`,
    });

    return NextResponse.json({ entry: created }, { status: 201 });
  } catch (err) {
    console.error("Erro ao criar lançamento financeiro:", err);
    return NextResponse.json(
      { error: "Erro ao criar lançamento financeiro" },
      { status: 500 }
    );
  }
}
