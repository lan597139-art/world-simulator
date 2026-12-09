# 远端备份规划：GitHub / Obsidian / Notion

> 状态：**规划完成，尚未实施**（本轮交付设计、接口契约与实施路线，未写入任何远端）。
> 关联：Local-First + PWA（本地版本管理、导入导出、冲突检测）已完成，远端备份是其延伸。

## 1. 目标与范围

在本地优先（IndexedDB）与已有导出能力之上，为本地工作区提供**可选、可恢复、可审计**的
远端备份，支持三类目标：

| 目标 | 用途 | 适合场景 |
| --- | --- | --- |
| GitHub | 版本化、可追溯、可回滚的历史快照 | 长期归档、跨设备恢复、用 Git 做差异比对 |
| Obsidian | 以 Markdown 阅读/检索的本地库 | 以笔记形式查看世界设定、人物、日记 |
| Notion | 团队协作与结构化数据库 | 多人共创、跨平台浏览、表格化管理 |

备份的**核心原则**：

1. **本地优先，远端为副本**：本地是主副本，远端只做冗余；任何远端写入失败都不影响本地。
2. **不改变现有数据模型**：远端备份复用已实现的导出格式，不引入新的本地存储。
3. **凭据由用户持有**：令牌保存在用户侧，服务端只做代理转发，不做长期存储明文。
4. **可恢复、可校验**：每次备份带校验和与版本号，恢复时能检测缺失与冲突。
5. **三类目标抽象统一**：同一套快照管线，多套适配器（Provider）。

## 2. 现状盘点（已具备的能力）

- **本地导出**：`exportLocalWorkspace()` 产出
  `format: "world-simulator-local-workspace"`、`version: 2` 的 JSON，
  含 `drafts / backups / media` 与 FNV-1a `checksum`。
- **本地版本管理**：`LocalDraft.revision`、`LocalBackup.version`、`checksum`，
  备份保留最近 20 份；导入时做冲突检测，冲突不静默覆盖。
- **世界导出 / 导入包**：后端 `/api/worlds/{id}/export`、`/export-package`、
  `/import`、`/import-package`，支持世界级可移植。
- **用户数据导出**：`/api/settings/export` 导出个人资料、偏好、世界与故事项目。
- **开发者级 SQLite 备份**：`backups.py` 将数据库一致性快照打成 ZIP（仅站长可见）。

远端备份应**组合**上述能力，而不是另起一套数据格式。

## 3. 总体架构

```
[浏览器本地工作区 IndexedDB]
        │  exportLocalWorkspace() / 世界导出包
        ▼
  [快照管线 SnapshotPipeline]        ← 归一化、压缩、校验、分块、增量计算
        │  ProviderAdapter
        ▼
  [Provider 抽象]
   ├─ GitHubAdapter   → api.github.com Contents API / Git Data API
   ├─ ObsidianAdapter → 本地 Vault 目录（文件系统）
   └─ NotionAdapter   → api.notion.com v1 Pages / Databases
```

### 3.1 分层职责

- **快照管线（前端）**：把本地数据整理为标准快照，计算校验和、生成版本号、
  支持全量与增量；产出与具体目标无关的中间表示。
- **Provider 适配器（前端）**：把标准快照「写」到目标服务；统一 `write/read/list/delete`
  与错误映射，便于新增目标。
- **凭据管理**：令牌只在发起备份时从用户输入/系统钥匙串读取，用后不写日志。
- **调度与状态**：记录最近备份时间、结果、快照校验和，供 UI 展示与恢复提示。

### 3.2 为什么放在前端（浏览器侧）

本地工作区数据本身就在浏览器内，导出与冲突检测已在前端完成。远端写入由前端直接调用
各平台 API，可避免为「复制一份浏览器数据」额外引入后端存储，也符合本地优先的隐私边界。
后端只保留**已有的**世界级导出/导入与站长级数据库备份，不新增用户级远端代理。

## 4. 标准快照格式

统一扩展现有 `world-simulator-local-workspace` 导出：

```jsonc
{
  "format": "world-simulator-local-workspace",
  "version": 3,              // 3 = 支持远端备份与分块
  "exportedAt": "ISO8601",
  "userId": "...",
  "checksum": "fnv1a-hex",   // 全量校验和
  "drafts": [ ... ],
  "backups": [ ... ],
  "media": [ { ..., "hasBlob": true } ],
  // 远端备份新增：
  "snapshotId": "uuid",      // 每次备份唯一，用于幂等与去重
  "chunks": [ { "id": "c1", "index": 0, "bytes": 1048576 } ]  // 大快照分块
}
```

