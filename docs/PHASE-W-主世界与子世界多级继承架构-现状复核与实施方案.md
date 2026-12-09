# 世界模拟器｜主世界与子世界多级继承架构：现状复核报告与最小可行实施方案

> 阶段：**现状复核 + 实施方案（待确认）**
> 范围：先复核、后增量，**本次不进行大规模重构、不改动现有数据**。
> 依据：《最后的任务》+《主世界与子世界多级继承架构升级任务书》。

---

## 0. 复核结论速览

现有系统**已经具备扎实的"世界作用域"基础**：所有业务数据都带 `world_id`，各模块可独立编辑；世界本体已实现**单层父子引用关系**（M072 `parent_world_id` + `relation_type`），并有环检测与验收测试。

但**"继承"本身尚未实现**：子世界与父世界之间只有一条引用边，没有任何数据继承、引用、覆盖机制。子世界创建出来是**完全空白的独立世界**，父世界的人物、地点、组织、事件、种子、插画不会进入子世界；系统中也不存在"根世界 / 世界层级 / 继承来源"的概念。

因此本次升级的实质是：**在已有单层父子引用之上，叠加一层"跨世界继承 + 覆盖 + 隔离"的增量能力**，而不是从零建世界层级。

**总体判定：**

| 分类 | 内容 |
|---|---|
| **符合要求** | 世界 CRUD、单层父子关系（M072）、世界种子独立编辑、作品-世界关联、各模块世界作用域隔离 |
| **需要补充** | 根世界/层级/继承来源标识、多级世界树展示、继承读取引擎、各实体继承/覆盖标记、种子继承覆盖语义 |
| **需要调整** | 子世界创建流程（从空白世界→继承型子世界）、各模块查询支持"含继承"视图、子世界改父世界实体→生成本地差异 |
| **尚未实现** | 多级继承读取/合并/覆盖引擎、继承内容来源视图、多级子世界（A-1）实际继承链路、继承链一致性维护 |

---

## 1. 现有项目复核明细

### 1.1 技术栈与结构

- 前端：React 19 + TypeScript + Vite（`src/`，页面在 `src/pages/`，API 在 `src/api/`）。
- 后端：FastAPI + SQLAlchemy + SQLite（`backend/`），共 78 个迁移（`backend/migrations/`，当前最新 M075）。
- 数据模型集中在 `backend/models.py`（2941 行），路由分散在按模块拆分的文件中。
- 官方演示数据：`backend/seed/fanren.json`（《凡人修仙传》），启动时由 `official.py` 导入并锁定。

### 1.2 世界管理

**后端**

- 模型 `World`（`models.py:130`）：`id / name / type / background / product_scene / status / settings / is_official ...`。
- **已有多级基础字段（M072）**：`parent_world_id`（父世界引用）、`relation_type`（`main / alternate / fanfic / derivative`），见 `models.py:154-156`、`models.py:127`。
- 迁移 `m072_world_parallel_relation.py` 已落地，加列 + 索引。
- 路由 `main.py`：
  - `GET/POST /api/worlds`、`GET/PATCH/DELETE /api/worlds/{id}`。
  - `_resolve_world_relation()`（`main.py:242`）校验并归一化父子关系：主世界不可有父、非主世界必须有父、父必须自己拥有或官方、阻止自引用与成环。**这是真实数据约束，不是前端标签。**
  - `create_world`（`main.py:320`）保存 `parent_world_id/relation_type`，并调用 `seed_world`。
- Pydantic：`schemas.py` 的 `WorldBase/WorldCreate/WorldUpdate/WorldResponse` 均带 `parent_world_id / relation_type`。

**前端**

- `src/types/world.ts`：`WorldRelationType` + 四种关系定义，`World` 接口含 `parent_world_id / relation_type`。
- `src/pages/WorldsPage.tsx`：世界列表展示关系徽标与"父世界"名称（`WorldsPage.tsx:274-281`）。
- `src/pages/WorldBuildingPage.tsx`：创建/编辑世界时可选择关系类型与父世界（`WorldBuildingPage.tsx:514-624`），父世界候选来自当前用户可见世界。
- `src/services/worldService.ts`：`createWorld/updateWorld` 透传 `parent_world_id / relation_type`。

