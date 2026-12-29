/**
 * 任意时点状态还原引擎。
 *
 * 核心能力：
 * - **时间轴换算**：把日期、年龄文本换算成同一尺度上可比较的时间键，支持
 *   时间不确定的节点（不强行生成精确日期）；
 * - **生命阶段判定**：阶段年龄范围可配置，不在引擎内写死；
 * - **状态逐步还原**：按时间顺序应用截至时点的结构化状态变化，
 *   不同字段使用各自的更新规则（覆盖 / 追加 / 累加 / 标记），
 *   不做事件文字拼接，也不做数值简单累加；
 * - **来源追溯**：每项变化都记录来源节点，便于查看「状态是如何形成的」；
 * - **快照**：生成可缓存的时点快照，但快照只是缓存，真实数据源始终是节点与种子。
 */
import type { LifeSnapshot, LifeStage, LifeSpan, StateChange, TimelineNode } from './lifeline'

/** 状态分组（与快照各节对应）。 */
export const STATE_GROUPS = [
  'personality',
  'motivation',
  'abilities',
  'cognition',
  'goals',
  'relationships',
  'socialIdentity',
  'resources',
  'other',
] as const

export type StateGroup = (typeof STATE_GROUPS)[number]

/** 把文本日期 / 年龄换算成同一尺度上可比较的时间键。 */
export function timeKeyOf(value: unknown, birthTime: string): number | null {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return null
  const dateMatch = text.match(/^(\d{4})(?:[-/.](\d{1,2}))?(?:[-/.](\d{1,2}))?/)
  if (dateMatch) {
    const year = Number(dateMatch[1])
    const month = dateMatch[2] ? Number(dateMatch[2]) : 1
    const day = dateMatch[3] ? Number(dateMatch[3]) : 1
    if (year > 0) return year * 10000 + month * 100 + day
  }
  const ageMatch = text.match(/^(\d+(?:\.\d+)?)$/)
  if (ageMatch) {
    const age = Number(ageMatch[1])
    if (Number.isFinite(age)) {
      const birthYear = birthYearKey(birthTime)
      // 年龄换算到出生年份之后，与日期键同尺度可比。
      return birthYear + age * 10000
    }
  }
  return null
}

export function birthYearKey(birthTime: string): number {
  const key = timeKeyOf(birthTime, '')
  if (key !== null) return Math.floor(key / 10000) * 10000
  return 0
}

/** 当前年龄（文本）。 */
export function ageAt(cursorTime: string, lifeSpan: LifeSpan): string {
  const cursorKey = timeKeyOf(cursorTime, lifeSpan.birthTime)
  if (cursorKey === null) return ''
  const birthKey = timeKeyOf(lifeSpan.birthTime, '')
  if (birthKey === null) return ''
  const years = Math.floor((cursorKey - birthKey) / 10000)
  return String(Math.max(0, years))
}

/** 根据年龄判定生命阶段；年龄为空时返回空。
 * 区间语义为左闭右开 [minAge, maxAge)；出生阶段用 maxAge = 0 表示「恰好 0 岁」这一时间点，
 * 对 0 单独做闭区间处理，避免 0 岁被下一个阶段的 0 岁下界抢走。 */
export function resolveLifeStage(ageText: string, stages: LifeStage[]): string {
  const age = Number(ageText)
  if (!Number.isFinite(age)) return ''
  for (const stage of stages) {
    const minOk = stage.minAge === null || age >= stage.minAge
    const maxOk = stage.maxAge === null || (stage.maxAge === 0 ? age <= 0 : age < stage.maxAge)
    if (minOk && maxOk) return stage.label
  }
  return stages.length > 0 ? stages[stages.length - 1].label : ''
}

/** 判定时点是否在死亡之后（死后阶段）。 */
export function isPostDeath(cursorKey: number | null, lifeSpan: LifeSpan): boolean {
  if (cursorKey === null) return false
  const deathKey = timeKeyOf(lifeSpan.deathTime, lifeSpan.birthTime)
  return deathKey !== null && cursorKey > deathKey
}