- `checksum` 沿用 FNV-1a，保证与本地导入冲突检测一致。
- `version: 3` 向后兼容：旧 `version: 2` 仍可导入，只是不含 `chunks`。
- 大快照按固定大小分块，逐块上传，避免单次请求体过大。

## 5. Provider 适配设计

统一接口（TypeScript 形态）：

```ts
interface BackupProvider {
  kind: 'github' | 'obsidian' | 'notion'
  save(snapshot: Snapshot): Promise<BackupRecord>
  restore(record: BackupRecord): Promise<Snapshot>
  list(): Promise<BackupRecord[]>
  remove(id: string): Promise<void>
}
```

### 5.1 GitHub

- **认证**：`Authorization: Bearer <PAT>`；建议使用带 `repo` 权限的细粒度 PAT。
- **存储布局**（仓库内）：
  ```
  world-simulator-backups/
    manifest.json              # 快照清单：snapshotId、时间、校验和、分块列表
    snapshots/
      <snapshotId>/
        full.json              # 全量快照
        full.json.chunk.001
        ...
  ```
- **写入**：优先用 **Git Data API**（`create tree` → `create commit` → `update ref`）
  做原子提交，避免 Contents API 逐文件覆盖导致半写状态；小快照可用 Contents API。
- **幂等**：`snapshotId` 作为提交信息与目录名，重复备份同 id 直接跳过或覆盖为最新。
- **限制与对策**：GitHub 单文件 100 MB、单次提交 1000 文件、API 限流（认证 5000/小时）。
  分块上传 + 压缩（gzip/zstd）控制体积；用 `If-None-Match`/条件请求减少重复传输。
- **恢复**：按 `manifest.json` 拉取 `full.json`，本地校验 `checksum` 后进入冲突检测流程。

### 5.2 Obsidian

- **形态**：Obsidian 的本地库是一个目录（Vault），备份即**把快照内容写成 Markdown/JSON**
  放入 Vault 的指定文件夹。
- **认证**：无远端鉴权；写入本地 Vault 目录（或通过 `file://`/同步盘，如 iCloud/Syncthing/
  坚果云）。若 Vault 在远端同步盘，则等价于「借助同步盘做远端」。
- **存储布局**：
  ```
  <Vault>/WorldSimulator/
    manifest.json
    snapshots/<snapshotId>/
      世界/<世界名>.md
      人物/<人物名>.md
      日记/<日期>.md
      raw/<snapshotId>.json     # 保留原始 JSON，便于无损恢复
  ```
- **写入**：Frontmatter 写入 `snapshotId / exportedAt / checksum / source`，
  正文用 Markdown，附件（图片）放在 `attachments/`。
- **恢复**：优先读 `raw/<snapshotId>.json` 做无损恢复；Markdown 供人工阅读与检索。
- **限制与对策**：文件名需规避非法字符；大量小文件在同步盘上较慢，按世界/人物分目录；
  可选 `.obsidian` 配置不纳入备份。

### 5.3 Notion

- **认证**：`Authorization: Bearer <Notion token>`；使用内部集成令牌，
  目标页需**共享给该集成**（Notion 的授权模型：页面需显式 grant）。
- **形态**：Notion 以 **Page + Database** 组织；备份把快照写入一个「备份数据库」，
  每行一个快照记录，属性含 `snapshotId / exportedAt / checksum / size`，
  正文用页面内容块（或附件）。
- **存储布局**：
  - 根页面 `WorldSimulator Backups`（用户选择或创建）
  - 子数据库 `Snapshots`：每行 = 一次快照
  - 每个快照页面下挂原始 JSON 附件或内容块
- **写入**：`POST /v1/pages` 创建快照页；更新同一 `snapshotId` 时用 `PATCH` 或新建版本。
- **限制与对策**：Notion 有块数量与请求频率限制（约 3 请求/秒）；大快照以
  附件形式上传（需先上传文件拿到 file id）或压缩后拆分多个内容块；
  用 `snapshotId` 做幂等去重。
- **恢复**：按 `Snapshots` 数据库筛选最新可用记录，下载附件并校验 `checksum`。

## 6. 安全与隐私

1. **最小权限**：
   - GitHub 使用仅授予目标仓库的 PAT，不使用全局 token。
   - Notion 集成只授予备份所需的页面，不授予全工作区。
2. **令牌不落日志**：任何日志、错误上报、快照内容都不得包含令牌；前端只在使用时读取。
3. **敏感内容**：世界设定、日记、人物档案可能含个人内容。默认**本地加密**可选：
   - 可选用户口令派生密钥（PBKDF2/Argon2）对 `full.json` 加密后再上传；
   - 恢复时需提供口令，密钥不上传。
