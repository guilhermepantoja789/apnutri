# Go-live — Apnutri em casa + Cloudflare

O Compose de produção não publica nenhuma porta no host. Apenas o contêiner `cloudflared` (perfil `prod`) estabelece saída por túnel nomeado, enquanto `postgres` e `redis` ficam isolados em `data_net` (`internal: true`, sem acesso à internet).

Consulte também a [Arquitetura e Fluxo LGPD](arquitetura.md), o guia de [Branches, Ambientes e CI/CD](cicd-e-ambientes.md) e o [Relatório de Auditoria](auditoria-infraestrutura-seguranca.md).

## 1. Segredos obrigatórios e `.env`

```bash
cp .env.example .env
# Gere segredos independentes (NUNCA reutilize a mesma chave entre funções):
openssl rand -base64 48   # BETTER_AUTH_SECRET
openssl rand -base64 48   # DATA_ENCRYPTION_KEY (AES-256-GCM em repouso)
openssl rand -base64 24   # POSTGRES_PASSWORD
openssl rand -base64 24   # REDIS_PASSWORD
openssl rand -base64 24   # WHATSAPP_VERIFY_TOKEN
openssl rand -base64 32   # N8N_WEBHOOK_SECRET (se usar n8n)
openssl rand -base64 32   # N8N_ENCRYPTION_KEY (se usar --profile automation)
```

Atualize `DATABASE_URL` e `REDIS_URL` com as senhas geradas e defina `ADMIN_PASSWORD` forte (mínimo 12 caracteres).

## 2. Domínio e túnel Cloudflare

1. Domínio na Cloudflare (DNS proxied).
2. Zero Trust → Networks → Tunnels → Create a named tunnel.
3. Copie o **token** para `TUNNEL_TOKEN` no `.env` (passado apenas via variável de ambiente, nunca na linha de comando).
4. Public hostname do túnel:
   - Hostname: `app.seudominio.com` (igual a `APP_URL`)
   - Service: `http://caddy:80`
5. Confira `APP_URL` e `BETTER_AUTH_URL` iguais a `https://app.seudominio.com`.
6. (Opcional) Cloudflare Access na rota `/admin` — e-mail só da equipe clínica. **Atenção:** não proteja `/`, `/privacidade`, `/termos` nem `/api/webhooks/*`.

Suba:

```bash
docker compose --profile prod up -d --build
```

Health: `https://app.seudominio.com/api/health`

## 3. WhatsApp Cloud API (oficial — recomendado para produção clínica)

1. Meta for Developers → app Business + produto WhatsApp.
2. Número de teste ou número real no WABA.
3. Preencha no `.env`: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_VERIFY_TOKEN`, **`WHATSAPP_APP_SECRET` (obrigatório — fail-closed)**.
4. Webhook callback: `https://app.seudominio.com/api/webhooks/whatsapp`
   - Verify token = `WHATSAPP_VERIFY_TOKEN`
   - Campos: `messages`
5. Templates UTILITY (`pt_BR`) sem dados sensíveis de saúde:
   - `lembrete_consulta_24h` — variáveis: primeiro nome, data/hora
   - `lembrete_consulta_2h`
   - `vaga_lista_espera`
   - `codigo_acesso` — código OTP (restrito a pacientes; equipe clínica e contas com 2FA entram apenas por e-mail + senha + TOTP)
6. Planos alimentares em PDF são enviados via **Meta Media Upload API** (sem expor URL pública permanente).
7. Provedores não oficiais (`evolution` / `waha`) exigem `EVOLUTION_WEBHOOK_SECRET` ou `WAHA_WEBHOOK_SECRET` e são recomendados apenas para laboratório/staging devido aos Termos de Serviço da Meta.
8. Em **Configurações do app → Básico** no painel Meta for Developers, preencha:
   - **URL da Política de Privacidade:** `https://app.seudominio.com/privacidade`
   - **Instruções de exclusão de dados:** `https://app.seudominio.com/privacidade#exclusao-de-dados`
   - **URL dos Termos de Serviço:** `https://app.seudominio.com/termos`

## 4. IA Nutricional Grounded e Privacidade (LGPD Art. 11 e Art. 33)

- Provedores suportados: `gemini` (chave enviada via header `x-goog-api-key`), `openai` e `ollama` (local).
- Fotos de refeições têm metadados EXIF/GPS removidos (`sharp`) antes do armazenamento e do envio à IA.
- **Laudos de bioimpedância (PDF/foto):** por padrão (`AI_ALLOW_EXTERNAL_BIA_FILES=false`), o envio a provedores em nuvem é bloqueado porque cabeçalhos de laudos contêm nome/CPF/data de nascimento. Utilize **Ollama local** (`AI_PROVIDER=ollama`) ou habilite apenas após redação prévia e DPA assinado.

