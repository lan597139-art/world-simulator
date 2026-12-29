/**
 * 人物生命线数据结构（重构后的核心模型）。
 *
 * 把「05 生命经历 / 06 初始状态 / 07 运行态与成长」合并为一条**完整生命线**：
 * 出生 → 童年 → 少年 → 青年 → 壮年 → 中年 → 中老年 → 老年 → 死亡 → 死后。
 *
 * 设计原则：
 * - **一条连续时间轴**：生命阶段只是轴上的分段标签，不是独立档案模块；
 * - **时间轴连续，故事节点离散**：节点落在轴上，指针可停在任意时刻（含两节点之间）；
 * - **种子与经历分离**：种子（engines / defense_mechanisms / reality_conditions /
 *   thought_imprints）是人物基础底色，不是故事节点；
 * - **状态按时间还原**：任意时点的状态由「截至该时点已确认的变化」逐步推导，
 *   不同字段有各自的更新规则，不做文字拼接或数值简单累加。
 *
 * 存储位置（全部落在已有 JSON 列，无需新增表字段）：
 * - `life_history.life_span`：生命范围与可配置阶段；
 * - `life_history.lifeline`：节点、时间指针、快照缓存；
 * - `initial_state` / `runtime_state`：兼容保留，迁移后由快照引擎接管。
 */

/** 生命阶段：时间轴上的一段标签，年龄范围可配置，不写死。 */
export interface LifeStage {
  id: string
  label: string
  /** 起始年龄（含）。 */
  minAge: number | null
  /** 结束年龄（不含）。 */
  maxAge: number | null
}

/** 完整生命范围。 */
export interface LifeSpan {
  /** 出生时间：文本（如「2000 年」「2000-03」）。 */
  birthTime: string
  /** 死亡时间：文本；为空表示尚未死亡。 */
  deathTime: string
  /** 死后阶段终止时间：可选；为空表示死后影响可无限延伸。 */
  posthumousEndTime: string
  /** 可配置生命阶段。 */
  stages: LifeStage[]
}

/** 结构化状态变化：记录一次状态改动及其来源，支持追溯。 */
export interface StateChange {
  id: string
  /** 目标字段，如 `personality.O`、`cognition.coreBeliefs`、`abilities.skills`。 */
  targetField: string
  /** 更新规则：set 覆盖 / add 追加 / delta 数值累加 / mark 标记。 */
  changeType: 'set' | 'add' | 'delta' | 'mark'
  /** 变更前的值（必要时保留，便于对比）。 */
  previousValue?: unknown
  /** 变更后的值。 */
  newValue: unknown
  /** 生效时间（故事内时间，文本）。 */
  effectiveTime: string
  /** 记录时间（现实记录时间）。 */
  recordedTime: string
  /** 确认程度：AI 生成需人工确认。 */
  confidence: 'confirmed' | 'pending'
  /** 变更说明。 */
  description: string
}

/** 生命线节点：一条离散经历，落在时间轴上。 */
export interface TimelineNode {
  id: string
  /** 节点标题（事件名称）。 */
  title: string
  /** 发生时间（文本；可为日期或年龄）。 */
  eventTime: string
  /** 结束时间（持续性事件；为空表示一次性事件）。 */
  eventEndTime: string
  /** 事件发生时间是否不确定；不确定时不强行生成精确日期。 */
  timeUncertain: boolean
  /** 事件类别。 */
  eventCategory: string
  /** 客观事件经过。 */
  eventDescription: string
  /** 事件领域（多选）。 */
  domain: string[]
  /** 事件极性。 */
  polarity: string
  /** 事件强度。 */
  intensity: string
  /** 发生地点。 */
  location: string
  /** 人物当时年龄。 */
  age: string
  /** 人生阶段。 */
  lifeStage: string
  /** 相关人物。 */
  relatedCharacters: string

  // —— ② 人物如何理解 ——
  /** 当时知道什么。 */
  knowledgeAtTheTime: string
  /** 当时如何理解和判断。 */
  subjectiveUnderstanding: string
  /** 当时的主观体验。 */
  subjectiveExperience: string
  /** 后来是否产生新的理解。 */
  laterUnderstanding: string
  /** 认知补充。 */
  cognitionCustom: string

  // —— ③ 什么发生了变化 ——
  /** 直接结果。 */
  directResult: string
  /** 对现实生活的影响。 */
  lifeImpact: string
  /** 对关系的影响。 */
  relationshipImpact: string
  /** 对价值观与信念的影响。 */
  beliefImpact: string
  /** 是否形成长期影响。 */
  longTermImpact: string
  /** 相关后续事件。 */
  followUpEvents: string
  /** 结果补充。 */
  resultCustom: string
  /** 结构化状态变化。 */
  stateChanges: StateChange[]

