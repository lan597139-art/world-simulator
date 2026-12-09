# 零成本部署包（Oracle Always Free + Cloudflare Pages + R2 备份）

这套文件把现有项目部署成：**前端 Cloudflare Pages + 后端 Oracle 免费 VM（Docker + SQLite）+ R2 异地备份**，站长不提供 AI Key，AI 全部由访客自带。

> 零成本只覆盖海外部署。国内"备案 + 可用工具站"不存在零成本方案（域名与境内服务器是硬支出）。

**没有 Visa/Mastercard、无法注册 Oracle？** 走不绑卡方案：Render + Neon + Supabase，见 [`render-setup.md`](./render-setup.md)。

## 0. 你会得到什么

| 组件 | 位置 | 费用 |
|---|---|---|
| 前端 | Cloudflare Pages（`*.pages.dev` 或自有域名） | $0 |
| 后端 API | Oracle Cloud Always Free（东京/大阪/首尔） | $0 |
| 数据库 | SQLite（`deploy/data/worlds.db`） | $0 |
| 上传文件 | 同一块 200G 存储 | $0 |
| 异地备份 | Cloudflare R2（10G 免费） | $0 |
| 告警 | healthchecks.io（免费） | $0 |

代价：单机、无 SLA、大陆访问慢；Oracle 可能回收长期闲置实例，务必保留备份。

## 1. 准备

1. **Oracle Cloud 账号**：注册 Always Free，创建实例：
   - Shape：`VM.Standard.A1.Flex`，2 OCPU / 12 GB（ARM）
   - 镜像：Ubuntu 22.04
   - 分配公网 IPv4
2. **域名**：一个 API 子域名，如 `api.example.com`（可用 Cloudflare 管理 DNS）。
3. **Cloudflare R2**：创建 bucket（如 `worldsim-backups`），记下 Access Key / Secret / Endpoint。
4. **healthchecks.io**：创建每日检查，记下 ping URL。

## 2. 服务器初始化

Oracle 控制台 → 实例所在 VCN → Security List → 放行入站 `22/80/443`。

登录服务器后（Oracle 的 Ubuntu 镜像自带 iptables 规则，需要额外放行）：

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo apt-get update && sudo apt-get install -y iptables-persistent
sudo netfilter-persistent save

# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"   # 重新登录生效
```

## 3. 部署后端

最快路径是在本地仓库直接推送并自动部署（服务器只需能 SSH 登录）：

```bash
chmod +x deploy/bootstrap.sh deploy/push-to-server.sh
./deploy/push-to-server.sh ubuntu@<公网IP>
# 或指定域名与前端来源
DOMAIN=api.psyengine.top CORS_ORIGINS=https://world-simulator-elht.vercel.app \
  SSH_KEY=~/.ssh/oracle.key ./deploy/push-to-server.sh ubuntu@<公网IP>
```

脚本会打包仓库（自动排除 `node_modules`、`venv`、`.env`、本地数据库与上传、设计稿目录），上传到 `/opt/worldsim`，然后执行 `deploy/bootstrap.sh`：装 Docker、放行 80/443、生成 `.env`、构建启动、健康检查、安装每日备份定时器。

> 首次部署不会带上本地开发数据库和上传文件（`backend/world_simulator.db`、`backend/uploads`），线上是全新库。需要迁移旧内容时，部署完成后再单独拷贝。

如果不方便推送，也可以手动执行下面的步骤。

### 手动部署

```bash
sudo mkdir -p /opt/worldsim
sudo chown "$USER" /opt/worldsim
git clone <你的仓库地址> /opt/worldsim
cd /opt/worldsim/deploy

cp .env.example .env
nano .env        # 必改：DOMAIN、WS_CORS_ORIGINS、WS_SETUP_TOKEN
                 # 必须确认：AI_SERVER_KEY_ENABLED=false，且没有 DEEPSEEK_API_KEY

