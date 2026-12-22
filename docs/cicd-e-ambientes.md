# Padronização de Branches, Ambientes e CI/CD — Ap Nutri

Este documento define o fluxo operacional de versionamento, integração contínua (CI), entrega contínua (CD), isolamento de ambientes e segurança de infraestrutura do **Ap Nutri**.

---

## 1. Fluxo de Branches e Governança Git

| Branch | Finalidade | Origem Permitida | Destino de Merge | Pipeline |
| :--- | :--- | :--- | :--- | :--- |
| `feat/*`, `fix/*`, `chore/*` | Desenvolvimento isolado | `staging` (ou `production` para `hotfix/*`) | `staging` (via PR) | CI (Qualidade, Testes, Segurança, Build + Trivy) |
| `staging` | Integração e homologação | `feat/*`, `fix/*`, `chore/*` | `production` (via PR) | CI Completo + Publicação GHCR + CD Staging |
| `production` | Código estável em produção | `staging` ou `hotfix/*` | — | CI Completo + Publicação GHCR + CD Production (com aprovação manual) |

### Proteções Ativas no GitHub
Aplicadas de forma idempotente por [`scripts/setup-github-governance.sh`](../scripts/setup-github-governance.sh):
- Bloqueio de push direto e `force-push` em `staging` e `production`.
- Pull Request obrigatório com 4 status checks bloqueantes do workflow `CI`:
  - `Qualidade, Typecheck & Validação Infra`
  - `Testes Automatizados`
  - `Análise de Segurança (Segredos, IaC & SCA)`
  - `Build Docker Multi-Stage, Trivy & GHCR`
- Em `production`: aprovação obrigatória de Code Owner (`.github/CODEOWNERS`) e branch sincronizada com a base (`strict: true`).
- GitHub Environments:
  - `staging`: `Deployment Branch Policy` restrita à branch `staging`.
  - `production`: `Deployment Branch Policy` restrita à branch `production` + `Required Reviewers` ativo.

---

## 2. Isolamento de Ambientes Docker

| Dimensão | Homologação (`staging`) | Produção (`production`) |
| :--- | :--- | :--- |
| **Compose** | `docker-compose.staging.yml` | `docker-compose.yml` + `docker-compose.prod.yml` |
| **Projeto Compose** | `apnutri-staging` | `apnutri` *(preserva volumes produtivos existentes)* |
| **Arquivo `.env`** | `.env.staging` *(template `.env.staging.example`)* | `.env` *(template `.env.example`)* |
| **Redes Docker** | `staging_data_net` (`internal: true`) + `staging_net` | `prod_internal_net` (`internal: true`) + `prod_app_net` + `prod_edge_net` |
| **Exposição** | Bind IPv4 privado exclusivamente (`127.0.0.1`, LAN, Tailscale, ZeroTier) — porta `8082` | Zero portas no host; apenas `Cloudflare -> cloudflared -> Caddy -> App` |
| **Cloudflared** | **Ausente** | Isolado em `prod_edge_net` |
| **Caddyfile** | `docker/Caddyfile.staging` (`X-Robots-Tag: noindex, nofollow`, `X-App-Environment: staging`) | `docker/Caddyfile` (`HSTS`, `-Server`, `-X-Powered-By`, `admin 127.0.0.1:2019`) |
| **Dados** | Banco/volumes dedicados + seed sintético (`packages/db/src/seed-staging.ts`) | Banco/volumes dedicados + backup cifrado (`scripts/backup-postgres.sh`) |
| **Runtime** | `APP_ENV=staging`, `LOG_LEVEL=debug`, banner visual no topo, marketing tags desligadas | `APP_ENV=production`, `LOG_LEVEL=info`, `REQUIRE_STAFF_2FA=true` |

