#!/usr/bin/env bash
# 在全新 Ubuntu 22.04（Oracle Always Free ARM）上一次性完成部署。
# 用法（服务器上，root）：
#   sudo DOMAIN=api.example.com CORS_ORIGINS=https://app.example.com bash deploy/bootstrap.sh
# 也可以先放好 deploy/.env 再执行，脚本不会覆盖已有 .env。
set -euo pipefail

REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
DOMAIN="${DOMAIN:-}"
CORS_ORIGINS="${CORS_ORIGINS:-}"

[ "$(id -u)" -eq 0 ] || { echo "请用 sudo 运行" >&2; exit 1; }
[ -d "$REPO_DIR/backend" ] || { echo "找不到仓库：$REPO_DIR" >&2; exit 1; }

echo "== 1/6 安装 Docker =="
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

echo "== 2/6 放行 80/443 =="
if command -v iptables >/dev/null 2>&1; then
  for port in 80 443; do
    if ! iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
      iptables -I INPUT 6 -p tcp --dport "$port" -j ACCEPT || true
    fi
  done
  if ! command -v netfilter-persistent >/dev/null 2>&1; then
    DEBIAN_FRONTEND=noninteractive apt-get update -qq || true
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq iptables-persistent || true
  fi
  netfilter-persistent save >/dev/null 2>&1 || true
fi
echo "别忘了在 Oracle 控制台 Security List 放行 80/443。"

cd "$REPO_DIR/deploy"
mkdir -p data/uploads data/backups
chmod +x backup.sh restore.sh

echo "== 3/6 生成 .env =="
if [ ! -f .env ]; then
  cp .env.example .env
  if [ -n "$DOMAIN" ]; then
    sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" .env
  fi
  if [ -n "$CORS_ORIGINS" ]; then
    sed -i "s|^WS_CORS_ORIGINS=.*|WS_CORS_ORIGINS=$CORS_ORIGINS|" .env
  fi
  SETUP_TOKEN="$(openssl rand -hex 16)"
  sed -i "s|^WS_SETUP_TOKEN=.*|WS_SETUP_TOKEN=$SETUP_TOKEN|" .env
  echo "已生成 deploy/.env；站长初始化令牌：$SETUP_TOKEN"
else
  echo "deploy/.env 已存在，保持不变"
fi

if grep -qE '^DEEPSEEK_API_KEY=.+' .env 2>/dev/null; then
  echo "警告：.env 中存在站长 DEEPSEEK_API_KEY，已强制关闭共享 Key。" >&2
  sed -i "s|^AI_SERVER_KEY_ENABLED=.*|AI_SERVER_KEY_ENABLED=false|" .env
fi

echo "== 4/6 构建并启动 =="
docker compose up -d --build

echo "== 5/6 等待健康检查 =="
ok=0
for _ in $(seq 1 60); do
  if docker compose exec -T api python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)" >/dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 2
done
if [ "$ok" -ne 1 ]; then
  echo "API 未通过健康检查，请查看：docker compose logs api" >&2
  exit 1
fi
echo "API 健康检查通过"

echo "== 6/6 安装每日备份定时器 =="
sed "s|/opt/worldsim|$REPO_DIR|g" systemd/worldsim-backup.service > /etc/systemd/system/worldsim-backup.service
cp systemd/worldsim-backup.timer /etc/systemd/system/worldsim-backup.timer
systemctl daemon-reload
systemctl enable --now worldsim-backup.timer
systemctl start worldsim-backup.service || echo "首次备份失败，检查 deploy/.env 的 R2 配置（未配置时仅本地快照）"

echo
echo "部署完成。下一步："
echo "  1. DNS 把 ${DOMAIN:-你的域名} A 记录指向本机公网 IP（先关 Cloudflare 代理，证书签发后再开）"
echo "  2. 验证：curl -fsS https://${DOMAIN:-你的域名}/api/health"
echo "  3. 验证 AI 边界：curl -fsS https://${DOMAIN:-你的域名}/api/ai/status"
echo "  4. 配好 R2 后把 R2_REMOTE / HEALTHCHECK_PING_URL 写进 deploy/.env 并重跑 ./backup.sh"
