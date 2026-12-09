# 设置中心与社区社交

本轮在云宝独立工作台迁移完成后，补齐两个全局能力：账号级「设置中心」与内容社区的社交层。两者共用现有认证、SQLite 数据库和用户身份，不引入第二套账号体系，也不关闭权限验证。

## 1. 设置中心

前端入口：

- 全局侧边栏底部「设置」。
- 全局顶栏设置按钮。
- 用户与身份中心的账户区域。
- 路由参数 `?page=settings`，由 `src/App.tsx` 注册为全局页面。

页面文件：`src/pages/SettingsPage.tsx`；样式：`src/styles/settings.css`；API 客户端：`src/api/settings.ts`。

七个分区：

1. **个人资料与偏好**：显示名称、简介（500 字符）、头像符号；用户名不可修改；开发者身份只读。
2. **账户与安全**：账号创建时间、会话数量、修改密码、登录会话列表、撤销其他设备、退出登录。
3. **隐私与权限**：公开资料、展示动态、展示统计、允许关注、允许好友申请、允许小组邀请、允许 AI 使用私人背景、私信权限、陌生人首次私信。
4. **社交资料可见性**：粉丝名单、关注名单、好友名单、动态、个人背景、等级信息六个范围，各自可选「公开（数量+名单）」「仅数量」「完全隐藏」，数量可见与名单可见分离，服务端强制校验。
5. **通知与提醒**：讨论回复、好友申请、新增粉丝、小组动态、系统通知、每周摘要。
6. **使用体验**：中文/英文、跟随系统/浅色/深色、紧凑/舒适/宽松、正文大小、减少动效、操作提示、自动保存草稿。
7. **数据与存储**：世界/人物/事件/作品/日记/公开作品统计、数据库大小、JSON 导出、清除本地界面缓存。
8. **关于与帮助**：版本、API 版本、账号身份、数据位置、文档入口、AI 接入设置。

偏好会写入 `user_settings`；主题、密度、正文大小和减少动效通过 `src/utils/experience.ts` 应用到根元素，登录后自动读取并恢复。语言切换立即作用于工作区，保存后持久化。

### 后端接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/settings` | 读取资料、偏好、隐私、通知、统计、存储 |
| PATCH | `/api/settings` | 局部更新三个 JSON 分区，服务端枚举/布尔校验 |
| GET | `/api/settings/sessions` | 当前账号会话，标记当前设备 |
| DELETE | `/api/settings/sessions/{id}` | 撤销指定会话，不能撤销当前会话 |
| GET | `/api/settings/export` | 导出账号元数据 JSON（不含密码、完整私人正文） |
| GET | `/api/settings/about` | 公开版本与文档信息 |
| PATCH | `/api/auth/profile` | 更新昵称、简介、头像 |
| POST | `/api/auth/change-password` | 校验旧密码，更新后撤销其他会话 |

`app_users` 新增 `bio`、`avatar`；`user_settings` 保存 `preferences`、`privacy`、`notifications` 三个 JSON 字段。迁移：`M043_settings_center.py`。

## 2. 社区社交

社区社交是全局一级页面，与「内容社区」并列，不再从内容社区首页进入。

前端入口：

- 全局侧边栏「创作与体验」中的「社区社交」。
- 路由参数 `?page=community-social`。
- 页面：`src/pages/CommunitySocialPage.tsx`；样式：`src/styles/community-social.css`；API 客户端：`src/api/communitySocial.ts`。

五个标签：

1. **社区动态**：关注动态、好友动态、全社区；讨论、组内帖子、公开作品三种真实来源。
2. **讨论交流区**：话题讨论、经验交流、问题求助、观点交流；分类筛选、搜索、发帖、详情、回复。
3. **兴趣小组**：创建公开/私密小组，加入/退出，组长审批，组内帖子与回复。
4. **关注与发现**：用户搜索、关注/取消关注、粉丝/关注数据、好友申请；也会返回相关讨论和小组。
5. **好友**：好友列表、收到的申请（接受/拒绝）、发出的申请（撤回）、删除好友。

通知入口在页面右上角，支持未读计数与全部已读。

### 后端数据模型

| 表 | 用途 |
| --- | --- |
| `community_topics` / `community_topic_replies` | 讨论与回复 |
| `community_groups` / `community_group_members` | 小组与成员/审批状态 |
| `community_group_posts` / `community_group_replies` | 组内帖子与回复 |
| `community_follows` | 关注关系，唯一约束防重复 |
| `community_friend_requests` | 好友申请，支持 incoming/outgoing |
| `community_friendships` | 双向好友关系，唯一约束 |
| `community_notifications` | 站内互动通知 |