**验收证据**：`backend/tests/smoke_world_relation.py` 覆盖创建、回读、非法关系、自引用、成环、列表回读、级联清理，共 14 项检查。

**判定：世界管理 + 单层父子关系 = 符合要求。但仅单层、无继承语义。**

### 1.3 世界种子（世界建设配置）

- 后端 `models.WorldSettings`（`world_settings` 表，`selections / parameters / revision`），路由 `nodes.py:253-312`（GET/PUT `/api/worlds/{id}/settings`、POST `/settings/import`）。
- 新建世界时 `seed_world()`（`nodes.py:76`）自动生成 **8 个分支根节点 + 1 条 TimeSettings**，作为该世界结构骨架。
- 前端 `WorldBuildingPage.tsx` 编辑"世界种子"，`src/services/worldBuildingService.ts` **以后端 `world_settings` 为权威、IndexedDB 为本地缓存**，保存时双向同步。
- 产品配置 `product_config.py:49` 将该页标注为"世界种子编辑"。

**判定：世界种子具备独立编辑能力、数据真实落库。但无继承/补充/覆盖语义（子世界种子与父世界完全独立）。**

### 1.4 作品管理

- 模型 `CreativeWork`（`models.py:2720`）：`scene / work_group（main/side/fanfic/biography）/ world_ids（JSON 多值）/ character_ids / event_ids / relationship_ids / organization_ids / storyline_ids / illustration_ids`。
- **作品类型（work_group）与世界层级分离**：作品类型是独立维度，`world_ids` 只保存引用，不复制内容（`creative_works.py:1-5` 明确"作品只保存元数据与引用"）。
- `creative_works.py`：`create/update/list`，`_validate_links()` 校验关联实体存在且所属世界可访问（`creative_works.py:178-182`）。
- `WorldCurrentWork`（M069，`models.py:2792`）持久化"某用户在某世界的当前工作作品"。
- 前端 `WorksPage.tsx` + `WorkFormModal.tsx`：创建/编辑作品时可选择一个或多个关联世界，并引用所关联世界的人物。

**判定：作品与所属世界关联真实有效，作品类型与世界层级解耦。符合要求。**

### 1.5 人物管理

- 模型 `Character`（`models.py:429`）：`world_id / basic_profile / engines / runtime_state / life_history ...`。**种子设定与运行态分离**（`models.py:442`）。
- `characters.py`：`GET /api/characters?world_id=`、`GET /api/worlds/{id}/characters`、CRUD、`/runtime`。
- 前端 `CharacterListPage.tsx / CharacterBuildingPage.tsx` 按 `worldId` 过滤。

**判定：人物具备世界归属与独立编辑。无继承来源标记。**

### 1.6 世界结构树

- 模型 `WorldNode`（`models.py:278`）：`world_id / work_id / parent_id / branch / node_type / ref_type / ref_id`。
- **M075 作品结构作用域**：`work_id` 为 NULL 表示主世界结构；非空表示某作品的独立结构树，二者共用一张表但隔离。作品结构可通过 `entity_ref + ref_type='world_node'` **引用主世界结构节点**（`nodes.py:56-62`，限制只能引用主世界结构节点）。
- 路由 `nodes.py`：节点 CRUD、防环、`tree=true` 返回树。
- 前端 `WorldStructurePage.tsx`：主世界结构与作品结构两种视图，作品树中可勾选主世界节点建立引用。

**判定：世界结构树具备真实数据与独立编辑。这里的"引用主世界结构"是**作品级**引用，不是**世界级继承**。**

### 1.7 关系与组织

- `Relationship`（`models.py:456`）、`Organization/OrganizationUnit/OrganizationPosition/CharacterAppointment`（`models.py:353-427`），均带 `world_id`。
- `relationships.py`、`orgs.py`：按 `world_id` 过滤、CRUD、组织树。
- 前端 `RelationshipsPage.tsx` 按 `worldId` 过滤。

**判定：世界归属与独立编辑成立。无继承/覆盖标记。**

