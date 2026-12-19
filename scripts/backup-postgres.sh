#!/usr/bin/env bash
set -euo pipefail
# Uso: ./scripts/backup-postgres.sh
# Gera um dump timestamped do volume Postgres via docker compose e limpa backups antigos.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ -f "$ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env"
  set +a
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="${BACKUP_DIR:-$ROOT/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
mkdir -p "$OUT_DIR"

USER_NAME="${POSTGRES_USER:-apnutri}"
DB_NAME="${POSTGRES_DB:-apnutri}"
OUT_FILE="$OUT_DIR/apnutri-$STAMP.sql.gz"

echo "Dumping $DB_NAME → $OUT_FILE"
docker compose exec -T postgres pg_dump -U "$USER_NAME" "$DB_NAME" | gzip > "$OUT_FILE"

if [ ! -s "$OUT_FILE" ]; then
  echo "Erro: backup vazio!" >&2
  rm -f "$OUT_FILE"
  exit 1
fi

find "$OUT_DIR" -name 'apnutri-*.sql.gz' -type f -mtime +"$RETENTION_DAYS" -delete
echo "OK ($(du -h "$OUT_FILE" | cut -f1))"
