#!/usr/bin/env bash
set -euo pipefail
umask 077

# Uso: ./scripts/backup-postgres.sh
# Gera backup íntegro e cifrado (age) do PostgreSQL + volume /data/uploads,
# valida checksums, sincroniza opcionalmente para destino off-site (rclone) e limpa retenção local.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Parser seguro de .env (evita execução arbitrária via `source`)
load_env_file() {
  local env_file="$1"
  [ -f "$env_file" ] || return 0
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

load_env_file "$ROOT/.env"

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="${BACKUP_DIR:-$ROOT/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"

USER_NAME="${POSTGRES_USER:-apnutri}"
DB_NAME="${POSTGRES_DB:-apnutri}"
AGE_RECIPIENT="${BACKUP_AGE_RECIPIENT:-}"
ALLOW_UNENCRYPTED="${BACKUP_ALLOW_UNENCRYPTED:-0}"

if [ -z "$AGE_RECIPIENT" ] && [ "$ALLOW_UNENCRYPTED" != "1" ]; then
  echo "Erro: defina BACKUP_AGE_RECIPIENT (chave pública age) no .env para backups cifrados (LGPD Art. 46)." >&2
  echo "Para testes locais sem criptografia, exporte BACKUP_ALLOW_UNENCRYPTED=1." >&2
  exit 1
fi

if [ -n "$AGE_RECIPIENT" ] && ! command -v age >/dev/null 2>&1; then
  echo "Erro: utilitário 'age' não encontrado no PATH. Instale age (https://age-encryption.org)." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "${OUT_DIR}/.tmp-${STAMP}-XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

DB_RAW="$TMP_DIR/apnutri-${STAMP}.dump"
UPLOADS_RAW="$TMP_DIR/uploads-${STAMP}.tar.gz"

COMPOSE_PROJECT="${COMPOSE_PROJECT_NAME:-apnutri}"
COMPOSE_ARGS=(-p "$COMPOSE_PROJECT" -f "$ROOT/docker-compose.yml")
if [ -f "$ROOT/docker-compose.prod.yml" ] && [ "$COMPOSE_PROJECT" = "apnutri" ]; then
  COMPOSE_ARGS+=(-f "$ROOT/docker-compose.prod.yml")
fi

echo "1/4 Dumping PostgreSQL ($DB_NAME)..."
docker compose "${COMPOSE_ARGS[@]}" exec -T postgres pg_dump -U "$USER_NAME" --format=custom --no-owner "$DB_NAME" > "$DB_RAW"
if [ ! -s "$DB_RAW" ]; then
  echo "Erro: dump do PostgreSQL vazio!" >&2
  exit 1
fi

# Valida integridade estrutural do dump customizado
docker compose "${COMPOSE_ARGS[@]}" exec -T postgres pg_restore --list < "$DB_RAW" > /dev/null

echo "2/4 Arquivando volume /data/uploads..."
docker compose "${COMPOSE_ARGS[@]}" exec -T app tar -czf - -C /data uploads > "$UPLOADS_RAW"
gzip -t "$UPLOADS_RAW"

BUNDLE_TAR="$TMP_DIR/apnutri-full-${STAMP}.tar"
tar -cf "$BUNDLE_TAR" -C "$TMP_DIR" "$(basename "$DB_RAW")" "$(basename "$UPLOADS_RAW")"

if [ -n "$AGE_RECIPIENT" ]; then
  OUT_FILE="$OUT_DIR/apnutri-full-${STAMP}.tar.age"
  echo "3/4 Cifrando backup com age → $OUT_FILE"
  age -r "$AGE_RECIPIENT" -o "$OUT_FILE" "$BUNDLE_TAR"
else
  OUT_FILE="$OUT_DIR/apnutri-full-${STAMP}.tar"
  echo "3/4 Salvando backup sem criptografia (BACKUP_ALLOW_UNENCRYPTED=1) → $OUT_FILE"
  mv "$BUNDLE_TAR" "$OUT_FILE"
fi

chmod 600 "$OUT_FILE"

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$OUT_FILE" > "${OUT_FILE}.sha256"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$OUT_FILE" > "${OUT_FILE}.sha256"
fi
[ -f "${OUT_FILE}.sha256" ] && chmod 600 "${OUT_FILE}.sha256"

# 4/4 Cópia off-site opcional (regra 3-2-1 contra ransomware / perda de disco)
if [ -n "${BACKUP_RCLONE_REMOTE:-}" ]; then
  if command -v rclone >/dev/null 2>&1; then
    echo "4/4 Sincronizando off-site → $BACKUP_RCLONE_REMOTE"
    rclone copy "$OUT_FILE" "$BACKUP_RCLONE_REMOTE"
    [ -f "${OUT_FILE}.sha256" ] && rclone copy "${OUT_FILE}.sha256" "$BACKUP_RCLONE_REMOTE"
  else
    echo "Aviso: BACKUP_RCLONE_REMOTE configurado, mas 'rclone' não está instalado." >&2
  fi
else
  echo "4/4 Off-site não configurado (defina BACKUP_RCLONE_REMOTE para backup 3-2-1)."
fi

find "$OUT_DIR" \( -name 'apnutri-*.sql.gz' -o -name 'apnutri-full-*.tar*' \) -type f -mtime +"$RETENTION_DAYS" -delete
echo "OK: $OUT_FILE ($(du -h "$OUT_FILE" | cut -f1))"
