import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contractDocuments, type ContractAttachment } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { invalidIdResponse, isValidUuid } from "@/lib/api-utils";

function sanitizeFilename(input: string): string {
  const cleaned = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
  return cleaned || "anexo.md";
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; attachmentId: string }> }
) {
  const { id, attachmentId } = await context.params;
  if (!isValidUuid(id)) return invalidIdResponse("ID do contrato inválido");

  const auth = await requireApiAuth("contracts:read", {
    pathname: `/api/contracts/${id}/attachments/${attachmentId}`,
    method: "GET",
  });
  if (!auth.ok) return auth.response;

  const [contractRow] = await db
    .select({
      id: contractDocuments.id,
      contractNumber: contractDocuments.contractNumber,
      attachments: contractDocuments.attachments,
    })
    .from(contractDocuments)
    .where(eq(contractDocuments.id, id))
    .limit(1);

  if (!contractRow) {
    return NextResponse.json(
      { error: "Contrato não encontrado" },
      { status: 404 }
    );
  }

  const list = (contractRow.attachments ?? []) as ContractAttachment[];
  const attachment = list.find((a) => a.id === attachmentId);
  if (!attachment) {
    return NextResponse.json(
      { error: "Anexo não encontrado neste contrato" },
      { status: 404 }
    );
  }

  const isPrivate =
    attachment.isPrivate === true || attachment.kind === "auditoria";
  const url = new URL(request.url);
  const clientExport = url.searchParams.get("clientExport") === "1";
  const download = url.searchParams.get("download") === "1";

  // Proteção explícita: anexos internos/auditoria nunca podem ser exportados como pacote de cliente
  if (isPrivate && clientExport) {
    return NextResponse.json(
      {
        error:
          "Este anexo é de auditoria/uso interno privado e não pode ser exportado para o cliente.",
        code: "INTERNAL_ATTACHMENT_PRIVATE",
      },
      { status: 403 }
    );
  }

  if (download) {
    if (!attachment.content) {
      return NextResponse.json(
        {
          error:
            "Este anexo possui apenas referência externa e não tem conteúdo armazenado para download direto.",
        },
        { status: 404 }
      );
    }

    const baseName = attachment.filename
      ? sanitizeFilename(attachment.filename)
      : sanitizeFilename(`${contractRow.contractNumber}-${attachment.label}.md`);
    const filename = baseName.endsWith(".md") || baseName.endsWith(".txt")
      ? baseName
      : `${baseName}.md`;

    return new NextResponse(attachment.content, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, private",
        "X-ValeMind-Visibility": isPrivate ? "internal-private" : "contract-attachment",
      },
    });
  }

  return NextResponse.json(
    {
      attachment: {
        ...attachment,
        isPrivate,
      },
      contractNumber: contractRow.contractNumber,
    },
    {
      headers: {
        "Cache-Control": "no-store, private",
        "X-ValeMind-Visibility": isPrivate ? "internal-private" : "contract-attachment",
      },
    }
  );
}
