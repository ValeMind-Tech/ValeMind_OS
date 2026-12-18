"use client";

import React from "react";
import type { ContractDocumentKind, ContractSnapshotData } from "@/db/schema";
import { formatDate } from "@/lib/format";

export interface LegalDocumentProps {
  contractNumber: string;
  title: string;
  documentKind: ContractDocumentKind;
  versionNumber: number;
  versionLabel?: string | null;
  status: string;
  issuedAt: string;
  content: string;
  contentHash?: string | null;
  snapshot?: ContractSnapshotData | null;
  fallbackCompany?: {
    legalName?: string | null;
    tradeName?: string | null;
    cnpj?: string | null;
    representativeName?: string | null;
    representativeRole?: string | null;
    representativeCpf?: string | null;
    city?: string | null;
    state?: string | null;
    defaultForumCity?: string | null;
  } | null;
  fallbackClient?: {
    company?: string | null;
    name?: string | null;
    personType?: "pj" | "pf" | null;
    legalName?: string | null;
    document?: string | null;
    representativeName?: string | null;
    representativeRole?: string | null;
    representativeCpf?: string | null;
  } | null;
}

type DocBlock =
  | { type: "h1"; text: string }
  | { type: "h2"; text: string }
  | { type: "h3"; text: string }
  | { type: "hr" }
  | { type: "quote"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "p"; text: string };

function normalizeCurrencySpaces(text: string): string {
  // Evita quebra de linha entre "R$" e o valor numérico em tabelas e parágrafos
  return text.replace(/R\$\s+(?=\d)/g, "R$\u00A0");
}

function isCompactNumericCell(cell: string): boolean {
  const clean = cell.replace(/\*\*/g, "").trim();
  return /^(R\$\s*[\d.,]+(?:\s*\/\s*mês)?|\d+(?:[.,]\d+)?%|\d{2}\/\d{2}\/\d{4}|E\d+)$/i.test(
    clean
  );
}

function renderInline(rawText: string): React.ReactNode[] {
  const text = normalizeCurrencySpaces(rawText);
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-bold text-black">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key++} className="italic text-black">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed);
}

function parseLegalMarkdown(content: string): DocBlock[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // Markdown headings or plain uppercase CLÁUSULA lines
    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      blocks.push({ type: "h1", text: h1[1].trim() });
      i++;
      continue;
    }
    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      blocks.push({ type: "h2", text: h2[1].trim() });
      i++;
      continue;
    }
    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      blocks.push({ type: "h3", text: h3[1].trim() });
      i++;
      continue;
    }
    if (/^CL[ÁA]USULA\s+\d+/i.test(trimmed)) {
      blocks.push({ type: "h2", text: trimmed });
      i++;
      continue;
    }
    if (
      i === 0 &&
      /^(CONTRATO|TERMO ADITIVO|TERMO DE ABERTURA|ANEXO)/i.test(trimmed) &&
      trimmed === trimmed.toUpperCase()
    ) {
      blocks.push({ type: "h1", text: trimmed });
      i++;
      continue;
    }

    // Markdown table
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1] ?? "")
    ) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        rows.push(parseTableRow(lines[i] ?? ""));
        i++;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const qLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
        const q = (lines[i] ?? "").trim().replace(/^>\s?/, "");
        if (q) qLines.push(q);
        i++;
      }
      blocks.push({ type: "quote", lines: qLines });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Ordered list (1. item — NOT clause sub-items like 1.1.)
    if (/^\d+\.\s+/.test(trimmed) && !/^\d+\.\d+/.test(trimmed)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        /^\d+\.\s+/.test((lines[i] ?? "").trim()) &&
        !/^\d+\.\d+/.test((lines[i] ?? "").trim())
      ) {
        items.push((lines[i] ?? "").trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Regular paragraph
    blocks.push({ type: "p", text: trimmed });
    i++;
  }

  return blocks;
}

