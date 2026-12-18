import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { companySettingsSchema } from "@/lib/validators";
import { parseJsonBody } from "@/lib/api-utils";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const auth = await requireApiAuth("settings:read", {
    pathname: "/api/company",
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const [existing] = await db.select().from(companySettings).limit(1);
  return NextResponse.json({
    company: existing ?? {
      legalName: "ValeMind",
      tradeName: "ValeMind",
      cnpj: "",
      address: "",
      city: "",
      state: "",
      representativeName: "",
      representativeRole: "",
      representativeCpf: "",
      representativeDocument: "",
      email: "",
      phone: "",
      pixKey: "",
      bankDetails: "",
      defaultForumCity: "",
      defaultSignaturePlatform: "",
      legalNotes: "",
    },
  });
}

export async function PUT(request: Request) {
  const auth = await requireApiAuth("settings:write", {
    pathname: "/api/company",
    method: "PUT",
  });
  if (!auth.ok) return auth.response;
  const authUser = auth.user;

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = companySettingsSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }

  try {
    const d = parsed.data;
    const [existing] = await db.select().from(companySettings).limit(1);

    const payload = {
      legalName: d.legalName,
      tradeName: d.tradeName,
      cnpj: d.cnpj,
      address: d.address,
      city: d.city,
      state: d.state,
      representativeName: d.representativeName,
      representativeRole: d.representativeRole,
      representativeCpf: d.representativeCpf,
      representativeDocument: d.representativeDocument,
      email: d.email,
      phone: d.phone,
      pixKey: d.pixKey,
      bankDetails: d.bankDetails,
      defaultForumCity: d.defaultForumCity,
      defaultSignaturePlatform: d.defaultSignaturePlatform,
      legalNotes: d.legalNotes,
    };

    let saved;
    if (existing) {
      const [updated] = await db
        .update(companySettings)
        .set({
          ...payload,
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, existing.id))
        .returning();
      saved = updated;
    } else {
      const [inserted] = await db
        .insert(companySettings)
        .values(payload)
        .returning();
      saved = inserted;
    }

    await logActivity({
      userId: authUser.id,
      actor: auth.ctx,
      entityType: "system",
      entityId: saved.id,
      action: "company_settings_updated",
      description: `Dados jurídicos da Contratada (${saved.legalName}) atualizados.`,
    });

    return NextResponse.json({ company: saved });
  } catch (err) {
    console.error("Erro ao salvar dados da empresa:", err);
    return NextResponse.json(
      { error: "Erro ao salvar dados da empresa" },
      { status: 500 }
    );
  }
}
