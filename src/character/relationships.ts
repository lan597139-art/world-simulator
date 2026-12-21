/**
 * 人物种子编辑器 · 人物关系统一数据源。
 *
 * 人物关系是跨模块共享的事实：01 的亲密关系与家庭成员、03 RN 的核心信任对象、
 * 03 IN 的人脉资源、06 的当前关系状态，本质上是同一批人物关系。本模块提供
 * **唯一**的关系记录结构与归一化逻辑：其他模块只引用这条关系，不再重复填写。
 *
 * 关系记录统一字段（对应需求中的统一结构）：
 * - 关系对象（`name`）
 * - 关系类型（`relationType`）
 * - 当前关系状态（`relationStatus`）
 * - 信任程度（`trust`）
 * - 亲密程度（`intimacy`）
 * - 支持能力（`support`，多值）
 * - 社会关系（`socialRelation`）
 * - 组织关联（`organization`）
 * - 是否属于核心关系（`isCore`）
 * - 补充说明（`note`）
 *
 * 设计约束：
 * - 单选 / 多选一律保存为结构化值，不拼接成文本；
 * - 旧档案中散落在各处的关系字段（`intimateRelations` / `familyMembers` /
 *   `RN.relations` / `IN.connections` / `initial_state.initialRelations`）通过
 *   `collectLegacyRelations` 归一到统一结构，缺失时显示为空，不报错、不推断；
 * - 归一化按「关系对象名称」去重合并，避免同一人物被创建多次。
 */

export interface RelationRecord {
  /** 关系记录 ID。 */
  id: string
  /** 关系对象（人物名称）。 */
  name: string
  /** 关系类型。 */
  relationType: string
  /** 当前关系状态。 */
  relationStatus: string
  /** 信任程度。 */
  trust: string
  /** 亲密程度。 */
  intimacy: string
  /** 支持能力（多值）。 */
  support: string[]
  /** 社会关系。 */
  socialRelation: string
  /** 组织关联。 */
  organization: string
  /** 是否属于核心关系。 */
  isCore: boolean
  /** 补充说明。 */
  note: string
}

// =====================================================================
// 选项目录（预设选项，均允许自定义新增，自定义项保留为独立数据）
// =====================================================================

/** 关系类型。 */
export const RELATIONSHIP_TYPE_OPTIONS = [
  '伴侣',
  '密友',
  '亲属',
  '导师',
  '学生',
  '长期合伙人',
  '盟友',
  '主仆',
  '敌对',
  '其他',
]

/** 当前关系状态。 */
export const RELATIONSHIP_STATUS_OPTIONS = [
  '稳定',
  '疏远',
  '冲突',
  '失联',
  '已结束',
  '未知',
]

/** 信任程度。 */
export const TRUST_OPTIONS = [
  '非常信任',
  '比较信任',
  '一般',
  '缺乏信任',
  '无法信任',
  '未知',
]

/** 亲密程度。 */
export const INTIMACY_OPTIONS = [
  '极亲密',
  '亲密',
  '一般',
  '疏远',
  '无',
  '未知',
]

/** 支持能力（多值）。 */
export const SUPPORT_OPTIONS = [
  '情绪支持',
  '信息与建议',
  '经济支持',
  '专业帮助',
  '行动支持',
  '危机援助',
  '其他',
]

/** 社会关系。 */
export const SOCIAL_RELATION_OPTIONS = [
  '普通社交',
  '利益合作',
  '情感联结',
  '组织隶属',
  '血缘亲属',
  '其他',
]

/** 组织关联。 */
export const ORGANIZATION_LINK_OPTIONS = [
  '同属组织',
  '组织合作',
  '跨组织关联',
  '无组织关联',
  '其他',
]

// =====================================================================
// 基础工具
// =====================================================================

function asString(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value.trim()
  return String(value).trim()
}

function asStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return []
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'string' ? item : String(item ?? ''))).filter(Boolean)
  if (typeof value === 'string') return value.trim() ? [value.trim()] : []
  return [String(value)]
}

function asBoolean(value: unknown): boolean {
  if (value === true) return true
  if (value === 'true' || value === '是' || value === 1 || value === '1' || value === '核心') return true
  return false
}

/** 生成新的关系记录 ID。 */
export function newRelationId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `rel_${Math.random().toString(36).slice(2, 10)}`
}

/** 新建一条空的关系记录。 */
export function createRelationRecord(overrides: Partial<RelationRecord> = {}): RelationRecord {
  return {
    id: newRelationId(),
    name: '',
    relationType: '',
    relationStatus: '',
    trust: '',
    intimacy: '',
    support: [],
    socialRelation: '',
    organization: '',
    isCore: false,
    note: '',
    ...overrides,
  }
}

/** 关系对象名称的归一化键，用于跨模块去重。 */
export function relationNameKey(name: unknown): string {
  return asString(name).replace(/\s+/g, '').toLowerCase()
}

/** 判断关系记录是否为空（除 ID 外所有字段都为空）。 */
export function isBlankRelation(record: RelationRecord | undefined | null): boolean {
  if (!record) return true
  return !asString(record.name) && !asString(record.relationType) && !asString(record.relationStatus)
    && !asString(record.trust) && !asString(record.intimacy) && !asStringArray(record.support).length
    && !asString(record.socialRelation) && !asString(record.organization) && !asString(record.note)
    && !record.isCore
}

