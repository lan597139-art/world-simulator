/**
 * 人物种子编辑器 · 人格动力结构（模块 02）数据结构。
 *
 * 本模块是「五引擎动力画像」的单一事实来源：引擎展示信息、行为 / 压力选项目录、
 * 跨引擎优先反应选项，以及旧档案的兼容归一化。
 *
 * 设计约束：
 * - 五个引擎滑动条（`val`）仍由创作者**手动**决定，行为选项不会根据勾选数量
 *   自动推导或改写引擎分数。
 * - 行为与压力选项是创作者对人物的设定，保存为结构化字符串数组，不拼接成文本。
 * - 新增字段全部落在既有 `engines` JSON（`ovtde` / `dominance`）内，不改动数据库
 *   字段与保存接口。
 * - 旧人物档案的十个理论文本键（`definition` / `desire` / `threat` / `resources` /
 *   `needs` / `impact` / `behavior` / `over` / `under` / `custom`）继续保留，供既有
 *   AI 上下文与旧数据读取；新表单不再展示，缺失时归一化为空，不报错、不推断。
 */

export type EngineProfile = Record<string, any>

/** 五个引擎的固定顺序：V · 确定 → O · 秩序 → D · 动能 → E · 扩张 → T · 超越。 */
export const ENGINE_KEYS = ['V', 'O', 'D', 'E', 'T'] as const

export type EngineKey = (typeof ENGINE_KEYS)[number]

/** 单个引擎的展示与引导信息。 */
export interface EngineMeta {
  /** 中文名称。 */
  label: string
  /** 界面上的英文 / 别名。 */
  labelEn: string
  /** 一句话标签。 */
  tagline: string
  /** 滑动条下方的日常语言引导问题。 */
  question: string
  /** 0 / 50 / 100 分位的日常语言说明。 */
  low: string
  mid: string
  high: string
  /** 行为表现分区标题。 */
  sectionSubtitle: string
  /** 压力反应问题。 */
  pressureQuestion: string
  /** 补充描述的提示语。 */
  noteHint: string
}

export const ENGINE_META: Record<EngineKey, EngineMeta> = {
  V: {
    label: '确定',
    labelEn: 'Validation',
    tagline: '安全、负责、持续承载',
    question: '这个人物有多需要稳定、安全、可靠的生活和关系？',
    low: '这种动力对人物的驱动作用很弱',
    mid: '有一定影响，但不是特别突出',
    high: '这种动力对人物的驱动作用非常强',
    sectionSubtitle: '人物的安全感与稳定需求',
    pressureQuestion: '什么情况最容易让这个人物感到不安？',
    noteHint: '用自己的话描述人物对安全、稳定和责任的态度。',
  },
  O: {
    label: '秩序',
    labelEn: 'Order',
    tagline: '可控、规则、闭环',
    question: '这个人物有多需要事情清楚、有序、可预测？',
    low: '这种动力对人物的驱动作用很弱',
    mid: '有一定影响，但不是特别突出',
    high: '这种动力对人物的驱动作用非常强',
    sectionSubtitle: '人物的规则与控制需求',
    pressureQuestion: '什么情况最容易让这个人物感到不适？',
    noteHint: '用自己的话描述人物对规则、秩序与掌控感的态度。',
  },
  D: {
    label: '动能',
    labelEn: 'Dynamics',
    tagline: '突破、推进、跃迁',
    question: '这个人物有多需要行动、挑战和突破？',
    low: '这种动力对人物的驱动作用很弱',
    mid: '有一定影响，但不是特别突出',
    high: '这种动力对人物的驱动作用非常强',
    sectionSubtitle: '人物的行动与突破需求',
    pressureQuestion: '什么情况最容易让这个人物感到烦躁？',
    noteHint: '用自己的话描述人物对行动、挑战与突破的态度。',
  },
  E: {
    label: '扩张',
    labelEn: 'Expansion',
    tagline: '机会、资源、自由度',
    question: '这个人物有多需要探索新事物、获取机会和扩大选择空间？',
    low: '这种动力对人物的驱动作用很弱',
    mid: '有一定影响，但不是特别突出',
    high: '这种动力对人物的驱动作用非常强',
    sectionSubtitle: '人物的探索与机会需求',
    pressureQuestion: '什么情况最容易让这个人物感到受限？',
    noteHint: '用自己的话描述人物对机会、资源与自由度的态度。',
  },
  T: {
    label: '超越',
    labelEn: 'Transcendence',
    tagline: '规律、真相、意义',
    question: '这个人物有多需要理解事物背后的规律、真相和意义？',
    low: '这种动力对人物的驱动作用很弱',
    mid: '有一定影响，但不是特别突出',
    high: '这种动力对人物的驱动作用非常强',
    sectionSubtitle: '人物的理解与意义需求',
    pressureQuestion: '什么情况最容易让这个人物感到困惑或不满足？',
    noteHint: '用自己的话描述人物对规律、真相与意义的态度。',
  },
}

