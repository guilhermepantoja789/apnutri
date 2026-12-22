#!/usr/bin/env bash
set -euo pipefail
umask 077

# ==============================================================================
# Ap Nutri — Script de Deploy Seguro com Healthcheck e Rollback Automático
# Uso:
#   ./scripts/deploy.sh --env staging --tag sha-a1b2c3d [--skip-pull]
#   ./scripts/deploy.sh --env production --tag sha-a1b2c3d [--public-health-url https://...]
# ==============================================================================

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ENV_NAME=""
IMAGE_TAG=""
SKIP_PULL="0"
SKIP_BACKUP="0"
HEALTH_TIMEOUT="90"
CUSTOM_HEALTH_URL=""
PUBLIC_HEALTH_URL=""

usage() {
  cat >&2 <<EOF
Uso: $0 --env <staging|production> --tag <tag> [opções]

Opções:
  --env <staging|production>     Ambiente alvo (obrigatório)
  --tag <image_tag>              Tag imutável das imagens (ex.: sha-a1b2c3d) (obrigatório)
  --skip-pull                    Não executa docker compose pull (útil para imagens locais)
  --skip-backup                  Pula backup pré-deploy (apenas staging; bloqueado em produção por padrão)
  --health-timeout <segundos>    Timeout do healthcheck pós-deploy (padrão: 90)
  --health-url <url>             URL de healthcheck privado customizada
  --public-health-url <url>      URL pública para validação pós-deploy em produção
EOF
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --env)
      ENV_NAME="${2:-}"; shift 2 ;;
    --tag)
      IMAGE_TAG="${2:-}"; shift 2 ;;
    --skip-pull)
      SKIP_PULL="1"; shift ;;
    --skip-backup)
      SKIP_BACKUP="1"; shift ;;
    --health-timeout)
      HEALTH_TIMEOUT="${2:-90}"; shift 2 ;;
    --health-url)
      CUSTOM_HEALTH_URL="${2:-}"; shift 2 ;;
    --public-health-url)
      PUBLIC_HEALTH_URL="${2:-}"; shift 2 ;;
    -h|--help)
      usage ;;
    *)
      echo "Erro: argumento desconhecido '$1'" >&2
      usage ;;
  esac
done

if [[ "$ENV_NAME" != "staging" && "$ENV_NAME" != "production" ]]; then
  echo "Erro: --env deve ser 'staging' ou 'production'." >&2
  usage
fi

if [ -z "$IMAGE_TAG" ]; then
  echo "Erro: --tag é obrigatório." >&2
  usage
fi

# Parser seguro de .env (sem execução arbitrária via `source`)
load_env_file() {
  local env_file="$1"
  [ -f "$env_file" ] || return 1
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      local key="${BASH_REMATCH[1]}"
      local val="${BASH_REMATCH[2]}"
      val="${val#\"}"
      val="${val%\"}"
      val="${val#\'}"
      val="${val%\'}"
      if [ -z "${!key+x}" ]; then
        export "$key=$val"
      fi
    fi
  done < "$env_file"
}

STATE_DIR="$ROOT/.deploy-state"
mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR"
STATE_FILE="$STATE_DIR/${ENV_NAME}.last-good"

if [ "$ENV_NAME" = "staging" ]; then
  PROJECT_NAME="apnutri-staging"
  ENV_FILE="$ROOT/.env.staging"
  COMPOSE_ARGS=(-p "$PROJECT_NAME" --env-file "$ENV_FILE" -f "$ROOT/docker-compose.staging.yml")
  SERVICES_TO_CHECK=(postgres redis app worker caddy)
  UP_SERVICES=(postgres redis app worker caddy)
else
  PROJECT_NAME="apnutri"
  ENV_FILE="$ROOT/.env"
  COMPOSE_ARGS=(-p "$PROJECT_NAME" --env-file "$ENV_FILE" -f "$ROOT/docker-compose.yml" -f "$ROOT/docker-compose.prod.yml" --profile prod)
  SERVICES_TO_CHECK=(postgres redis app worker caddy cloudflared)
  UP_SERVICES=(postgres redis app worker caddy cloudflared)
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "Erro: arquivo de ambiente '$ENV_FILE' não encontrado." >&2
  exit 1
fi

load_env_file "$ENV_FILE"

dc() {
  IMAGE_TAG="$1" docker compose "${COMPOSE_ARGS[@]}" "${@:2}"
}

detect_current_tag() {
  if [ -f "$STATE_FILE" ]; then
    local saved
    saved="$(tr -d '[:space:]' < "$STATE_FILE")"
    if [ -n "$saved" ]; then
      echo "$saved"
      return 0
    fi
  fi
  local running_img
  running_img="$(docker inspect --format '{{.Config.Image}}' "${PROJECT_NAME}-app-1" 2>/dev/null || true)"
  if [[ "$running_img" == *:* ]]; then
    echo "${running_img##*:}"
    return 0
  fi
  echo ""
}