### 1.8 事件管理

- `Event`（`models.py:721`）带 `world_id`，另有 `EventEntity / EventRelation / EventChoice` 等。
- `events.py`：创建/列表按 `world_id` 过滤。
- 前端 `EventsPage.tsx` 按 `worldId` 过滤。

**判定：世界归属与独立编辑成立。无继承/覆盖标记。**

### 1.9 时间线

- `timeline.py:get_timeline(world_id, ...)` 聚合事件、状态历史（`StateHistory`）、资源交易，全部按 `world_id` 过滤。
- 前端 `UnifiedTimelinePage.tsx` 按 `worldId` 加载。

**判定：时间线具备世界作用域。无历史继承/节点分化语义。**

### 1.10 故事线

- `StoryProject / StorySpace / StoryUnit / StoryChoice / StoryEnding`（`models.py:1103-1247`）全部带 `world_id`，且 `StorySpace` 已支持**平行空间 fork**（`parent_space_id / branch_id / fork_choice_id`）。
- `storyline.py`、`story_tree.py`、`story_threads.py`：全部按 `world_id` 校验与过滤。
- 前端 `StorylinePage.tsx / StoryTreePage.tsx` 按 `worldId` 加载。

**判定：故事线世界独立、且有平行空间概念。但故事线的"平行"是**空间级**分叉，不是**世界级继承**。**

### 1.11 插画

- `WorldIllustration`（`models.py:230`，`world_id`）、`CreatorFolder/CreatorAsset`（`models.py:2854+`，`world_id`）。
- `world_creation.py` 提供插画 CRUD，`creator_assets.py` 提供资产树。
- 前端 `WorldIllustrationPage.tsx / CreatorAssetsPage.tsx` 按 `worldId` 加载。

**判定：插画具备世界归属。无继承来源标记。**

### 1.12 可复用的既有模式

- **覆盖/继承的雏形**：六轴压力对象 `AxisObject` 已实现"世界基础 → 事件层 → 分支层"的**同世界内覆盖**（`axis_objects.py:183-193` `effective_objects`），前端 `AxisObjectsPanel.tsx` 有"继承/在此覆盖/删除不作用于继承对象"的交互。**这是可复用的覆盖语义参考，但其作用域是同一世界内的 event/branch，不是跨父世界。**
- **作品结构引用**：`WorldNode.ref_type='world_node'` 的引用模式，可作为跨世界引用实体的参考。
- **引用而非复制**：`CreativeWork` 的 `world_ids/character_ids/...` 只存引用，是"不复制数据"的现成范式。
- **快照/恢复**：`world_lifecycle.py` 的 `dump_world/import_world` 可做世界级数据迁移与备份，但**不应**用全量复制来实现继承。

---

## 2. 与本次多级继承架构的差距

### 2.1 差距清单

| # | 差距 | 现状 | 目标 | 差距级别 |
|---|---|---|---|---|
| G1 | 根世界标识 | 无 `root_world_id`，只有单层 `parent_world_id` | 每个世界能识别根世界 | 需补充 |
| G2 | 世界层级 | 无 `level` | 能识别世界层级（主=0，子=1，A-1=2…） | 需补充 |
| G3 | 继承来源 | 无 `inherit_scope` / 继承来源记录 | 能识别继承来源与继承范围 | 需补充 |
| G4 | 多级世界树展示 | 前端只有扁平列表 + 关系徽标 | 多级树、标注层级与继承来源 | 需补充/调整 |
| G5 | 继承读取引擎 | **不存在** | 给定世界返回"继承+本地"的有效实体并区分来源 | **尚未实现** |
| G6 | 实体继承/覆盖标记 | 业务表只有 `world_id` | 实体能标记 inherited_from_world_id / 是否本地覆盖 | 需补充 |
| G7 | 子世界创建流程 | 创建即为空白世界（只 seed 骨架） | 创建时可选继承范围，生成继承型子世界 | 需调整 |
| G8 | 种子继承/补充/覆盖 | 子世界种子完全独立 | 子世界种子继承父世界并可补充/覆盖 | 需补充 |
| G9 | 修改隔离 | 子世界与父世界数据不共享，**不存在污染路径，但也因此子世界与父世界脱节** | 子世界修改父世界实体→生成本地差异，不污染父世界 | **尚未实现** |
| G10 | 继承链一致性 | 无 | 父世界归档/删除时子世界继承链有明确处理 | 尚未实现 |
| G11 | 模块查询"含继承" | 各模块只查 `world_id` 本地数据 | 查询接口支持 `include_inherited`，返回合并视图 | 需调整 |

