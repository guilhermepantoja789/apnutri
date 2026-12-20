# Relatório de Auditoria de Infraestrutura, Segurança e Conformidade LGPD — Apnutri

**Data da Auditoria:** 20/12/2026  
**Worktree / Branch:** `infrastructure_security_audit` (baseada em `main` @ `014b044`)  
**Escopo Auditado:** Infraestrutura Docker/Caddy/Cloudflared/n8n, backups, `apps/web` (Next.js 15 / Better Auth / PWA / 29 rotas `/api`), `apps/worker` (BullMQ / Redis), 5 pacotes internos (`@apnutri/db`, `@apnutri/ai`, `@apnutri/whatsapp`, `@apnutri/flows`, `@apnutri/nutrition`), esquema Prisma e documentação interna.

> [!CAUTION]
> **Veredito Executivo — NÃO APTO PARA PRODUÇÃO COM DADOS REAIS DE PACIENTES SEM CORREÇÕES P0.**  
> Embora o projeto apresente uma base arquitetural moderna e boas decisões iniciais (túnel Cloudflare sem portas públicas no host, Next.js standalone rodando como usuário `node`, `bcryptjs` custo 12, RBAC consistente nas páginas `/admin` e `/conta`, consultas SQL parametrizadas com `Prisma.sql` e grounding nutricional determinístico), foram identificadas **10 vulnerabilidades críticas (P0)** — incluindo **exposição pública sem autenticação de todos os arquivos clínicos em `/uploads/*`**, **sequestro/injeção de conta no callback OAuth Withings**, **bypass de 2FA e replay no OTP de WhatsApp**, **IDOR sem autenticação no cancelamento de consultas via bot**, **verificação fail-open de webhooks WhatsApp**, **SSRF no worker com reuso de `BETTER_AUTH_SECRET`** e **vazamento de dados sensíveis de saúde (LGPD Art. 11/33) em PDFs/fotos enviados sem redação a LLMs externos**.

---

## Sumário Executivo e Conferência do Inventário

### Reconciliação da Estrutura Real vs. Contexto Declarado

| Item | Declarado | Encontrado | Observação |
|---|---:|---:|---|
| Páginas públicas (`apps/web`) | 7 | **7** | `/`, `/entrar`, `/cadastro`, `/offline`, `/privacidade`, `/politica-de-privacidade`, `/termos` |
| Páginas `/conta` | 14 | **14** | Portal LGPD real está em `/conta/dados` (não `/conta/privacidade`) |
| Páginas `/admin` | 26 | **26** | Todos os layouts/páginas validam `requireAdmin()` ou `requireStaff()` |
| Rotas `/api` | 28 | **29** | **+1 divergência** (+1 rota não-API `/icon/[size]/route.tsx`, total 30 route handlers) |
| Componentes (`src/components`) | 21 | **21** | 18 na raiz + 3 em `src/components/admin/` |
| Models / Enums Prisma | 48 / 16 | **48 / 16** | Confirmado em [schema.prisma](../packages/db/prisma/schema.prisma) |
| Migrations Prisma | 4 | **5** | **+1 divergência** (`20261220020000_nutritionist_role` adicionada recentemente) |
| Memória contínua prod (sem n8n) | ~2,8 GB | **2.860 MB (~2,79 GB)** | `postgres` 512m + `redis` 300m + `app` 1024m + `worker` 512m + `caddy` 256m + `cloudflared` 256m |
| Diagramas Mermaid no repo | Presentes | **0 encontrados** | **Lacuna documental** — nenhum diagrama Mermaid existe em `README.md` ou `docs/` |

### Distribuição de Riscos Identificados

| Prioridade | Quantidade | Foco Principal |
|---|---:|---|
| **P0 — Crítico** | **10** | Exposição pública de PHI (`/uploads/*`), Account Takeover/2FA Bypass, IDOR sem auth, SSRF, webhooks sem auth/fail-open, vazamento LGPD Art. 11/33 para LLMs, ausência de criptografia em repouso de credenciais/tokens |
| **P1 — Alto** | **13** | Backups sem criptografia/off-site, portas `0.0.0.0` em dev, Redis sem senha e risco OOM, Gemini key na query string, XSS em `MarketingTags`, ausência de rate-limit em 27/29 APIs, conflito LGPD vs. guarda CFN 20 anos, falhas de confiabilidade no worker |
| **P2 — Médio** | **12** | Ausência de CSP/HSTS, 2FA opcional para staff, `n8n` na mesma rede `internal`, falta de `NODE_OPTIONS`/limites de CPU/`pids_limit`, bugs em agendamento/CSV/Pix, cache offline PWA persistindo após logout, índices de banco faltantes |
| **P3 — Baixo** | **5** | `package.json` com lower bounds antigos, `html5-qrcode` sem manutenção, `sharp` vs. container standalone, ausência de testes em `@apnutri/flows`, documentação sem diagramas Mermaid e runbooks |

---

## 1. Diagnóstico de Infraestrutura

### 1.1 Topologia Docker Compose, Desempenho e Escalabilidade

A topologia em [docker-compose.yml](../docker-compose.yml) organiza 8 serviços em 2 redes bridge (`internal` e `edge`) e 2 perfis opcionais (`prod` para `cloudflared`, `automation` para `n8n`).

#### Orçamento de Memória e Riscos de OOM

