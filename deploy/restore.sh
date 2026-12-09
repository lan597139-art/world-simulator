#!/usr/bin/env bash
# 从本地快照恢复 SQLite；上传文件用 rclone 从 R2 反向同步。
# 用法：
#   ./restore.sh                      # 使用最新的本地快照
#   ./restore.sh data/backups/worlds-20250101-033000.db
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

if [ -f "$DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$DIR/.env"
  set +a
fi

DATA_DIR="${DATA_DIR:-$DIR/data}"
BACKUP_DIR="${BACKUP_DIR:-$DATA_DIR/backups}"
DB="$DATA_DIR/worlds.db"

SNAP="${1:-}"
if [ -z "$SNAP" ]; then
  SNAP="$(ls -1t "$BACKUP_DIR"/worlds-*.db 2>/dev/null | head -n 1 || true)"
fi
[ -n "$SNAP" ] && [ -f "$SNAP" ] || { echo "找不到快照：$BACKUP_DIR/worlds-*.db" >&2; exit 1; }

STAMP="$(date +%Y%m%d-%H%M%S)"
echo "[restore] 停止 API"
docker compose stop api

if [ -f "$DB" ]; then
  cp "$DB" "$DB.before-restore-$STAMP"
  echo "[restore] 已保留当前库：$DB.before-restore-$STAMP"
fi
rm -f "$DB-wal" "$DB-shm"

cp "$SNAP" "$DB"
chmod 600 "$DB" || true
echo "[restore] 已恢复 $SNAP -> $DB"

echo "[restore] 启动 API"
docker compose start api

for _ in $(seq 1 30); do
  if docker compose exec -T api python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)" >/dev/null 2>&1; then
    echo "[restore] API 健康检查通过"
    exit 0
  fi
  sleep 2
done

echo "[restore] API 未在 60 秒内恢复，请查看 docker compose logs api" >&2
exit 1