function isBeforeOrEqual(a: number, b: number): boolean {
  return a <= b
}

/** 深拷贝一个值（快照内避免引用共享）。 */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function applyChange(group: Record<string, unknown>, change: StateChange, groupPrefix: string): void {
  // targetField 形如 `personality.O`，分组前缀为 `personality`，写入时取子字段 `O`。
  const field = change.targetField.slice(groupPrefix.length).replace(/^\./, '') || change.targetField
  const existing = group[field]
  switch (change.changeType) {
    case 'set':
      group[field] = clone(change.newValue)
      break
    case 'add':
      if (Array.isArray(existing)) group[field] = [...existing, ...(Array.isArray(change.newValue) ? change.newValue : [change.newValue])]
      else if (typeof existing === 'string' || typeof change.newValue === 'string') {
        group[field] = [existing, change.newValue].filter((item) => item !== undefined && item !== null && item !== '').join('；')
      } else group[field] = change.newValue
      break
    case 'delta':
      const base = Number(existing) || 0
      const delta = Number(change.newValue) || 0
      group[field] = Math.round((base + delta) * 10) / 10
      break
    case 'mark':
      group[field] = change.newValue
      break
    default:
      group[field] = clone(change.newValue)
  }
}

export interface BuildSnapshotOptions {
  lifeSpan: LifeSpan
  cursorTime: string
  nodes: TimelineNode[]
  /** 种子基础值（稳定底色），未发生变化的字段从这里继承。 */
  seed: Record<string, Record<string, unknown>>
}

/**
 * 计算指定时点的完整状态快照。
 *
 * 时序规则：
 * 1. 节点按发生时间排序，时间不确定的节点排在最后；
 * 2. 只应用「发生时间不晚于时点」的节点与状态变化；
 * 3. 各字段按分组使用自己的更新规则；
 * 4. 未发生变化的状态继承种子基础值；
 * 5. 变化列表带来源节点，供追溯。
 */