PREVIOUS_TAG="$(detect_current_tag)"
echo "[deploy:${ENV_NAME}] Iniciando deploy: target_tag=${IMAGE_TAG} previous_tag=${PREVIOUS_TAG:-<nenhuma>}"

wait_for_service_healthy() {
  local service="$1"
  local timeout="$2"
  local deadline=$((SECONDS + timeout))
  local container_id status

  while [ "$SECONDS" -lt "$deadline" ]; do
    container_id="$(dc "$CURRENT_DEPLOY_TAG" ps -q "$service" 2>/dev/null | head -n 1 || true)"
    if [ -n "$container_id" ]; then
      status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_id" 2>/dev/null || echo "unknown")"
      if [ "$status" = "healthy" ] || [ "$status" = "running" ]; then
        if [ "$status" = "healthy" ]; then
          echo "[deploy:${ENV_NAME}] Serviço '${service}' está healthy."
          return 0
        fi
      elif [ "$status" = "unhealthy" ] || [ "$status" = "exited" ] || [ "$status" = "dead" ]; then
        echo "[deploy:${ENV_NAME}] ERRO: serviço '${service}' entrou em estado '${status}'." >&2
        return 1
      fi
    fi
    sleep 3
  done

  echo "[deploy:${ENV_NAME}] ERRO: timeout (${timeout}s) aguardando serviço '${service}' ficar healthy." >&2
  return 1
}

run_http_smoke_test() {
  local url="$1"
  local expect_staging_headers="$2"
  local timeout="$3"
  local deadline=$((SECONDS + timeout))
  local hdr_file body_file http_code

  hdr_file="$(mktemp)"
  body_file="$(mktemp)"
  trap "rm -f '${hdr_file}' '${body_file}'" RETURN

  while [ "$SECONDS" -lt "$deadline" ]; do
    http_code="$(curl -sS -m 5 -D "$hdr_file" -o "$body_file" -w '%{http_code}' "$url" 2>/dev/null || echo "000")"
    if [ "$http_code" = "200" ] && grep -q '"ok"[[:space:]]*:[[:space:]]*true' "$body_file"; then
      if [ "$expect_staging_headers" = "1" ]; then
        if ! grep -qi '^x-robots-tag:.*noindex' "$hdr_file"; then
          echo "[deploy:${ENV_NAME}] ERRO: header 'X-Robots-Tag: noindex' ausente em ${url}." >&2
          return 1
        fi
        if grep -qi '^server:' "$hdr_file" || grep -qi '^x-powered-by:' "$hdr_file"; then
          echo "[deploy:${ENV_NAME}] ERRO: headers identificadores (Server/X-Powered-By) vazando em ${url}." >&2
          return 1
        fi
      fi
      echo "[deploy:${ENV_NAME}] Smoke test HTTP OK (${http_code}): ${url}"
      return 0
    fi
    sleep 3
  done

  echo "[deploy:${ENV_NAME}] ERRO: smoke test HTTP falhou em ${url} (último status=${http_code})." >&2
  return 1
}

verify_deployment() {
  local check_tag="$1"
  CURRENT_DEPLOY_TAG="$check_tag"

  for svc in "${SERVICES_TO_CHECK[@]}"; do
    wait_for_service_healthy "$svc" "$HEALTH_TIMEOUT" || return 1
  done

  if [ "$ENV_NAME" = "staging" ]; then
    local staging_port="${STAGING_PORT:-8082}"
    local loopback_ip="${STAGING_BIND_LOOPBACK:-127.0.0.1}"
    local health_url="${CUSTOM_HEALTH_URL:-http://${loopback_ip}:${staging_port}/api/health}"
    run_http_smoke_test "$health_url" "1" "$HEALTH_TIMEOUT" || return 1
  else
    # Validação interna via Caddy dentro da rede Docker
    local caddy_id
    caddy_id="$(dc "$check_tag" ps -q caddy | head -n 1)"
    if [ -z "$caddy_id" ] || ! docker exec "$caddy_id" wget -qO- "http://127.0.0.1:80/api/health" | grep -q '"ok":true'; then
      echo "[deploy:production] ERRO: validação interna via Caddy (/api/health) falhou." >&2
      return 1
    fi
    echo "[deploy:production] Healthcheck interno via Caddy OK."

    local ext_url="${PUBLIC_HEALTH_URL:-${APP_URL:+${APP_URL%/}/api/health}}"
    if [ -n "$ext_url" ]; then
      run_http_smoke_test "$ext_url" "0" "$HEALTH_TIMEOUT" || return 1
    fi
  fi
}

