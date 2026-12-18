import type {
  ClientPersonType,
  ContractDocumentKind,
  ContractIpMode,
  ContractTemplateType,
  ProjectContractTerms,
} from "@/db/schema";
import { formatCurrency, formatDate } from "@/lib/format";
import { normalizeInstallments } from "@/lib/contract-diagnostics";

export interface CompanyTemplateData {
  legalName?: string | null;
  tradeName?: string | null;
  cnpj?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  representativeName?: string | null;
  representativeRole?: string | null;
  representativeCpf?: string | null;
  representativeDocument?: string | null;
  email?: string | null;
  phone?: string | null;
  pixKey?: string | null;
  bankDetails?: string | null;
  defaultForumCity?: string | null;
  defaultSignaturePlatform?: string | null;
  legalNotes?: string | null;
}

export interface ClientTemplateData {
  company: string;
  name: string;
  personType?: ClientPersonType | null;
  legalName?: string | null;
  tradeName?: string | null;
  document?: string | null;
  address?: string | null;
  representativeName?: string | null;
  representativeRole?: string | null;
  representativeCpf?: string | null;
  representativeDocument?: string | null;
  email?: string | null;
  officialEmail?: string | null;
  phone?: string | null;
}

export interface ContractDraftParams {
  contractNumber?: string;
  documentKind?: ContractDocumentKind;
  parentContractNumber?: string | null;
  templateType: ContractTemplateType;
  ipMode: ContractIpMode;
  company: CompanyTemplateData;
  client: ClientTemplateData;
  projectName?: string | null;
  scope?: string | null;
  contractTerms?: ProjectContractTerms | null;
  totalValue?: string | number | null;
  setupValue?: string | number | null;
  monthlyFee?: string | number | null;
  dueDay?: number;
  paymentMethod?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
}