export function buildSnapshot(options: BuildSnapshotOptions): LifeSnapshot {
  const { lifeSpan, cursorTime, nodes, seed } = options
  const cursorKey = timeKeyOf(cursorTime, lifeSpan.birthTime)

  const staged = nodes
    .map((node) => ({
      node,
      key: timeKeyOf(node.eventTime, lifeSpan.birthTime),
    }))
    .sort((a, b) => {
      // 时间不确定的节点排在明确时点之后；时间键相同按录入顺序稳定。
      if (a.key === null && b.key === null) return 0
      if (a.key === null) return 1
      if (b.key === null) return -1
      return a.key - b.key
    })

  const included = cursorKey === null
    ? staged
    : staged.filter((item) => item.key !== null && isBeforeOrEqual(item.key, cursorKey))

  const groups: Record<StateGroup, Record<string, unknown>> = {
    personality: clone(seed.personality || {}),
    motivation: clone(seed.motivation || {}),
    abilities: clone(seed.abilities || {}),
    cognition: clone(seed.cognition || {}),
    goals: clone(seed.goals || {}),
    relationships: clone(seed.relationships || {}),
    socialIdentity: clone(seed.socialIdentity || {}),
    resources: clone(seed.resources || {}),
    other: clone(seed.other || {}),
  }

  const changes: LifeSnapshot['changes'] = []
  const pendingChanges: LifeSnapshot['pendingChanges'] = []
  const experiences: LifeSnapshot['experiences'] = []

  // 「上一个可比较时点」：当前指针正落在某节点上时取前一个节点时间；
  // 否则取最近一个不晚于指针的节点时间；没有则视为自种子起无任何已生效变化。
  let previousKey: number | null = null
  if (cursorKey !== null && included.length > 0) {
    const lastIncluded = included[included.length - 1]
    if (lastIncluded.key === cursorKey && included.length >= 2) {
      previousKey = included[included.length - 2].key
    } else if (lastIncluded.key !== cursorKey) {
      previousKey = lastIncluded.key
    }
  }

  for (const item of included) {
    const node = item.node
    const nodeChanges = node.stateChanges || []
    for (const change of nodeChanges) {
      const changeKey = timeKeyOf(change.effectiveTime, lifeSpan.birthTime)
      // 生效时间晚于时点的变化不纳入本时点状态。
      if (cursorKey !== null && changeKey !== null && !isBeforeOrEqual(changeKey, cursorKey)) continue
      const first = change.targetField.split('.')[0]
      if (!(STATE_GROUPS as readonly string[]).includes(first)) continue

      // AI 生成、尚未人工确认的变化不参与状态还原，单独列出待确认。
      if (change.confidence !== 'confirmed') {
        pendingChanges.push({
          id: change.id,
          targetField: change.targetField,
          changeType: change.changeType,
          newValue: clone(change.newValue),
          effectiveTime: change.effectiveTime,
          description: change.description,
          sourceNodeId: node.id,
          sourceTitle: node.title,
        })
        continue
      }

      const group = groups[first as StateGroup]
      applyChange(group, change, first)
      changes.push({
        id: change.id,
        targetField: change.targetField,
        changeType: change.changeType,
        newValue: clone(change.newValue),
        effectiveTime: change.effectiveTime,
        description: change.description,
        sourceNodeId: node.id,
        sourceTitle: node.title,
        confidence: change.confidence,
        sincePrevious: changeKey !== null && previousKey !== null && changeKey > previousKey,
      })
    }
    experiences.push({
      id: node.id,
      title: node.title,
      eventTime: node.eventTime,
      timeUncertain: node.timeUncertain,
    })
  }

  const age = cursorKey === null ? '' : ageAt(cursorTime, lifeSpan)
  const stageLabel = resolveLifeStage(age, lifeSpan.stages)
  const alive = cursorKey === null ? true : !isPostDeath(cursorKey, lifeSpan)

  return {
    timeKey: cursorKey ?? 0,
    timeLabel: cursorTime,
    age,
    lifeStage: stageLabel,
    alive,
    experiences,
    personality: groups.personality,
    motivation: groups.motivation,
    abilities: groups.abilities,
    cognition: groups.cognition,
    goals: groups.goals,
    relationships: groups.relationships,
    socialIdentity: groups.socialIdentity,
    resources: groups.resources,
    other: groups.other,
    changes,
    pendingChanges,
    generatedAt: new Date().toISOString(),
  }
}

/** 默认指针：优先出生时间，其次最后一个有明确时间的节点，最后空。 */
export function defaultCursorTime(lifeSpan: LifeSpan, nodes: TimelineNode[]): string {
  if (lifeSpan.birthTime) return lifeSpan.birthTime
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i]
    if (node.eventTime && !node.timeUncertain) return node.eventTime
  }
  return nodes.length > 0 ? nodes[nodes.length - 1].eventTime : ''
}

/** 从种子字段构造快照的种子基础。 */
export function buildSeedBase(
  engines: Record<string, any> | undefined,
  defenseMechanisms: Record<string, any> | undefined,
  realityConditions: Record<string, any> | undefined,
  thoughtImprints: Record<string, any> | undefined,
): Record<string, Record<string, unknown>> {
  const ovtde = (engines && engines.ovtde) || {}
  return {
    personality: {
      O: ovtde.O?.val ?? 50,
      V: ovtde.V?.val ?? 50,
      D: ovtde.D?.val ?? 50,
      E: ovtde.E?.val ?? 50,
      T: ovtde.T?.val ?? 50,
    },
    motivation: {
      dominant: (engines && engines.dominance && (engines.dominance.engines || engines.dominance.mode)) || '',
    },
    abilities: {
      skills: (realityConditions && realityConditions.AN && realityConditions.AN.skills) || '',
    },
    cognition: {
      coreBeliefs: (thoughtImprints && thoughtImprints.coreBeliefs) || '',
      judgment: (thoughtImprints && thoughtImprints.cognitionDominant) || [],
    },
    goals: {},
    relationships: {},
    socialIdentity: {},
    resources: {},
    other: {
      defense: defenseMechanisms ? Object.keys(defenseMechanisms).filter((key) => key.startsWith('L')) : [],
    },
  }
}
