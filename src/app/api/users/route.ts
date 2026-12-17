import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { sanitizeUserForVmOps } from "@/lib/agent-policy";

export async function GET() {
  const auth = await requireApiAuth(undefined, {
    pathname: "/api/users",
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const list = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: users.active,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.active, true))
    .orderBy(asc(users.name));

  return NextResponse.json({
    users: auth.isVmOps ? list.map(sanitizeUserForVmOps) : list,
  });
}