  // —— 元信息 ——
  /** 来源：manual 手动 / import 导入 / simulation 模拟生成。 */
  source: string
  /** 关联的世界事件 ID（导入来源）。 */
  sourceEventId: string
  /** 关联的其他节点 ID。 */
  relatedNodeIds: string[]
  /** 创建 / 更新时间。 */
  createdAt: string
  updatedAt: string
}

/** 生命线数据。 */
export interface LifelineData {
  nodes: TimelineNode[]
  /** 当前时间指针（交互态，不是人物永久经历）。 */
  entryTime: string
  /** 快照缓存：时间键 → 快照。仅作缓存，非唯一真实数据源。 */
  snapshots: Record<string, LifeSnapshot>
}

/** 任意时点状态快照。 */
export interface LifeSnapshot {
  /** 时间键（可比较的数值）。 */
  timeKey: number
  /** 时点文本。 */
  timeLabel: string
  /** 当前年龄。 */
  age: string
  /** 当前生命阶段。 */
  lifeStage: string
  /** 是否已死亡。 */
  alive: boolean
  /** 截至该时点的经历（节点摘要）。 */
  experiences: Array<{ id: string; title: string; eventTime: string; timeUncertain: boolean }>
  /** 人格结构。 */
  personality: Record<string, unknown>
  /** 动力状态。 */
  motivation: Record<string, unknown>
  /** 能力与经验。 */
  abilities: Record<string, unknown>
  /** 认知与信念。 */
  cognition: Record<string, unknown>
  /** 目标与动机。 */
  goals: Record<string, unknown>
  /** 人际关系。 */
  relationships: Record<string, unknown>
  /** 社会身份。 */
  socialIdentity: Record<string, unknown>
  /** 物质资源。 */
  resources: Record<string, unknown>
  /** 其他已形成的产物。 */
  other: Record<string, unknown>
  /** 状态变化（截至该时点已生效的结构化变化，用于对比与追溯）。 */
  changes: Array<{
    id: string
    targetField: string
    changeType: StateChange['changeType']
    newValue: unknown
    effectiveTime: string
    description: string
    sourceNodeId: string
    sourceTitle: string
    /** 确认程度；仅已确认的变化参与状态还原。 */
    confidence: StateChange['confidence']
    /** 该变化是否发生在上一个可比较时点之后（用于「与上一时点相比」的对比）。 */
    sincePrevious: boolean
  }>
  /** 尚未人工确认的状态变化（AI 生成，不参与状态还原，仅提示待处理）。 */
  pendingChanges: Array<{
    id: string
    targetField: string
    changeType: StateChange['changeType']
    newValue: unknown
    effectiveTime: string
    description: string
    sourceNodeId: string
    sourceTitle: string
  }>
  /** 生成时间。 */
  generatedAt: string
}

/** 默认生命阶段（年龄范围可配置，不在组件内写死）。 */
export const DEFAULT_LIFE_STAGES: LifeStage[] = [
  { id: 'birth', label: '出生', minAge: null, maxAge: 0 },
  { id: 'childhood', label: '童年', minAge: 0, maxAge: 12 },
  { id: 'adolescence', label: '少年', minAge: 12, maxAge: 18 },
  { id: 'youth', label: '青年', minAge: 18, maxAge: 35 },
  { id: 'prime', label: '壮年', minAge: 35, maxAge: 50 },
  { id: 'middle', label: '中年', minAge: 50, maxAge: 65 },
  { id: 'late_middle', label: '中老年', minAge: 65, maxAge: 75 },
  { id: 'old', label: '老年', minAge: 75, maxAge: null },
  { id: 'death', label: '死亡', minAge: null, maxAge: null },
  { id: 'posthumous', label: '死后', minAge: null, maxAge: null },
]

/** 空生命范围。 */
export function emptyLifeSpan(): LifeSpan {
  return {
    birthTime: '',
    deathTime: '',
    posthumousEndTime: '',
    stages: DEFAULT_LIFE_STAGES.map((stage) => ({ ...stage })),
  }
}

/** 空生命线。 */
export function emptyLifeline(): LifelineData {
  return { nodes: [], entryTime: '', snapshots: {} }
}

function asString(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value.trim()
  return String(value).trim()
}

function asNumberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

/** 归一化单个生命阶段。 */
export function normalizeLifeStage(raw: unknown, fallbackId = ''): LifeStage {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  return {
    id: asString(source.id) || fallbackId,
    label: asString(source.label),
    minAge: asNumberOrNull(source.minAge),
    maxAge: asNumberOrNull(source.maxAge),
  }
}

