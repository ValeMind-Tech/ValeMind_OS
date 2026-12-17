# ValeMind OS — Perfil Restrito para Agentes de IA (`vm_ops`)

> [!IMPORTANT]
> Esta implementação está isolada na branch `feat/vm-ops-permissions`. **Nenhuma alteração foi aplicada em produção e nenhuma credencial definitiva foi gerada.**

---

## 1. Visão Geral da Arquitetura

O perfil `vm_ops` estende o enum existente `api_token_access` (`read_write | read_only | vm_ops`) sem quebrar sessões web nem a CLI `vm` atual.

Todas as restrições são aplicadas **exclusivamente no servidor** em 3 camadas:

1. **Propagação confiável de rota/método (`src/middleware.ts`):** sobrescreve sempre os cabeçalhos internos `x-vm-request-path` e `x-vm-request-method` a partir da URL e método reais da requisição (impedindo spoofing pelo cliente).
2. **Motor Default-Deny (`src/lib/agent-policy.ts` + `src/lib/auth.ts`):** `requireApiAuth` e `requireApiUser` bloqueiam por padrão qualquer rota ou método HTTP fora da allowlist explícita (`VM_OPS_ROUTE_ALLOWLIST`), retornando `HTTP 403` e registrando o evento `vm_ops_denied` na trilha de auditoria.
3. **Filtro de campos de leitura e escrita por recurso:**
   - **Leitura:** sanitizadores removem campos financeiros, comerciais sensíveis, PII/CNPJ/CPF, contratos e cofre antes de responder.
   - **Escrita:** `validateVmOpsWriteFields` rejeita a requisição inteira com `HTTP 403` (`FORBIDDEN_FIELDS`) caso qualquer campo não autorizado seja enviado no body.

---

## 2. Matriz de Permissões do `vm_ops`

### Permitido

| Recurso | Rotas & Métodos | Restrições de Campos |
| :--- | :--- | :--- |
| Identidade | `GET /api/cli/whoami` | Retorna perfil `vm_ops` e `capabilities`; omite `user.email`. |
| Equipe | `GET /api/users` | Apenas `id`, `name`, `role`, `active` (omite `email`, `createdAt`). |
| Clientes | `GET /api/clients`, `GET /api/clients/:id` | Apenas `id`, `name`, `company`, `status`, `ownerId`, `ownerName`, contagens de projetos e projetos/reuniões operacionais. **Omite** `email`, `phone`, `legalName`, `document` (CNPJ), `address`, `representativeCpf`, `notes`, `totalSoldValue`, `totalMonthlyFee`, `contacts`, `financialEntries`, `originLeads`. |
| Projetos | `GET /api/projects`, `GET /api/projects/:id` | Campos operacionais (`id`, `name`, `clientId`, `description`, `status`, `startDate`, `dueDate`, `nextDelivery`, `githubUrl`, `productionUrl`, `importantLinks`, `participants`, `tasks`, `meetings`). **Omite** `soldValue`, `monthlyFee`, `financialSummary`, `contract`, `financialEntries`, `secrets`, `notes`. |
| Projetos (Escrita) | `PATCH /api/projects/:id` | **Apenas:** `status`, `nextDelivery`, `dueDate`, `startDate`, `description`, `githubUrl`, `productionUrl`, `importantLinks`. Bloqueia `403` qualquer outro campo (`soldValue`, `monthlyFee`, `notes`, `name`, `clientId`, `ownerId`, `portfolioCategoryId`, `participantIds`). |
| Tarefas | `GET/POST /api/tasks`, `PATCH /api/tasks/:id` | **Apenas:** `title`, `description`, `status`, `priority`, `category`, `dueDate`, `projectId`, `clientId`, `assigneeId`. Bloqueia `strategicGoalId` e campos extras. |
| Reuniões | `GET/POST /api/meetings`, `GET/PATCH /api/meetings/:id` | **Apenas:** `title`, `meetingDate`, `meetingType`, `template`, `clientId`, `projectId`, `participants`, `content`, `topicsDiscussed`, `decisions`, `nextActions`, `responsibles`, `dueDate`, `externalUrl`, `notes`. **Bloqueia `leadId`** na escrita e omite `leadId`/`leadCompany` na leitura. |
| Busca Global | `GET /api/search` | Retorna apenas `clients` (mínimo), `projects`, `tasks` e `meetings` (sem leads). Sempre retorna listas vazias para `leads`, `proposals`, `secrets` e `contacts`. |