/** 归一化单条关系记录，保留未知字段。 */
export function normalizeRelationRecord(raw: unknown, fallbackId = ''): RelationRecord {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  return {
    id: asString(source.id) || fallbackId || newRelationId(),
    name: asString(source.name ?? source.person ?? source.targetName),
    relationType: asString(source.relationType ?? source.type),
    relationStatus: asString(source.relationStatus ?? source.status ?? source.stability),
    trust: asString(source.trust),
    intimacy: asString(source.intimacy),
    support: asStringArray(source.support ?? source.resources),
    socialRelation: asString(source.socialRelation ?? source.identity),
    organization: asString(source.organization ?? source.org),
    isCore: asBoolean(source.isCore ?? source.core ?? source.coreRelation),
    note: asString(source.note ?? source.custom ?? source.subjectiveFeeling ?? source.influenceScope),
  }
}

/** 归一化关系记录列表，按关系对象名称去重合并。 */
export function normalizeRelations(raw: unknown): RelationRecord[] {
  if (!Array.isArray(raw)) return []
  const merged: RelationRecord[] = []
  const index = new Map<string, RelationRecord>()
  raw.forEach((item, i) => {
    const record = normalizeRelationRecord(item, `rel_${i}`)
    const key = relationNameKey(record.name)
    if (!key) {
      merged.push(record)
      return
    }
    const existing = index.get(key)
    if (!existing) {
      index.set(key, record)
      merged.push(record)
      return
    }
    // 同名关系合并：已有字段优先保留，空缺字段由新记录补齐。
    existing.relationType = existing.relationType || record.relationType
    existing.relationStatus = existing.relationStatus || record.relationStatus
    existing.trust = existing.trust || record.trust
    existing.intimacy = existing.intimacy || record.intimacy
    existing.support = Array.from(new Set([...existing.support, ...record.support]))
    existing.socialRelation = existing.socialRelation || record.socialRelation
    existing.organization = existing.organization || record.organization
    existing.isCore = existing.isCore || record.isCore
    existing.note = existing.note || record.note
  })
  return merged
}

// =====================================================================
// 旧档案归一化：把散落在各模块的关系字段提升到统一结构
// =====================================================================

/** 从各模块旧字段中抽取关系记录并归一为统一结构。 */
export function collectLegacyRelations(input: {
  basic?: Record<string, any>
  reality?: Record<string, any>
  initial?: Record<string, any>
}): RelationRecord[] {
  const basic = (input.basic || {}) as Record<string, any>
  const reality = (input.reality || {}) as Record<string, any>
  const initial = (input.initial || {}) as Record<string, any>

  const collected: RelationRecord[] = []

  // 01 · 重要亲密关系对象（标签数组）
  for (const name of asStringArray(basic.intimateRelations)) {
    collected.push(createRelationRecord({
      name,
      relationType: '伴侣',
      relationStatus: '稳定',
      intimacy: '亲密',
    }))
  }

  // 01 · 重要家庭成员（记录列表）
  for (const item of Array.isArray(basic.familyMembers) ? basic.familyMembers : []) {
    collected.push(createRelationRecord({
      name: asString(item.targetName ?? item.name),
      relationType: asString(item.relationType) || '亲属',
      relationStatus: asString(item.relationStatus) || '未知',
      note: asString(item.note),
    }))
  }

  // 03 · RN 核心信任对象（动态关系对象列表）
  const rn = reality.RN || {}
  for (const item of Array.isArray(rn.relations) ? rn.relations : []) {
    const support: string[] = []
    if (asString(item.confide) === '能') support.push('情绪支持')
    if (asString(item.help) === '能') support.push('危机援助')
    if (asString(item.responsibility) === '愿意') support.push('行动支持')
    collected.push(createRelationRecord({
      name: asString(item.name),
      relationType: asString(item.relationType) || '其他',
      relationStatus: asString(item.status) || '未知',
      trust: asString(item.trust) || '未知',
      support,
      isCore: true,
      note: asString(item.note),
    }))
  }

  // 03 · IN 人脉资源（结构化记录）
  const inBox = reality.IN || {}
  const connections = Array.isArray(inBox.records) ? inBox.records.find((r: any) => r && r.key === 'connections') : []
  for (const item of connections && Array.isArray(connections.fields) ? connections.fields : []) {
    collected.push(createRelationRecord({
      name: asString(item.name),
      socialRelation: asString(item.relationType) || '普通社交',
      organization: asString(item.org),
      support: asStringArray(item.resources),
      note: asString(item.influenceScope),
    }))
  }

  // 06 · 人物初始状态 · 当前关系状态
  const initialRelations = Array.isArray(initial.initialRelations) ? initial.initialRelations : []
  for (const item of initialRelations) {
    collected.push(createRelationRecord({
      name: asString(item.person),
      relationType: asString(item.type) || '其他',
      relationStatus: asString(item.stability) || '未知',
      support: asStringArray(item.support),
      note: asString(item.conflict) || asString(item.subjectiveFeeling) || asString(item.custom),
    }))
  }

  return normalizeRelations(collected)
}

/** 空关系列表。 */
export function emptyRelations(): RelationRecord[] {
  return []
}