mkdir -p data/uploads data/backups
docker compose up -d --build
docker compose ps
docker compose logs -f api
```

DNS：把 `api.example.com` 的 A 记录指向实例公网 IP（先关闭 Cloudflare 代理，等证书签发成功后再按需开启）。

验证：

```bash
curl -fsS https://api.example.com/api/health
curl -fsS https://api.example.com/api/ai/status
# 期望：shared_key_enabled=false, server_key_configured=false
```

Caddy 会自动申请并续期 HTTPS 证书。

## 4. 前端（Cloudflare Pages）

1. Pages → Connect to Git → 选择仓库。
2. 构建命令：`npm run build`；输出目录：`dist`。
3. 环境变量：`VITE_API_BASE_URL=https://api.example.com`、`NODE_VERSION=22`。
4. 绑定自定义域名后，把该域名填进后端 `.env` 的 `WS_CORS_ORIGINS`，然后 `docker compose up -d` 重启。

`public/_redirects` 已处理 SPA 回退（`/* /index.html 200`）。

## 5. 备份（必做）

安装 rclone 并配置 R2：

```bash
curl https://rclone.org/install.sh | sudo bash
rclone config
# n → 名称 r2 → storage: s3 → provider: Cloudflare → 填 Access Key / Secret
# endpoint: https://<account_id>.r2.cloudflarestorage.com
rclone lsd r2:
```

在 `deploy/.env` 里填：

```
R2_REMOTE=r2:worldsim-backups
HEALTHCHECK_PING_URL=https://hc-ping.com/xxxxxxxx
BACKUP_KEEP_DAYS=30
```

先手动跑一次：

```bash
chmod +x deploy/backup.sh deploy/restore.sh
./deploy/backup.sh
```

启用每日定时：

```bash
sudo cp deploy/systemd/worldsim-backup.service deploy/systemd/worldsim-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now worldsim-backup.timer
sudo systemctl start worldsim-backup.service
journalctl -u worldsim-backup -n 50 --no-pager
```

在 R2 上开启 **对象版本控制** 并配置生命周期（如 90 天过期），避免无限增长。

恢复演练（每月一次）：

```bash
./deploy/restore.sh                       # 自动用最新快照
./deploy/restore.sh deploy/data/backups/worlds-20250101-033000.db
```

上传文件恢复：

```bash
rclone sync r2:worldsim-backups/uploads/ deploy/data/uploads/
```

## 6. 上线检查清单

- [ ] `.env` 无 `DEEPSEEK_API_KEY`，`AI_SERVER_KEY_ENABLED=false`
- [ ] `/api/ai/status` 显示未启用站长 Key
- [ ] `https://api.../api/health` 200
- [ ] 前端能登录/注册（`WS_SETUP_TOKEN` 初始化站长后记得改掉或留空）
- [ ] `WS_CORS_ORIGINS` 只包含你的前端域名
- [ ] 备份手动跑通 + systemd timer 已启用 + healthchecks 有 ping
- [ ] 做过一次 restore 演练
- [ ] 上传一张图片，确认 `/uploads/...` 可访问
- [ ] 确认 `deploy/data/` 不会被提交到 Git

## 7. 常见问题

**Caddy 证书签不下来**：DNS 未生效、80/443 未放行、Cloudflare 代理开启但源站证书未就绪。先用 DNS only。

**容器起不来**：`docker compose logs api`；多数是 `.env` 缺少 `WS_SETUP_TOKEN` 或数据库目录权限。

**磁盘满**：上传文件在 `deploy/data/uploads`；备份快照会按 `BACKUP_KEEP_DAYS` 清理，R2 生命周期要单独配。

**Oracle 回收实例**：Always Free 闲置资源可能被回收；保持一定访问量，并确保 R2 备份可用，重建时 `git clone + docker compose up -d` 即可。

## 8. 成本边界

免费额度以官方为准：Oracle Always Free、Cloudflare Pages、R2 10G、healthchecks 免费档。超出后按量计费，长期稳定仍建议预留每月 $5–10 的余量。