4. **校验**：每次上传前后比对 `checksum`；恢复时重新校验，发现篡改/缺失即拒绝导入。
5. **删除安全**：远端删除需二次确认；建议默认只做「保留最近 N 份」，不做自动全清。

## 7. 调度、版本与冲突

- **触发方式**：手动「立即备份」；可选自动（每日/每次保存后节流，如 10 分钟一次）。
- **版本保留**：本地保留最近 20 份；远端按 provider 能力保留，建议 GitHub 保留全部
  （利用 Git 历史），Notion/Obsidian 保留最近 N 份（用户可配）。
- **增量策略**：
  - 计算 `checksum`，与上次备份比较；相同则跳过（幂等）。
  - 变更较小时，按分块做内容寻址（chunk hash）去重，只上传变化块。
- **冲突**：恢复采用与本地导入一致的策略——**冲突不静默覆盖**，展示校验和对比，
  由用户选择「保留本地 / 使用远端 / 两者都留」。

## 8. 恢复与容灾

1. **清单优先**：先拉取 `manifest.json`，获取可用快照列表与校验和。
2. **校验后落地**：下载 → 校验 `checksum` → 进入 `importLocalWorkspace` 冲突检测。
3. **部分恢复**：支持按世界/人物筛选恢复，而非强制全量。
4. **降级**：远端不可用时，本地导出与导入仍完全可用；远端只是副本。

## 9. 前端接口与状态

在现有 `src/services/` 下新增 `remoteBackup.ts`，并在设置页新增「远端备份」区块：

```ts
type ProviderKind = 'github' | 'obsidian' | 'notion'
type BackupConfig = {
  provider: ProviderKind
  target: string              // 仓库名 / Vault 路径 / Notion 页面 ID
  // token 不在状态里长期保存，仅在保存配置时写入并提示用户自行保管
}
type BackupRecord = {
  snapshotId: string
  provider: ProviderKind
  exportedAt: string
  checksum: string
  size: number
  status: 'success' | 'failed' | 'partial'
  message?: string
}
```

- `saveBackupConfig(config)` / `loadBackupRecords()` / `runBackup()` / `restoreBackup(id)`
- 状态持久化：配置存 `localStorage`（令牌建议走系统钥匙串或仅本次会话），
  备份记录存 IndexedDB 的 `localBackupLog`。
- UI：目标选择、连接测试、立即备份、历史列表、恢复、校验结果与错误提示。

## 10. 实施路线（建议顺序）

| 阶段 | 内容 | 验收标准 |
| --- | --- | --- |
| P0 | 快照管线升级：`version: 3`、`snapshotId`、分块、内容寻址去重 | 本地导出仍可被旧版导入；新增字段自洽 |
| P1 | **Obsidian 适配器**（无鉴权、实现最简单） | 备份到 Vault 目录；恢复后 `checksum` 一致；Markdown 可读 |
| P2 | **GitHub 适配器** | 提交成功、`manifest.json` 可读、重复备份幂等、限流错误可读 |
| P3 | **Notion 适配器** | 快照入库、附件上传、恢复校验、授权失败提示清晰 |
| P4 | 调度与保留策略、自动节流备份、保留最近 N 份 | 按配置触发；历史可列可删 |
| P5 | 可选本地加密、部分恢复、设置页完整 UI | 加密恢复需口令；部分恢复不破坏其余数据 |

## 11. 风险与待确认

- **Notion 授权模型**：用户需将页面共享给集成，体验上需引导；待确认是否接受。
- **大快照体积**：媒体（图片）是体积大头。是否纳入远端备份需确认——
  建议默认只备份元数据 + 文本，图片走单独的媒体库（可选）。
- **加密取舍**：端到端加密会限制 Notion 的结构化检索；默认关闭、用户可选开启。
- **多设备并发**：两台设备同时备份可能产生分支；以 `snapshotId` + 校验和做幂等，
  恢复时交由用户裁决，不做自动合并。
- **平台限流**：GitHub/Notion 均有速率限制，需在 UI 明确「备份可能因限流延迟」。

## 12. 本轮结论

远端备份设计已成型：**统一快照管线 + 三类 Provider 适配器**，复用现有导出格式与
冲突检测，不改变本地数据模型，凭据与加密以隐私为先。本轮仅交付本规划，
未接入任何远端写入；待用户确认加密、媒体与 Notion 授权策略后，按 P0–P5 实施。