### 2.2 关键风险提示

1. **不要用"全量复制"实现继承**。现有 `dump_world/import_world` 能力存在，若用它做继承会造成数据重复、双向修改不可控，违反任务书硬约束。
2. **不要直接跨世界写父世界数据**。当前子世界与父世界数据物理隔离，**没有污染路径**；一旦引入引用/继承，必须把"写"明确限制在子世界本地（写时复制 / 本地差异），否则会引入污染。
3. **不能破坏现有 3 个已带 parent 的世界**（`worlds` 表当前有 3 条 `parent_world_id` 非空记录，属 M072 已上线数据）。迁移必须向后兼容、可回填。
4. **不要改动作品类型语义**。`work_group` 是作品维度，不得与 `world.level` 混淆。

---

## 3. 分类汇总

### 符合要求（可直接复用，无需改造）

1. 世界基础 CRUD 与权限（`main.py`）。
2. 世界单层父子引用 + 环检测（M072，`main.py:_resolve_world_relation`，`smoke_world_relation.py`）。
3. 世界种子（`world_settings`）后端权威存储与独立编辑。
4. 作品与世界多值关联、作品类型独立于世界层级（M068/M071）。
5. 人物、结构树、关系组织、事件、时间线、故事线、插画的**世界作用域隔离与独立编辑**（全部按 `world_id` 落库与查询）。
6. 同世界内"覆盖"交互范式（AxisObject 的 effective/覆盖）。
7. 作品结构引用主世界结构节点的引用范式（WorldNode `ref_type='world_node'`）。

### 需要补充

1. 世界表新增 `root_world_id / level / inherit_scope`（迁移 M076，向后兼容）。
2. 继承读取引擎（新模块 `world_inheritance.py`）：祖先链、有效实体合并、来源标注。
3. 业务实体的继承/覆盖标记（新增列或复用 JSON `settings`，优先新增列）。
4. 世界树展示 API（`/api/worlds/tree`）与前端多级树组件。
5. 世界种子继承/补充/覆盖语义。
6. 多级子世界创建（A-1 从 A 创建，继承链自动贯通）。

### 需要调整

1. 子世界创建流程：从"空白世界"调整为"继承型子世界"（可选继承范围）。
2. 各模块查询接口：增加 `include_inherited`（默认 `false`，保持现有行为不破坏）。
3. 子世界内修改继承实体：由"跨世界写"改为"生成子世界本地差异（覆盖）"。
4. 世界列表/详情响应：附带层级、根世界、继承来源信息。
5. 访问控制：子世界对父世界数据为"继承读取"权限，写仍仅限本地。

### 尚未实现

1. 多级继承的读取/合并/覆盖引擎（核心，G5/G9）。
2. 子世界"继承内容及来源"视图与交互。
3. 子世界修改隔离的落地机制（G9）。
4. 继承链一致性维护（G10）。

---

## 4. 最小可行的增量升级方案

> 原则：**增量修改、兼容已有数据、复用现有模块、先做能实际使用的部分、分阶段验收。**

### 4.1 第一阶段：核心架构（本次确认后优先实施）

目标：跑通"主世界 → 子世界 → A-1"的多级继承链路，且子世界修改不污染父世界。

**数据库（1 个迁移：M076）**

- `worlds` 增列（均可空、向后兼容）：
  - `root_world_id TEXT`：根世界 ID，主世界 = 自身。
  - `level INTEGER`：世界层级，主世界 = 0，子 = 1，A-1 = 2。
  - `inherit_scope TEXT`（JSON）：继承范围，如 `{"seed": true, "characters": true, "locations": true, "organizations": true, "events": true, "storyline": true, "illustrations": true}`；缺省表示沿用默认。
