# Arquitetura, Segurança e Fluxo de Dados (LGPD) — Apnutri

Este documento descreve a topologia de infraestrutura, as fronteiras de rede, o fluxo de dados pessoais sensíveis de saúde (LGPD — Lei nº 13.709/2018, Art. 11) e os procedimentos operacionais de restauração e resposta a incidentes do **Apnutri**.

---

## 1. Topologia de Infraestrutura e Segmentação de Rede

O ambiente de produção não publica portas no host (`docker-compose.yml` + `docker-compose.prod.yml`, projeto `apnutri`). O tráfego externo entra exclusivamente pelo túnel de saída `cloudflared` (`prod_edge_net`), passa pelo proxy reverso `caddy` (`prod_edge_net` + `prod_app_net`) e chega ao `app`. A camada de dados (`postgres` e `redis`) fica isolada em `prod_internal_net` (`internal: true`, sem acesso à internet), e o `n8n` (perfil opcional `automation`) roda em `automation_net` sem acesso direto ao banco ou ao Redis. O ambiente de homologação (`docker-compose.staging.yml`, projeto `apnutri-staging`) opera em stack, volumes e redes totalmente segregadas (`staging_data_net` + `staging_net`), sem `cloudflared`, acessível apenas por LAN/Tailscale/ZeroTier (veja [cicd-e-ambientes.md](cicd-e-ambientes.md)).

```mermaid
flowchart LR
    Internet["Internet (Pacientes / Staff / Webhooks)"] --> CF["Cloudflare Edge (WAF + TLS 1.3 + Access /admin)"]
    CF -->|"Tunnel Outbound"| CFD["cloudflared (edge)"]
    CFD -->|"HTTP interno"| Caddy["Caddy 2 (edge + app_net)"]

    subgraph AppNet["app_net (Egress Controlado)"]
        App["apps/web (Next.js 15 Standalone, USER node, 1g)"]
        Worker["apps/worker (BullMQ + Scheduler, USER node, 512m)"]
    end

    subgraph DataNet["data_net (internal: true — Sem Internet)"]
        PG[("PostgreSQL 16 (512m, AES-256-GCM App)")]
        Redis[("Redis 7 (384m, requirepass + AOF)")]
        Uploads[("Volume uploads_data (privado, /api/files)")]
    end

    subgraph AutoNet["automation_net (Isolada)"]
        N8N["n8n (1g, N8N_ENCRYPTION_KEY, sem DB/Redis)"]
    end

    Caddy -->|"reverse_proxy"| App
    Caddy -.->|"Apenas /uploads/brand/*"| Uploads
    App --> PG
    App --> Redis
    App --> Uploads
    Worker --> PG
    Worker --> Redis
    Worker -->|"HTTPS/Internal + HMAC dedicado + Anti-SSRF"| N8N
    App -->|"HTTPS + Header Auth"| ExtAPIs["Gemini / OpenAI / Meta / Google / Withings"]
    Worker -->|"HTTPS"| ExtAPIs
```

---

## 2. Fluxo de Dados Sensíveis (LGPD Art. 11 e Art. 33)

```mermaid
flowchart TD
    Patient["Paciente (PWA / WhatsApp)"] -->|"Upload Foto / Laudo / Comprovante / Áudio"| API["API Autenticada + Rate Limit Redis Atômico"]
    API --> Guard["Validação Magic Bytes + Limite Stream 12 MB + Strip EXIF (sharp)"]
    Guard --> Storage[("uploads_data (chmod 600) + PostgreSQL")]

    Storage -->|"Download por Paciente / Staff"| FilesAPI["GET /api/files/:folder/:name (Sessão + Ownership/RBAC + AuditLog + no-store)"]
    Storage -->|"Envio WhatsApp (Plano PDF)"| MetaMedia["Meta Media Upload API (privado) ou Token Assinado <= 5 min"]

    Storage -->|"Análise IA"| Sanitizer["stripPii() + Bloqueio BIA Cloud (Art. 11/33)"]
    Sanitizer -->|"Laudos BIA"| Ollama["Ollama Local (sem transferência internacional)"]
    Sanitizer -->|"Dados Anonimizados"| CloudLLM["Gemini (x-goog-api-key) / OpenAI (HTTPS + Timeout + maxTokens)"]
    CloudLLM --> ClinicalGuard["Grounding TACO/IBGE + Exclusão Determinística de Alergias"]
    Ollama --> ClinicalGuard

    Storage -->|"Backup Diário"| Backup["scripts/backup-postgres.sh (pg_dump + uploads -> age -> rclone 3-2-1)"]
```