### Bloqueado por Padrão (`HTTP 403`)

- **Exclusões (`DELETE`):** bloqueadas por padrão em todas as rotas.
  - **Exceção controlada (exclusão de itens aprovados):** apenas `DELETE /api/tasks/:id` e `DELETE /api/meetings/:id` podem ser executados pelo `vm_ops` **se e somente se** existir uma aprovação humana ativa, não consumida e não expirada na tabela `deletion_approvals`.
  - A validação (com lock `FOR UPDATE`), a exclusão do registro e o consumo da aprovação (`consumed_at` / `consumed_by_token_id`) ocorrem em uma **única transação atômica** no PostgreSQL.
  - A aprovação só pode ser emitida por sessão web humana ou token `read_write` via `POST /api/approvals/deletions` (o agente `vm_ops` é bloqueado com `403` e não pode se autoaprovar). Cada aprovação é **de uso único** e tem validade configurável (padrão 24h).
  - `DELETE` em projetos, clientes, financeiro, contratos, cofre e tokens é **sempre bloqueado**, sem exceção.
- **Financeiro:** `/api/financial`, `/api/financial/*`, `/api/financial/contracts`, `/api/financial/expenses/*`.
- **Contratos:** `/api/contracts`, `/api/contracts/*`.
- **Cofre:** `/api/vault`, `/api/vault/*`, `/api/vault/:id/reveal`.
- **Comercial sensível:** `/api/leads/*`, `/api/proposals/*`, `/api/clients/:id/contacts/*`.
- **Administrativo & Tokens:** `/api/company`, `/api/cli/tokens`, `/api/cli/tokens/:id`, `/api/auth/password`.
- **Resumos com dados financeiros & rotas não autorizadas:** `/api/dashboard`, `/api/cli/briefing`, `/api/strategic/*`, `/api/routines/*`, `/api/weekly-goals/*` e qualquer rota futura fora da allowlist.

---

## 3. Auditoria, Expiração e Revogação

- **Auditoria (`activities`):**
  - Novas colunas opcionais `actor_token_id` (FK para `api_tokens.id`) e `metadata` (JSONB).
  - Toda criação, atualização, exclusão aprovada ou tentativa bloqueada (`vm_ops_denied`) registra: identidade do token (`tokenId`, `tokenName`, `tokenPrefix`, `accessLevel`), campos alterados (`changedFields`) e prefixo legível na timeline (`[Agente vm_ops: <nome> (<prefixo>…)]`).
- **Revogação e expiração imediatas entre instâncias:** tokens `vm_ops` **nunca** são armazenados no cache em memória de `src/lib/auth.ts` — cada requisição valida `revoked_at IS NULL` e `expires_at` diretamente no PostgreSQL, garantindo revogação imediata inclusive entre múltiplas instâncias serverless na Vercel. Para demais tokens (`read_only`/`read_write`), o cache valida `token.expiresAt <= now` antes de servir.
- **Validade padrão para `vm_ops`:** tokens `vm_ops` criados sem validade explícita recebem expiração padrão de **90 dias** no servidor (`POST /api/cli/tokens`), podendo ser configurados para 30/90/365 dias e revogados instantaneamente via `DELETE /api/cli/tokens/:id` ou pela interface em **Configurações**.

---

## 4. Avaliação de Isolamento de Credenciais Locais (OpenCode / OpenBot)

### Diagnóstico do Risco Real

O harness OpenCode rodando no mesmo usuário Windows (`Brian`) **não cria uma fronteira real de segurança por pasta**. Mesmo com o perfil `vm_ops` blindado no servidor, um agente executando comandos no mesmo usuário Windows hoje consegue:

1. **Herdar automaticamente o token `read_write` pessoal do Brian:** a `valemind-cli` (`src/config.ts`) lê `~/.valemind/config.json` (`C:\Users\Brian\.valemind\config.json`) sempre que `VALEMIND_TOKEN` não estiver definido — ou o agente pode simplesmente ler esse arquivo diretamente.
2. **Ler segredos administrativos do disco:** `C:\Users\Brian\Desktop\ValeMind OS\.env` contém `DATABASE_URL` (acesso direto ao Neon Postgres, contornando toda a API!) e `AUTH_SECRET` (permite forjar cookies de sessão!).
3. **Acessar credenciais do Git/GitHub CLI/navegador** disponíveis no mesmo perfil do Windows.