- 迁移中对存量已有 `parent_world_id` 的世界**自动回填** `root_world_id/level`（沿父链计算），避免历史数据不一致。
- 业务实体增列（仅在需要覆盖的实体上，可先做人物、地点、组织、事件）：
  - `inherited_from_world_id TEXT`（NULL = 本地原创实体）
  - `is_override INTEGER`（0/1，是否为本地覆盖副本）

**后端**

1. **继承引擎 `world_inheritance.py`（新增）**
   - `ancestors(db, world_id) -> [World, ...]`：沿 `parent_world_id` 向上，返回父链（去重、防环）。
   - `root_of(db, world_id) -> World`。
   - `effective_rows(db, model, world_id, include_inherited=True)`：
     - 本地数据（`world_id == 当前世界`）在前；
     - 继承数据（`world_id in 祖先` 且未被本地覆盖）追加，标注 `inherited=true`、`inherited_from_world_id`；
     - 同键（如实体名/ID 相同）时**本地覆盖继承**，返回覆盖后的本地行。
   - `inherit_scope_for(world)`：解析 `inherit_scope`。
   - 复用 `axis_objects.py:effective_objects` 的合并思路，跨世界扩展。
2. **世界创建/更新**（`main.py`）
   - 创建子世界时，根据 `parent_world_id` 自动计算 `root_world_id / level`。
   - 增加 `inherit_scope` 入参（可选），缺省继承父世界全量可继承项。
   - 保留 M072 的全部校验（环检测、权限），不改变既有字段语义。
3. **覆盖写入**
   - 在人物/事件等的更新接口中，若目标实体 `world_id` 属于祖先世界（即继承来的实体），则**不修改原行**，改为在子世界复制一条本地覆盖行（`inherited_from_world_id` 指向原世界、`is_override=1`），再更新本地行。
   - 保证**子世界任何写操作都不触碰父世界数据**。
4. **世界树 API**（`main.py` 或新路由）
   - `GET /api/worlds/tree`：返回当前用户可访问世界按 `parent_world_id` 组成的多级树，节点附带 `level / root_world_id / relation_type`。
5. **各模块"含继承"查询**
   - 人物/事件/关系/组织/地点等列表接口新增 `include_inherited` 查询参数（默认 `false`，**不影响现有调用**）；子世界工作空间前端传 `true`。
   - 时间线、故事线、插画同样支持。
6. **世界种子继承**
   - `world_settings` 读取时，若子世界未本地设置某项，则回退父世界 `world_settings`（标注 `inherited`）；保存时只写子世界本地，形成"继承 + 补充 + 覆盖"。

**前端**

1. `src/types/world.ts`：`World` 增加 `root_world_id / level / inherit_scope`。
2. `WorldsPage.tsx`：展示层级与继承来源；世界卡片支持"从该世界创建子世界"。
3. 新增/调整世界树组件，展示多级结构、层级与继承来源。
4. 各工作空间页面（人物/事件/关系/时间线/故事线/插画）支持"显示继承内容"开关，并标注每条数据的"继承/本地"来源。
5. `WorkFormModal.tsx`：作品创建时可选择已有世界，并提供"从当前世界创建子世界"入口。

**验收**（沿用《凡人修仙传》）

- 创建主世界并完成种子。
- 创建主作品绑定主世界。
- 创建子世界 A，继承主世界人物/事件/背景；在 A 中修改，主世界数据不变。
- 创建子世界 B，验证独立性。
- 从 A 创建 A-1，验证多级继承（A-1 能继承 A，并能穿透到主世界）。
- 验证不同世界作品归属正确、进入不同世界看到独立工作空间。
- 验证继承数据、本地数据、修改内容可区分。

### 4.2 第二阶段：统一现有功能的世界作用域

在第一阶段引擎上，逐模块接入"继承/覆盖"：