## 5. Login com Google, Google Calendar & Withings

1. **Login com Google (Pacientes):** reutiliza `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (ou `GOOGLE_AUTH_CLIENT_ID` / `GOOGLE_AUTH_CLIENT_SECRET` dedicados, se preferir). Adicione a URI de redirecionamento autorizada `https://app.seudominio.com/api/auth/callback/google` no cliente OAuth Web do Google Cloud. Tokens OAuth são cifrados em repouso (`encryptOAuthTokens: true`), apenas e-mails verificados pelo Google são aceitos e contas da equipe clínica (`ADMIN` / `NUTRITIONIST`) ou com 2FA ativo continuam exigindo e-mail, senha e código TOTP.
2. **Google Calendar:** crie cliente OAuth Web no Google Cloud com redirect URI `https://app.seudominio.com/api/integrations/google/callback` e escopo `https://www.googleapis.com/auth/calendar`. Tokens são armazenados cifrados em AES-256-GCM e eventos sincronizados usam descrição mínima (sem notas clínicas).
3. **Withings (opcional):** configure `WITHINGS_CLIENT_ID`, `WITHINGS_CLIENT_SECRET` e **`WITHINGS_WEBHOOK_SECRET`** (obrigatório para autenticar o webhook `POST /api/integrations/withings`).

## 6. Automação com n8n (perfil `automation`)

```bash
docker compose --profile prod --profile automation up -d
```

- Defina `N8N_ENCRYPTION_KEY` e `N8N_WEBHOOK_SECRET` dedicados no `.env`.
- O contêiner `n8n` roda isolado em `automation_net`, sem acesso direto ao PostgreSQL ou ao Redis.

## 7. Web Push (PWA)

```bash
npx web-push generate-vapid-keys
```

Cole em `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`. Chaves de assinatura de pacientes são cifradas em repouso e os endpoints são validados contra allowlist de push servers oficiais.

## 8. Backup Cifrado (3-2-1)

```bash
# Gere a chave age FORA do servidor e guarde a chave privada em cofre offline:
age-keygen -o backup.key
# Coloque a chave pública (age1...) em BACKUP_AGE_RECIPIENT no .env
# Opcional: configure BACKUP_RCLONE_REMOTE=r2:apnutri-backups para cópia off-site imutável

chmod +x scripts/backup-postgres.sh
./scripts/backup-postgres.sh
```

O script faz dump do PostgreSQL (`--format=custom`), arquiva `/data/uploads`, valida integridade, cifra com `age`, gera `.sha256` e sincroniza off-site.

## 9. Papéis e Segurança

- **Papéis:** `ADMIN` (gestão completa), `NUTRITIONIST` (atendimento clínico/prontuário) e `PATIENT` (portal `/conta`).
- **2FA obrigatório para equipe clínica:** em produção (`REQUIRE_STAFF_2FA=true`), contas `ADMIN` e `NUTRITIONIST` são redirecionadas a **Admin → Segurança (`/admin/configuracoes`)** até habilitarem 2FA TOTP.
- **Uploads privados:** apenas `/uploads/brand/*` é servido pelo Caddy; todos os anexos clínicos passam por `/api/files/*` com verificação de sessão, propriedade/RBAC e `AuditLog`.
- **Headers:** CSP, HSTS, X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, COOP/CORP.
- **Marketing & LGPD:** tags GTM/GA4/Meta/Ads passam por validação estrita de formato e **nunca** são carregadas nas áreas autenticadas `/conta/*` e `/admin/*`.

## 10. Checklist rápido

- [ ] `.env` preenchido com segredos fortes e únicos (`BETTER_AUTH_SECRET`, `DATA_ENCRYPTION_KEY`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `WHATSAPP_APP_SECRET`)
- [ ] `docker compose --profile prod up -d --build`
- [ ] `/api/health` 200 e `/privacidade` + `/termos` acessíveis sem login
- [ ] Login admin + 2FA TOTP ativado
- [ ] Aparência/horários/tipos/Pix e dados do controlador LGPD em **Marketing & LGPD**
- [ ] Webhook WhatsApp verificado (HMAC ativo)
- [ ] Google Calendar conectado (se aplicável)
- [ ] VAPID configurado e teste de push concluído
- [ ] Backup cifrado (`BACKUP_AGE_RECIPIENT`) + cópia off-site (`BACKUP_RCLONE_REMOTE`) agendados em cron diário