### Arquitetura Recomendada de Isolamento (em ordem de segurança)

| Nível | Estratégia | Proteção real contra leitura de credenciais locais |
| :---: | :--- | :--- |
| **1 (Recomendado)** | **Executar o VM-OPS em Container Docker ou VPS dedicada** (ex.: VPS do OpenBot) montando **apenas** a pasta de atas/resumos e injetando **somente** `VALEMIND_TOKEN=<token_vm_ops>` via variável de ambiente. | **Completa:** o agente não enxerga `C:\Users\Brian`, `.env`, `~/.valemind/config.json`, nem cookies/chaves SSH do host. |
| **2 (Local no mesmo PC)** | **Conta de usuário Windows dedicada (`valemind-bot`, padrão não-administrador)** + ACLs NTFS removendo permissão de leitura do `valemind-bot` em `C:\Users\Brian\*`. O OpenCode/OpenBot roda sob `valemind-bot` recebendo apenas `VALEMIND_TOKEN` do perfil `vm_ops`. | **Forte (SO):** o kernel do Windows bloqueia acesso aos arquivos do perfil `Brian` independentemente de falhas do harness. |
| **3 (Higiene adicional na `valemind-cli`)** | 1) Não manter token `read_write` persistido em `C:\Users\Brian\.valemind\config.json` na máquina onde agentes rodam (`vm logout`, usando token efêmero ou sessão web para admin);<br>2) Evoluir `valemind-cli` com flag/env `VALEMIND_NO_CONFIG_FILE=1` no ambiente do agente para impedir fallback silencioso para `~/.valemind/config.json`. | **Defesa em profundidade:** reduz erro acidental, mas **não substitui** isolamento de container/VPS ou usuário separado do SO. |

> [!WARNING]
> Enquanto o VM-OPS rodar sob o usuário Windows `Brian` com `.env` e `~/.valemind/config.json` legíveis no mesmo disco, o isolamento de pasta do OpenCode deve ser tratado como **conveniência operacional, não como barreira de segurança**. Para produção do VM-OPS, mova a execução para **container/VPS** (nível 1) ou **usuário Windows dedicado** (nível 2).

### Caminho Mais Simples e Seguro para Isolar o VM-OPS e Integrar com o OpenBot

Para evitar complexidade desnecessária e ainda assim garantir que o agente **não consiga ler** o token pessoal em `C:\Users\Brian\.valemind\config.json` nem o `.env` da aplicação:

1. **Onde rodar o VM-OPS (mais simples):** rodar o OpenBot/VM-OPS na **VPS já usada pela equipe** (ou em um container Docker simples) — **não** na conta Windows pessoal do Brian onde ficam `.env` e `config.json`.
2. **Como entregar a credencial:** injetar **apenas** duas variáveis de ambiente no processo do VM-OPS:
   - `VALEMIND_URL=https://valemind-os.vercel.app`
   - `VALEMIND_TOKEN=vm_live_...` *(token gerado no perfil **`vm_ops`** com validade de 30–90 dias)*
3. **Sem arquivo de config local no ambiente do agente:** não rodar `vm login` no ambiente do VM-OPS (a `valemind-cli` prioriza `VALEMIND_TOKEN` automaticamente).
4. **Se precisar testar no mesmo Windows antes de ir para a VPS:** criar um usuário Windows padrão separado (`valemind-bot`, sem acesso à pasta `C:\Users\Brian`) e rodar o OpenBot/OpenCode por lá apenas com `VALEMIND_TOKEN`.

---

## 5. Testes e Próximos Passos (Apenas Após Aprovação)

### Rodar a suíte de segurança localmente (100% dados fictícios, sem banco de produção)
```bash
npm run test:security
```

### Checklist para publicação (somente após aprovação)
1. Revisar PR da branch `feat/vm-ops-permissions`.
2. Aplicar a migration oficial [`drizzle/0008_vm_ops_permissions.sql`](../drizzle/0008_vm_ops_permissions.sql) (`npm run db:migrate`) no Neon Postgres.
3. Fazer merge em `main` e publicar na Vercel.
4. Configurar `VALEMIND_URL` e `VALEMIND_TOKEN` no ambiente isolado do OpenBot (VPS/container) **antes** de emitir o token definitivo.
5. Em **Configurações → Tokens de API & CLI**, emitir o token **`VM-OPS (Agente restrito)`** com validade definida (30 ou 90 dias).
