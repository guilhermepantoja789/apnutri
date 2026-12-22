# Apnutri

Agendamento, acompanhamento clínico e atendimento automático (site + WhatsApp) para um consultório de nutrição.

Paciente precisa de conta. O mesmo motor de fluxos atende o chat do PWA e a API oficial do WhatsApp (Meta Cloud). Pix com QR e baixa manual. Agenda sincronizada com Google Calendar. Tudo em Docker, publicado com Cloudflared — sem abrir porta no roteador, com segmentação de rede, criptografia em repouso (AES-256-GCM) e controles LGPD para dados sensíveis de saúde.

## Desenvolvimento local

```bash
cp .env.example .env
# gere BETTER_AUTH_SECRET e DATA_ENCRYPTION_KEY: openssl rand -base64 48
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

App (somente loopback `127.0.0.1`): http://localhost:3001 (ou :8081 via Caddy).

Na primeira subida o seed cria o admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD`). Em produção `ADMIN_PASSWORD` forte (≥ 12 caracteres) é obrigatório.

Sem Docker:

```bash
npm install
npx prisma generate --schema packages/db/prisma/schema.prisma
npx prisma migrate dev --schema packages/db/prisma/schema.prisma
npm run db:seed
# postgres + redis locais
npm run dev
npm run dev:worker
```

## Produção e Homologação (CI/CD e Ambientes Isolados)

Siga [docs/cicd-e-ambientes.md](docs/cicd-e-ambientes.md), [docs/setup.md](docs/setup.md) e [docs/arquitetura.md](docs/arquitetura.md): branches `staging` e `production` protegidas, GitHub Actions (CI + CD), imagens imutáveis no GHCR, domínio na Cloudflare via túnel nomeado (`cloudflared`), WhatsApp Cloud (HMAC fail-closed), Google OAuth, VAPID e backups cifrados com `age`.

```bash
# Homologação isolada (somente LAN / Tailscale / ZeroTier — sem cloudflared)
docker compose -p apnutri-staging --env-file .env.staging -f docker-compose.staging.yml up -d --build

# Produção (zero portas no host — Cloudflare -> cloudflared -> Caddy -> App)
docker compose -p apnutri -f docker-compose.yml -f docker-compose.prod.yml --profile prod up -d
./scripts/backup-postgres.sh
```

## Estrutura

- `apps/web` — Next.js 15 (site, PWA offline-first, paciente, admin/nutricionista, construtor de planos, PDF, chat 1:1, feed, comunidade, APIs e entrega autenticada `/api/files`)
- `apps/worker` — lembretes, follow-up, espera, Calendar atômico, push, webhooks n8n com anti-SSRF e lock distribuído
- `packages/db` — Prisma (48+ models, `ConsentRecord`, `AuditLog`), helpers de segurança (`AES-256-GCM`, anti-SSRF, tokens assinados), base TACO 4ª ed. + IBGE/POF, Open Food Facts, USDA, agenda, Pix EMV
- `packages/nutrition` — fórmulas clínicas adultas (TMB/GET, dobras cutâneas, substituições, lista de compras, parser CSV bioimpedância)
- `packages/ai` — IA nutricional grounded (`gemini-2.5-flash` via header, OpenAI, Ollama local) com desidentificação LGPD e bloqueio determinístico de alergias
- `packages/flows` — runtime seguro dos fluxos
- `packages/whatsapp` — adaptador multi-provedor (`meta` com HMAC fail-closed + Media Upload API, `evolution` e `waha` autenticados)
- `docs/` — [setup.md](docs/setup.md), [arquitetura.md](docs/arquitetura.md) (diagramas Mermaid + runbooks) e [auditoria-infraestrutura-seguranca.md](docs/auditoria-infraestrutura-seguranca.md)

## Testes e Verificação

```bash
npm test
npm run typecheck
npm run db:import-foods
```
