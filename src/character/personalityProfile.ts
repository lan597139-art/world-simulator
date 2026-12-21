/**
 * 人物性格特征数据结构：大五人格 + 品格倾向（七宗罪 / 七美德）。
 *
 * 使用说明：
 * - 大五人格描述的是连续性格特征，不是五种人格类型，高低不直接代表好坏；
 * - 七宗罪与七美德源于宗教伦理传统，不是经过统一科学验证的人格测量维度，
 *   用于人物建模时作为品格与行为参考标签，而不是人格诊断；
 * - 不强制七宗罪与七美德一一对应，也不规定一个人越有美德就越没有对应弱点。
 */

// =====================================================================
// 大五人格
// =====================================================================

export interface BigFiveDim {
  key: string
  label: string
  desc: string
}

/** 五个维度：开放性、尽责性、外向性、宜人性、神经质。 */
export const BIG_FIVE_DIMS: BigFiveDim[] = [
  { key: 'openness', label: '开放与探索', desc: '对新事物、抽象观念、想象与变化的接受程度' },
  { key: 'conscientiousness', label: '自律与执行', desc: '责任感、组织性、计划性与自我约束程度' },
  { key: 'extraversion', label: '社交与表达', desc: '社交主动性、活跃程度、表达倾向与刺激需求' },
  { key: 'agreeableness', label: '合作与共情', desc: '信任、合作、体谅、妥协与人际协调倾向' },
  { key: 'neuroticism', label: '情绪敏感性', desc: '对压力、不确定性、挫折与负面情绪的敏感程度' },
]

export interface BigFiveEntry {
  val: number
  note: string
}

export type BigFiveData = Record<string, BigFiveEntry>

/** 构造新建人物的默认大五人格（各维度取中位示意值，仍由创作者手动调整）。 */
export function createInitialBigFive(): BigFiveData {
  const next: BigFiveData = {}
  for (const dim of BIG_FIVE_DIMS) next[dim.key] = { val: 50, note: '' }
  return next
}

/** 0—100 整数安全化；缺失值回退到 `fallback`。 */
export function normalizeScore(value: unknown, fallback = 50): number {
  if (value === undefined || value === null || value === '') return fallback
  const num = typeof value === 'number' ? value : parseFloat(String(value))
  if (Number.isNaN(num)) return fallback
  return Math.min(100, Math.max(0, Math.round(num)))
}

/** 字符串安全化。 */
function asString(value: unknown): string {
  if (value === undefined || value === null) return ''
  return typeof value === 'string' ? value : String(value)
}

/** 字符串数组安全化：数组保留，字符串转为单元素数组。 */
function asStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return []
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'string' ? item : String(item ?? ''))).filter(Boolean)
  if (typeof value === 'string') return value.trim() ? [value.trim()] : []
  return [String(value)]
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** 归一化大五人格：缺失维度补齐为默认值，不推断、不丢弃未知键。 */
export function normalizeBigFive(raw: unknown): BigFiveData {
  const source: Record<string, any> = isPlainObject(raw) ? { ...raw } : {}
  const next: BigFiveData = {}
  for (const dim of BIG_FIVE_DIMS) {
    const entry: Record<string, any> = isPlainObject(source[dim.key]) ? { ...source[dim.key] } : {}
    next[dim.key] = { val: normalizeScore(entry.val), note: asString(entry.note) }
  }
  return next
}

// =====================================================================
// 品格倾向：七宗罪 / 七美德
// =====================================================================

export interface QualityItem {
  key: string
  traditional: string
  label: string
  desc: string
}