| Serviço | `mem_limit` | Carga Real / Risco | Diagnóstico |
|---|---:|---|---|
| `postgres` (`postgres:16-alpine`) | `512m` | Contínuo | Sem tuning (`shared_buffers`, `work_mem`, `max_connections`). Com defaults de Postgres 16 + Prisma pool, picos de consultas concorrentes podem pressionar o limite. |
| `redis` (`redis:7-alpine`) | `300m` | Contínuo | **Risco Alto de OOM:** `--appendonly yes` com `--maxmemory 256mb` e `noeviction` deixa apenas **44 MB** de folga. Durante `BGREWRITEAOF` (copy-on-write do fork Linux), o consumo facilmente excede 300 MB e provoca `OOMKilled`. Além disso, filas `calendar` e `waitlist` no worker não configuram `removeOnComplete`/`removeOnFail`, fazendo a RAM crescer monotonicamente até travar escritas (`noeviction`). |
| `app` (Next.js standalone) | `1024m` | Contínuo | **Sem `NODE_OPTIONS=--max-old-space-size=768`:** o V8 calcula o heap padrão com base na RAM do host, podendo sofrer OOM antes do GC. `@react-pdf/renderer` e uploads em RAM (`Buffer.from(await file.arrayBuffer())` em [uploads.ts](../apps/web/src/lib/uploads.ts#L25)) amplificam picos de memória. |
| `worker` (esbuild CJS) | `512m` | Contínuo | **Sem `NODE_OPTIONS=--max-old-space-size=384`**. Concorrência BullMQ fixa em `1` por fila; seguro para RAM, mas limita throughput em picos de lembretes/webhooks. |
| `caddy` (`caddy:2-alpine`) | `256m` | Contínuo | Adequado, porém **há sobreposição de volumes** ([docker-compose.yml](../docker-compose.yml#L148-L149)): `uploads_data:/data/uploads:ro` é montado dentro de `caddy_data:/data`. |
| `cloudflared` (perfil `prod`) | `256m` | Contínuo | Adequado; sem healthcheck. |
| `migrate` (one-shot) | `512m` | Boot | Eleva pico de boot para **~3,3 GB** até concluir `prisma migrate deploy` + `seed.ts`. Roda como **`root`** ([Dockerfile](../docker/Dockerfile#L96-L101)). |
| `n8n` (perfil `automation`) | `1024m` | Opcional | Eleva total contínuo para **~3,8 GB**. |

#### Ausência de Hardening de Contêineres e Isolamento de Rede

1. **Sem isolamento real da rede `internal`:** Em [docker-compose.yml](../docker-compose.yml#L204-L208), `internal` é uma bridge padrão (não usa `internal: true`). Consequentemente, `postgres` e `redis` possuem saída irrestrita para a internet via NAT.
2. **Sem segmentação entre camada de dados e `n8n`:** `n8n` compartilha a rede `internal` com `postgres` e `redis`, podendo acessar diretamente o Redis sem senha (`redis:6379`) e o Postgres (`postgres:5432`).
3. **Sem limites de CPU, PIDs ou capacidades Linux:** Nenhum serviço define `cpus`, `pids_limit`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]` ou `read_only: true` (com `tmpfs` para `/tmp`).
4. **Imagens sem digest pinning (SHA-256):** Todas as imagens usam tags mutáveis (`node:22-bookworm-slim`, `postgres:16-alpine`, `redis:7-alpine`, `caddy:2-alpine`, `n8n:stable`), expondo builds e recriações a supply-chain drift.
5. **Escalabilidade horizontal bloqueada:** O `worker` executa `setInterval(tick, ...)` em memória ([apps/worker/src/index.ts](../apps/worker/src/index.ts#L335-L355)) sem lock distribuído (Redlock/Postgres advisory lock) nem guarda de reentrância; subir 2 réplicas duplicará lembretes de WhatsApp, push e e-mails. No `app`, uploads residem em volume local `uploads_data`, impedindo múltiplas instâncias sem object storage (S3/R2/MinIO).

### 1.2 Portas Expostas (Produção vs. Desenvolvimento Local)

- **Produção ([docker-compose.yml](../docker-compose.yml)):** **CONFORME.** Nenhuma diretiva `ports:` publicada no host; apenas `expose: ["80"]` interno no `caddy`. Todo tráfego externo entra via túnel de saída `cloudflared`.
- **Desenvolvimento Local ([docker-compose.dev.yml](../docker-compose.dev.yml#L2-L43)):** **NÃO CONFORME (Risco P1).** Publica **4 portas em `0.0.0.0`** (todas as interfaces de rede do host):
  - `5432:5432` (PostgreSQL com senha padrão `apnutri`)
  - `6379:6379` (**Redis sem nenhuma autenticação!**)
  - `${APP_PORT:-3001}:3000` (Next.js dev)
  - `${CADDY_PORT:-8081}:80` (Caddy)
  - Em redes Wi-Fi corporativas ou públicas, qualquer host na LAN acessa diretamente o Redis sem senha (execução remota via manipulação de filas BullMQ) e o PostgreSQL com credencial padrão. Deve ser restrito a `127.0.0.1:...`.

### 1.3 Integração Cloudflare (`cloudflared`) e `n8n`

- **Cloudflare Tunnel ([docker-compose.yml](../docker-compose.yml#L166-L180)):**
  - **Exposição do token na linha de comando:** `command: tunnel --no-autoupdate run --token ${TUNNEL_TOKEN}` expõe o segredo em `ps aux` e `/proc/<pid>/cmdline`, sendo redundante porque `cloudflared` já lê `TUNNEL_TOKEN` da variável de ambiente (que também está declarada na linha 172).
  - **Ausência de healthcheck** no `cloudflared` (pode usar `--metrics 127.0.0.1:2000` e checar `/ready`).
  - **Host Header / `X-Forwarded-Host` no Caddy ([docker/Caddyfile](../docker/Caddyfile#L8-L23)):** O bloco `:80` aceita qualquer `Host` e repassa `X-Forwarded-Host {host}` sem restrição de domínio nem `request_body { max_size }`. Além disso, `trusted_proxies static private_ranges` confia em qualquer IP RFC1918.
- **Integração `n8n` ([docker-compose.yml](../docker-compose.yml#L182-L195) e [apps/worker/src/index.ts](../apps/worker/src/index.ts#L253-L305)):**
  - Usa tag mutável `n8n:stable`, sem `healthcheck`, sem `N8N_ENCRYPTION_KEY` (credenciais no SQLite interno ficam dependentes de chave gerada aleatoriamente no volume) e sem isolamento de rede.
  - **Reuso crítico de segredo master ([apps/worker/src/index.ts](../apps/worker/src/index.ts#L270)):** Caso `N8N_WEBHOOK_SECRET` não esteja definido, o worker assina webhooks enviados ao `n8n` usando `BETTER_AUTH_SECRET` — e, na falta deste, a string literal **`"apnutri"`**.
  - **SSRF em webhooks de saída ([apps/worker/src/index.ts](../apps/worker/src/index.ts#L279-L302)):** `WebhookEndpoint.url` (configurável em `/admin/integracoes`) e `N8N_WEBHOOK_URL` não validam esquema HTTPS, não bloqueiam IPs privados/loopback/metadata (`169.254.169.254`), seguem redirecionamentos HTTP 3xx por padrão e devolvem o status HTTP/erro em `lastStatus`/`lastError` (oráculo SSRF).

---

## 2. Segurança, Autenticação, APIs e Conformidade LGPD

### 2.1 Análise dos Healthchecks

| Serviço | Healthcheck | Status / Deficiência |
|---|---|---|
| `postgres` | `pg_isready -U ... -d ...` (5s) | Adequado. |
| `redis` | `redis-cli ping` (5s) | Adequado hoje, mas precisará de `-a` / `REDISCLI_AUTH` ao habilitar senha/ACL. |
| `app` | `fetch('http://127.0.0.1:3000/api/health')` (15s) | **Ponto forte:** [api/health/route.ts](../apps/web/src/app/api/health/route.ts) testa banco e Redis e retorna apenas `{ ok: true }` ou `503 { ok: false }`, sem vazamento de versão/topologia. |
| `worker` | Lê timestamp em `/tmp/apnutri-worker-heartbeat` (< 180s) | **Deficiência:** valida apenas se o loop `tick()` escreveu no arquivo; não verifica se a conexão Redis/BullMQ ou o Postgres está saudável, e usa caminho previsível em `/tmp`. |
| `caddy` | `wget -qO- http://127.0.0.1:80/api/health` (30s) | Funcional, porém acopla a saúde do proxy à saúde do `app` (se `app` falhar momentaneamente, `caddy` também fica `unhealthy`). Melhor expor `/caddy-health` estático `respond 200` no Caddyfile. |
| `cloudflared` / `n8n` | **Inexistente** | Sem detecção automática de túnel desconectado ou `n8n` travado. |

### 2.2 Auditoria do Script de Backup ([scripts/backup-postgres.sh](../scripts/backup-postgres.sh))

1. **Backups em texto claro (sem criptografia) — P1 / LGPD Art. 46:** A linha 26 gera `.sql.gz` puro contendo todos os prontuários, anamneses, tokens OAuth, segredos TOTP e dados pessoais em disco local (`$ROOT/backups`).
2. **Permissões permissivas (`umask` padrão 022):** Os arquivos criados tendem a ficar `0644` (legíveis por outros usuários locais do servidor). Falta `umask 077` e `chmod 700 "$OUT_DIR"`.
3. **Ponto único de falha (sem cópia off-site / regra 3-2-1):** Os backups residem apenas no mesmo disco/host do banco. Falha de disco ou ransomware elimina simultaneamente produção e backups.
4. **Falha na detecção de dump vazio (L26–32):** `gzip` de entrada vazia gera um cabeçalho válido de ~20 bytes, portanto `[ ! -s "$OUT_FILE" ]` retorna falso positivo de sucesso; também não executa `gzip -t`, checksum `sha256sum` nem restauração de verificação.
5. **Escopo incompleto (esquecimento de `/data/uploads`):** O script faz backup somente do PostgreSQL; todos os PDFs de planos, laudos de bioimpedância, fotos de refeições e comprovantes Pix no volume `uploads_data` não têm backup.
6. **Execução insegura de `.env` (L12):** `source "$ROOT/.env"` executa o arquivo como shell script arbitrário.
7. **Ausência de política de descarte sincronizada com LGPD:** Retenção local fixa em 30 dias sem registro de restauração segura (reaplicação de exclusões/anonimizações caso um backup seja restaurado).

### 2.3 Vulnerabilidades Críticas em Autenticação, Autorização, Uploads e APIs

#### 1. Exposição Pública Sem Autenticação de Dados Clínicos em `/uploads/*` (P0)
- **Evidência:** [docker/Caddyfile](../docker/Caddyfile#L14-L17), [middleware.ts](../apps/web/src/middleware.ts#L13), [uploads.ts](../apps/web/src/lib/uploads.ts#L9-L43).
- **Causa:** Todos os arquivos sensíveis — PDFs de plano alimentar (`/uploads/plans/`), laudos de bioimpedância (`/uploads/bia-reports/`), fotos de refeições (`/uploads/meals/`), comprovantes Pix (`/uploads/proofs/`) e mídias/áudios do chat clínico (`/uploads/chat-media/`, `/uploads/chat-audio/`) — são servidos diretamente pelo `file_server` do Caddy **sem autenticação**, **sem `X-Content-Type-Options: nosniff`** (pois o Caddy desvia do Next.js) e **sem `Content-Disposition: attachment`**.
- **Riscos adicionais em `uploads.ts`:**
  - Não valida *magic bytes* (confia em extensão ou `file.type` controlados pelo cliente), abrindo vetor de **Stored XSS** (ex.: PDF com JS ativo ou HTML/polyglot servido na mesma origem sem `nosniff` nem CSP).
  - Carrega o arquivo inteiro em RAM (`await file.arrayBuffer()`) antes de checar o limite de 12 MB (`saveBufferUpload` e `bioimpedance/parse-csv` nem sequer têm limite de tamanho), gerando risco de OOM/DoS.
  - Não remove metadados **EXIF/GPS** de imagens enviadas por pacientes.

#### 2. Sequestro/Injeção de Integração no Callback OAuth Withings (P0)
- **Evidência:** [api/integrations/withings/route.ts](../apps/web/src/app/api/integrations/withings/route.ts#L20-L58).
- **Causa:** O handler `GET` processa `?code=&state=` **antes** de verificar a sessão (`getSession()` na linha 60) e utiliza o parâmetro `state` diretamente como `userId` em `prisma.patientProfile.upsert({ where: { userId: state } })`. Qualquer atacante não autenticado pode vincular sua conta Withings ao prontuário de qualquer paciente (bastando conhecer/adivinhar o `userId`) e injetar medições clínicas falsas. Além disso, o webhook `POST` ([L76–141](../apps/web/src/app/api/integrations/withings/route.ts#L76-L141)) não tem nenhuma autenticação ou assinatura HMAC.

#### 3. WhatsApp OTP: Bypass de 2FA, Replay de Código, Login de Conta Excluída e Cookie Não Assinado (P0)
- **Evidência:** [api/auth/whatsapp/verify/route.ts](../apps/web/src/app/api/auth/whatsapp/verify/route.ts#L9-L65).
- **Causa:**
  - Cria sessão direta via `ctx.internalAdapter.createSession(user.id, false)` para qualquer usuário encontrado pelo `phone`, **incluindo `ADMIN` e `NUTRITIONIST`**, ignorando completamente `twoFactorEnabled`.
  - Nunca invalida/consome o `OtpCode` após sucesso (apenas incrementa `attempts`), permitindo **até 5 replays** do mesmo código em 10 minutos, além de race condition em requisições paralelas e **ausência total de rate limit** em `/verify`.
  - Não verifica `user.deletedAt`, permitindo login de contas excluídas.
  - Grava `session.token` cru no cookie via `res.cookies.set()` em vez do formato assinado do Better Auth, e diverge na flag `secure` (`NODE_ENV === "production"` vs. `APP_URL.startsWith("https://")` em [auth.ts](../apps/web/src/lib/auth.ts#L46)).

#### 4. IDOR Sem Autenticação no Cancelamento de Consultas via Bot (P0)
- **Evidência:** [apps/web/src/lib/engine.ts](../apps/web/src/lib/engine.ts#L216-L226).
- **Causa:** A condição `if (!appt || (user && appt.patientId !== user.id))` (linha 219) avalia como falsa quando `user === null` (número de WhatsApp não cadastrado), permitindo que um desconhecido cancele a consulta de qualquer paciente se informar o `appointmentId`.

#### 5. Ausência de Criptografia em Repouso para Segredos, Tokens e Dados Clínicos (P0)
- **Evidência:** [schema.prisma](../packages/db/prisma/schema.prisma) — `Account` (L191–193), `TwoFactor.secret`/`backupCodes` (L219–220), `PatientProfile.withings*` (L247–248), `WebhookEndpoint.secret` (L794), `GoogleCalendarConnection` (L879–880), `PushSubscription.p256dh/auth` (L894–895) e `SiteSettings` JSONB (L864–873).
- **Agravante:** `TwoFactor` possui **`@@index([secret])`** ([schema.prisma](../packages/db/prisma/schema.prisma#L227)), duplicando segredos TOTP em texto claro nas páginas B-tree do PostgreSQL sem necessidade funcional.

#### 6. Outros Achados Relevantes na Camada Web/API (P1–P2)
- **Stored XSS via `MarketingTags` (P1):** [marketing-tags.tsx](../apps/web/src/components/marketing-tags.tsx#L34-L59) interpola `metaPixelId` diretamente em `s.innerHTML` sem validação em [admin/actions.ts](../apps/web/src/app/admin/actions.ts#L346-L356), e `saveJsonSettings()` permite gravar JSON arbitrário em `siteSettings`.
- **SSRF adicionais na camada Web (P1):** [api/push/subscribe/route.ts](../apps/web/src/app/api/push/subscribe/route.ts#L8-L16) aceita qualquer `endpoint` de paciente para envio server-side via `web-push`; [brand-icon.tsx](../apps/web/src/lib/brand-icon.tsx#L61-L76) faz `fetch()` server-side de `branding.logoUrl` sem filtro de IPs internos.
- **Rate limiting ausente em 27 de 29 rotas `/api` (P1):** [rate-limit.ts](../apps/web/src/lib/rate-limit.ts) (que também tem `INCR`+`EXPIRE` não atômicos) só protege `whatsapp/start` (apenas por telefone, sem limite por IP) e `webhooks/whatsapp`. Rotas caras/sensíveis (`auth/whatsapp/verify`, `diary/analyze-photo`, `bioimpedance/parse-report`, `meal-plans/[id]/pdf`, `foods/search`, `messages`, `chat`) estão sem limite; Better Auth não usa `secondaryStorage` Redis.
- **Janela de 5 minutos para usuários excluídos (P1):** 7 rotas `/api` usam `getSession()` (que confia no `cookieCache` de 300s) em vez de `getAuthenticatedApiUser()`, ignorando `user.deletedAt`. Outras 3 rotas (`/api/account/complete`, `/api/chat`, `/api/push/subscribe`) usam `requireUser()`, retornando `307 Redirect` em vez de `401 JSON`.
- **Headers de Segurança incompletos (P2):** [next.config.ts](../apps/web/next.config.ts#L23-L36) envia `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Permissions-Policy`, porém **faltam `Content-Security-Policy` (CSP), `Strict-Transport-Security` (HSTS) e `Cross-Origin-Opener-Policy`**.
- **2FA não obrigatório para `ADMIN`/`NUTRITIONIST` (P2):** [session.ts](../apps/web/src/lib/session.ts#L39-L62) não exige `twoFactorEnabled === true` para acesso ao painel administrativo/clínico.
- **Open Redirect em Server Action (P2):** `export async function go(path: string) { redirect(path); }` em [admin/actions.ts](../apps/web/src/app/admin/actions.ts#L1012-L1014) não verifica autenticação nem restringe caminhos relativos.
- **`trustedOrigins` com `localhost` em produção (P2):** [auth.ts](../apps/web/src/lib/auth.ts#L12-L18) mantém `localhost:3000/3001/8080/8081` mesmo quando `NODE_ENV === "production"`.
- **Estado estático no OAuth do Google Calendar (P2):** `state` usa `session.user.id` estático em vez de nonce CSRF aleatório.
- **Senha admin padrão hardcoded no seed (P1):** [seed.ts](../packages/db/src/seed.ts#L393) usa `"ApnutriAdmin!123"` como fallback.
- **Cache offline PWA após logout (P2):** [logout-button.tsx](../apps/web/src/components/logout-button.tsx#L11-L19) não limpa o cache `apnutri-patient-offline` do Service Worker ([sw.ts](../apps/web/src/app/sw.ts#L19-L32)), mantendo dados clínicos em dispositivos compartilhados.

### 2.4 Matriz de Conformidade LGPD (Lei nº 13.709/2018)

Como o Apnutri trata **dados pessoais sensíveis referentes à saúde** (**Art. 5º, II e Art. 11**), o padrão de diligência técnica e jurídica é elevado e envolve também a guarda legal de prontuários (**Lei nº 13.787/2018 — mínimo de 20 anos**).

| Requisito LGPD | Evidência Atual | Status | Lacuna / Ação Requerida |
|---|---|---|---|
| **Transparência (Art. 6º VI, Art. 9º)** | `/privacidade` e `/termos` públicos bem estruturados | **Parcial** | `/privacidade` afirma que PII é removido antes da IA, mas laudos BIA em PDF/imagem são enviados sem redação ([bia-report-parser.ts](../packages/ai/src/bia-report-parser.ts#L33-L47)). |
| **Consentimento granular e revogável (Art. 7º I, Art. 8º, Art. 11 I)** | Checkbox no cadastro por e-mail; banner Consent Mode v2 em `localStorage`; único campo `User.lgpdConsentAt` | **Não Conforme** | 1) WhatsApp OTP ([verify/route.ts](../apps/web/src/app/api/auth/whatsapp/verify/route.ts#L37)) e criação pelo admin gravam `lgpdConsentAt: new Date()` automaticamente sem consentimento do titular.<br>2) Sem tabela de versionamento/finalidade/revogação de consentimentos.<br>3) Banner de cookies não possui mecanismo para reabrir/revogar nem prova server-side. |
| **Minimização e segregação de rastreadores (Art. 6º III, Art. 11)** | `<MarketingTags />` no `layout.tsx` raiz | **Não Conforme** | Pixels de marketing (GTM/GA4/Meta/Ads) carregam também dentro das áreas clínicas autenticadas (`/conta/*` e `/admin/*`), podendo vazar URLs/eventos de pacientes. |
| **Direito de Acesso e Portabilidade — DSAR (Art. 18 II, V)** | `exportMyData()` em [conta/actions.ts](../apps/web/src/app/conta/actions.ts#L216-L234) | **Não Conforme** | **Vaza tokens OAuth** (`withingsAccessToken`, `withingsRefreshToken`) no JSON exportado e **omite** mensagens 1:1, sessões de fluxo/bot, comprovantes Pix, fila de espera, metas, comentários e assinaturas push. |
| **Direito à Eliminação / Anonimização vs. Guarda Legal (Art. 16, Art. 18 VI)** | `deleteMyAccount()` em [conta/actions.ts](../apps/web/src/app/conta/actions.ts#L236-L251) + `onDelete: Cascade` no Prisma | **Não Conforme** | 1) Soft-delete deixa intactos `dateOfBirth`, `PatientProfile` (alergias, notas, tokens Withings, alias), `FlowSession.phone`, `PushSubscription`, `TwoFactor`, `Account` e arquivos em `/uploads/*`.<br>2) Worker continua enviando lembretes para usuários com `deletedAt != null`.<br>3) Hard-delete com `onDelete: Cascade` apagaria prontuários sujeitos à guarda obrigatória de 20 anos (Art. 16 I — cumprimento de obrigação legal/regulatória). |
| **Transferência Internacional (Art. 33)** | Envio de dados clínicos para Gemini/OpenAI, Meta WhatsApp, Google Calendar, Withings | **Não Conforme** | Exige minimização real (redação prévia/OCR local), DPAs documentados, opt-in informado para uso de IA externa ou opção por Ollama local para dados identificáveis. |
| **Segurança e Sigilo (Art. 46)** | `/uploads/*` público, banco e backups sem criptografia, Redis sem senha, `AuditLog` sem índices/IP/UA | **Não Conforme** | Exige correção imediata dos itens P0/P1 de controle de acesso, criptografia e auditoria. |

---

## 3. Auditoria de IA e Dados (`packages/ai`)

O pacote `@apnutri/ai` ([packages/ai/src/client.ts](../packages/ai/src/client.ts)) tem um **ponto arquitetural forte**: no gerador de planos ([meal-plan-generator.ts](../packages/ai/src/meal-plan-generator.ts#L50-L102)), a IA escolhe apenas IDs de alimentos de um catálogo restrito e todos os macronutrientes são recalculados deterministicamente sobre a tabela TACO/IBGE, eliminando alucinações numéricas.

Contudo, há lacunas críticas de privacidade, segurança clínica e confiabilidade:

1. **Anonimização LGPD (`stripPii`) incompleta e enganosa (P0):**
   - [client.ts](../packages/ai/src/client.ts#L45-L54) documenta remoção de *"explicit name tags"*, mas aplica apenas 3 regexes (e-mail, CPF e telefone). Não remove nomes próprios, RG, CNS, datas de nascimento, endereços/CEPs, CRN nem diagnósticos clínicos inseridos em texto livre (`clinicalNotes`, `allergies`, `restrictions`, `caption`).
   - A regex de telefone (`\d{4,5}-?\d{4}\b`) atua sobre o JSON serializado e pode corromper sequências numéricas de 8–9 dígitos; `systemPrompt` nunca passa por `stripPii`.
2. **Exposição direta de PII e PHI em arquivos multimodais (P0):**
   - [bia-report-parser.ts](../packages/ai/src/bia-report-parser.ts#L33-L47) envia o **PDF ou foto original do laudo de bioimpedância** (geralmente contendo nome completo, CPF, data de nascimento, clínica e médico no cabeçalho) diretamente ao Gemini/OpenAI. O prompt apenas pede ao modelo que não devolva PII na resposta — o que **não evita a exposição na entrada**. Além disso, para OpenAI ([client.ts](../packages/ai/src/client.ts#L120)), enviar `application/pdf` dentro de `image_url` falha em produção.
   - [plate-analyzer.ts](../packages/ai/src/plate-analyzer.ts#L22-L51) envia fotos cruas sem remover metadados EXIF/GPS, sem allowlist estrita de MIME e sem limite de bytes.
3. **Chave da API Gemini na Query String (P1):**
   - [client.ts](../packages/ai/src/client.ts#L85) envia `?key=${encodeURIComponent(config.apiKey)}` na URL em vez do header `x-goog-api-key`, arriscando vazamento da credencial em logs de proxy, APM ou traces de erro.
4. **Prompt Injection com Risco Clínico (P1):**
   - Campos de texto livre (`allergies`, `restrictions`, `clinicalNotes`, `caption` do WhatsApp) são interpolados sem isolamento estrutural nem limite de tamanho. Em `groundAndScaleDraft`, não há verificação determinística pós-LLM garantindo que nenhum alimento retornado viole alergias cadastradas do paciente; `BiaReportSchema` também carece de limites fisiológicos superiores na maioria das métricas.
5. **Ausência de Timeouts, Limite de Tokens e Validação de `baseUrl` (P1–P2):**
   - Chamadas `fetch` não usam `AbortController` ([L95, L124](../packages/ai/src/client.ts#L95-L124)), não definem `maxOutputTokens`/`max_tokens` (risco de explosão de custo/latência), não aplicam `.max()` nos schemas Zod de resposta e aceitam `AI_BASE_URL` arbitrário (SSRF/HTTP em texto claro para Ollama/OpenAI-compatible).

---

## 4. Auditoria de WhatsApp e Comunicações (`packages/whatsapp`)

O adaptador multi-provedor ([packages/whatsapp/src/index.ts](../packages/whatsapp/src/index.ts)) unifica Meta Cloud API v21.0, Evolution API e WAHA, usando `timingSafeEqual` na validação HMAC da Meta (boa prática), mas apresenta falhas críticas:

1. **Verificação de Webhook Fail-Open (Meta) e Inexistente (Evolution / WAHA) (P0):**
   - [packages/whatsapp/src/index.ts](../packages/whatsapp/src/index.ts#L38): `if (!appSecret) return true;` permite forjar mensagens de qualquer paciente se `WHATSAPP_APP_SECRET` não estiver configurado (comportamento inclusive fixado em teste unitário).
   - [api/webhooks/whatsapp/route.ts](../apps/web/src/app/api/webhooks/whatsapp/route.ts#L53) ignora autenticação de webhook para `evolution` e `waha`, permitindo falsificação trivial de mensagens recebidas.
   - `verifyWebhook` ([L28–31](../packages/whatsapp/src/index.ts#L28-L31)) usa comparação `===` (não timing-safe) e `route.ts:28` cai no fallback hardcoded `"apnutri-verify"`.
2. **Parsing e Roteamento Inseguros (P1–P2):**
   - `parseIncoming(body)` aceita payloads dos 3 formatos independentemente do provedor ativo, não filtra JIDs de grupo (`@g.us`) ou broadcast (`@broadcast`), falha com `TypeError` em `null`/`undefined` e extrai `imageUrl` não confiável.
   - `downloadWhatsappMedia()` em [api/webhooks/whatsapp/route.ts](../apps/web/src/app/api/webhooks/whatsapp/route.ts#L182-L198) interpola `mediaId` não validado na URL da Graph API, envia o `Bearer` token da Meta para a `json.url` retornada sem allowlist de host (`*.fbsbx.com`/`*.facebook.com`) e baixa mídia sem limite de tamanho.
3. **Transporte em Texto Claro, SSRF e Falta de Resiliência (P1–P2):**
   - `evolutionPost` e `wahaPost` usam `http://` por padrão e aceitam `baseUrl` sem validação; `sendImageByLink`/`sendDocumentByLink` aceitam links arbitrários; **PDFs de planos alimentares enviados por WhatsApp são gravados em `/uploads/plans/` (URL pública permanente!)**.
   - Nenhuma chamada `fetch` tem `AbortController` timeout nem tratamento de HTTP 429/backoff.
4. **Riscos Operacionais e de Conformidade (Evolution / WAHA vs. Meta Cloud) e Voz/Áudio:**
   - **Provedores não oficiais (Evolution/WAHA):** Operam por automação de sessão WhatsApp Web, violando os Termos de Serviço da Meta (risco de banimento do número da clínica), sem DPA/BAA empresarial nem garantias de sigilo em trânsito se hospedados fora de rede criptografada. **Recomendação:** restringir produção clínica à **Meta Cloud API oficial**; se Evolution/WAHA forem mantidos para ambientes de laboratório/staging, isolá-los em rede privada com mTLS/HTTPS e header secreto obrigatório (HMAC ou `X-Webhook-Secret`).
   - **Comunicações de Voz/Áudio e Texto Clínico:**
     - Áudios gravados no chat 1:1 (`/uploads/chat-audio/*.webm|ogg|mp3|m4a`) hoje ficam **publicamente acessíveis via Caddy** — devem ser migrados imediatamente para endpoint autenticado + armazenamento cifrado em repouso com retenção definida.
     - Mensagens/templates WhatsApp não devem conter diagnósticos, peso, exames ou laudos (usar exclusivamente templates `UTILITY` minimalistas com data/hora e link autenticado para o PWA).
     - Para envio de PDFs/imagens via Meta Cloud API, substituir links públicos `/uploads/...` pela **Meta Media Upload API** (`POST /{phone-number-id}/media`, que gera `media_id` efêmero e privado) ou URL pré-assinada de uso único com TTL ≤ 5 minutos.

---

## 5. Melhorias, Otimizações e Modularização

### 5.1 Otimização de Memória, Banco e Processamento

1. **Alocação de Memória Dinâmica e Segura em Contêineres:**
   - Definir `NODE_OPTIONS=--max-old-space-size=768` no `app` (`mem_limit: 1g`) e `--max-old-space-size=384` no `worker` (`mem_limit: 512m`).
   - Elevar `redis` de `300m` para `384m`–`512m` (ou reduzir `--maxmemory` para `192mb`), garantindo margem para copy-on-write durante `BGREWRITEAOF`.
   - Configurar `postgres` com parâmetros explícitos para `512m`: `shared_buffers=128MB`, `effective_cache_size=256MB`, `work_mem=4MB`, `max_connections=50`.
   - Adicionar `deploy.resources.reservations` e `limits` (incluindo `cpus`) + `pids_limit: 200` por contêiner.
2. **Correção de Vazamentos e Concorrência no BullMQ / Worker:**
   - Transformar `apps/web/src/lib/queue.ts` em **singleton por fila** (atualmente instancia `new Queue()` + conexão Redis a cada chamada!).
   - Definir `defaultJobOptions: { attempts: 5, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: { age: 86400, count: 1000 }, removeOnFail: { age: 604800, count: 5000 } }` em todas as filas (`calendar`, `waitlist`, `push`, `webhooks`).
   - Aumentar `concurrency` por worker (ex.: `push: 5`, `webhooks: 5`, `calendar: 2`, `waitlist: 2`) e **relançar erros transitórios** em `dispatchWebhooks` para ativar os retries do BullMQ.
   - Proteger `tick()` contra sobreposição e multi-réplica com **lock distribuído no Redis** (`SET apnutri:worker:tick-lock <id> NX PX 55000`) e transformar `pullGoogle()` em transação atômica (`prisma.$transaction`).
3. **Índices de Banco Faltantes ([schema.prisma](../packages/db/prisma/schema.prisma)):**
   - Criar índices compostos em: `FollowUp(status, dueAt)`, `WaitlistEntry(status, offerExpiresAt)` e `(typeId, status, createdAt)`, `BlockedSlot(start, end)` e `(source)`, `AuditLog(createdAt)` e `(actorId, createdAt)`, `PushSubscription(userId)`, `ClinicalNote(patientId, createdAt)`, `AnamnesisResponse(patientId, createdAt)`, `PaymentProof(appointmentId)`, `User(deletedAt)`, `Session(expiresAt)`, `OtpCode(expiresAt)`, além de **remover `@@index([secret])` de `TwoFactor`** e declarar os índices `pg_trgm` existentes na migration.
4. **Bugs Funcionais com Impacto de Estabilidade/Segurança:**
   - [scheduling.ts](../packages/db/src/scheduling.ts#L31-L40): corrigir desvio de 24h em `zonedDate()` perto da meia-noite UTC e loop infinito quando `durationMin + bufferMin <= 0`; adicionar constraint de exclusão (`EXCLUDE USING gist`) no Postgres contra double-booking.
   - [bia-csv.ts](../packages/nutrition/src/bia-csv.ts#L40-L46): corrigir `parseNumber()` para separadores de milhar BR (`1.720,5`), limitar tamanho/linhas do CSV e neutralizar CSV formula injection (`=`, `+`, `-`, `@`).
   - [pix.ts](../packages/db/src/pix.ts#L13-L59): validar comprimento TLV da chave Pix (≤ 77 chars), usar indicador estático `01=11` quando aplicável e gerar `txid` com `crypto.randomBytes`.

### 5.2 Estratégia de Criptografia (Em Trânsito, Em Repouso e Repositórios)

- **Em Trânsito:**
  - Externo: TLS 1.3 via Cloudflare Edge + HSTS (`max-age=31536000; includeSubDomains`).
  - Interno: habilitar `ssl=on` no PostgreSQL (certificados internos/CA privada) e TLS/ACL (`--requirepass` + `users.acl`) no Redis; exigir `https://` obrigatório para webhooks, Evolution/WAHA e `AI_BASE_URL` (com exceção explícita apenas para `ollama` em rede privada isolada).
  - APIs externas: migrar Gemini para header `x-goog-api-key` e USDA para header `X-Api-Key`.
- **Em Repouso (Banco, Uploads e Backups):**
  - **Envelope Encryption (AES-256-GCM)** na camada de aplicação (via chave mestra dedicada `DATA_ENCRYPTION_KEY` de 256 bits, rotacionável via `keyVersion`, nunca compartilhada com `BETTER_AUTH_SECRET`) para: `Account.*Token`, `GoogleCalendarConnection.*Token`, `PatientProfile.withings*`, `TwoFactor.secret/backupCodes`, `WebhookEndpoint.secret`, `PushSubscription.p256dh/auth` e campos clínicos sensíveis (`ClinicalNote`, `AnamnesisResponse`, `PatientProfile.notes/allergies`).
  - **Uploads:** migrar `/data/uploads` para bucket privado S3-compatible (Cloudflare R2 / MinIO com SSE-S3/KMS) ou volume cifrado (LUKS/dm-crypt) servido exclusivamente por rota autenticada com verificação de propriedade.
  - **Backups:** cifrar o stream do `pg_dump` + tarball de uploads com **`age`** (chave pública no servidor, chave privada **fora** do servidor!) antes de gravar no disco, validar integridade (`sha256sum` + teste de descriptografia mensal) e replicar off-site via `rclone`/`restic` para bucket com **Object Lock (imutabilidade contra ransomware)**.
- **Repositórios e Supply Chain:**
  - Adicionar `gitleaks` / `trufflehog` em pre-commit e CI; remover senha hardcoded do [seed.ts](../packages/db/src/seed.ts#L393) (exigir `ADMIN_PASSWORD` forte no boot); travar imagens Docker por `@sha256:...` e executar `npm audit --omit=dev` + Renovate/Dependabot no CI.

### 5.3 Monitoramento Avançado com Foco em LGPD

- **Observabilidade com Privacidade por Design:**
  - Substituir `console.error` cru (que hoje pode imprimir tokens OAuth, como em [apps/worker/src/index.ts](../apps/worker/src/index.ts#L340)) por logger estruturado (`pino`) com `redact` estrito (`*.password`, `*.token`, `*.secret`, `*.authorization`, `*.cpf`, `*.phone`, `*.email`, `*.cookie`).
  - **Stack leve compatível com servidor doméstico (~300 MB extra):** Prometheus + Grafana + Loki (ou VictoriaMetrics + Uptime Kuma) em rede dedicada de observabilidade, coletando métricas de contêineres (cAdvisor), Postgres (`postgres_exporter`), Redis (`redis_exporter`) e filas BullMQ (comprimento de fila, jobs falhos, latência de `tick()`).
- **Trilha de Auditoria LGPD (Art. 37 e Art. 46):**
  - Enriquecer o model `AuditLog` com `actorRole`, `ipHash` (ou IP mascarado), `userAgent`, `resourceType`, `resourceId`, `reason` e `metadata` sem PHI; torná-lo **append-only** (revogar `UPDATE`/`DELETE` na role de banco da aplicação).
  - Registrar obrigatoriamente: visualização de prontuário, download de arquivos clínicos, exportação DSAR (`exportMyData`), solicitação de exclusão, alterações de permissões/papéis, falhas repetidas de login/OTP/2FA e alterações em webhooks/integrações.
  - Alertas proativos (Telegram/e-mail/Grafana Alerting): picos de `401/403`, múltiplas exportações DSAR, falhas de backup > 24h, Redis > 80% de `maxmemory`, `cloudflared` desconectado.

### 5.4 Avaliação da Modularização dos 5 Pacotes Internos

| Pacote | Acoplamento / Fronteira Atual | Avaliação de Risco e Melhoria Recomendada |
|---|---|---|
| `@apnutri/nutrition` | Puro (zero I/O), bem testado (`nutrition.test.ts`) | **Excelente fronteira.** Manter isolado de banco/rede; adicionar validação de limites fisiológicos e sanitização de CSV. |
| `@apnutri/flows` | Puro, sem I/O, **zero testes unitários** | **Risco médio:** acesso a propriedades de protótipo em `interpolate`/`applyInput` (`__proto__`, `constructor`) e falta de validação de grafo/ciclos. Criar suíte de testes + `Object.hasOwn` + limite de tamanho de sessão. |
| `@apnutri/db` | Mistura Prisma client, regras de agenda, Pix EMV, importadores CSV e **chamadas HTTP externas** (`food-search.ts` → Open Food Facts / USDA) | **Risco arquitetural:** um pacote de banco não deveria fazer requisições HTTP externas sem timeout nem receber credenciais de APIs externas. Extrair `food-search` externo para um pacote `@apnutri/food-sources` (ou camada de serviços) e criar um módulo compartilhado `@apnutri/security` (crypto AES-256-GCM, validador anti-SSRF, sanitizador PII). |
| `@apnutri/ai` | Depende de `@apnutri/nutrition` e `zod`; mistura cliente HTTP LLM, redação PII e regras de domínio | Separar redação/desidentificação em pipeline verificável (incluindo pré-processamento OCR/corte de cabeçalho de BIA e strip de EXIF) + pós-validador determinístico de alergias. |
| `@apnutri/whatsapp` | Multi-provedor em arquivo único de 428 linhas | Dividir em adaptadores isolados (`meta.ts`, `evolution.ts`, `waha.ts`) com interface comum exigindo `verifyWebhookRequest()` obrigatório (fail-closed) e `AbortController` timeout centralizado. |

---

## 6. Documentação e Arquitetura

### 6.1 Avaliação da Documentação Interna

- **Arquivos existentes:** apenas [README.md](../README.md) (55 linhas) e [docs/setup.md](../docs/setup.md) (125 linhas).
- **Pontos positivos:** `docs/setup.md` é claro, objetivo e cobre bem o go-live básico (Cloudflare Tunnel, Meta Cloud API, Google OAuth, VAPID, Pix, checklist).
- **Lacunas e desatualizações encontradas:**
  1. **Zero diagramas Mermaid no repositório**, contrariando o requisito arquitetural.
  2. `docs/setup.md` **não documenta** o perfil `automation` (`n8n`), o adaptador `evolution`/`waha`, a configuração de IA (`AI_PROVIDER`, `AI_BASE_URL`/Ollama), a integração Withings, nem o papel `NUTRITIONIST` introduzido no commit `c25bd65`.
  3. **Divergência crítica de segurança na documentação:** `docs/setup.md:110` afirma *"Rate limit Redis em OTP e webhook"*, mas `/api/auth/whatsapp/verify` não possui rate limit; `docs/setup.md:107` lista 2FA como recomendação sem reforço técnico; não há runbook de **restauração de backup**, **resposta a incidentes LGPD (ANPD — 3 dias úteis)** nem **rotação de segredos**.
  4. Divergências menores de inventário (29 rotas `/api` vs. 28; 5 migrations vs. 4).

### 6.2 Diagramas Mermaid Propostos (Arquitetura Alvo e Fluxo de Dados LGPD)

#### Diagrama 1 — Topologia de Infraestrutura e Segmentação de Rede Recomendada

```mermaid
flowchart LR
    Internet["Internet (Pacientes / Staff / Webhooks)"] --> CF["Cloudflare Edge (WAF + TLS 1.3 + Access /admin)"]
    CF -->|"Tunnel (Outbound Only)"| CFD["cloudflared (edge_net)"]
    CFD -->|"HTTP interno + Host estrito"| Caddy["Caddy 2 (edge_net + app_net)"]

    subgraph AppNet["Rede app_net (Egress Controlado)"]
        App["apps/web (Next.js 15 Standalone, USER node)"]
        Worker["apps/worker (BullMQ + Scheduler, USER node)"]
    end

    subgraph DataNet["Rede data_net (internal: true — Sem Internet)"]
        PG[("PostgreSQL 16 (TLS + AES-GCM App)")]
        Redis[("Redis 7 (ACL + Senha + TLS)")]
        Storage[("Storage Privado / S3-R2 (Sem /uploads público)")]
    end

    subgraph AutoNet["Rede automation_net (Isolada)"]
        N8N["n8n (Webhook HMAC dedicado, sem acesso direto a DB/Redis)"]
    end

    Caddy --> App
    App --> PG
    App --> Redis
    App --> Storage
    Worker --> PG
    Worker --> Redis
    Worker -->|"HTTPS + Anti-SSRF + HMAC próprio"| N8N
    App -->|"HTTPS + x-goog-api-key / APIs"| ExtAPIs["Gemini / OpenAI / Meta / Google / Withings"]
    Worker -->|"HTTPS"| ExtAPIs
```

#### Diagrama 2 — Fluxo de Dados Sensíveis (LGPD Art. 11) e Pontos de Controle Obrigatórios

```mermaid
flowchart TD
    Patient["Paciente (PWA / WhatsApp)"] -->|"Upload Foto / Laudo BIA / Chat"| WebAPI["API Autenticada + Rate Limit Redis"]
    WebAPI --> Validate["Validação Magic Bytes + Limite Stream + Strip EXIF"]
    Validate -->|"Armazenamento Privado (Cifrado)"| Vault[("Storage Privado + Postgres Cifrado")]

    Vault -->|"Solicitação de Análise IA"| Sanitizer["Pipeline Desidentificação LGPD (OCR local + Redação PII/Cabeçalho BIA)"]
    Sanitizer -->|"Somente Dados Clínicos Anonimizados"| LLM{"Provedor IA"}
    LLM -->|"Dados Identificáveis / Preferencial"| Ollama["Ollama Local (Sem Transferência Internacional)"]
    LLM -->|"Anonimizado + DPA (Art. 33)"| CloudLLM["Gemini / OpenAI (HTTPS + Header Key + Timeout)"]
    CloudLLM --> Guard["Grounding TACO/IBGE + Bloqueio Determinístico de Alergias"]
    Ollama --> Guard
    Guard --> Vault

    Vault -->|"Acesso por Paciente / Nutri"| AuthDownload["GET /api/files/:id (Sessão + RBAC + AuditLog + no-store)"]
    Vault -->|"Backup Diário"| Backup["pg_dump + Uploads -> Criptografia age -> Off-site Imutável (3-2-1)"]
```

---

## 7. Lista Consolidada de Riscos com Prioridades

| ID | Seve. | Área | Risco / Vulnerabilidade | Evidência no Código |
|---|---|---|---|---|
| **R-01** | **P0** | Infra / LGPD | Todos os uploads clínicos (PDFs de planos, laudos BIA, fotos, áudios, comprovantes Pix) servidos **publicamente sem autenticação** e sem `nosniff` | [docker/Caddyfile](../docker/Caddyfile#L14-L17), [middleware.ts](../apps/web/src/middleware.ts#L13), [uploads.ts](../apps/web/src/lib/uploads.ts#L42) |
| **R-02** | **P0** | Segurança / Auth | **Withings OAuth Account Takeover / State Injection:** callback sem auth confia em `state` como `userId` | [api/integrations/withings/route.ts](../apps/web/src/app/api/integrations/withings/route.ts#L20-L58) |
| **R-03** | **P0** | Segurança / Auth | **WhatsApp OTP:** bypass de 2FA para `ADMIN`/`NUTRITIONIST`, replay de código (até 5x), login de conta excluída, sem rate limit e cookie não assinado | [api/auth/whatsapp/verify/route.ts](../apps/web/src/app/api/auth/whatsapp/verify/route.ts#L9-L65) |
| **R-04** | **P0** | Segurança / API | **IDOR sem autenticação** permite cancelar consulta de qualquer paciente via bot quando `user === null` | [apps/web/src/lib/engine.ts](../apps/web/src/lib/engine.ts#L216-L226) |
| **R-05** | **P0** | WhatsApp | Verificação HMAC Meta **fail-open** (`if (!appSecret) return true`) e **zero autenticação** de webhook para Evolution/WAHA | [packages/whatsapp/src/index.ts](../packages/whatsapp/src/index.ts#L38), [api/webhooks/whatsapp/route.ts](../apps/web/src/app/api/webhooks/whatsapp/route.ts#L53) |
| **R-06** | **P0** | Worker / Infra | **SSRF** em webhooks de saída (`WebhookEndpoint.url`, `N8N_WEBHOOK_URL`) com redirecionamentos e status oracle | [apps/worker/src/index.ts](../apps/worker/src/index.ts#L253-L305) |
| **R-07** | **P0** | Worker / Auth | **Reuso de `BETTER_AUTH_SECRET`** e fallback hardcoded `"apnutri"` para assinar webhooks do `n8n` | [apps/worker/src/index.ts](../apps/worker/src/index.ts#L270) |
| **R-08** | **P0** | IA / LGPD | **Vazamento Art. 11/33 LGPD:** PDFs/imagens BIA sem redação e fotos com EXIF enviados a Gemini/OpenAI; `stripPii()` não remove nomes/RG/CNS/DOB/diagnósticos | [packages/ai/src/client.ts](../packages/ai/src/client.ts#L45-L54), [bia-report-parser.ts](../packages/ai/src/bia-report-parser.ts#L33-L47), [plate-analyzer.ts](../packages/ai/src/plate-analyzer.ts#L22-L51) |
| **R-09** | **P0** | Banco / Cripto | **Ausência de criptografia em repouso** para tokens OAuth (Google/Withings), segredos TOTP 2FA (ainda **indexados** em B-tree!), segredos de webhook e PHI | [schema.prisma](../packages/db/prisma/schema.prisma#L191-L248) |
| **R-10** | **P0** | LGPD | **DSAR vaza tokens Withings** e omite dados; `deleteMyAccount` deixa dados clínicos/OAuth/uploads intactos; consentimento auto-fabricado | [conta/actions.ts](../apps/web/src/app/conta/actions.ts#L216-L251), [verify/route.ts](../apps/web/src/app/api/auth/whatsapp/verify/route.ts#L37) |
| **R-11** | **P1** | Infra / Backup | Backups Postgres sem criptografia, permissões 644, sem off-site 3-2-1, sem `/data/uploads`, check `-s` falho em gzip e `source .env` | [scripts/backup-postgres.sh](../scripts/backup-postgres.sh#L1-L35) |
| **R-12** | **P1** | Infra / Rede | Redis sem senha/ACL + risco OOM em AOF rewrite (`maxmemory 256mb` em `300m`) + `docker-compose.dev.yml` expondo `0.0.0.0:5432/6379` na LAN | [docker-compose.yml](../docker-compose.yml#L27-L50), [docker-compose.dev.yml](../docker-compose.dev.yml#L2-L43) |
| **R-13** | **P1** | Segurança / Web | **Stored XSS** via `metaPixelId` em `innerHTML` e pixels de marketing carregados em áreas clínicas autenticadas (`/conta/*`, `/admin/*`) | [marketing-tags.tsx](../apps/web/src/components/marketing-tags.tsx#L34-L59), [layout.tsx](../apps/web/src/app/layout.tsx#L96) |
| **R-14** | **P1** | Segurança / API | **SSRF adicional** em Web Push (`endpoint`), logo de branding (`logoUrl`) e download de mídia WhatsApp sem allowlist/cap | [api/push/subscribe/route.ts](../apps/web/src/app/api/push/subscribe/route.ts#L8-L16), [brand-icon.tsx](../apps/web/src/lib/brand-icon.tsx#L61-L76), [webhooks/whatsapp/route.ts](../apps/web/src/app/api/webhooks/whatsapp/route.ts#L182-L198) |
| **R-15** | **P1** | Segurança / API | Rate limiting ausente em **27 de 29 rotas `/api`**; webhook `POST /api/integrations/withings` sem autenticação | [rate-limit.ts](../apps/web/src/lib/rate-limit.ts#L1-L9), [withings/route.ts](../apps/web/src/app/api/integrations/withings/route.ts#L76-L141) |
| **R-16** | **P1** | IA | Chave Gemini enviada na query string `?key=...`, ausência de timeouts/`maxOutputTokens` e prompt injection sem validação determinística de alergias | [packages/ai/src/client.ts](../packages/ai/src/client.ts#L85-L139), [meal-plan-generator.ts](../packages/ai/src/meal-plan-generator.ts#L50-L145) |
| **R-17** | **P1** | LGPD / Banco | Conflito `onDelete: Cascade` vs. guarda obrigatória de 20 anos de prontuários; worker continua enviando mensagens a usuários com `deletedAt != null` | [schema.prisma](../packages/db/prisma/schema.prisma#L128-L131), [apps/worker/src/index.ts](../apps/worker/src/index.ts#L66-L140) |
| **R-18** | **P1** | Auth / Seed | Senha padrão hardcoded `"ApnutriAdmin!123"` no seed; 7 rotas `/api` usam `getSession()` (bypass de 5 min após soft-delete) | [packages/db/src/seed.ts](../packages/db/src/seed.ts#L393), [lib/auth.ts](../apps/web/src/lib/auth.ts#L29) |
| **R-19** | **P1** | Worker / Redis | Vazamento de conexões `Queue` no web, filas sem `removeOnComplete`/`removeOnFail`, `tick()` sem lock distribuído, `pullGoogle()` não atômico, erros silenciados | [apps/web/src/lib/queue.ts](../apps/web/src/lib/queue.ts#L25-L43), [apps/worker/src/index.ts](../apps/worker/src/index.ts#L209-L355) |
| **R-20** | **P2** | Infra / Rede | `n8n` na mesma rede `internal` com acesso a DB/Redis; `cloudflared` com token na CLI e sem healthcheck; `internal` sem `internal: true`; imagens sem digest; falta de `NODE_OPTIONS`, `cpus`, `pids_limit` e `cap_drop` | [docker-compose.yml](../docker-compose.yml#L7-L208) |
| **R-21** | **P2** | Web / Headers | Ausência de **CSP**, **HSTS** e **COOP**; 2FA não obrigatório para staff; Open Redirect em `admin/actions.ts:go()`; `localhost` em `trustedOrigins`; Google OAuth `state` estático | [next.config.ts](../apps/web/next.config.ts#L23-L36), [session.ts](../apps/web/src/lib/session.ts#L39-L62), [admin/actions.ts](../apps/web/src/app/admin/actions.ts#L1012-L1014) |
| **R-22** | **P2** | Uploads / PWA | Validação sem *magic bytes* (risco Stored XSS), leitura total em RAM antes de validar 12 MB, cache offline PWA não limpo no logout | [uploads.ts](../apps/web/src/lib/uploads.ts#L9-L43), [logout-button.tsx](../apps/web/src/components/logout-button.tsx#L11-L19) |
| **R-23** | **P2** | Pacotes / Banco | Bugs em `scheduling.ts` (`zonedDate` / loop infinito), `bia-csv.ts` (milhar BR / DoS), `pix.ts` (TLV > 77 / `txid`), `flows` (`__proto__`), 10+ índices ausentes no Prisma | [scheduling.ts](../packages/db/src/scheduling.ts#L31-L81), [bia-csv.ts](../packages/nutrition/src/bia-csv.ts#L40-L154), [flows/src/index.ts](../packages/flows/src/index.ts#L41-L96) |
| **R-24** | **P3** | Docs / Supply Chain | Ausência total de diagramas Mermaid, `docs/setup.md` desatualizado (sem n8n/IA/Withings/NUTRITIONIST/runbooks), lower bounds antigos no `package.json` e `html5-qrcode` sem manutenção | [README.md](../README.md), [docs/setup.md](../docs/setup.md), [apps/web/package.json](../apps/web/package.json) |

---

## 8. Plano de Implementação Priorizado (Roadmap de Execução)

### Onda 0 — Bloqueadores de Produção (Execução Imediata: 24–72h)
1. **Fechar exposição de `/uploads/*` (R-01):** Remover `handle_path /uploads/*` do `Caddyfile` (manter público apenas `/brand/*` para logo/ícones) e criar rota autenticada `GET /api/files/[...path]` com verificação de propriedade/RBAC, `X-Content-Type-Options: nosniff`, `Content-Disposition` e `Cache-Control: private, no-store`. Para WhatsApp, usar Meta Media Upload API ou URLs assinadas de curta duração (≤ 5 min).
2. **Corrigir Auth/OAuth/IDOR críticos (R-02, R-03, R-04):**
   - Withings callback: exigir usuário autenticado + nonce CSRF `state` em cookie `HttpOnly` / Redis; adicionar verificação de segredo no webhook `POST`.
   - WhatsApp OTP `/verify`: bloquear `ADMIN`/`NUTRITIONIST` (e contas com 2FA), checar `deletedAt === null`, consumir/deletar OTP atomicamente, aplicar rate limit por IP+telefone e emitir cookie assinado pelo Better Auth.
   - `engine.ts:219`: alterar para `if (!user || !appt || appt.patientId !== user.id)`.
3. **Fechar webhooks e segredos (R-05, R-06, R-07):**
   - Tornar `verifyMetaSignature` **fail-closed** (`if (!appSecret) return false`); exigir header secreto/HMAC em Evolution e WAHA; remover fallback `"apnutri-verify"`.
   - Remover fallback `BETTER_AUTH_SECRET` e `"apnutri"` de `apps/worker/src/index.ts:270` (exigir `N8N_WEBHOOK_SECRET` dedicado).
   - Criar helper anti-SSRF (bloqueio de esquemas não-HTTPS, DNS lookup + bloqueio de RFC1918/loopback/link-local/metadata + `redirect: "error"`) e aplicá-lo a webhooks do worker, Web Push, branding logo e `AI_BASE_URL`.
4. **Conter vazamento LGPD em IA e DSAR (R-08, R-10):**
   - Bloquear envio de PDFs/imagens BIA para provedores cloud (Gemini/OpenAI) até que haja redação de cabeçalho/OCR local ou roteamento para **Ollama local**; remover EXIF de fotos de pratos com `sharp` antes do envio e do armazenamento.
   - Remover `withingsAccessToken`/`withingsRefreshToken` do `exportMyData()` imediatamente.

### Onda 1 — Hardening de Infraestrutura, Dados e Conformidade (Semanas 1–2)
5. **Criptografia em repouso e banco (R-09, R-17, R-18):**
   - Implementar módulo `@apnutri/security` com AES-256-GCM (`DATA_ENCRYPTION_KEY`) e migrar tokens OAuth, `TwoFactor`, `WebhookEndpoint.secret` e `PushSubscription`; remover `@@index([secret])` de `TwoFactor`.
   - Exigir `ADMIN_PASSWORD` explícito no `seed.ts` (sem senha hardcoded).
   - Separar anonimização de dados cadastrais da retenção legal de 20 anos de prontuários (`onDelete: Restrict` em tabelas clínicas); filtrar `deletedAt: null` em todas as queries do worker e substituir `getSession()` por `getAuthenticatedApiUser()` nas 7 rotas `/api`.
6. **Hardening Docker, Redis e Backups (R-11, R-12, R-20):**
   - Habilitar senha/ACL no Redis (`--requirepass`), elevar `mem_limit` do Redis para `384m`–`512m` (ou reduzir `maxmemory`), definir `NODE_OPTIONS` no `app` e `worker`, e restringir todas as portas de `docker-compose.dev.yml` a `127.0.0.1:`.
   - Segmentar redes Compose em `edge_net`, `app_net`, `data_net` (`internal: true`) e `automation_net` (isolando `n8n` de Postgres/Redis); remover `--token` da CLI do `cloudflared` e adicionar healthchecks em `cloudflared` e `n8n`.
   - Reescrever `scripts/backup-postgres.sh`: `umask 077`, parsing seguro de `.env`, backup conjunto de Postgres + `uploads_data`, criptografia `age`, verificação de integridade (`sha256sum`) e envio off-site (rclone/S3/R2 com Object Lock).
7. **Segurança Web e IA (R-13, R-15, R-16):**
   - Validar IDs em `saveMarketingAndLgpdSettings`, eliminar `innerHTML` em `MarketingTags` e restringir renderização de pixels apenas a páginas públicas (`/`).
   - Aplicar rate limit Redis atômico (Lua script `INCR`+`EXPIRE`) em todas as rotas sensíveis/custosas e configurar `secondaryStorage` Redis no Better Auth.
   - Migrar chave Gemini para header `x-goog-api-key`, adicionar `AbortController` timeouts e `maxOutputTokens` em `packages/ai`, e implementar bloqueio determinístico de alergias em `groundAndScaleDraft`.

### Onda 2 — Confiabilidade, Performance e Governança LGPD (Semanas 3–4)
8. **Estabilidade do Worker e Banco (R-19, R-23):**
   - Transformar `apps/web/src/lib/queue.ts` em singleton; configurar `attempts`/`backoff`/`removeOnComplete`/`removeOnFail` e concorrência no worker; adicionar lock distribuído no `tick()` e transação em `pullGoogle()`.
   - Criar migration com os índices faltantes no Prisma + constraint de exclusão anti-double-booking; corrigir bugs em `scheduling.ts`, `bia-csv.ts`, `pix.ts` e `flows/src/index.ts` (com testes unitários).
9. **Headers, 2FA obrigatório, Uploads e PWA (R-21, R-22):**
   - Adicionar **CSP** (com nonces), **HSTS** e **COOP**; exigir `twoFactorEnabled === true` para `ADMIN` e `NUTRITIONIST`; validar *magic bytes* em `uploads.ts`; limpar cache offline no `LogoutButton`; corrigir `go()` e `trustedOrigins`.
   - Criar tabela `ConsentRecord` (finalidade, versão, IP/UA, timestamp de aceite e revogação), completar `exportMyData()` e reabrir preferências de cookies no rodapé.

### Onda 3 — Observabilidade, Modularização e Documentação Contínua (Mês 2+)
10. **Monitoramento LGPD e Trilha Imutável:** Implementar logger estruturado `pino` com redação de PII/PHI, tornar `AuditLog` append-only com índices e subir stack de métricas/alertas (Prometheus + Grafana + Loki ou Uptime Kuma) + teste mensal automatizado de restore de backup.
11. **Refatoração Modular e Documentação Viva (R-24):** Extrair clientes HTTP externos de `@apnutri/db`, fatiar adaptadores de `@apnutri/whatsapp`, versionar `docs/arquitetura.md` com os diagramas Mermaid deste relatório, criar runbook de resposta a incidentes LGPD/ANPD e atualizar `docs/setup.md` + CI (`gitleaks`, `npm audit`, digest pinning).