function formatLongDatePtBr(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function buildPartyQualifications(
  company: CompanyTemplateData,
  client: ClientTemplateData
) {
  const contratadaRazao = company.legalName?.trim() || company.tradeName?.trim() || "ValeMind";
  const contratadaFantasia =
    company.tradeName?.trim() && company.tradeName.trim() !== contratadaRazao
      ? `, nome fantasia "${company.tradeName.trim()}"`
      : "";
  const contratadaCnpj = company.cnpj?.trim() || "[A PREENCHER: CNPJ da Contratada]";
  const contratadaEndereco =
    company.address?.trim() || "[A PREENCHER: endereço completo da Contratada]";
  const contratadaRep =
    company.representativeName?.trim() || "[A PREENCHER: representante legal da Contratada]";
  const contratadaRepRole = company.representativeRole?.trim()
    ? `, ${company.representativeRole.trim()}`
    : "";
  const contratadaRepCpf =
    company.representativeCpf?.trim() || "[A PREENCHER: CPF do representante da Contratada]";
  const contratadaRepDoc = company.representativeDocument?.trim()
    ? `, documento de identificação nº ${company.representativeDocument.trim()}`
    : "";
  const contratadaEmail = company.email?.trim()
    ? `, e-mail oficial ${company.email.trim()}`
    : ", [A PREENCHER: e-mail oficial da Contratada]";

  const isPf = (client.personType ?? "pj") === "pf";
  const contratanteRazao =
    client.legalName?.trim() ||
    (isPf ? client.name?.trim() : client.company?.trim()) ||
    "[A PREENCHER: razão social ou nome completo]";
  const contratanteFantasia =
    !isPf && (client.tradeName?.trim() || client.company?.trim())
      ? (() => {
          const nf = (client.tradeName?.trim() || client.company?.trim()) as string;
          return nf !== contratanteRazao ? `, nome fantasia "${nf}"` : "";
        })()
      : "";
  const contratanteDocLabel = isPf ? "CPF" : "CNPJ";
  const contratanteDoc =
    client.document?.trim() ||
    `[A PREENCHER: ${contratanteDocLabel} da Contratante]`;
  const contratanteEndereco =
    client.address?.trim() || "[A PREENCHER: endereço completo da Contratante]";
  const contratanteEmailVal = client.officialEmail?.trim() || client.email?.trim();
  const contratanteEmail = contratanteEmailVal
    ? `, e-mail oficial ${contratanteEmailVal}`
    : ", [A PREENCHER: e-mail oficial da Contratante]";

  const contratanteRep =
    client.representativeName?.trim() ||
    (isPf ? contratanteRazao : client.name?.trim()) ||
    "[A PREENCHER: representante legal]";
  const contratanteRepRole = client.representativeRole?.trim()
    ? `, ${client.representativeRole.trim()}`
    : "";
  const contratanteRepCpf =
    client.representativeCpf?.trim() ||
    (isPf ? contratanteDoc : "[A PREENCHER: CPF do representante da Contratante]");
  const contratanteRepDoc = client.representativeDocument?.trim()
    ? `, documento de identificação nº ${client.representativeDocument.trim()}`
    : "";

  const contratanteQualificacao = isPf
    ? `**CONTRATANTE:** ${contratanteRazao}, pessoa física inscrita no CPF sob o nº ${contratanteDoc}${contratanteRepDoc}, residente e domiciliado(a) em ${contratanteEndereco}${contratanteEmail};`
    : `**CONTRATANTE:** ${contratanteRazao}${contratanteFantasia}, pessoa jurídica de direito privado inscrita no CNPJ sob o nº ${contratanteDoc}, com sede em ${contratanteEndereco}${contratanteEmail}, neste ato representada por ${contratanteRep}${contratanteRepRole}, inscrito(a) no CPF sob o nº ${contratanteRepCpf}${contratanteRepDoc};`;

  const contratadaQualificacao = `**CONTRATADA:** ${contratadaRazao}${contratadaFantasia}, pessoa jurídica de direito privado inscrita no CNPJ sob o nº ${contratadaCnpj}, com sede em ${contratadaEndereco}${contratadaEmail}, neste ato representada por ${contratadaRep}${contratadaRepRole}, inscrito(a) no CPF sob o nº ${contratadaRepCpf}${contratadaRepDoc};`;

  const foroCidade =
    company.defaultForumCity?.trim() ||
    (company.city && company.state
      ? `${company.city}/${company.state}`
      : company.city || "[A PREENCHER: Cidade/UF do Foro]");

  return {
    contratadaRazao,
    contratadaCnpj,
    contratadaRep,
    contratadaRepRole: company.representativeRole?.trim() || "Representante Legal",
    contratadaEmail: company.email?.trim() || "[A PREENCHER: e-mail]",
    contratanteRazao,
    contratanteDocLabel,
    contratanteDoc,
    contratanteRep,
    contratanteRepRole:
      client.representativeRole?.trim() ||
      (isPf ? "Contratante" : "Representante Legal"),
    contratanteEmail: contratanteEmailVal || "[A PREENCHER: e-mail]",
    contratanteQualificacao,
    contratadaQualificacao,
    foroCidade,
    signaturePlatform:
      company.defaultSignaturePlatform?.trim() ||
      "plataforma eletrônica de assinatura acordada pelas Partes (Gov.br, Autentique ou ZapSign)",
  };
}

export function buildStandardContractText(params: ContractDraftParams): string {
  const {
    documentKind = "contrato",
    parentContractNumber,
    templateType,
    ipMode,
    company,
    client,
    projectName,
    scope,
    contractTerms,
    totalValue,
    setupValue,
    monthlyFee,
    dueDay = 10,
    paymentMethod,
    startDate,
    dueDate,
  } = params;

  const q = buildPartyQualifications(company, client);
  const dataExtenso = formatLongDatePtBr(new Date());

  if (documentKind === "tap") {
    const tap = contractTerms?.tap;
    const deliverables = contractTerms?.deliverables ?? [];
    const exclusions = contractTerms?.exclusions ?? [];
    const delivTable =
      deliverables.length > 0
        ? [
            "| Código | Entregável | Descrição / Alcance | Critério de Aceite |",
            "|---|---|---|---|",
            ...deliverables.map(
              (d, idx) =>
                `| ${d.code || `E${idx + 1}`} | ${d.title} | ${d.description || "Conforme escopo aprovado"} | ${d.acceptanceCriteria || "Homologação escrita"} |`
            ),
          ].join("\n")
        : "Entregáveis a detalhar no escopo técnico do projeto.";

    return `# TERMO DE ABERTURA DE PROJETO (TAP)

## 1. IDENTIFICAÇÃO

- **Projeto:** ${projectName || "[A PREENCHER: nome do projeto]"}
- **Contratante:** ${q.contratanteRazao} (${q.contratanteDocLabel}: ${q.contratanteDoc})
- **Contratada:** ${q.contratadaRazao} (CNPJ: ${q.contratadaCnpj})
- **Versão do TAP:** ${tap?.version || "v1.0"}
- **Aprovador designado:** ${contractTerms?.approverName || q.contratanteRep}

## 2. OBJETIVO E ESCOPO APROVADO

${tap?.objectives || contractTerms?.scopeSummary || scope?.trim() || "[A PREENCHER: objetivos e escopo aprovado]"}

## 3. ENTREGÁVEIS

${delivTable}

## 4. EXCLUSÕES EXPRESSAS

${exclusions.length > 0 ? exclusions.map((item, i) => `${i + 1}. ${item}`).join("\n") : "Itens fora do escopo aprovado exigem aditivo escrito."}

## 5. PREMISSAS, RISCOS E CRITÉRIOS DE ACEITE

- **Premissas:** ${tap?.assumptions || "Fornecimento tempestivo de acessos, conteúdos e aprovações pela Contratante."}
- **Riscos e dependências:** ${tap?.risks || "Atrasos em dependências da Contratante prorrogam o cronograma proporcionalmente."}
- **Critérios de aceite:** ${contractTerms?.acceptanceCriteria || "Verificação objetiva de cada entregável e registro escrito do Aprovador."}

${q.foroCidade}, ${dataExtenso}.`;
  }

  if (documentKind === "aditivo") {
    return `# TERMO ADITIVO AO CONTRATO DE PRESTAÇÃO DE SERVIÇOS

Pelo presente instrumento particular de Termo Aditivo vinculado ao Contrato nº **${parentContractNumber || "[A PREENCHER: número do contrato principal]"}**, de um lado:

${q.contratadaQualificacao}

e, de outro lado:

${q.contratanteQualificacao}

resolvem, de comum acordo, aditar o contrato original referente ao projeto **"${projectName || "Projeto"}"**, mediante as cláusulas seguintes:

## CLÁUSULA 1ª — DO OBJETO DO ADITIVO

1.1. O presente Termo Aditivo tem por objeto formalizar a seguinte alteração de escopo, prazo ou condições comerciais:

${scope?.trim() || contractTerms?.scopeSummary || "[A PREENCHER: descrever alterações de escopo, prazo ou preço aprovadas]"}

## CLÁUSULA 2ª — DOS VALORES E CONDIÇÕES DE PAGAMENTO

2.1. Pelas alterações previstas neste Aditivo, aplica-se o valor de ${Number(totalValue ?? 0) > 0 ? formatCurrency(totalValue) : "[A PREENCHER: valor do aditivo ou sem alteração de preço]"}, com pagamento via ${paymentMethod || contractTerms?.paymentMethod || "PIX"}.

## CLÁUSULA 3ª — DA RATIFICAÇÃO

3.1. Permanecem inalteradas e plenamente vigentes todas as demais cláusulas e condições do Contrato Principal nº **${parentContractNumber || "[A PREENCHER]"}** que não tenham sido expressamente modificadas por este Termo Aditivo.

E, por estarem justas e acordadas, assinam o presente Termo Aditivo em meio eletrônico ou físico.

${q.foroCidade}, ${dataExtenso}.`;
  }

  // Contrato principal (padrão jurídico estruturado reutilizável)
  const objetoLabel =
    templateType === "desenvolvimento"
      ? `o desenvolvimento e a implantação do projeto "${projectName || "Solução Digital"}"`
      : templateType === "manutencao"
        ? `a prestação de serviços contínuos de suporte técnico, manutenção evolutiva/corretiva e sustentação operacional do projeto "${projectName || "Sistema em Operação"}"`
        : `o desenvolvimento, a implantação, a publicação e a manutenção mensal do projeto "${projectName || "Solução Digital"}"`;

  const escopoDetalhado =
    contractTerms?.scopeSummary?.trim() ||
    scope?.trim() ||
    "Desenvolvimento, configuração, testes e entrega da solução digital conforme escopo técnico alinhado entre as Partes.";

  const deliverables = contractTerms?.deliverables ?? [];
  const deliverablesSection =
    deliverables.length > 0
      ? `\n\n1.3. **Entregáveis contratados:**\n\n| Item | Entregável | Descrição | Critério de Aceite |\n|---|---|---|---|\n${deliverables
          .map(
            (d, i) =>
              `| **${d.code || `E${i + 1}`}** | ${d.title} | ${d.description || "Conforme especificação técnica"} | ${d.acceptanceCriteria || "Homologação escrita"} |`
          )
          .join("\n")}`
      : "";

  const exclusions = contractTerms?.exclusions ?? [];
  const exclusionsSection =
    exclusions.length > 0
      ? `\n\n1.${deliverables.length > 0 ? "4" : "3"}. **Exclusões expressas.** Não integram o escopo deste contrato, salvo aditivo assinado entre as Partes:\n\n${exclusions.map((e, i) => `(${String.fromCharCode(97 + (i % 26))}) ${e};`).join("\n")}`
      : `\n\n1.${deliverables.length > 0 ? "4" : "3"}. Quaisquer funcionalidades, integrações, páginas ou alterações não expressamente previstas acima serão consideradas fora de escopo e dependerão de orçamento complementar e aditivo assinado.`;

  const totalNum = Number(totalValue ?? 0);
  const setupNum = Number(setupValue ?? 0);
  const effectiveMonthly = Number(
    monthlyFee ?? contractTerms?.maintenance?.monthlyFee ?? 0
  );
  const maintDuration = Number(contractTerms?.maintenance?.durationMonths ?? 0);
  const installments = contractTerms?.installments ?? [];
  const normalizedInst = normalizeInstallments(installments, totalNum);

  const financialBlocks: string[] = [];
  if (totalNum > 0) {
    if (normalizedInst.items.length > 0) {
      const tableLines = [
        `4.1. **Desenvolvimento.** Pelo desenvolvimento e entrega do projeto, a CONTRATANTE pagará o valor total de **${formatCurrency(totalNum)}**, distribuído nas seguintes parcelas e marcos:`,
        "",
        "| Parcela | Percentual | Valor | Marco / Condição de Pagamento |",
        "|---|---|---|---|",
        ...normalizedInst.items.map((inst) => {
          const pctText =
            inst.computedPercentage !== null ? `${inst.computedPercentage}%` : "Fixo";
          const milestoneText = [
            inst.milestone || "Conforme cronograma",
            inst.dueDate ? `Prev.: ${formatDate(inst.dueDate)}` : null,
            inst.status === "pago" ? "(Recebida)" : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return `| ${inst.label} | ${pctText} | ${formatCurrency(inst.computedAmount)} | ${milestoneText} |`;
        }),
      ];
      financialBlocks.push(tableLines.join("\n"));
    } else {
      financialBlocks.push(
        `4.1. **Desenvolvimento.** Pelo desenvolvimento do projeto, a CONTRATANTE pagará **${formatCurrency(totalNum)}**${setupNum > 0 ? `, sendo ${formatCurrency(setupNum)} na contratação/entrada` : ""}.`
      );
    }
  } else {
    financialBlocks.push(
      `4.1. Os valores de desenvolvimento seguirão as condições comerciais formalizadas entre as Partes.`
    );
  }

  if (effectiveMonthly > 0) {
    const numberWords: Record<number, string> = {
      1: "uma",
      2: "duas",
      3: "três",
      4: "quatro",
      5: "cinco",
      6: "seis",
      7: "sete",
      8: "oito",
      9: "nove",
      10: "dez",
      11: "onze",
      12: "doze",
      18: "dezoito",
      24: "vinte e quatro",
    };
    const maintWord = numberWords[maintDuration];
    const maintCountText =
      maintDuration > 0
        ? `**${maintDuration}${maintWord ? ` (${maintWord})` : ""} mensalidade${maintDuration === 1 ? "" : "s"}** de **${formatCurrency(effectiveMonthly)}** cada (totalizando ${formatCurrency(maintDuration * effectiveMonthly)})`
        : `mensalidade recorrente de **${formatCurrency(effectiveMonthly)}** por mês`;
    const startCond =
      contractTerms?.maintenance?.startCondition ||
      `com vencimento todo dia ${dueDay} de cada mês`;
    const postPhase = contractTerms?.maintenance?.postPhaseModel
      ? ` Após esse período: ${contractTerms.maintenance.postPhaseModel}.`
      : "";
    financialBlocks.push(
      `4.2. **Fase Mensal / Manutenção.** Pelos serviços de manutenção e sustentação da infraestrutura acordada, a CONTRATANTE pagará ${maintCountText}, ${startCond}.${postPhase}`
    );

    if (totalNum > 0 && maintDuration > 0) {
      const minTotal = totalNum + maintDuration * effectiveMonthly;
      financialBlocks.push(
        `4.3. **Valor Total Mínimo.** Considerando o desenvolvimento (${formatCurrency(totalNum)}) e as ${maintDuration} mensalidades (${formatCurrency(maintDuration * effectiveMonthly)}), o valor total mínimo deste Contrato é de **${formatCurrency(minTotal)}**.`
      );
    }
  }

  const nextClauseNum = financialBlocks.length + 1;
  const paymentMethodEff =
    paymentMethod || contractTerms?.paymentMethod || "PIX ou transferência bancária";
  const bankInfo = [
    company.pixKey ? `Chave PIX: ${company.pixKey}` : null,
    company.bankDetails ? company.bankDetails : null,
  ]
    .filter(Boolean)
    .join(" · ");
  financialBlocks.push(
    `4.${nextClauseNum}. **Forma de Pagamento.** Os pagamentos serão realizados via ${paymentMethodEff}${bankInfo ? ` (${bankInfo})` : ""}.`
  );
  financialBlocks.push(
    `4.${nextClauseNum + 1}. **Inadimplência.** O atraso no pagamento sujeitará a parcela vencida a multa moratória de 2% (dois por cento) e juros de mora de 1% (um por cento) ao mês, calculados pro rata die, podendo a CONTRATADA suspender entregas ainda não executadas após notificação escrita com prazo de 10 (dez) dias para regularização.`
  );

  const infra = contractTerms?.infrastructure;
  const infraSection = infra?.summary || infra?.thirdPartyCosts || infra?.transitionTerms
    ? [
        infra?.summary
          ? `5.1. **Infraestrutura Acordada.** ${infra.summary}${infra.includedInMonthly ? " (incluída durante a Fase Mensal)" : ""}.`
          : null,
        infra?.thirdPartyCosts
          ? `5.2. **Serviços de Terceiros.** ${infra.thirdPartyCosts}.`
          : null,
        infra?.transitionTerms
          ? `5.3. **Transição.** ${infra.transitionTerms}.`
          : null,
      ]
        .filter(Boolean)
        .join("\n\n")
    : `5.1. Custos de serviços de terceiros (domínios, servidores externos, gateways de pagamento, e-mail transacional ou APIs externas), quando não expressamente incluídos na Fase Mensal, serão de responsabilidade direta da CONTRATANTE.`;

  const effectiveIpMode = contractTerms?.ipMode ?? ipMode;
  const ipBase =
    effectiveIpMode === "cessao_apos_quitacao"
      ? `6.1. Nos termos da Lei nº 9.609/1998 (Lei do Software) e da Lei nº 9.610/1998 (Direitos Autorais), os direitos patrimoniais sobre o código-fonte e entregáveis desenvolvidos especificamente para este projeto serão cedidos à CONTRATANTE mediante a quitação integral dos valores de desenvolvimento previstos neste instrumento.\n\n6.2. Bibliotecas de código aberto, frameworks de terceiros e componentes genéricos reutilizáveis de titularidade prévia da CONTRATADA permanecem sob suas respectivas licenças, assegurado o direito de uso no projeto contratado.`
      : `6.1. Nos termos dos arts. 4º e 9º da Lei nº 9.609/1998 (Lei do Software), a titularidade dos direitos patrimoniais sobre o programa de computador permanece com a CONTRATADA, concedendo-se à CONTRATANTE licença de uso não exclusiva e intransferível para operação do projeto contratado.\n\n6.2. É vedada à CONTRATANTE a revenda, sublicenciamento ou cessão da plataforma a terceiros para exploração em outros negócios sem autorização prévia e escrita da CONTRATADA.`;
  const ipExtra = contractTerms?.ipNotes?.trim()
    ? `\n\n6.3. **Condições Específicas de Propriedade Intelectual.** ${contractTerms.ipNotes.trim()}`
    : "";

  const acceptanceText =
    contractTerms?.acceptanceCriteria?.trim() ||
    `Cada entrega será comunicada formalmente pela CONTRATADA para homologação e registro escrito de aceite ou apontamento objetivo de não conformidades pelo Aprovador designado (${contractTerms?.approverName || q.contratanteRep}).`;

  const specialSection = contractTerms?.specialConditions?.trim()
    ? `\n\n## CLÁUSULA 8ª — DAS CONDIÇÕES ESPECIAIS\n\n8.1. ${contractTerms.specialConditions.trim()}`
    : "";

  const clauseOffset = contractTerms?.specialConditions?.trim() ? 1 : 0;
  const cLgpd = 8 + clauseOffset;
  const cResc = 9 + clauseOffset;
  const cGeral = 10 + clauseOffset;
  const cForo = 11 + clauseOffset;

  const clausulaPrazo =
    templateType === "manutencao"
      ? `3.1. A prestação dos serviços terá início em ${startDate ? formatDate(startDate) : formatDate(new Date())}, vigorando conforme a Fase Mensal acordada ou prazo indeterminado mediante aviso prévio escrito de 30 (trinta) dias.`
      : `3.1. O desenvolvimento terá início em ${startDate ? formatDate(startDate) : formatDate(new Date())}, com previsão de entrega em ${dueDate ? formatDate(dueDate) : "prazo definido no cronograma técnico"}.\n\n3.2. O atraso da CONTRATANTE no fornecimento de conteúdos, acessos, credenciais ou aprovações prorrogará automaticamente o cronograma na mesma proporção.`;

  return `# CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE TECNOLOGIA E SOFTWARE

Pelo presente instrumento particular de prestação de serviços, de um lado:

${q.contratadaQualificacao}

e, de outro lado:

${q.contratanteQualificacao}

têm entre si justo e contratado o presente Contrato de Prestação de Serviços, regido pelo Código Civil Brasileiro (arts. 593 a 609), pela Lei nº 9.609/1998 (Lei do Software), pela Lei nº 13.709/2018 (LGPD) e demais normas aplicáveis, mediante as cláusulas e condições seguintes:

## CLÁUSULA 1ª — DO OBJETO, ESCOPO E ENTREGÁVEIS

1.1. O presente contrato tem por objeto ${objetoLabel}.

1.2. **Escopo acordado:** ${escopoDetalhado}${deliverablesSection}${exclusionsSection}

## CLÁUSULA 2ª — DAS OBRIGAÇÕES DAS PARTES

2.1. Compete à CONTRATADA executar os serviços com diligência técnica, boas práticas de engenharia de software, mantendo a CONTRATANTE informada sobre andamento, riscos e dependências.

2.2. Compete à CONTRATANTE fornecer informações verdadeiras, aprovações, acessos, credenciais por canal seguro e conteúdos necessários à execução do projeto, bem como efetuar os pagamentos nos marcos acordados.

## CLÁUSULA 3ª — DOS PRAZOS E VIGÊNCIA

${clausulaPrazo}

## CLÁUSULA 4ª — DOS VALORES, PARCELAMENTO E PAGAMENTO

${financialBlocks.join("\n\n")}

## CLÁUSULA 5ª — DA INFRAESTRUTURA, MANUTENÇÃO E TRANSIÇÃO

${infraSection}

## CLÁUSULA 6ª — DA PROPRIEDADE INTELECTUAL E LICENÇA

${ipBase}${ipExtra}

## CLÁUSULA 7ª — DA ENTREGA, HOMOLOGAÇÃO E ACEITE

7.1. ${acceptanceText}

7.2. Aprovador designado pela CONTRATANTE: **${contractTerms?.approverName || q.contratanteRep}**.${specialSection}

## CLÁUSULA ${cLgpd}ª — DA CONFIDENCIALIDADE E PROTEÇÃO DE DADOS (LGPD)

${cLgpd}.1. As Partes comprometem-se a manter sigilo absoluto sobre informações estratégicas, comerciais, técnicas e credenciais trocadas em razão deste instrumento.

${cLgpd}.2. As Partes cumprirão a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD), atuando a CONTRATANTE como Controladora dos dados de seus clientes/usuários e a CONTRATADA como Operadora no limite estritamente necessário à execução técnica.

## CLÁUSULA ${cResc}ª — DA RESCISÃO

${cResc}.1. Em caso de rescisão antecipada imotivada durante a fase de desenvolvimento, serão devidos os valores proporcionais às etapas executadas até a comunicação formal escrita.

${cResc}.2. O descumprimento relevante de qualquer obrigação não sanado em até 10 (dez) dias após notificação escrita autoriza a rescisão motivada pela Parte prejudicada.

## CLÁUSULA ${cGeral}ª — DAS DISPOSIÇÕES GERAIS E AUSÊNCIA DE VÍNCULO

${cGeral}.1. A relação estabelecida neste contrato é estritamente civil e comercial entre partes independentes, sem qualquer vínculo empregatício, societário ou previdenciário.

${cGeral}.2. Comunicações formais de entrega, aceite, aditivos e notificações serão encaminhadas aos e-mails oficiais: CONTRATADA (${q.contratadaEmail}) e CONTRATANTE (${q.contratanteEmail}).${company.legalNotes ? `\n\n${cGeral}.3. ${company.legalNotes}` : ""}

## CLÁUSULA ${cForo}ª — DA ASSINATURA ELETRÔNICA E DO FORO

${cForo}.1. As Partes reconhecem a plena validade jurídica deste contrato, seus anexos e aditivos firmados por meio eletrônico (${q.signaturePlatform}), nos termos do art. 10, § 2º, da Medida Provisória nº 2.200-2/2001, da Lei nº 14.063/2020 e do art. 784, § 4º, do Código de Processo Civil.

${cForo}.2. Fica eleito o foro da Comarca de **${q.foroCidade}**, com renúncia expressa a qualquer outro, por mais privilegiado que seja, para dirimir quaisquer controvérsias oriundas deste instrumento.

E, por estarem justas e contratadas, firmam o presente instrumento em meio eletrônico ou físico para que produza seus efeitos legais.

${q.foroCidade}, ${dataExtenso}.`;
}