/** 七宗罪：行为弱点与欲望倾向。 */
export const SIN_ITEMS: QualityItem[] = [
  { key: 'pride', traditional: '傲慢', label: '自我优越倾向', desc: '过度强调自身价值、地位或正确性' },
  { key: 'greed', traditional: '贪婪', label: '占有与积累倾向', desc: '倾向于不断获取资源、利益或控制权' },
  { key: 'lust', traditional: '淫欲', label: '感官与欲望驱动', desc: '容易受到感官刺激、亲密欲望或即时满足驱动' },
  { key: 'envy', traditional: '嫉妒', label: '比较与竞争倾向', desc: '容易关注他人的优势、所得与自身差距' },
  { key: 'gluttony', traditional: '暴食', label: '过度摄取倾向', desc: '容易在享受、消费或满足需求时缺乏节制' },
  { key: 'wrath', traditional: '愤怒', label: '对抗与攻击倾向', desc: '容易通过愤怒、冲突或强硬手段表达不满' },
  { key: 'sloth', traditional: '懒惰', label: '逃避与消极倾向', desc: '倾向于回避责任、推迟行动或放弃投入' },
]

/** 七美德：品格优势与行为追求。 */
export const VIRTUE_ITEMS: QualityItem[] = [
  { key: 'humility', traditional: '谦逊', label: '自我认知与克制', desc: '能够认识自身局限，不轻易自我膨胀' },
  { key: 'generosity', traditional: '慷慨', label: '分享与给予', desc: '愿意分享资源、帮助他人' },
  { key: 'chastity', traditional: '贞洁', label: '欲望自律', desc: '能够管理欲望，尊重亲密关系中的边界' },
  { key: 'tolerance', traditional: '宽容', label: '接纳与包容', desc: '能够理解差异，容纳他人的不足' },
  { key: 'temperance', traditional: '节制', label: '自我控制', desc: '能够控制消费、享乐与即时冲动' },
  { key: 'patience', traditional: '忍耐', label: '情绪与压力承受', desc: '能够承受挫折，避免冲动反应' },
  { key: 'diligence', traditional: '勤勉', label: '持续投入', desc: '愿意承担责任，持续推进目标' },
]

export interface QualityEntry {
  /** 表现程度 0—100。 */
  val: number
  /** 常态表现：具体行为标签。 */
  behaviors: string[]
  /** 适用情境：在哪些情况下比较明显。 */
  situations: string[]
  /** 自我认知：人物是否意识到这一倾向。 */
  selfAware: string
  /** 补充说明。 */
  note: string
}

export interface CharacterQualities {
  sins: Record<string, QualityEntry>
  virtues: Record<string, QualityEntry>
}

function createQualityEntries(items: QualityItem[]): Record<string, QualityEntry> {
  const next: Record<string, QualityEntry> = {}
  for (const item of items) {
    next[item.key] = { val: 0, behaviors: [], situations: [], selfAware: '', note: '' }
  }
  return next
}

/** 构造新建人物的默认品格倾向（未评估时为 0，由创作者手动调整）。 */
export function createInitialCharacterQualities(): CharacterQualities {
  return { sins: createQualityEntries(SIN_ITEMS), virtues: createQualityEntries(VIRTUE_ITEMS) }
}

function normalizeQualityGroup(group: unknown, items: QualityItem[]): Record<string, QualityEntry> {
  const groupSource: Record<string, any> = isPlainObject(group) ? { ...group } : {}
  const next: Record<string, QualityEntry> = {}
  for (const item of items) {
    const entry: Record<string, any> = isPlainObject(groupSource[item.key]) ? { ...groupSource[item.key] } : {}
    next[item.key] = {
      val: normalizeScore(entry.val, 0),
      behaviors: asStringArray(entry.behaviors),
      situations: asStringArray(entry.situations),
      selfAware: asString(entry.selfAware),
      note: asString(entry.note),
    }
  }
  // 保留未知键，避免既有资料被静默丢弃。
  for (const [key, value] of Object.entries(groupSource)) {
    if (!(key in next)) next[key] = value
  }
  return next
}

/** 归一化品格倾向：缺失项补齐，保留未知键。 */
export function normalizeCharacterQualities(raw: unknown): CharacterQualities {
  const source: Record<string, any> = isPlainObject(raw) ? { ...raw } : {}
  return {
    sins: normalizeQualityGroup(source.sins, SIN_ITEMS),
    virtues: normalizeQualityGroup(source.virtues, VIRTUE_ITEMS),
  }
}