rollback() {
  local reason="$1"
  echo "[deploy:${ENV_NAME}] FALHA DETECTADA: ${reason}" >&2
  if [ -z "$PREVIOUS_TAG" ] || [ "$PREVIOUS_TAG" = "$IMAGE_TAG" ]; then
    echo "[deploy:${ENV_NAME}] Nenhuma tag anterior distinta disponível para rollback automático." >&2
    return 1
  fi

  echo "[deploy:${ENV_NAME}] Acionando ROLLBACK automático para tag '${PREVIOUS_TAG}'..." >&2
  if [ "$SKIP_PULL" != "1" ]; then
    dc "$PREVIOUS_TAG" pull app worker migrate || true
  fi
  dc "$PREVIOUS_TAG" up -d --no-build --remove-orphans "${UP_SERVICES[@]}"
  if verify_deployment "$PREVIOUS_TAG"; then
    echo "[deploy:${ENV_NAME}] ROLLBACK para '${PREVIOUS_TAG}' concluído e validado com sucesso." >&2
  else
    echo "[deploy:${ENV_NAME}] CRÍTICO: rollback para '${PREVIOUS_TAG}' também falhou! Intervenção manual necessária." >&2
  fi
  return 1
}

# 1. Backup pré-deploy obrigatório em produção
if [ "$ENV_NAME" = "production" ]; then
  if [ "$SKIP_BACKUP" = "1" ] && [ "${ALLOW_SKIP_BACKUP:-0}" != "1" ]; then
    echo "Erro: --skip-backup não é permitido em produção sem ALLOW_SKIP_BACKUP=1." >&2
    exit 1
  fi
  if [ "$SKIP_BACKUP" != "1" ]; then
    echo "[deploy:production] 1/5 Executando backup pré-deploy..."
    if [ -z "${BACKUP_AGE_RECIPIENT:-}" ]; then
      echo "[deploy:production] AVISO: BACKUP_AGE_RECIPIENT não configurado no .env; gerando snapshot local pré-deploy (chmod 600). Configure age + BACKUP_AGE_RECIPIENT para backups cifrados (LGPD Art. 46)." >&2
      COMPOSE_PROJECT_NAME="$PROJECT_NAME" BACKUP_ALLOW_UNENCRYPTED=1 "$ROOT/scripts/backup-postgres.sh"
    else
      COMPOSE_PROJECT_NAME="$PROJECT_NAME" "$ROOT/scripts/backup-postgres.sh"
    fi
  fi
else
  echo "[deploy:staging] 1/5 Backup pré-deploy dispensado em homologação (dados sintéticos)."
fi

# 2. Pull das imagens imutáveis
if [ "$SKIP_PULL" != "1" ]; then
  echo "[deploy:${ENV_NAME}] 2/5 Pull das imagens imutáveis (tag=${IMAGE_TAG})..."
  if ! dc "$IMAGE_TAG" pull app worker migrate; then
    echo "[deploy:${ENV_NAME}] ERRO: falha no pull das imagens para tag '${IMAGE_TAG}'." >&2
    exit 1
  fi
else
  echo "[deploy:${ENV_NAME}] 2/5 Pull ignorado (--skip-pull); usando imagens locais tag=${IMAGE_TAG}."
fi

# 3. Garantir postgres e redis saudáveis antes de migrations
echo "[deploy:${ENV_NAME}] 3/5 Garantindo serviços de dados e aplicando migrations..."
dc "$IMAGE_TAG" up -d postgres redis
CURRENT_DEPLOY_TAG="$IMAGE_TAG"
wait_for_service_healthy postgres "$HEALTH_TIMEOUT"
wait_for_service_healthy redis "$HEALTH_TIMEOUT"

if ! dc "$IMAGE_TAG" run --rm --no-deps migrate; then
  rollback "Falha ao executar migrations (prisma migrate deploy / seed)"
  exit 1
fi

# 4. Atualização controlada dos containers + reload graceful do Caddy
echo "[deploy:${ENV_NAME}] 4/5 Atualizando containers da aplicação (tag=${IMAGE_TAG})..."
if ! dc "$IMAGE_TAG" up -d --no-build --remove-orphans "${UP_SERVICES[@]}"; then
  rollback "Falha no 'docker compose up -d'"
  exit 1
fi

# Recarregamento graceful do Caddyfile sem derrubar conexões ativas
CADDY_ID="$(dc "$IMAGE_TAG" ps -q caddy 2>/dev/null | head -n 1 || true)"
if [ -n "$CADDY_ID" ]; then
  docker exec "$CADDY_ID" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || true
fi

# 5. Validação pós-deploy (Healthcheck + Smoke Test) com rollback automático em erro
echo "[deploy:${ENV_NAME}] 5/5 Executando validação pós-deploy e smoke test..."
if ! verify_deployment "$IMAGE_TAG"; then
  rollback "Falha no healthcheck / smoke test pós-deploy da tag '${IMAGE_TAG}'"
  exit 1
fi

echo "$IMAGE_TAG" > "$STATE_FILE"
chmod 600 "$STATE_FILE"
echo "[deploy:${ENV_NAME}] SUCESSO: tag '${IMAGE_TAG}' promovida e registrada em ${STATE_FILE}."
