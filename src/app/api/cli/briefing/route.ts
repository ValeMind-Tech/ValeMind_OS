import { NextResponse } from "next/server";
import { asc, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  financialEntries,
  leads,
  meetings,
  projects,
  tasks,
  users,
} from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { getTodayYmd, syncRecurringFinancialEntries } from "@/lib/finance";
import { syncRecurringTaskRoutines } from "@/lib/routines";
import { computeStrategicData } from "@/lib/strategic";

export async function GET() {
  const auth = await requireApiAuth("dashboard:read", {
    pathname: "/api/cli/briefing",
    method: "GET",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  await Promise.all([
    syncRecurringFinancialEntries(),
    syncRecurringTaskRoutines(),
  ]);

  const today = getTodayYmd();
  const currentMonth = today.slice(0, 7);

  const [
    openTasks,
    openLeads,
    recentMeetings,
    monthEntries,
    strategic,
  ] = await Promise.all([
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        status: tasks.status,
        priority: tasks.priority,
        category: tasks.category,
        dueDate: tasks.dueDate,
        assigneeName: users.name,
        projectName: projects.name,
      })
      .from(tasks)
      .leftJoin(users, eq(tasks.assigneeId, users.id))
      .leftJoin(projects, eq(tasks.projectId, projects.id))
      .where(ne(tasks.status, "concluido"))
      .orderBy(asc(tasks.dueDate), desc(tasks.updatedAt)),
    db
      .select({
        id: leads.id,
        company: leads.company,
        contactName: leads.contactName,
        stage: leads.stage,
        nextAction: leads.nextAction,
        nextFollowUpAt: leads.nextFollowUpAt,
        potentialValue: leads.potentialValue,
        potentialSetupValue: leads.potentialSetupValue,
        potentialMonthlyFee: leads.potentialMonthlyFee,
      })
      .from(leads)
      .orderBy(asc(leads.nextFollowUpAt), desc(leads.updatedAt)),
    db
      .select({
        id: meetings.id,
        title: meetings.title,
        meetingDate: meetings.meetingDate,
        meetingType: meetings.meetingType,
        clientCompany: clients.company,
      })
      .from(meetings)
      .leftJoin(clients, eq(meetings.clientId, clients.id))
      .orderBy(desc(meetings.meetingDate))
      .limit(5),
    db
      .select({
        id: financialEntries.id,
        description: financialEntries.description,
        amount: financialEntries.amount,
        dueDate: financialEntries.dueDate,
        status: financialEntries.status,
        clientCompany: clients.company,
      })
      .from(financialEntries)
      .innerJoin(clients, eq(financialEntries.clientId, clients.id))
      .orderBy(asc(financialEntries.dueDate)),
    computeStrategicData(2027),
  ]);

  const overdueTasks = openTasks.filter((t) => t.dueDate && t.dueDate < today);
  const dueSoonTasks = openTasks.filter(
    (t) => t.dueDate && t.dueDate >= today
  );

  const activeLeads = openLeads.filter(
    (l) => l.stage !== "fechado" && l.stage !== "perdido"
  );

  const currentMonthReceivables = monthEntries.filter(
    (e) =>
      e.status !== "cancelado" &&
      (e.dueDate.startsWith(currentMonth) || e.status === "atrasado")
  );

  return NextResponse.json({
    date: today,
    user: {
      id: authUser.id,
      name: authUser.name,
      email: authUser.email,
      role: authUser.role,
    },
    tasks: {
      totalOpen: openTasks.length,
      overdueCount: overdueTasks.length,
      overdue: overdueTasks.slice(0, 8),
      upcoming: dueSoonTasks.slice(0, 8),
    },
    commercial: {
      openLeadsCount: activeLeads.length,
      leads: activeLeads.slice(0, 8),
    },
    financial: {
      currentMonth,
      activeMrr: strategic.realizedSummary.currentRealMrr,
      reserveBalance: strategic.realizedSummary.reserveBalance,
      reserveTarget: strategic.realizedSummary.reserveTargetAmount,
      receivablesThisMonth: currentMonthReceivables,
    },
    goals2027: strategic.goals
      .filter((g) => g.periodType === "anual")
      .map((g) => ({
        id: g.id,
        title: g.title,
        unit: g.unit,
        realized: g.realizedValue,
        target: g.targetValueNum,
        progressPct: g.progressPct,
      })),
    recentMeetings,
  });
}