| 模块 | 接入内容 |
|---|---|
| 世界种子 | 继承、补充、覆盖（第一阶段已做基础，此阶段完善 UI 与边界） |
| 世界结构树 | 继承父世界结构、独立扩展；子世界结构树默认带父世界节点为引用 |
| 人物管理 | 人物引用、独立人物状态、覆盖机制 |
| 关系与组织 | 继承关系、独立关系与组织、覆盖 |
| 事件管理 | 事件引用、独立事件、事件分支（复用 StorySpace 的 fork 思路） |
| 时间线 | 历史继承、时间节点分化 |
| 故事线 | 世界独立故事线，可引用父世界故事线 |
| 插画 | 世界插画、作品插画，可引用父世界插画 |

### 4.3 第三阶段：作品创建与关联优化

- 作品创建流程：选择作品类型 → 选择所属世界 → 可从当前世界创建子世界 → 自动建立作品-世界关联。
- 一个世界多部作品、一个子世界多部作品均已支持（`world_ids` 多值 + `WorldCurrentWork`）。

### 4.4 实施顺序与依赖

1. M076 迁移 + 世界表字段回填（低风险，独立可验收）。
2. 继承引擎 + 世界树 API（核心）。
3. 覆盖写入（人物/事件优先）。
4. 各模块 `include_inherited`（逐一接入，每接一个即验收）。
5. 前端世界树与继承视图。
6. 种子继承完善。
7. 完整验收测试。

---

## 5. 需用户确认的决策点（确认后再开始实施）

1. **继承范围策略**：默认全量继承父世界可继承内容，还是按模块勾选（人物/事件/地点/组织/种子…）？推荐**默认全量 + 创建时可勾选**。
2. **覆盖实现方式**：推荐**写时复制（copy-on-write）**——子世界首次修改继承实体时复制到本地，后续改本地行，父世界不受影响。是否接受？
3. **子世界是否默认继承父世界的世界种子**？推荐**是，且可覆盖**。
4. **存量 3 个已有 parent 的世界**是否在迁移时自动回填 `root_world_id/level`？推荐**是**。
5. **父世界归档/删除时子世界如何处理**：推荐**继承链标记失效并提示，不自动级联删除子世界**。

---

## 6. 复核依据（关键文件清单）

**后端**

- `backend/models.py`（World 130、WorldSettings 165、WorldIllustration 230、WorldNode 278、Character 429、Relationship 456、Event 721、StoryProject 1103、AxisObject 1482、CreativeWork 2720、WorldCurrentWork 2792）
- `backend/main.py`（世界 CRUD、`_resolve_world_relation` 242、`create_world` 320）
- `backend/nodes.py`（世界结构树、`seed_world`、世界种子 settings）
- `backend/world_creation.py`（地图册、插画集、共创、世界作品、世界社区）
- `backend/creative_works.py`（作品管理与作用域关联）
- `backend/characters.py` / `relationships.py` / `orgs.py` / `events.py` / `timeline.py` / `storyline.py` / `story_tree.py` / `story_threads.py`
- `backend/axis_objects.py`（既有覆盖语义参考）
- `backend/access.py`（世界访问权限）
- `backend/world_lifecycle.py`（快照/恢复，**仅作备份，不用于继承**）
- `backend/migrations/m072_world_parallel_relation.py`、`m075_work_structure_scope.py`
- `backend/tests/smoke_world_relation.py`（M072 验收）

**前端**

- `src/types/world.ts`、`src/services/worldService.ts`、`src/services/worldBuildingService.ts`
- `src/pages/WorldsPage.tsx`、`WorldBuildingPage.tsx`、`WorldStructurePage.tsx`、`WorldIllustrationPage.tsx`、`WorldWorksPage.tsx`、`WorldBackgroundPage.tsx`
- `src/pages/CharacterListPage.tsx`、`RelationshipsPage.tsx`、`EventsPage.tsx`、`UnifiedTimelinePage.tsx`、`StorylinePage.tsx`、`CreatorAssetsPage.tsx`
- `src/components/creation-center/WorkFormModal.tsx`、`src/components/AxisObjectsPanel.tsx`
- `src/api/creativeWorks.ts`、`src/api/worldCreation.ts`、`src/api/structure.ts`
