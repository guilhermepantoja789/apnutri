# Apnutri

Agendamento, acompanhamento clínico e atendimento automático (site + WhatsApp) para um consultório de nutrição.

Paciente precisa de conta. O mesmo motor de fluxos atende o chat do PWA e a API oficial do WhatsApp (Meta Cloud). Pix com QR e baixa manual. Agenda sincronizada com Google Calendar. Tudo em Docker, publicado com Cloudflared — sem abrir porta no roteador.

## Desenvolvimento local

```bash
cp .env.example .env
# gere BETTER_AUTH_SECRET: openssl rand -base64 48
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

App: http://localhost:3001 (ou :8081 via Caddy)

Na primeira subida o seed cria o admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).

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

## Produção (servidor em casa)

Siga [docs/setup.md](docs/setup.md): domínio na Cloudflare, túnel nomeado, WhatsApp Cloud, Google OAuth, VAPID.

```bash
docker compose --profile prod up -d --build
./scripts/backup-postgres.sh
```

## Estrutura

- `apps/web` — Next.js 15 (site, PWA offline-first, paciente, admin, construtor de planos, PDF, chat 1:1, feed, comunidade, APIs)
- `apps/worker` — lembretes, follow-up, espera, Calendar, push, webhooks n8n
- `packages/db` — Prisma, base TACO 4ª ed. + IBGE/POF (medidas caseiras), Open Food Facts, USDA, agenda, Pix EMV
- `packages/nutrition` — fórmulas clínicas adultas (TMB/GET, dobras cutâneas, substituições, lista de compras, parser CSV bioimpedância)
- `packages/ai` — IA nutricional grounded (`gemini-2.5-flash` padrão, OpenAI, Ollama) com anonimização LGPD
- `packages/flows` — runtime dos fluxos
- `packages/whatsapp` — adaptador multi-provedor (`meta` com HMAC + `evolution` + `waha`)

## Testes

```bash
npm test
npm run db:import-foods
```