/** 归一化生命范围；缺失阶段时使用默认阶段，保证旧档案也能打开。 */
export function normalizeLifeSpan(raw: unknown): LifeSpan {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const stages = Array.isArray(source.stages) && source.stages.length > 0
    ? source.stages.map((item, i) => normalizeLifeStage(item, `stage_${i}`))
    : DEFAULT_LIFE_STAGES.map((stage) => ({ ...stage }))
  return {
    birthTime: asString(source.birthTime),
    deathTime: asString(source.deathTime),
    posthumousEndTime: asString(source.posthumousEndTime),
    stages,
  }
}

/** 归一化单个状态变化。 */
export function normalizeStateChange(raw: unknown, fallbackId = ''): StateChange {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const changeType = ['set', 'add', 'delta', 'mark'].includes(source.changeType) ? source.changeType : 'set'
  const confidence = source.confidence === 'pending' ? 'pending' : 'confirmed'
  return {
    id: asString(source.id) || fallbackId,
    targetField: asString(source.targetField),
    changeType: changeType as StateChange['changeType'],
    previousValue: source.previousValue,
    newValue: source.newValue,
    effectiveTime: asString(source.effectiveTime),
    recordedTime: asString(source.recordedTime),
    confidence,
    description: asString(source.description),
  }
}

/** 归一化单个节点。 */
export function normalizeNode(raw: unknown, fallbackId = ''): TimelineNode {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const nodeId = asString(source.id) || fallbackId
  const domain = Array.isArray(source.domain) ? source.domain.map(asString).filter(Boolean) : []
  const relatedNodeIds = Array.isArray(source.relatedNodeIds) ? source.relatedNodeIds.map(asString).filter(Boolean) : []
  return {
    id: nodeId,
    title: asString(source.title) || asString(source.name) || '未命名事件',
    eventTime: asString(source.eventTime) || asString(source.startTime),
    eventEndTime: asString(source.eventEndTime) || asString(source.endTime),
    timeUncertain: Boolean(source.timeUncertain),
    eventCategory: asString(source.eventCategory),
    eventDescription: asString(source.eventDescription) || asString(source.facts),
    domain,
    polarity: asString(source.polarity),
    intensity: asString(source.intensity),
    location: asString(source.location),
    age: asString(source.age),
    lifeStage: asString(source.lifeStage),
    relatedCharacters: asString(source.relatedCharacters) || asString(source.relatedPeople),

    knowledgeAtTheTime: asString(source.knowledgeAtTheTime),
    subjectiveUnderstanding: asString(source.subjectiveUnderstanding) || asString(source.cognition),
    subjectiveExperience: asString(source.subjectiveExperience),
    laterUnderstanding: asString(source.laterUnderstanding),
    cognitionCustom: asString(source.cognitionCustom),

    directResult: asString(source.directResult),
    lifeImpact: asString(source.lifeImpact),
    relationshipImpact: asString(source.relationshipImpact),
    beliefImpact: asString(source.beliefImpact),
    longTermImpact: asString(source.longTermImpact),
    followUpEvents: asString(source.followUpEvents),
    resultCustom: asString(source.resultCustom),
    stateChanges: Array.isArray(source.stateChanges)
      ? source.stateChanges.map((item, i) => normalizeStateChange(item, `sc_${nodeId}_${i}`))
      : [],

    source: asString(source.source) || 'manual',
    sourceEventId: asString(source.sourceEventId) || asString(source.source_event_id),
    relatedNodeIds,
    createdAt: asString(source.createdAt),
    updatedAt: asString(source.updatedAt),
  }
}

/** 归一化生命线数据。 */
export function normalizeLifeline(raw: unknown): LifelineData {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const nodes = Array.isArray(source.nodes) ? source.nodes.map((item, i) => normalizeNode(item, `node_${i}`)) : []
  const snapshots = typeof source.snapshots === 'object' && source.snapshots && !Array.isArray(source.snapshots)
    ? (source.snapshots as Record<string, LifeSnapshot>)
    : {}
  return {
    nodes,
    entryTime: asString(source.entryTime),
    snapshots,
  }
}

/** 从旧的 `events[]` 构建节点（迁移用，保留全部原文字段）。 */
export function buildNodesFromEvents(events: Record<string, any>[]): TimelineNode[] {
  if (!Array.isArray(events)) return []
  return events.map((event) => {
    const id = asString(event.id) || `node_${Date.now()}_${Math.random().toString(16).slice(2)}`
    const now = new Date().toISOString()
    return normalizeNode({
      ...event,
      id,
      title: event.name,
      eventTime: event.startTime,
      eventEndTime: event.endTime,
      eventDescription: event.facts,
      relatedCharacters: event.relatedPeople,
      source: event.source || 'manual',
      sourceEventId: event.source_event_id || event.sourceEventId,
      createdAt: event.createdAt || now,
      updatedAt: event.updatedAt || now,
    }, id)
  }).filter((node) => node.id)
}