迁移：`M044_community_social.py`。旧的 `community_publications`、评论、收藏接口保持兼容，新社交层使用独立表，不改写公开作品数据。

### 社交资料页 `/users/:userId`

社交资料页与「个人中心」的数据管理功能分离，独立展示一个人的社交身份与关系。

- 路由：`user-profile`（`PageKey`），URL 为 `/users/:userId`；由 `src/App.tsx` 的 `navigateUser(userId)` 写入地址并切换页面，`popstate` 同步。
- 页面：`src/pages/UserProfilePage.tsx`；共享布局：`src/components/social/SocialProfileView.tsx`；弹层：`src/components/social/SocialProfileSheet.tsx`。
- 统一跳转组件：`src/components/social/UserLink.tsx`，头像与昵称点击都跳转真实用户 ID（`/users/:userId`），用于粉丝/关注/好友列表、评论区、动态、私信、作品作者与推荐用户。
- 六部分布局：**身份 / 社交数据 / 社交关系 / 等级身份 / 社交操作 / 公开内容**。
- 资料接口只返回社交口径的统计数量与等级**称号**，不返回经验数值、升级距离、用户画像分析等内部数据；完整等级进度只在个人中心，通过 `GET /api/social/users/{id}/levels` 提供。
- 私信权限：好友始终可发；对方 `dm_permission=everyone` 时任何人可发；对方 `dm_permission=followers` 时粉丝可发；`allow_stranger_dm` 开启时陌生用户可发送第一条私信。陌生人发起时 `GET /api/social/users/{id}/peer` 提供最小卡片。
- 动态正文中的 `#标签` 自动解析为 `tags`，前端渲染为可点击话题并支持按标签筛选讨论。

### 权限与隐私

- 除 `/api/community/public*` 与 `/api/settings/about` 外，社交接口均要求登录。
- 被关注者关闭 `allow_follow` 时，关注请求返回 403。
- 被申请者关闭 `allow_friend_requests` 时，好友申请返回 403。
- **社交资料可见性**由服务端强制：粉丝/关注/好友/动态名单在 `count_only` 或 `hidden` 时返回 `can_view=false` 且 `items` 为空，直接请求也拿不到名单；计数按「仅数量」或「完全隐藏」分别隐藏或置空。动态、个人背景、等级信息同样按各自的可见性控制。
- 私密小组非成员不能读取组内帖子；加入后进入 `pending`，组长审批后成为成员。
- 只有组长可审批成员；只有作者可删除自己的讨论。
- 通知只发给被关注者、被回复者、被申请者与小组成员，不泄露私人日记、记忆或云宝工作台内容。
- 设置与社交逻辑都不依赖 `WS_AUTH_DISABLED`；该变量只用于既有单用户回归套件。

## 3. 验证

- `backend/tests/smoke_settings_community.py`：27 项，覆盖设置读写、非法值、隐私限制、讨论/回复、小组/审批、关注、好友申请、通知、会话、导出与关于。
- `backend/tests/smoke_social_profile_visibility.py`：24 项，覆盖社交资料不泄露内部数据、可见性三态与服务端名单校验、关系状态、陌生人私信与拉黑。
- `backend/tests/smoke_social_hashtags.py`：6 项，覆盖动态 `#标签` 解析与讨论标签筛选。
- 已加入 `backend/tests/run_all.sh`；该脚本会跑完全部套件后汇总，并列出失败/缺失套件（不会因单一套件中断）。全量基线为 917 项通过，仅保留既有的 `smoke_persona_instances`、`smoke_phase_n1_m1`、`smoke_collaboration` 历史失败与缺失的 `smoke_billing` 引用。
- 前端以 `vite build` 与 `tsc --noEmit` 为权威检查，二者均通过；`npm run lint` 0 error。
- 浏览器端验收用 Playwright（系统 Chrome）逐项核对 8 条标准，共 19 项检查全部通过：资料页无内部数据泄露、六部分布局、用户链接跳转 `/users/:userId`、可见性设置、未授权名单直接请求被拒、关系状态按钮、陌生人私信对话框。截图位于 `/tmp/social_verify/`。
- 迁移演练：`cd backend && ../venv/bin/python migrations/rehearse.py`。
