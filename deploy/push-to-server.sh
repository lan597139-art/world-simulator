#!/usr/bin/env bash
# 从本地把仓库推到 Oracle 服务器并执行部署。
# 用法：
#   ./deploy/push-to-server.sh ubuntu@<公网IP>
#   DOMAIN=api.example.com CORS_ORIGINS=https://app.example.com ./deploy/push-to-server.sh ubuntu@1.2.3.4
#   SSH_KEY=~/.ssh/oracle.key ./deploy/push-to-server.sh ubuntu@1.2.3.4
set -euo pipefail

TARGET="${1:?用法: ./deploy/push-to-server.sh ubuntu@<公网IP>}"
REMOTE_DIR="${REMOTE_DIR:-/opt/worldsim}"
DOMAIN="${DOMAIN:-api.psyengine.top}"
CORS_ORIGINS="${CORS_ORIGINS:-https://world-simulator-elht.vercel.app}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30)
if [ -n "${SSH_KEY:-}" ]; then
  SSH_OPTS+=(-i "$SSH_KEY")
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "== 打包仓库（排除 node_modules / venv / dist / 数据与 .env）=="
tar -czf "$TMP/worldsim.tgz" \
  --exclude node_modules \
  --exclude dist \
  --exclude venv \
  --exclude .git \
  --exclude .env \
  --exclude frontend \
  --exclude design \
  --exclude .verify \
  --exclude verify \
  --exclude deploy/data \
  --exclude ./deploy/data \
  --exclude backend/uploads \
  --exclude '*.db' \
  --exclude '*.db-wal' \
  --exclude '*.db-shm' \
  --exclude __pycache__ \
  -C "$ROOT" .
echo "包大小：$(du -h "$TMP/worldsim.tgz" | cut -f1)"

echo "== 上传到 $TARGET =="
scp "${SSH_OPTS[@]}" "$TMP/worldsim.tgz" "$TARGET:/tmp/worldsim.tgz"

echo "== 解压到 $REMOTE_DIR =="
ssh "${SSH_OPTS[@]}" "$TARGET" "sudo mkdir -p '$REMOTE_DIR' && sudo chown \"\$USER\" '$REMOTE_DIR' && tar -xzf /tmp/worldsim.tgz -C '$REMOTE_DIR' --strip-components=1 && rm -f /tmp/worldsim.tgz"

echo "== 执行 bootstrap =="
ssh "${SSH_OPTS[@]}" "$TARGET" "cd '$REMOTE_DIR' && sudo env DOMAIN='$DOMAIN' CORS_ORIGINS='$CORS_ORIGINS' REPO_DIR='$REMOTE_DIR' bash deploy/bootstrap.sh"

echo
echo "完成。接下来在 Cloudflare 把 $DOMAIN 的 A 记录指向服务器 IP（先 DNS only）。"
