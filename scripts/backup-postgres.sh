#!/usr/bin/env bash
set -euo pipefail
# Uso: ./scripts/backup-postgres.sh
# Gera um dump timestamped do volume Postgres via docker compose.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="${BACKUP_DIR:-$ROOT/backups}"
mkdir -p "$OUT_DIR"

USER_NAME="${POSTGRES_USER:-apnutri}"
DB_NAME="${POSTGRES_DB:-apnutri}"

echo "Dumping $DB_NAME → $OUT_DIR/apnutri-$STAMP.sql.gz"
docker compose exec -T postgres pg_dump -U "$USER_NAME" "$DB_NAME" | gzip > "$OUT_DIR/apnutri-$STAMP.sql.gz"
echo "OK"