// =====================================================================
// 选项目录（均允许自定义新增，自定义项保留为独立数据）
// =====================================================================

/** 每个引擎「这个人物通常会怎样表现？」的日常行为选项。 */
export const ENGINE_BEHAVIOR_OPTIONS: Record<EngineKey, string[]> = {
  V: [
    '喜欢稳定的生活，不喜欢频繁变化',
    '很重视承诺，说到的事情会尽量做到',
    '习惯照顾别人，承担责任',
    '希望身边的人可靠、值得信任',
    '遇到不确定的事情容易感到不安',
    '需要熟悉的环境才能安心',
    '遇到困难时会优先保证基本生活稳定',
    '即使自己很累，也会继续承担责任',
    '不太依赖别人，更习惯自己维持生活',
    '能够接受变化，不太依赖稳定环境',
  ],
  O: [
    '喜欢提前计划',
    '做事讲究步骤和流程',
    '习惯整理物品和安排环境',
    '很在意规则是否得到遵守',
    '不喜欢事情失去控制',
    '做事之前希望先弄清楚情况',
    '喜欢把事情安排得井井有条',
    '发现问题后会主动整理和修正',
    '不喜欢别人随意打乱自己的安排',
    '能够接受临时变化，不太拘泥于规则',
  ],
  D: [
    '遇到问题会立即采取行动',
    '喜欢挑战困难',
    '不喜欢长期停留在原地',
    '有明确目标时行动力很强',
    '喜欢竞争和证明自己',
    '遇到阻碍会想办法突破',
    '喜欢尝试高难度的事情',
    '容易因为新目标而兴奋',
    '不喜欢等待，倾向于主动推进',
    '有时行动快于思考',
  ],
  E: [
    '喜欢接触新鲜事物',
    '对未知领域充满好奇',
    '善于发现机会',
    '喜欢结识不同的人',
    '愿意尝试不同的生活方式',
    '喜欢收集信息和资源',
    '擅长把不同资源联系起来',
    '不喜欢选择太少',
    '希望拥有更多自由和可能性',
    '容易同时对很多事情感兴趣',
  ],
  T: [
    '喜欢思考事情背后的原因',
    '喜欢研究复杂的问题',
    '经常追问事情的本质',
    '喜欢总结规律和经验',
    '对哲学、思想或抽象问题感兴趣',
    '希望理解世界如何运转',
    '做重要决定时会考虑长远意义',
    '不满足于表面的解释',
    '喜欢独立思考，不轻易接受现成结论',
    '容易思考人生方向和存在意义',
  ],
}

/** 每个引擎「什么情况最容易让这个人物感到……？」的压力情境选项。 */
export const ENGINE_PRESSURE_OPTIONS: Record<EngineKey, string[]> = {
  V: [
    '重要的人突然离开',
    '原本稳定的生活发生变化',
    '承诺被打破',
    '失去经济或物质保障',
    '重要关系变得不可靠',
    '自己无法继续承担责任',
    '未来充满不确定性',
    '没有明确的依靠',
  ],
  O: [
    '事情没有计划',
    '规则反复变化',
    '别人不遵守约定',
    '工作或生活环境混乱',
    '事情没有明确结果',
    '自己无法掌控局面',
    '别人做事缺乏条理',
  ],
  D: [
    '长期没有进展',
    '被别人阻止行动',
    '明明有机会却无法尝试',
    '反复等待和拖延',
    '自己的能力无法发挥',
    '目标迟迟无法实现',
    '生活过于平淡',
  ],
  E: [
    '生活长期没有变化',
    '没有新的机会',
    '可选择的道路太少',
    '被固定规则限制',
    '无法接触新鲜事物',
    '资源不足',
    '自己的选择空间被压缩',
  ],
  T: [
    '一件事情没有合理解释',
    '只能看到表面，无法了解真相',
    '做的事情缺少意义',
    '现有认知无法解释现实',
    '重要问题始终没有答案',
    '无法把零散的信息联系起来',
    '长期重复没有思考价值的事情',
  ],
}

/** 跨引擎问题「遇到重大问题时通常最先做什么」的选项（单选）。 */
export const ENGINE_PRIORITY_OPTIONS = [
  '先保证自己和重要的人安全，再考虑其他事情。（V）',
  '先弄清楚规则、整理情况，制定处理方案。（O）',
  '立即采取行动，想办法突破当前困境。（D）',
  '寻找其他机会、资源或替代路径。（E）',
  '先分析问题本质，弄清楚为什么会发生。（T）',
  '根据具体情况灵活选择，没有固定方式。',
]

/** 主导关系的运行模式选项。 */
export const DOMINANCE_MODE_OPTIONS = ['单引擎主导', '双引擎交替主导 (振荡)', '多引擎平衡']

