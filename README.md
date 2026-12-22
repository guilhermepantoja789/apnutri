# Ap Nutri

Plataforma de agendamento, acompanhamento clínico nutricional e atendimento automático (site PWA + WhatsApp) para consultório de nutrição.

Acesso autenticado para pacientes e equipe clínica (`ADMIN` / `NUTRITIONIST`). O mesmo motor de fluxos atende o chat do PWA e a API oficial do WhatsApp (Meta Cloud). Inclui Pix com QR Code e baixa manual, agenda sincronizada com Google Calendar, diário alimentar com análise de fotos por IA (com campo de descrição da refeição/receita), integração agnóstica com balanças Bluetooth (BLE) e estimativa completa de composição corporal. Tudo empacotado em Docker e publicado via `cloudflared` — sem abrir portas no roteador, com segmentação de rede, criptografia em repouso (`AES-256-GCM`) e controles LGPD para dados sensíveis de saúde.

## Desenvolvimento local

```bash
cp .env.example .env
# Gere BETTER_AUTH_SECRET e DATA_ENCRYPTION_KEY: openssl rand -base64 48
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

- **App:** `http://localhost:3001` (ou `http://localhost:8081` via Caddy; bind configurável via `DEV_BIND_HOST`, padrão `0.0.0.0` para testes na LAN/VPN).
- **Banco e Redis:** publicados somente em loopback (`127.0.0.1:5432` e `127.0.0.1:6379`).
- Na primeira subida, o seed cria o administrador (`ADMIN_EMAIL` / `ADMIN_PASSWORD`). Em produção, `ADMIN_PASSWORD` forte (≥ 12 caracteres) é obrigatório.

Sem Docker (Node.js ≥ 20 + PostgreSQL 16 + Redis 7 locais):

```bash
npm install
npm run db:generate
npx prisma migrate dev --schema packages/db/prisma/schema.prisma
npm run db:seed
# Opcional: popular dados sintéticos para desenvolvimento
npm run db:seed:dev
npm run dev
npm run dev:worker
```

## Produção e Homologação (CI/CD e Ambientes Isolados)

Siga [docs/cicd-e-ambientes.md](docs/cicd-e-ambientes.md), [docs/setup.md](docs/setup.md) e [docs/arquitetura.md](docs/arquitetura.md): branches `staging` e `production` protegidas, GitHub Actions (CI + CD), imagens imutáveis no GHCR, domínio na Cloudflare via túnel nomeado (`cloudflared`), WhatsApp Cloud (HMAC fail-closed), Google OAuth, Web Push (VAPID) e backups cifrados com `age`.

```bash
# Homologação isolada (somente LAN / Tailscale / ZeroTier — sem cloudflared)
cp .env.staging.example .env.staging
docker compose -p apnutri-staging --env-file .env.staging -f docker-compose.staging.yml up -d --build

# Produção (zero portas no host — Cloudflare -> cloudflared -> Caddy -> App)
docker compose -p apnutri -f docker-compose.yml -f docker-compose.prod.yml --profile prod up -d
./scripts/backup-postgres.sh
```

## Estrutura

- `apps/web` — Next.js 15 (`15.5.31`): site, PWA offline-first, portal do paciente (diário alimentar com Foto IA e helper de descrição, evolução/bioimpedância, feed de pratos, comunidade, chat 1:1), painel admin/nutricionista (prontuário, balanças Web Bluetooth agnósticas, construtor de planos, geração de PDF com cache Redis), APIs e entrega autenticada com variantes WebP em `/api/files`.
- `apps/worker` — lembretes, follow-up, lista de espera, sincronização atômica com Google Calendar, Web Push e webhooks n8n com proteção anti-SSRF e lock distribuído.
- `packages/db` — Prisma (48+ models, `ConsentRecord`, `AuditLog`), busca otimizada de alimentos com índices GIN/trigram (`pg_trgm`), helpers de segurança (`AES-256-GCM`, anti-SSRF, tokens assinados), base TACO 4ª ed. + IBGE/POF, Open Food Facts, USDA, agenda, Pix EMV e seeds (`seed.ts`, `seed-dev.ts`, `seed-staging.ts`).
- `packages/nutrition` — fórmulas clínicas adultas (TMB/GET, dobras cutâneas, substituições, lista de compras, regionalização alimentar brasileira, parser CSV e motor de estimativa completa de bioimpedância com indicadores clínicos, pontuação e tipo corporal).
- `packages/ai` — IA nutricional grounded (`gemini-2.5-flash` via header `x-goog-api-key`, OpenAI, Ollama local), análise multimodal de fotos de pratos com suporte à descrição da refeição/receita, desidentificação LGPD (`stripPii`) e bloqueio determinístico de alergias.
- `packages/flows` — runtime seguro dos fluxos de atendimento.
- `packages/whatsapp` — adaptador multi-provedor (`meta` com HMAC fail-closed + Media Upload API, `evolution` e `waha` autenticados).
- `docs/` — [setup.md](docs/setup.md), [arquitetura.md](docs/arquitetura.md) (diagramas Mermaid + runbooks), [cicd-e-ambientes.md](docs/cicd-e-ambientes.md) e [auditoria-infraestrutura-seguranca.md](docs/auditoria-infraestrutura-seguranca.md).

## Testes e Verificação

```bash
npm test
npm run typecheck
npm run build
npm run db:import-foods
```