### Hardening Comum (Ambos os Ambientes)
- Todos os serviços executam como usuário **não-root**: `postgres` (`70:70`), `redis` (`999:1000`), `app`/`worker`/`migrate` (`node` / `1000:1000`), `caddy` (`1000:1000` com `NET_BIND_SERVICE`), `cloudflared` (`65532:65532`).
- `security_opt: ["no-new-privileges:true"]`, `cap_drop: ["ALL"]`, `mem_limit`, `cpus`, `pids_limit` e `read_only: true` + `tmpfs` (para `/tmp` e cache `.next`).
- A **mesma imagem imutável** (`ghcr.io/guilhermepantoja789/apnutri-{app,worker,migrate}:sha-<commit>`) é promovida de `staging` para `production` sem rebuild: headers HTTPS-only (`HSTS` e `upgrade-insecure-requests`) são aplicados em runtime (`middleware.ts` + `Caddyfile`), permitindo que `staging` rode sobre HTTP privado na LAN/VPN sem quebrar.

---

## 3. Secrets e Variáveis nos GitHub Environments

Configure os segredos abaixo separadamente em **Settings → Environments → `staging`** e **`production`**:

### Secrets (por Environment)
| Secret | Obrigatório | Descrição |
| :--- | :---: | :--- |
| `TS_OAUTH_CLIENT_ID` | Sim | OAuth Client ID do Tailscale com permissão de criar nó efêmero com tag `tag:ci-deploy` |
| `TS_OAUTH_SECRET` | Sim | OAuth Client Secret do Tailscale |
| `DEPLOY_HOST` | Sim | IP Tailscale do servidor (ex.: `100.67.91.112`) |
| `DEPLOY_USER` | Sim | Usuário SSH dedicado de deploy no servidor |
| `DEPLOY_SSH_KEY` | Sim | Chave privada SSH dedicada ao deploy |
| `DEPLOY_SSH_KNOWN_HOSTS` | Recomendado | Entrada `known_hosts` do servidor para validação estrita de host key |
| `STAGING_ENV_CONTENT` *(staging)* | Opcional | Conteúdo completo de `.env.staging` (se omitido, usa `.env.staging` local do servidor) |
| `PROD_ENV_CONTENT` *(production)* | Opcional | Conteúdo completo de `.env` (se omitido, usa `.env` local do servidor) |
| `GHCR_TOKEN` | Opcional | PAT com `read:packages` caso o pacote GHCR seja privado |

### Variables (por Environment)
| Variable | Padrão | Descrição |
| :--- | :--- | :--- |
| `DEPLOY_PATH` | `/home/guilhermepantoja/Projects/apnutri` | Diretório do repositório no servidor |
| `PUBLIC_HEALTH_URL` *(production)* | `${APP_URL}/api/health` | Endpoint público validado após deploy de produção |
| `SCA_FAIL_ON_CRITICAL` *(repo)* | `false` | Defina `true` para bloquear CI quando houver CVE crítica no `npm audit --omit=dev` |

---

## 4. Operação, Deploy Manual e Rollback

### Subir / Atualizar Homologação Localmente
```bash
cp .env.staging.example .env.staging
# Edite .env.staging com senhas exclusivas de homologação (NUNCA dados/chaves de produção)
docker compose -p apnutri-staging --env-file .env.staging -f docker-compose.staging.yml up -d --build
```

### Deploy Controlado com Smoke Test e Rollback Automático
```bash
# Staging (imagens GHCR)
./scripts/deploy.sh --env staging --tag sha-<commit>

# Staging (imagens locais já buildadas)
./scripts/deploy.sh --env staging --tag local-test --skip-pull

# Produção (executa backup pré-deploy + migrations + reload graceful Caddy + healthcheck interno/externo + rollback automático)
./scripts/deploy.sh --env production --tag sha-<commit>
```

Se a migration, o healthcheck dos containers ou o smoke test HTTP falhar, `scripts/deploy.sh` restaura automaticamente a última tag saudável registrada em `.deploy-state/<env>.last-good`, valida a saúde do rollback e retorna código de saída `1` (falhando o job no GitHub Actions).

### Firewall do Host (Isolamento de Homologação)
```bash
# Visualizar regras (dry-run seguro)
./scripts/configure-host-firewall.sh

# Aplicar no servidor (requer sudo)
sudo ./scripts/configure-host-firewall.sh --apply
```