/** 主导关系涉及的引擎选项。 */
export const DOMINANCE_ENGINE_OPTIONS = ['V', 'O', 'D', 'E', 'T']

/** 需要保留的历史文本键（新表单不再展示，但继续兼容旧数据与 AI 上下文）。 */
export const ENGINE_LEGACY_STRING_KEYS = [
  'definition',
  'desire',
  'threat',
  'resources',
  'needs',
  'impact',
  'behavior',
  'over',
  'under',
  'custom',
]

/** 单个引擎的默认状态。 */
export const ENGINE_EMPTY_STATE = {
  val: 50,
  behaviors: [] as string[],
  pressures: [] as string[],
  note: '',
  // 历史文本键，保留给旧档案与既有 AI 上下文。
  definition: '',
  desire: '',
  threat: '',
  resources: '',
  needs: '',
  impact: '',
  behavior: '',
  over: '',
  under: '',
  custom: '',
}

/** 新建人物时五个引擎的初始强度（仅初始示意值，仍由创作者手动调整）。 */
export const ENGINE_DEFAULT_VALUES: Record<EngineKey, number> = {
  V: 75,
  O: 60,
  D: 85,
  E: 45,
  T: 90,
}

/** 构造一套完整的新建人物引擎画像。 */
export function createInitialEngineProfile(): EngineProfile {
  const profile: EngineProfile = {}
  for (const key of ENGINE_KEYS) {
    profile[key] = { ...ENGINE_EMPTY_STATE, val: ENGINE_DEFAULT_VALUES[key] }
  }
  return profile
}

/** 构造默认的主导关系结构。 */
export function createInitialDominance(): Record<string, any> {
  return { mode: [], engines: [], description: '', priority: '', priorityNote: '' }
}

/** 字符串数组安全化：数组保留，字符串转为单元素数组。 */
function asStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return []
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'string' ? item : String(item ?? ''))).filter(Boolean)
  if (typeof value === 'string') return value.trim() ? [value.trim()] : []
  return [String(value)]
}

/** 字符串安全化。 */
function asString(value: unknown): string {
  if (value === undefined || value === null) return ''
  return typeof value === 'string' ? value : String(value)
}

/** 引擎强度安全化到 0—100 整数。 */
export function normalizeEngineValue(value: unknown): number {
  const num = typeof value === 'number' ? value : parseFloat(String(value ?? ''))
  if (Number.isNaN(num)) return 50
  return Math.min(100, Math.max(0, Math.round(num)))
}

/**
 * 把旧档案 / 后端返回的 `engines.ovtde` 归一化为新结构。
 *
 * - 不删除任何既有键，历史数据继续可读；
 * - 新键缺失时落为空值，不推断；
 * - 保留未知的顶层键，避免旧数据被静默丢弃。
 */
export function normalizeEngineProfile(raw: unknown): EngineProfile {
  const source: Record<string, any> = Boolean(raw) && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, any>) } : {}
  const next: EngineProfile = {}

  for (const key of ENGINE_KEYS) {
    const item = source[key]
    const entry: Record<string, any> = { ...ENGINE_EMPTY_STATE }
    if (typeof item === 'object' && item) {
      Object.assign(entry, item)
    } else if (item !== undefined && item !== null) {
      // 兼容旧格式：`engines` 直接是 `{ "V": 50, "O": 80, ... }` 的标量强度。
      entry.val = item
    }
    entry.val = normalizeEngineValue(entry.val)
    entry.behaviors = asStringArray(entry.behaviors)
    entry.pressures = asStringArray(entry.pressures)
    entry.note = asString(entry.note)
    for (const legacyKey of ENGINE_LEGACY_STRING_KEYS) entry[legacyKey] = asString(entry[legacyKey])
    next[key] = entry
  }

  // 保留未知的顶层引擎键，不丢弃既有资料。
  for (const [key, value] of Object.entries(source)) {
    if (!(key in next)) next[key] = value
  }

  return next
}

/**
 * 把 `engines.dominance` 归一化为新结构：保留历史键，补齐跨引擎优先反应字段。
 */
export function normalizeDominance(raw: unknown): Record<string, any> {
  const source: Record<string, any> = Boolean(raw) && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, any>) } : {}
  const next: Record<string, any> = {
    mode: asStringArray(source.mode),
    engines: asStringArray(source.engines),
    description: asString(source.description),
    priority: asString(source.priority),
    priorityNote: asString(source.priorityNote),
  }
  for (const [key, value] of Object.entries(source)) {
    if (!(key in next)) next[key] = value
  }
  return next
}

/** 空值判断（供组件复用，避免重复实现）。 */
export function isBlankEngineValue(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === 'object') return Object.keys(value as object).length === 0
  return false
}