---

## 3. Controles de Autenticação, Autorização e Webhooks

```mermaid
sequenceDiagram
    participant U as Usuário / Provedor
    participant W as apps/web (Next.js)
    participant R as Redis 7 (Auth)
    participant DB as PostgreSQL 16

    Note over U,DB: Login Staff (ADMIN / NUTRITIONIST)
    U->>W: POST /api/auth/sign-in (e-mail + senha bcrypt 12)
    W->>DB: Verifica usuário (deletedAt IS NULL) e TOTP 2FA
    W->>R: Grava sessão (secondaryStorage) e rate limit
    W-->>U: Cookie HttpOnly + Secure + SameSite=Lax

    Note over U,DB: Webhook WhatsApp (Fail-Closed)
    U->>W: POST /api/webhooks/whatsapp (X-Hub-Signature-256 / Secret)
    W->>W: verifyProviderWebhook() com timingSafeEqual (rejeita se segredo ausente)
    W->>R: Rate limit atômico (Lua INCR+EXPIRE)
    W->>DB: Processa fluxo / registra mídia privada

    Note over U,DB: OAuth Withings / Google Calendar
    U->>W: GET /api/integrations/* (sessão autenticada)
    W->>R: Emite state nonce aleatório (TTL 600s) vinculado ao userId
    U->>W: Callback (?code=&state=)
    W->>R: Valida e consome nonce (one-time)
    W->>DB: Salva tokens cifrados com AES-256-GCM (DATA_ENCRYPTION_KEY)
```

---

## 4. Runbook Operacional

### 4.1 Restauração de Backup Cifrado (`age`)

```bash
# 1. Validar integridade antes de restaurar
sha256sum -c backups/apnutri-full-YYYYMMDD-HHMMSS.tar.age.sha256

# 2. Decifrar em diretório temporário protegido (umask 077)
umask 077
mkdir -p /tmp/apnutri-restore
age -d -i /caminho/seguro/backup.key backups/apnutri-full-YYYYMMDD-HHMMSS.tar.age \
  | tar -xf - -C /tmp/apnutri-restore

# 3. Restaurar banco (com app e worker parados)
docker compose stop app worker
docker compose exec -T postgres pg_restore -U "${POSTGRES_USER:-apnutri}" -d "${POSTGRES_DB:-apnutri}" --clean --if-exists < /tmp/apnutri-restore/apnutri-*.dump

# 4. Restaurar uploads
docker compose run --rm -T -v /tmp/apnutri-restore:/restore:ro --entrypoint sh app \
  -c "tar -xzf /restore/uploads-*.tar.gz -C /data"

# 5. Subir serviços e limpar temporários
rm -rf /tmp/apnutri-restore
docker compose --profile prod up -d
```

> **Atenção LGPD (Art. 18 VI):** após qualquer restauração de backup histórico, reaplicar eventuais solicitações de anonimização registradas no `AuditLog` (`lgpd.account.anonymized`) entre a data do backup e o momento atual.

### 4.2 Resposta a Incidentes de Segurança e LGPD (ANPD)

1. **Contenção imediata:** rotacionar `BETTER_AUTH_SECRET`, `DATA_ENCRYPTION_KEY` (com script de re-cifragem), senhas de `POSTGRES_PASSWORD`/`REDIS_PASSWORD`, `TUNNEL_TOKEN` e tokens OAuth/WhatsApp.
2. **Preservação de evidências:** exportar `AuditLog` e logs Docker sem alterar registros; avaliar escopo de dados afetados (Art. 11).
3. **Notificação regulatória:** conforme Resolução CD/ANPD nº 15/2024, comunicar à ANPD e aos titulares em até **3 dias úteis** caso o incidente possa acarretar risco ou dano relevante aos titulares.
