/**
 * 人物种子编辑器 · 人物故事线数据结构。
 *
 * 把 05 生命经历、06 人物初始状态、07 运行态与成长合并为一个「人物故事线」入口。
 * 创作者只需要面对一条时间线，不用理解三张独立的时态表；底层仍分开存储：
 *
 * - **种子**：engines / defense_mechanisms / reality_conditions / thought_imprints
 *   ——人物长期怎么想、怎么行动的稳定底色；
 * - **节点状态**：life_history.events（发生了什么）+ deposits（人物如何理解）；
 * - **运行记录**：runtime_state（什么发生了变化）。
 *
 * 故事线本身只保存**组织信息**：节点引用、顺序，以及「进入模拟的位置」。
 * 每个节点在界面上只展示三项：
 * 1. 发生了什么；
 * 2. 人物如何理解；
 * 3. 什么发生了变化（没有变化就留空）。
 *
 * 设计约束：
 * - 故事线是入口，不是新的时态表；不取消「这件事发生在何时、人物当时知道什么」的判断；
 * - 节点按时间排序，进入位置可以是某个节点之前、之后，或首节点之前 / 末节点之后；
 * - 旧档案缺少故事线数据时显示为空，不报错、不推断。
 */

export interface StorylineNodeRef {
  /** 节点 ID（默认等于引用的事件 ID）。 */
  id: string
  /** 引用的生命事件 ID（对应 `life_history.events[].id`）。 */
  eventId: string
  /** 节点名称（默认取事件名称）。 */
  label: string
  /** 时间标识（默认取事件发生时间）。 */
  timeLabel: string
}

export interface StorylineData {
  /** 按时间顺序排列的节点。 */
  nodes: StorylineNodeRef[]
  /**
   * 进入模拟的位置。
   * - `'__before_first__'`：首个节点之前；
   * - `'__after_last__'`：末个节点之后；
   * - 其他值：某个节点 ID，表示在该节点之后进入。
   */
  entryPoint: string
}

/** 进入位置的前置常量。 */
export const ENTRY_BEFORE_FIRST = '__before_first__'
export const ENTRY_AFTER_LAST = '__after_last__'

/** 空故事线。 */
export function emptyStoryline(): StorylineData {
  return { nodes: [], entryPoint: ENTRY_BEFORE_FIRST }
}

function asString(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value.trim()
  return String(value).trim()
}

/** 归一化单个节点引用。 */
export function normalizeNodeRef(raw: unknown, fallbackId = ''): StorylineNodeRef {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const eventId = asString(source.eventId ?? source.id)
  return {
    id: asString(source.id) || eventId || fallbackId,
    eventId,
    label: asString(source.label),
    timeLabel: asString(source.timeLabel),
  }
}

/** 归一化故事线数据，按节点引用去重。 */
export function normalizeStoryline(raw: unknown): StorylineData {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const nodes = Array.isArray(source.nodes) ? source.nodes.map((item, i) => normalizeNodeRef(item, `node_${i}`)) : []
  const seen = new Set<string>()
  const unique = nodes.filter((node) => {
    if (!node.eventId || seen.has(node.eventId)) return false
    seen.add(node.eventId)
    return true
  })
  const entryPoint = asString(source.entryPoint) || ENTRY_BEFORE_FIRST
  return { nodes: unique, entryPoint }
}

/**
 * 从现有生命事件构建故事线节点引用。
 * 每个事件对应一个节点，label / timeLabel 从事件名称与发生时间派生。
 */
export function buildStorylineNodes(events: Record<string, any>[]): StorylineNodeRef[] {
  if (!Array.isArray(events)) return []
  return events
    .map((event) => ({
      id: asString(event.id),
      eventId: asString(event.id),
      label: asString(event.name) || '未命名事件',
      timeLabel: asString(event.startTime),
    }))
    .filter((node) => node.eventId)
}

/** 进入位置的展示文案。 */
export function entryPointLabel(entryPoint: string, nodes: StorylineNodeRef[]): string {
  if (!entryPoint || entryPoint === ENTRY_BEFORE_FIRST) return '首个节点之前'
  if (entryPoint === ENTRY_AFTER_LAST) return '末个节点之后'
  const node = nodes.find((item) => item.id === entryPoint || item.eventId === entryPoint)
  if (!node) return '未选择'
  return `${node.label} 之后`
}
