# Render + Neon + Supabase（不绑卡）

适用于没有 Visa/Mastercard 的情况。前端继续用 Vercel，后端跑在 Render 免费实例，数据库用 Neon 免费 Postgres，上传走 Supabase Storage。

## 1. Neon（Postgres）

1. https://neon.tech 注册（GitHub 登录即可，不要卡）
2. 新建 Project，区域选 `ap-southeast-1`（新加坡）或离你近的
3. 复制连接串，形如：

```
postgresql://neondb_owner:xxxx@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
```

免费额度 0.5GB，够早期使用；连接串里必须带 `sslmode=require`。

## 2. Supabase（对象存储）

1. https://supabase.com 注册，新建 Project（区域与 Neon 一致更好）
2. Storage → New bucket：名称 `creator-assets`，**Public bucket 打开**
3. Project Settings → Storage → S3 access keys：新建一对 Access Key / Secret
4. 记下这些值：

| 变量 | 值 |
|---|---|
| `WS_S3_BUCKET` | `creator-assets` |
| `WS_S3_ENDPOINT` | `https://<project-ref>.supabase.co/storage/v1/s3` |
| `WS_S3_REGION` | 项目区域，如 `ap-southeast-1` |
| `WS_S3_ACCESS_KEY` | 上一步的 Access Key |
| `WS_S3_SECRET_KEY` | 上一步的 Secret |
| `WS_S3_PUBLIC_BASE` | `https://<project-ref>.supabase.co/storage/v1/object/public/creator-assets` |

免费额度 1GB 存储；桶必须是 public，图片才能直接显示。

## 3. Render（后端）

1. https://render.com 注册（GitHub 登录，不要卡）
2. New → Blueprint → 选择本仓库（`render.yaml` 在根目录）
3. 按提示填写 `sync:false` 的变量：

- `DATABASE_URL`：Neon 连接串
- `WS_SETUP_TOKEN`：随机长字符串，例如 `openssl rand -hex 16`
- `WS_S3_*`：上表六个值

4. Apply，等待构建（首次由模型建表并写入种子数据，约 1–3 分钟；PostgreSQL 不重放历史迁移，`schema_migrations` 为空是正常的）
5. 打开 `https://<service>.onrender.com/api/health`，返回 200 即成功

免费实例 15 分钟无访问会休眠，冷启动 30–60 秒；每月 750 小时。

## 4. 前端

Vercel 项目环境变量加一条：

```
VITE_API_BASE_URL=https://<service>.onrender.com
```

重新部署后，前端就指向 Render 后端。若要继续用 `api.psyengine.top`，把该域名的 CNAME 指向 Render 服务地址即可。

## 5. 验证

```bash
curl -fsS https://<service>.onrender.com/api/health
curl -fsS https://<service>.onrender.com/api/ai/status
# 期望 shared_key_enabled=false, server_key_configured=false
```

首次打开站点，用 `WS_SETUP_TOKEN` 初始化站长账号，然后测试：注册、创建世界、上传图片、AI 提取（填自己的 Key）。

## 6. 数据迁移（可选）

本地 SQLite 的旧数据不会自动同步。需要时：

1. 本地导出：`POST /api/admin/backups`（站长权限）生成 zip
2. 线上用同结构导入，或写一次性脚本把表数据从 SQLite 复制到 Postgres

需要我写迁移脚本时再说。

## 7. 注意

- 免费 Postgres 和 Storage 都有额度上限，超出会暂停写入
- Render 免费实例无持久磁盘，所以**不能**把 `WS_STORAGE_BACKEND` 改回 `local`
- Neon 冷启动 + Render 冷启动叠加，首次访问可能 1 分钟以上
