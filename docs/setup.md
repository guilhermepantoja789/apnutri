# Go-live — Apnutri em casa + Cloudflare

O Compose não publica porta na internet. Só o container `cloudflared` (perfil `prod`) sai, usando um túnel nomeado.

## 1. Domínio e túnel

1. Domínio na Cloudflare (DNS proxied).
2. Zero Trust → Networks → Tunnels → Create a named tunnel.
3. Copie o **token** para `TUNNEL_TOKEN` no `.env`.
4. Public hostname do túnel:
   - Hostname: `app.seudominio.com` (ou o que estiver em `APP_URL`)
   - Service: `http://caddy:80`
5. Confira `APP_URL` e `BETTER_AUTH_URL` iguais a `https://app.seudominio.com`.
6. (Opcional) Cloudflare Access na rota `/admin` — e-mail só da nutri. **Atenção:** não proteja `/`, `/privacidade` nem `/termos`, pois precisam ficar públicos para pacientes, Google OAuth e Meta/WhatsApp.

Suba:

```bash
cp .env.example .env
# preencha secrets
docker compose --profile prod up -d --build
```

Health: `https://app.seudominio.com/api/health`

## 2. WhatsApp Cloud API (oficial)

1. Meta for Developers → app Business + produto WhatsApp.
2. Número de teste ou número real no WABA.
3. Preencha no `.env`: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.
4. Webhook callback: `https://app.seudominio.com/api/webhooks/whatsapp`
   - Verify token = `WHATSAPP_VERIFY_TOKEN`
   - Campos: `messages`
5. Templates UTILITY (pt_BR), nomes iguais aos do `.env`:
   - `lembrete_consulta_24h` — variáveis: nome, data/hora
   - `lembrete_consulta_2h`
   - `vaga_lista_espera`
   - `codigo_acesso` — código OTP
6. Sem template, o worker tenta mensagem livre (só funciona na janela de 24h).
7. Em **Configurações do app → Básico** no painel Meta for Developers, preencha:
   - **URL da Política de Privacidade:** `https://app.seudominio.com/privacidade`
   - **Instruções de exclusão de dados:** `https://app.seudominio.com/privacidade#exclusao-de-dados`
   - **URL dos Termos de Serviço:** `https://app.seudominio.com/termos`

## 3. Google Calendar

1. Google Cloud → Google Auth Platform (ou APIs e Serviços → Tela de permissão OAuth):
   - Em **Branding** (Domínio do aplicativo):
     - **Página inicial do aplicativo:** `https://app.seudominio.com`
     - **Link da Política de Privacidade do aplicativo:** `https://app.seudominio.com/privacidade`
     - **Link dos Termos de Serviço do aplicativo:** `https://app.seudominio.com/termos`
   - Em **Público / Audience**:
     - Se mantiver em **Teste (Testing)**, adicione o(s) e-mail(s) da clínica em **Usuários de teste** (caso contrário, o Google retorna `Erro 403: access_denied`). Atenção: em modo Teste, o *refresh token* expira após 7 dias.
     - Para evitar expiração de 7 dias, clique em **Publicar aplicativo (In production)**. Como o escopo de agenda é sensível, ao autorizar aparecerá o aviso "O Google não verificou este app" → clique em **Avançado → Acessar (não seguro)** para autorizar a sua própria conta (ou use tipo **Interno** se a conta for Google Workspace).
2. Google Cloud → Clientes (OAuth client Web):
   - Authorized redirect URI: `https://app.seudominio.com/api/integrations/google/callback`
3. Escopo: `https://www.googleapis.com/auth/calendar`
4. `.env`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
5. No admin: **Google Calendar** → Conectar.

Consultas do app criam/atualizam eventos. Eventos externos viram bloqueios de horário.

## 4. Web Push (PWA)

```bash
npx web-push generate-vapid-keys
```

Cole em `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

O paciente ativa em **Minha conta**. Lembretes também vão no WhatsApp.

## 5. Marketing / ads

No admin **Marketing**, JSON:

- `gtmId` — GTM (recomendado; concentra GA4, Pixel, Ads)
- `ga4Id` — G-XXXXXXXX
- `metaPixelId`
- `googleAdsId` — AW-XXXXXXXX
- labels de conversão: `googleAdsScheduleLabel`, `googleAdsSignupLabel`, `googleAdsPurchaseLabel`

Sem ID, o site não injeta tags. O banner LGPD usa Consent Mode v2 (`all` / `metrics` / `denied`).

Eventos: `sign_up`, `schedule` (ao reservar), `purchase` (quando a nutri marca Pix pago — dispare no GTM a partir de page view da agenda se quiser).

## 6. Pix

Admin **Pix**: `enabled: true`, `key`, `merchantName` (máx. 25, sem acento de preferência), `merchantCity`. Gera BR Code + QR. Paciente envia comprovante; você baixa na **Agenda**.

## 7. PWA

O `manifest` e os ícones saem do branding. Atalhos: Agendar, Meu plano, Chat. Service worker (Serwist) com fallback `/offline` e push.

## 8. Backup

```bash
chmod +x scripts/backup-postgres.sh
./scripts/backup-postgres.sh
```

Crie um cron diário no servidor. Guarde `backups/*.sql.gz` fora da máquina, se possível.

## 9. Segurança

- `BETTER_AUTH_SECRET` longo e único
- Senha admin forte + 2FA em **Admin → Segurança**
- Cookies Secure em produção
- Headers: nosniff, frame deny, referrer
- Rate limit Redis em OTP e webhook
- Uploads: tipos e tamanho limitados
- LGPD: política de privacidade pública (`/privacidade`), termos de uso (`/termos`), consentimento no cadastro, exportação e exclusão na área do paciente (`/conta/dados`)

## 10. Checklist rápido

- [ ] `.env` preenchido, `APP_URL` https
- [ ] `docker compose --profile prod up -d --build`
- [ ] `/api/health` 200 e `/privacidade` + `/termos` acessíveis sem login
- [ ] Login admin + 2FA
- [ ] Aparência/horários/tipos/Pix e dados do controlador LGPD em **Marketing & LGPD**
- [ ] Webhook WhatsApp verificado
- [ ] Google Calendar conectado
- [ ] VAPID e teste de push
- [ ] GTM/GA4/Pixel quando for anunciar
- [ ] Backup automático do Postgres