export function LegalContractDocument({
  contractNumber,
  title,
  documentKind,
  versionNumber,
  versionLabel,
  status,
  issuedAt,
  content,
  contentHash,
  snapshot,
  fallbackCompany,
  fallbackClient,
}: LegalDocumentProps) {
  const blocks = parseLegalMarkdown(content);
  const hasExplicitSignatureBlock = /_{10,}/.test(content);
  const hasTopH1 = blocks.length > 0 && blocks[0].type === "h1";

  const company = snapshot?.company ?? fallbackCompany ?? null;
  const client = snapshot?.client ?? fallbackClient ?? null;

  const contratadaName =
    company?.legalName || company?.tradeName || "ValeMind";
  const contratadaCnpj = company?.cnpj || "[CNPJ a informar]";
  const contratadaRep = company?.representativeName || "[Representante legal]";
  const contratadaRole = company?.representativeRole || "Representante Legal";
  const contratadaCpf = company?.representativeCpf || null;

  const isPf = (client?.personType ?? "pj") === "pf";
  const contratanteName =
    client?.legalName ||
    (isPf ? client?.name : client?.company) ||
    "[Contratante]";
  const contratanteDocLabel = isPf ? "CPF" : "CNPJ";
  const contratanteDoc = client?.document || `[${contratanteDocLabel} a informar]`;
  const contratanteRep =
    client?.representativeName || client?.name || contratanteName;
  const contratanteRole =
    client?.representativeRole || (isPf ? "Contratante" : "Representante Legal");
  const contratanteCpf = client?.representativeCpf || null;

  const kindHeaderLabel =
    documentKind === "aditivo"
      ? "TERMO ADITIVO"
      : documentKind === "tap"
        ? "TERMO DE ABERTURA DE PROJETO"
        : documentKind === "anexo"
          ? "ANEXO CONTRATUAL"
          : "INSTRUMENTO PARTICULAR DE CONTRATO";

  // Identifica se os blocos finais do texto já formam o fechamento/assinaturas
  // para mantê-los integralmente juntos na mesma página do PDF.
  let signatureStartIdx = -1;
  if (hasExplicitSignatureBlock) {
    const firstSigIdx = blocks.findIndex(
      (b, idx) =>
        idx >= Math.max(0, blocks.length - 8) &&
        b.type === "p" &&
        /(\*\*CONTRATANTE:\*\*|\*\*CONTRATADA:\*\*|CONTRATANTE:\s*_|CONTRATADA:\s*_)/i.test(
          b.text
        )
    );
    if (firstSigIdx !== -1) {
      signatureStartIdx = firstSigIdx;
      // Inclui a linha imediatamente anterior de local/data e eventual <hr> de fechamento
      if (signatureStartIdx > 0 && blocks[signatureStartIdx - 1]?.type === "p") {
        const prevText = (blocks[signatureStartIdx - 1] as { type: "p"; text: string }).text;
        if (
          /(data da|assinatura|,\s*\d{1,2}\s+de\s+|\[A PREENCHER:\s*local\]|E,\s*por estarem)/i.test(
            prevText
          )
        ) {
          signatureStartIdx -= 1;
        }
      }
      if (signatureStartIdx > 0 && blocks[signatureStartIdx - 1]?.type === "hr") {
        signatureStartIdx -= 1;
      }
    }
  }

  const mainBlocks =
    signatureStartIdx >= 0 ? blocks.slice(0, signatureStartIdx) : blocks;
  const trailingSignatureBlocks =
    signatureStartIdx >= 0 ? blocks.slice(signatureStartIdx) : [];

  function renderBlock(block: DocBlock, idx: number) {
    if (block.type === "h1") {
      return (
        <h1
          key={idx}
          className="legal-doc-heading mb-6 text-center text-[13pt] font-bold uppercase leading-snug tracking-wide text-black"
        >
          {renderInline(block.text)}
        </h1>
      );
    }

    if (block.type === "h2") {
      return (
        <h2
          key={idx}
          className="legal-doc-clause mb-2.5 mt-6 border-b border-neutral-400 pb-1 text-[10.75pt] font-bold uppercase tracking-[0.02em] text-black"
        >
          {renderInline(block.text)}
        </h2>
      );
    }

    if (block.type === "h3") {
      return (
        <h3
          key={idx}
          className="legal-doc-heading mb-2 mt-4 text-[10.5pt] font-bold text-black"
        >
          {renderInline(block.text)}
        </h3>
      );
    }

    if (block.type === "hr") {
      return <hr key={idx} className="my-5 border-t border-black" />;
    }

    if (block.type === "quote") {
      return (
        <blockquote
          key={idx}
          className="my-3 border-l-2 border-black pl-3.5 text-[10pt] text-black"
        >
          {block.lines.map((line, li) => (
            <p key={li} className="mb-1 last:mb-0">
              {renderInline(line)}
            </p>
          ))}
        </blockquote>
      );
    }

    if (block.type === "ul") {
      return (
        <ul
          key={idx}
          className="mb-3 list-disc space-y-1 pl-6 text-black"
        >
          {block.items.map((item, ii) => (
            <li key={ii} className="text-justify">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
    }

    if (block.type === "ol") {
      return (
        <ol
          key={idx}
          className="mb-3 list-decimal space-y-1 pl-6 text-black"
        >
          {block.items.map((item, ii) => (
            <li key={ii} className="text-justify">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
    }

    if (block.type === "table") {
      const compactCols = block.headers.map(
        (h, ci) =>
          /^(valor|preço|percentual|item|código|data|vencimento)/i.test(h.trim()) ||
          block.rows.every((row) => isCompactNumericCell(row[ci] ?? ""))
      );
      return (
        <table key={idx} className="legal-doc-table">
          <thead>
            <tr>
              {block.headers.map((h, hi) => (
                <th
                  key={hi}
                  className={compactCols[hi] ? "legal-doc-nowrap" : undefined}
                >
                  {renderInline(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className={
                      compactCols[ci] || isCompactNumericCell(cell)
                        ? "legal-doc-nowrap tabular-nums"
                        : undefined
                    }
                  >
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    return <p key={idx}>{renderInline(block.text)}</p>;
  }

  return (
    <article className="legal-doc-sheet mx-auto w-full max-w-[210mm] border border-neutral-300 bg-white px-[16mm] py-[18mm] text-black shadow-sm sm:px-[22mm] sm:py-[22mm]">
      {/* Cabeçalho jurídico sóbrio monocromático */}
      <header className="mb-7 border-b border-black pb-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[9pt] tracking-wide text-black">
          <div className="uppercase">
            <span className="font-bold">{contratadaName}</span>
            {company?.cnpj ? (
              <span className="ml-2">· CNPJ {company.cnpj}</span>
            ) : null}
          </div>
          <div className="font-mono text-[8.5pt] text-black">
            {contractNumber} · Versão {versionNumber}
            {versionLabel ? ` (${versionLabel})` : ""}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2 text-[8.5pt] text-neutral-700">
          <span>{kindHeaderLabel}</span>
          <span>
            Emissão: {formatDate(issuedAt)}
            {status !== "assinado" ? ` · Situação: ${status.toUpperCase()}` : ""}
          </span>
        </div>
      </header>

      {/* Título principal se o conteúdo não começar com # */}
      {!hasTopH1 ? (
        <h1 className="legal-doc-heading mb-6 text-center text-[13pt] font-bold uppercase leading-snug tracking-wide text-black">
          {title}
        </h1>
      ) : null}

      {/* Corpo principal do documento */}
      <div>{mainBlocks.map((block, idx) => renderBlock(block, idx))}</div>

      {/* Bloco de assinaturas + rodapé mantidos juntos na mesma página */}
      <div className="legal-doc-signatures">
        {trailingSignatureBlocks.length > 0 ? (
          <section className="mt-6">
            {trailingSignatureBlocks.map((block, idx) =>
              renderBlock(block, mainBlocks.length + idx)
            )}
          </section>
        ) : !hasExplicitSignatureBlock ? (
          <section className="mt-10 pt-6">
            <div className="grid grid-cols-1 gap-10 sm:grid-cols-2">
              <div>
                <div className="mb-2 border-b border-black pt-8" />
                <p className="mb-0 text-[9.5pt] font-bold uppercase text-black">
                  CONTRATADA: {contratadaName}
                </p>
                <p className="mb-0 text-[9pt] text-black">
                  CNPJ: {contratadaCnpj}
                </p>
                <p className="mb-0 text-[9pt] text-black">
                  Representante: {contratadaRep} ({contratadaRole})
                  {contratadaCpf ? ` · CPF: ${contratadaCpf}` : ""}
                </p>
              </div>

              <div>
                <div className="mb-2 border-b border-black pt-8" />
                <p className="mb-0 text-[9.5pt] font-bold uppercase text-black">
                  CONTRATANTE: {contratanteName}
                </p>
                <p className="mb-0 text-[9pt] text-black">
                  {contratanteDocLabel}: {contratanteDoc}
                </p>
                <p className="mb-0 text-[9pt] text-black">
                  {isPf
                    ? `Signatário(a): ${contratanteRep}`
                    : `Representante: ${contratanteRep} (${contratanteRole})${contratanteCpf ? ` · CPF: ${contratanteCpf}` : ""}`}
                </p>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-10 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 border-b border-neutral-700 pt-6" />
                <p className="mb-0 text-[8.5pt] text-black">
                  Testemunha 1 — Nome e CPF:
                </p>
              </div>
              <div>
                <div className="mb-1.5 border-b border-neutral-700 pt-6" />
                <p className="mb-0 text-[8.5pt] text-black">
                  Testemunha 2 — Nome e CPF:
                </p>
              </div>
            </div>
          </section>
        ) : null}

        {/* Rodapé sóbrio de integridade (impresso junto ao fechamento) */}
        <footer className="mt-10 border-t border-neutral-400 pt-2.5 text-[8pt] text-neutral-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            {contractNumber} · Versão {versionNumber} · {contratadaName} /{" "}
            {contratanteName}
          </span>
          {contentHash ? (
            <span className="font-mono">
              SHA-256: {contentHash.slice(0, 16)}
            </span>
          ) : null}
        </footer>
      </div>
    </article>
  );
}
