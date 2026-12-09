#!/usr/bin/env bash
# 每日备份：SQLite 一致性快照 + 上传目录增量同步到 R2/B2。
# 由 systemd timer 调用（见 deploy/systemd/），也可以手动执行。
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
KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
R2_REMOTE="${R2_REMOTE:-}"
PING_URL="${HEALTHCHECK_PING_URL:-}"
STAMP="$(date +%Y%m%d-%H%M%S)"
DB="$DATA_DIR/worlds.db"
SNAP="$BACKUP_DIR/worlds-$STAMP.db"

fail() {
  local code=$?
  echo "[backup] FAILED at $(date +%Y-%m-%dT%H:%M:%S%z) exit=$code" >&2
  if [ -n "$PING_URL" ]; then
    curl -fsS -m 10 "${PING_URL}/fail" >/dev/null 2>&1 || true
  fi
  exit "$code"
}
trap fail ERR

[ -f "$DB" ] || { echo "[backup] 数据库不存在：$DB" >&2; false; }
mkdir -p "$BACKUP_DIR"

echo "[backup] snapshot $DB -> $SNAP"
python3 - "$DB" "$SNAP" <<'PY'
import sqlite3
import sys

source = sqlite3.connect(sys.argv[1])
target = sqlite3.connect(sys.argv[2])
try:
    with target:
        source.backup(target)
    check = target.execute("PRAGMA integrity_check").fetchone()
    if not check or check[0] != "ok":
        raise SystemExit(f"integrity_check failed: {check}")
finally:
    target.close()
    source.close()
PY

# 本地保留最近 N 天；远端建议在 R2 上配置生命周期规则。
find "$BACKUP_DIR" -name 'worlds-*.db' -type f -mtime +"$KEEP_DAYS" -delete

if [ -n "$R2_REMOTE" ]; then
  if ! command -v rclone >/dev/null 2>&1; then
    echo "[backup] 未安装 rclone，跳过远端同步" >&2
  else
    echo "[backup] upload snapshot -> $R2_REMOTE/db/"
    rclone copyto "$SNAP" "$R2_REMOTE/db/worlds-$STAMP.db" --retries 3 --low-level-retries 5
    if [ -d "$DATA_DIR/uploads" ]; then
      echo "[backup] sync uploads -> $R2_REMOTE/uploads/"
      rclone sync "$DATA_DIR/uploads" "$R2_REMOTE/uploads/" \
        --fast-list --transfers 4 --checkers 8 --retries 3 --low-level-retries 5
    fi
  fi
else
  echo "[backup] 未配置 R2_REMOTE，仅保留本地快照"
fi

if [ -n "$PING_URL" ]; then
  curl -fsS -m 10 "$PING_URL" >/dev/null || true
fi

echo "[backup] OK $(date +%Y-%m-%dT%H:%M:%S%z) snapshot=$SNAP"
