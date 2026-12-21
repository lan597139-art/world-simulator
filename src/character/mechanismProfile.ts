/**
 * 人物种子编辑器 · L0-L7 日常行为模式档案（模块 04）数据结构。
 *
 * 设计逻辑：五引擎回答「人物被什么驱动」，六主题回答「人物拥有什么人生主题」，
 * L0-L7 回答「人物通常如何运行、思考和行动」。三者相互影响，但不能互相替代。
 *
 * 三条建模原则：
 * 1. **描述一般状态**：建模对象是人物长期、反复表现出来的运行模式，不是某次经历；
 *    所有引导语统一使用「通常 / 一般情况下 / 多数时候」。
 * 2. **常态与例外分开**：条件性反常行为统一收敛到流程末尾的「特殊条件下的例外行为」
 *    模块，默认收起，不参与各层的主导倾向判定，也不覆盖 L0-L7 常态数据。
 * 3. **每层用适合自己的组件**：滑块、单选、多选、等级选择、标签、排序组合使用，
 *    不把所有层级做成同一种表单。
 *
 * 数据兼容：保留既有 `defense_mechanisms` 的字段与映射——历史文本字段继续存于
 * `Lx.specificData.*`，`actualPerformance` / `custom` 仍为层直属字段；新增的快速建模
 * 字段与它们并存，AI 提取逻辑继续按原路径填充，不覆盖、不丢失旧资料。
 */
import { getByPath, setByPath, mergeDeep, deepClone } from '../utils/deepObject'

/** 层级 id。`L2.5` 含点，路径解析时需使用方括号字面量。 */
export const MECHANISM_LAYER_IDS = ['L0', 'L1', 'L2', 'L2.5', 'L3', 'L4', 'L5', 'L6', 'L7'] as const
export type MechanismLayerId = (typeof MECHANISM_LAYER_IDS)[number]

/** 按长度降序排列，确保 `L2.5` 先于 `L2` 被匹配。 */
export const MECHANISM_LAYER_IDS_BY_LENGTH: MechanismLayerId[] = [...MECHANISM_LAYER_IDS].sort((a, b) => b.length - a.length)

/** 稳定程度：每层独立判断，不根据五引擎分数计算。 */
export const STABILITY_OPTIONS = ['高度稳定', '比较稳定', '随条件变化', '尚未确定'] as const
export type Stability = (typeof STABILITY_OPTIONS)[number]

/** 层级内可使用的交互组件。 */
export type MechanismControlType = 'slider' | 'single' | 'multi' | 'level' | 'order' | 'text' | 'textarea'

/** 运行特征所在区块：常态特征 / 运行特征。 */
export type MechanismFeatureSection = 'normal' | 'runtime'

export interface MechanismAnchor {
  value: number
  label: string
}

export interface MechanismFeatureDef {
  /** 层级对象内的相对路径，如 `env.economy`、`energy.longTerm`。 */
  key: string
  label: string
  control: MechanismControlType
  section: MechanismFeatureSection
  options?: string[]
  hint?: string
  placeholder?: string
  anchors?: MechanismAnchor[]
  /** 可选数值字段的默认值（未填写时为空）。 */
  defaultValue?: number | string
  /** 是否纳入 AI 提取目录；排序类控件为界面本地操作，默认不提取。 */
  catalog?: boolean
}

export interface MechanismLegacyFieldDef {
  key: string
  label: string
}

export interface MechanismLayerDef {
  id: MechanismLayerId
  code: string
  name: string
  role: string
  duty: string
  structures: string
  rules: string
  /** 主导倾向：人物最典型、最常见的表现。 */
  dominant?: MechanismFeatureDef
  /** 次要倾向：常态模式中的其他组成部分，不是偶发事件。 */
  secondary?: MechanismFeatureDef
  /** 其他表现。 */
  otherNote?: MechanismFeatureDef
  /** 运行特征。 */
  features: MechanismFeatureDef[]
  stability: { key: string; label: string }
  note: { key: string; label: string }
  /** 保留的历史文本字段，存于 `Lx.specificData.*`。 */
  legacyFields: MechanismLegacyFieldDef[]
}

// =====================================================================
// 选项目录
// =====================================================================

/** L0 外部环境选项。 */
export const L0_DOMINANT_OPTIONS = ['资源导向', '关系导向', '身份导向', '自由导向', '稳定导向', '风险导向']
export const L0_ECONOMY_OPTIONS = ['充足', '稳定', '有限', '匮乏']
export const L0_SOCIAL_OPTIONS = ['开放', '封闭', '竞争', '合作', '等级分明']
export const L0_FAMILY_OPTIONS = ['支持', '独立', '控制', '冲突', '责任负担']
export const L0_ORG_OPTIONS = ['规则明确', '自由度高', '管理严格', '关系复杂']
export const L0_LIVING_OPTIONS = ['稳定', '安全', '变化频繁', '高风险']
export const L0_EVAL_OPTIONS = ['评价宽松', '竞争评价', '舆论压力', '身份约束']
export const L0_PRESSURE_OPTIONS = ['经济与资源压力', '家庭责任', '社会身份限制', '组织制度限制', '人际关系压力', '时间与任务压力', '生存与安全威胁', '社会评价与竞争压力']
export const L0_RESOURCE_OPTIONS = ['经济资源', '家庭支持', '社会关系', '教育与信息', '组织平台', '专业工具', '自主时间', '社会身份与权力']
export const L0_CONSTRAINT_OPTIONS = ['几乎无约束', '较小约束', '中等约束', '较强约束', '高度约束']

/** L1 精力状态选项。 */
export const L1_ENERGY_SPEND_OPTIONS = ['生存维护', '工作任务', '思考分析', '人际关系', '探索新事物', '长期目标', '兴趣爱好', '情绪处理', '自我提升', '社会责任']
export const L1_ENERGY_ANCHORS: MechanismAnchor[] = [
  { value: 0, label: '长期处于严重不足状态' },
  { value: 25, label: '精力储备偏低' },
  { value: 50, label: '一般水平' },
  { value: 75, label: '精力较充足' },
  { value: 100, label: '精力储备非常充沛' },
]
export const L1_LOW_RESPONSE_OPTIONS = ['继续硬撑', '减少社交', '依赖习惯完成任务', '停止复杂思考', '回避非必要任务', '寻求帮助', '主动休息', '转向低消耗活动']
export const L1_RECOVERY_OPTIONS = ['独处', '睡眠', '运动', '社交互动', '兴趣活动', '完成任务', '获得认可', '环境切换', '暂停责任', '其他']
export const L1_HIGH_ENGAGEMENT_OPTIONS = ['持续专注', '行动速度加快', '思考深度增加', '忽略外部干扰', '暂时忽略身体需求', '容易过度投入', '需要明确目标才能进入状态']

/** L2 身体状态选项。 */
export const L2_LEVEL_WEAK_STRONG_OPTIONS = ['较弱', '一般', '较强']
export const L2_LEVEL_LOW_HIGH_OPTIONS = ['较低', '一般', '较高']
export const L2_LEVEL_SLOW_FAST_OPTIONS = ['较慢', '一般', '较快']
export const L2_OVERLOAD_SIGNAL_OPTIONS = ['身体疲劳', '注意力下降', '感官过载', '情绪烦躁', '反应迟缓', '睡眠紊乱', '身体不适', '思维速度下降', '行动能力下降']
export const L2_RECOVERY_NEED_OPTIONS = ['充分睡眠', '安静环境', '减少感官刺激', '暂停任务', '减少社交', '身体活动', '稳定生活节奏', '专业照护或辅助']

/** L2.5 自我保护选项。 */
export const L25_SENSITIVE_SIGNAL_OPTIONS = ['被否定', '被忽视', '被控制', '被抛弃', '被误解', '失去自主权', '失去重要资源', '受到不公平对待', '身份或价值受到挑战', '失去关系稳定性']
export const L25_THREAT_UNDERSTANDING_OPTIONS = ['倾向于先检查自身问题', '倾向于认为外部环境存在问题', '倾向于关注关系是否发生变化', '倾向于关注控制权是否受到影响', '倾向于关注自身价值是否受到否定', '倾向于先判断事情是否存在实际危险']
export const L25_DEFENSE_METHOD_OPTIONS = ['解释与证明', '回避与退缩', '反击与对抗', '讨好与修复', '控制与管理', '合理化', '转移注意力', '情绪隔离', '保持沉默', '寻求外部确认']
export const L25_DEFENSE_COST_OPTIONS = ['消耗大量精力', '增加关系距离', '延迟问题处理', '加剧内部冲突', '影响判断准确性', '暂时保护自身稳定', '暂时恢复控制感']

/** L3 思考决策选项。 */
export const L3_DECISION_PATH_OPTIONS = ['快速判断', '慢速分析', '受控悬置', '空转', '反复纠结']
export const L3_INFO_HANDLING_OPTIONS = ['先看整体，再处理细节', '先看细节，再形成整体', '先搜集信息，再采取行动', '先尝试，再根据反馈修正', '依赖经验判断', '依赖规则和逻辑', '关注他人反馈', '关注长期后果']
export const L3_ATTENTION_OPTIONS = ['集中于单一目标', '在多个目标之间切换', '容易被外部刺激吸引', '容易陷入局部细节', '优先关注风险', '优先关注机会', '优先关注关系变化']
export const L3_THINKING_DIFFICULTY_OPTIONS = ['信息不足', '信息过量', '目标不明确', '缺乏行动反馈', '多个目标冲突', '意义感不足', '时间压力过大', '责任与风险过高']

/** L4 行动执行选项。 */
export const L4_ACTION_START_OPTIONS = ['目标明确后立即开始', '准备充分后开始', '需要外部压力推动', '需要他人陪伴或监督', '需要情绪状态配合', '依靠习惯自动启动', '容易拖延启动']
export const L4_ACTION_MAINTAIN_OPTIONS = ['持续稳定推进', '短时间高强度推进', '依靠阶段性目标', '依靠外部监督', '依靠兴趣维持', '容易被其他任务打断', '容易中途转向']
export const L4_RESISTANCE_OPTIONS = ['直接解决', '拆分任务', '调整目标', '暂时搁置', '寻求帮助', '绕过阻力', '放弃当前行动']
export const L4_ACTION_RESULT_OPTIONS = ['能够稳定完成', '通常部分完成', '经常中途停止', '容易改变原定目标', '行动结果不稳定', '容易产生意外结果']
export const L4_COST_OPTIONS = ['时间', '精力', '金钱', '人际关系', '自主权', '机会成本', '身体负荷']

/** L5 过去习惯选项。 */
export const L5_SCRIPT_TYPE_OPTIONS = ['有效资产', '适应性脚本', '失效残留', '不可调用脚本']
export const L5_SCRIPT_EXAMPLE_OPTIONS = ['遇到问题先自己解决', '遇到冲突先保持沉默', '通过努力获得认可', '通过控制降低不确定性', '通过回避减少压力', '通过帮助他人维持关系', '通过提前准备避免错误', '通过不断探索寻找机会', '通过建立规则维持秩序', '通过独立行动保护自主权']
export const L5_SCRIPT_VALIDITY_OPTIONS = ['仍然高度有效', '大部分情况下有效', '仅在特定环境有效', '已经逐渐失效', '已经成为行为负担']

/** L6 边界决定选项。 */
export const L6_BOTTOM_LINE_OPTIONS = ['人身安全', '自主决定权', '人格尊严', '核心价值', '重要关系', '个人隐私', '经济独立', '专业原则', '时间与精力', '其他']
export const L6_DECISION_BASIS_OPTIONS = ['优先遵守原则', '优先考虑现实利益', '优先保护重要关系', '优先保障自主权', '优先评估长期后果', '根据具体条件权衡']
export const L6_BOUNDARY_OPTIONS = ['边界明确且稳定', '边界明确但具有弹性', '容易受到关系影响', '容易受到外部压力影响', '边界表达困难', '边界经常发生变化']
export const L6_DECISION_COST_OPTIONS = ['自身精力', '关系影响', '现实资源', '长期发展', '价值一致性', '对其他人的影响']

/** L7 关系取舍选项。 */
export const L7_RELATION_HANDLING_OPTIONS = ['主动沟通修复', '调整关系预期', '降低情感投入', '减少互动频率', '建立新的关系边界', '暂时保持距离', '结束关系', '彻底退出关系系统']
export const L7_STRUCTURAL_DANGER_OPTIONS = ['持续性伤害', '人身安全受到威胁', '核心自主权被剥夺', '长期控制与操纵', '重要边界被反复破坏', '关系系统持续侵蚀人物的基本生存条件', '关系结构已经无法修复']
export const L7_JUDGMENT_OPTIONS = ['观察问题是否反复发生', '判断问题是否具有结构性', '判断修复是否仍然可能', '评估继续维持的长期代价', '判断是否已经触及不可妥协的底线']
export const L7_POST_CUT_OPTIONS = ['保留必要联系', '限制关系权限', '取消情感投入', '中止互动', '完全切断联系', '不再允许重新进入原关系结构']

/** 条件性例外选项。 */
export const EXCEPTION_CONDITION_OPTIONS = ['极端压力', '资源耗尽', '重要关系受到威胁', '核心价值受到挑战', '突发危险', '长期积累超过阈值']
export const EXCEPTION_FREQUENCY_OPTIONS = ['极少发生', '偶尔发生', '尚不确定']
export const EXCEPTION_LAYER_OPTIONS: string[] = [...MECHANISM_LAYER_IDS]

// =====================================================================
// 层级定义
// =====================================================================

export const MECHANISM_LAYERS: MechanismLayerDef[] = [
  {
    id: 'L0',
    code: 'L0',
    name: '外部环境',
    role: '人物所处的现实环境',
    duty: '描述环境给人物提供了什么、限制了什么，不描述人物如何应对这些环境。',
    structures: '外部压强、不可改变的限制。',
    rules: '物理极限、社会共识、法律、阶级惯性不可商量；逆着 L0 做功损耗剧增。',
    dominant: { key: 'dominant', label: '主导环境特征', control: 'single', section: 'normal', options: L0_DOMINANT_OPTIONS, hint: '人物最典型、最常见的环境取向。' },
    secondary: { key: 'secondary', label: '次要环境特征', control: 'multi', section: 'normal', options: L0_DOMINANT_OPTIONS, hint: '常态模式中的其他环境组成部分，不是偶发情况。' },
    otherNote: { key: 'otherNote', label: '其他环境表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'env.economy', label: '经济资源', control: 'multi', section: 'normal', options: L0_ECONOMY_OPTIONS },
      { key: 'env.social', label: '社会环境', control: 'multi', section: 'normal', options: L0_SOCIAL_OPTIONS },
      { key: 'env.family', label: '家庭环境', control: 'multi', section: 'normal', options: L0_FAMILY_OPTIONS },
      { key: 'env.org', label: '组织环境', control: 'multi', section: 'normal', options: L0_ORG_OPTIONS },
      { key: 'env.living', label: '生活环境', control: 'multi', section: 'normal', options: L0_LIVING_OPTIONS },
      { key: 'env.eval', label: '社会评价', control: 'multi', section: 'normal', options: L0_EVAL_OPTIONS },
      { key: 'pressures', label: '环境中长期存在的主要压力', control: 'multi', section: 'runtime', options: L0_PRESSURE_OPTIONS },
      { key: 'resources', label: '人物通常能够利用的环境资源', control: 'multi', section: 'runtime', options: L0_RESOURCE_OPTIONS },
      { key: 'constraint', label: '环境约束程度', control: 'level', section: 'runtime', options: L0_CONSTRAINT_OPTIONS, hint: '描述环境对人物行动的限制程度。' },
    ],
    stability: { key: 'stability', label: '环境条件的稳定程度' },
    note: { key: 'note', label: '外部环境补充说明' },
    legacyFields: [
      { key: 'physEnv', label: '物理环境' },
      { key: 'socialEnv', label: '社会环境' },
      { key: 'legalConstraints', label: '法律与制度约束' },
      { key: 'classLimits', label: '阶级与行业限制' },
      { key: 'externalPressure', label: '外部压强' },
      { key: 'mainResistance', label: '主要阻力' },
      { key: 'conditions', label: '可借势、避让或换位的条件' },
    ],
  },
  {
    id: 'L1',
    code: 'L1',
    name: '精力状态',
    role: '精力仪表盘',
    duty: '描述人物长期典型的精力水平、精力分配方式，以及精力不足与高投入时的表现。',
    structures: '浅层生理电量、深层核心势能。',
    rules: '生存维护耗能多，高阶思维先停机。',
    dominant: { key: 'energy.spendDominant', label: '主导精力分配方向', control: 'single', section: 'normal', options: L1_ENERGY_SPEND_OPTIONS, hint: '人物最常把精力投向哪里。' },
    secondary: { key: 'energy.spendSecondary', label: '次要精力分配方向', control: 'multi', section: 'normal', options: L1_ENERGY_SPEND_OPTIONS, hint: '常态下的其他精力投向，不是偶发情况。' },
    otherNote: { key: 'otherNote', label: '其他精力表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'energy.longTerm', label: '长期典型精力水平', control: 'slider', section: 'normal', anchors: L1_ENERGY_ANCHORS, defaultValue: 50, hint: '人物平时的基础状态，不是某次剧情中的临时状态。' },
      { key: 'energy.current', label: '当前情境精力状态', control: 'slider', section: 'normal', anchors: L1_ENERGY_ANCHORS, hint: '当前剧情、当前事件中的临时状态。可选填写，不反向修改长期人物档案。' },
      { key: 'energy.lowResponse', label: '精力不足时，人物通常会怎样', control: 'multi', section: 'runtime', options: L1_LOW_RESPONSE_OPTIONS },
      { key: 'energy.recovery', label: '人物通常通过什么方式恢复精力', control: 'multi', section: 'runtime', options: L1_RECOVERY_OPTIONS },
      { key: 'energy.highEngagement', label: '人物在高投入状态下通常有什么表现', control: 'multi', section: 'runtime', options: L1_HIGH_ENGAGEMENT_OPTIONS },
    ],
    stability: { key: 'stability', label: '精力状态的稳定程度' },
    note: { key: 'note', label: '精力状态补充说明' },
    legacyFields: [
      { key: 'shallowEnergy', label: '浅层生理电量' },
      { key: 'deepEnergy', label: '深层核心势能' },
      { key: 'autoPilot', label: '低能自动驾驶模式' },
      { key: 'highEngagement', label: '高投入模式' },
      { key: 'energyConsumption', label: '能量消耗表现' },
      { key: 'energyRecovery', label: '能量恢复方式' },
    ],
  },
  {
    id: 'L2',
    code: 'L2',
    name: '身体状态',
    role: '承载能力与过载信号',
    duty: '描述人物的承载特征、长期负荷过高时的信号与恢复需求，不评价人物是否足够坚强。',
    structures: '身体承载、神经承载、感官敏感。',
    rules: '睡眠是唯一的全面清理；情绪是硬件读数。',
    dominant: { key: 'hardware.overloadDominant', label: '主要过载信号', control: 'single', section: 'normal', options: L2_OVERLOAD_SIGNAL_OPTIONS, hint: '长期负荷过高时，人物通常首先出现的信号。' },
    secondary: { key: 'hardware.overloadSecondary', label: '次要过载信号', control: 'multi', section: 'normal', options: L2_OVERLOAD_SIGNAL_OPTIONS, hint: '常态下也会出现的其他过载信号。' },
    otherNote: { key: 'otherNote', label: '其他承载表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'hardware.bodyLoad', label: '身体承载', control: 'level', section: 'normal', options: L2_LEVEL_WEAK_STRONG_OPTIONS },
      { key: 'hardware.neuroLoad', label: '神经承载', control: 'level', section: 'normal', options: L2_LEVEL_WEAK_STRONG_OPTIONS },
      { key: 'hardware.sensorySensitivity', label: '感官敏感度', control: 'level', section: 'normal', options: L2_LEVEL_LOW_HIGH_OPTIONS },
      { key: 'hardware.recoverySpeed', label: '疲劳恢复速度', control: 'level', section: 'normal', options: L2_LEVEL_SLOW_FAST_OPTIONS },
      { key: 'hardware.sleepNeed', label: '睡眠需求', control: 'level', section: 'normal', options: L2_LEVEL_LOW_HIGH_OPTIONS },
      { key: 'hardware.bodyStability', label: '身体稳定性', control: 'level', section: 'normal', options: L2_LEVEL_WEAK_STRONG_OPTIONS },
      { key: 'hardware.recoveryNeeds', label: '人物通常需要什么恢复条件', control: 'multi', section: 'runtime', options: L2_RECOVERY_NEED_OPTIONS },
    ],
    stability: { key: 'stability', label: '承载特征的稳定程度' },
    note: { key: 'note', label: '身体状态补充说明' },
    legacyFields: [
      { key: 'bodyLoad', label: '身体承载能力' },
      { key: 'neuroLoad', label: '神经承载能力' },
      { key: 'sensorySensitivity', label: '感官敏感情况' },
      { key: 'overload', label: '过载表现' },
      { key: 'l2Crash', label: 'L2 先崩的表现' },
      { key: 'l3Crash', label: 'L3 先崩的表现' },
      { key: 'bodyRecovery', label: '身体恢复方式' },
    ],
  },
  {
    id: 'L2.5',
    code: 'L2.5',
    name: '自我保护',
    role: '威胁识别与自我保护',
    duty: '描述人物一般性的防御倾向，不是给人物贴临床诊断标签。',
    structures: '内归因、外归因、防御机制类型。',
    rules: '防御有预设方向（内/外归因），有代价。',
    dominant: { key: 'defense.dominantMethod', label: '主导防御方式', control: 'single', section: 'normal', options: L25_DEFENSE_METHOD_OPTIONS, hint: '人物最常采用的防御方式。' },
    secondary: { key: 'defense.secondaryMethods', label: '次要防御方式', control: 'multi', section: 'normal', options: L25_DEFENSE_METHOD_OPTIONS, hint: '常态下也会使用的其他防御方式。' },
    otherNote: { key: 'otherNote', label: '其他防御表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'defense.sensitiveSignals', label: '人物通常对哪些信号比较敏感', control: 'multi', section: 'normal', options: L25_SENSITIVE_SIGNAL_OPTIONS },
      { key: 'defense.threatUnderstanding', label: '人物通常如何理解威胁', control: 'multi', section: 'normal', options: L25_THREAT_UNDERSTANDING_OPTIONS },
      { key: 'defense.defenseCost', label: '防御方式通常带来什么代价', control: 'multi', section: 'runtime', options: L25_DEFENSE_COST_OPTIONS },
    ],
    stability: { key: 'stability', label: '防御倾向的稳定程度' },
    note: { key: 'note', label: '自我保护补充说明' },
    legacyFields: [
      { key: 'internalAttribution', label: '内归因（自我审判）' },
      { key: 'externalAttribution', label: '外归因（环境审判）' },
      { key: 'defenseTypes', label: '防御机制类型' },
      { key: 'triggerSignals', label: '防御触发信号' },
      { key: 'misrendering', label: '信号误渲染表现' },
      { key: 'defenseCost', label: '防御产生的代价' },
      { key: 'releaseConditions', label: '防御解除条件' },
    ],
  },
  {
    id: 'L3',
    code: 'L3',
    name: '思考决策',
    role: '思考与决策机制',
    duty: '描述人物面对复杂问题时的决策路径、信息处理与注意力分配方式。',
    structures: '快慢路径、悬置、空转、内耗。',
    rules: '快路径省电，慢路径耗能；受控悬置合法，空转是故障。',
    dominant: { key: 'cognition.decisionPath', label: '主导决策路径', control: 'single', section: 'normal', options: L3_DECISION_PATH_OPTIONS, hint: '人物最常采用的决策路径。' },
    secondary: { key: 'cognition.decisionPathSecondary', label: '其他决策路径倾向', control: 'multi', section: 'normal', options: L3_DECISION_PATH_OPTIONS, hint: '常态下也会出现的其他决策路径。' },
    otherNote: { key: 'otherNote', label: '其他思考表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'cognition.informationHandling', label: '人物通常如何处理信息', control: 'multi', section: 'normal', options: L3_INFO_HANDLING_OPTIONS },
      { key: 'cognition.attention', label: '人物的注意力通常如何分配', control: 'multi', section: 'normal', options: L3_ATTENTION_OPTIONS },
      { key: 'cognition.thinkingDifficulty', label: '人物通常在哪些情况下容易出现思考困难', control: 'multi', section: 'runtime', options: L3_THINKING_DIFFICULTY_OPTIONS },
    ],
    stability: { key: 'stability', label: '思考机制的稳定程度' },
    note: { key: 'note', label: '思考决策补充说明' },
    legacyFields: [
      { key: 'fastPath', label: '快路径' },
      { key: 'slowPath', label: '慢路径' },
      { key: 'suspension', label: '受控悬置' },
      { key: 'spinning', label: '空转故障' },
      { key: 'entanglement', label: '纠结' },
      { key: 'rectification', label: '单向整流' },
      { key: 'internalFriction', label: '内耗表现' },
      { key: 'meaningCutoff', label: '意义断供' },
      { key: 'workspaceOverflow', label: '工作台溢出' },
      { key: 'handling', label: '处理方式' },
    ],
  },
  {
    id: 'L4',
    code: 'L4',
    name: '行动执行',
    role: '行动与现实表现',
    duty: '描述人物通常如何启动、维持行动，如何处理阻力，以及常态下的行动结果。',
    structures: '维持、位移、绑定、单调。',
    rules: '没有通过 L4 输出的，一律记为未发生。',
    dominant: { key: 'execution.start', label: '主导行动启动方式', control: 'single', section: 'normal', options: L4_ACTION_START_OPTIONS, hint: '人物最常采用的行动启动方式。' },
    secondary: { key: 'execution.startSecondary', label: '其他行动启动方式', control: 'multi', section: 'normal', options: L4_ACTION_START_OPTIONS, hint: '常态下也会出现的其他启动方式。' },
    otherNote: { key: 'otherNote', label: '其他执行表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'execution.maintain', label: '人物通常如何维持行动', control: 'single', section: 'normal', options: L4_ACTION_MAINTAIN_OPTIONS },
      { key: 'execution.result', label: '人物的常态行动结果', control: 'single', section: 'normal', options: L4_ACTION_RESULT_OPTIONS },
      { key: 'execution.resistance', label: '人物通常如何处理行动阻力', control: 'multi', section: 'runtime', options: L4_RESISTANCE_OPTIONS },
      { key: 'execution.costWilling', label: '人物通常愿意承担什么行动代价', control: 'multi', section: 'runtime', options: L4_COST_OPTIONS },
    ],
    stability: { key: 'stability', label: '执行模式的稳定程度' },
    note: { key: 'note', label: '行动执行补充说明' },
    legacyFields: [
      { key: 'maintenance', label: '维持表现' },
      { key: 'displacement', label: '位移表现' },
      { key: 'binding', label: '绑定表现' },
      { key: 'monotony', label: '单调表现' },
      { key: 'executionResistance', label: '执行阻力' },
      { key: 'failureSignals', label: '执行失败信号' },
      { key: 'actualAction', label: '人物实际行动案例' },
    ],
  },
  {
    id: 'L5',
    code: 'L5',
    name: '过去习惯',
    role: '长期形成的行为脚本',
    duty: '描述人物现在通常会重复哪些已经形成的行为模式，而不是只记录过去发生过什么。',
    structures: '历史资产、人格索引、废渣残留、不可访问部分。',
    rules: '一切来自 L5 的行为，实为 L3 为省电调用的预制脚本。',
    dominant: { key: 'script.dominantType', label: '主导脚本类型', control: 'single', section: 'normal', options: L5_SCRIPT_TYPE_OPTIONS, hint: '人物最常用的脚本属于哪种类型。' },
    secondary: { key: 'script.secondaryTypes', label: '其他脚本类型', control: 'multi', section: 'normal', options: L5_SCRIPT_TYPE_OPTIONS, hint: '人物同时拥有的其他类型脚本。' },
    otherNote: { key: 'otherNote', label: '其他脚本表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'script.examples', label: '人物长期形成了哪些常用脚本', control: 'multi', section: 'normal', options: L5_SCRIPT_EXAMPLE_OPTIONS },
      { key: 'script.triggers', label: '人物通常在哪些情况下会自动调用这些脚本', control: 'multi', section: 'normal', options: L5_SCRIPT_EXAMPLE_OPTIONS, hint: '可选择预设触发条件，也允许自定义。' },
      { key: 'script.validity', label: '这些脚本目前的有效程度如何', control: 'single', section: 'runtime', options: L5_SCRIPT_VALIDITY_OPTIONS },
    ],
    stability: { key: 'stability', label: '行为脚本的稳定程度' },
    note: { key: 'note', label: '过去习惯补充说明' },
    legacyFields: [
      { key: 'historicalAssets', label: '历史资产' },
      { key: 'personaIndex', label: '人格索引' },
      { key: 'wasteResidue', label: '废渣残留' },
      { key: 'inaccessible', label: '不可访问部分' },
      { key: 'oldScript', label: '旧脚本内容' },
      { key: 'oldScriptTrigger', label: '旧脚本触发条件' },
      { key: 'isScriptValid', label: '当前是否仍然有效' },
      { key: 'scriptImpact', label: '对当前行为的影响' },
    ],
  },
  {
    id: 'L6',
    code: 'L6',
    name: '边界决定',
    role: '边界与决定权',
    duty: '描述人物的底线、可协商区域、决策依据与边界表现。',
    structures: '硬主权、软主权、辐射主权。',
    rules: '只输出放行或否决，KPI 是身份不丢失。',
    dominant: { key: 'sovereignty.boundary', label: '主导边界模式', control: 'single', section: 'normal', options: L6_BOUNDARY_OPTIONS, hint: '人物最典型的边界表现。' },
    secondary: { key: 'sovereignty.boundarySecondary', label: '其他边界模式', control: 'multi', section: 'normal', options: L6_BOUNDARY_OPTIONS, hint: '常态下也会出现的其他边界表现。' },
    otherNote: { key: 'otherNote', label: '其他主权表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'sovereignty.bottomLine', label: '人物通常将哪些事项视为不可妥协的底线', control: 'multi', section: 'normal', options: L6_BOTTOM_LINE_OPTIONS },
      { key: 'sovereignty.absolute', label: '绝对底线（原则上不允许交换或让渡）', control: 'multi', section: 'normal', options: L6_BOTTOM_LINE_OPTIONS, hint: '如人身安全、自主权等。' },
      { key: 'sovereignty.negotiable', label: '可以协商（可根据条件、关系和代价调整）', control: 'multi', section: 'normal', options: L6_BOTTOM_LINE_OPTIONS, hint: '如时间安排、资源分配等。' },
      { key: 'sovereignty.abandonable', label: '可以放弃（必要时可以主动让渡）', control: 'multi', section: 'normal', options: L6_BOTTOM_LINE_OPTIONS, hint: '如次要机会、非核心利益等。' },
      { key: 'sovereignty.priority', label: '底线事项优先级排序', control: 'order', section: 'normal', options: L6_BOTTOM_LINE_OPTIONS, hint: '拖动或使用上下按钮调整优先级；仅用于界面排序，不改变底线归属。', catalog: false },
      { key: 'sovereignty.decisionBasis', label: '人物通常如何作出决定', control: 'multi', section: 'runtime', options: L6_DECISION_BASIS_OPTIONS },
      { key: 'sovereignty.decisionCost', label: '人物作出决定时通常考虑哪些代价', control: 'multi', section: 'runtime', options: L6_DECISION_COST_OPTIONS },
    ],
    stability: { key: 'stability', label: '主权边界的稳定程度' },
    note: { key: 'note', label: '边界决定补充说明' },
    legacyFields: [
      { key: 'hardSovereignty', label: '硬主权（排他）' },
      { key: 'softSovereignty', label: '软主权（准入）' },
      { key: 'radiantSovereignty', label: '辐射主权（覆盖）' },
      { key: 'consistencyAudit', label: '自洽审计' },
      { key: 'boundaryAudit', label: '边界审计' },
      { key: 'energyAudit', label: '能量审计' },
      { key: 'timelinessAudit', label: '时效审计' },
      { key: 'passConditions', label: '放行条件' },
      { key: 'vetoConditions', label: '否决条件' },
      { key: 'failureManifestation', label: '主权失效表现' },
    ],
  },
  {
    id: 'L7',
    code: 'L7',
    name: '关系取舍',
    role: '关系取舍与结构性断路',
    duty: '描述人物处理关系持续性问题的一般倾向，以及裁剪的触发判断与裁剪后表现。',
    structures: '主权穿透、能量出血、非自洽运行、执行失效。',
    rules: '只因结构性危险启动，不因痛苦启动。',
    dominant: { key: 'cut.dominantHandling', label: '主导关系处置方式', control: 'single', section: 'normal', options: L7_RELATION_HANDLING_OPTIONS, hint: '人物最常采用的关系处置方式。' },
    secondary: { key: 'cut.secondaryHandling', label: '其他关系处置方式', control: 'multi', section: 'normal', options: L7_RELATION_HANDLING_OPTIONS, hint: '常态下也会出现的其他处置方式，不代表固定执行顺序。' },
    otherNote: { key: 'otherNote', label: '其他裁剪表现', control: 'textarea', section: 'normal' },
    features: [
      { key: 'cut.structuralDanger', label: '哪些情况可能构成结构性危险', control: 'multi', section: 'normal', options: L7_STRUCTURAL_DANGER_OPTIONS },
      { key: 'cut.judgment', label: '人物通常如何判断是否需要启动裁剪', control: 'multi', section: 'runtime', options: L7_JUDGMENT_OPTIONS },
      { key: 'cut.postCut', label: '裁剪后的常态表现', control: 'multi', section: 'runtime', options: L7_POST_CUT_OPTIONS },
    ],
    stability: { key: 'stability', label: '裁剪机制的稳定程度' },
    note: { key: 'note', label: '关系取舍补充说明' },
    legacyFields: [
      { key: 'triggerBackground', label: '触发背景' },
      { key: 'cutConnection', label: '被裁剪的连接方式' },
      { key: 'auditRecord', label: '裁剪前的审计记录' },
      { key: 'postCutState', label: '裁剪后的状态' },
      { key: 'feedback', label: '裁剪有效性反馈' },
    ],
  },
]

/** 层级 id → 定义。 */
export const MECHANISM_LAYER_MAP: Record<MechanismLayerId, MechanismLayerDef> = MECHANISM_LAYERS.reduce(
  (acc, layer) => ({ ...acc, [layer.id]: layer }),
  {} as Record<MechanismLayerId, MechanismLayerDef>,
)

// =====================================================================
// 条件性例外模块
// =====================================================================

export interface MechanismExceptionDef {
  key: string
  label: string
  control: MechanismControlType
  options?: string[]
  hint?: string
  placeholder?: string
}

export const MECHANISM_EXCEPTION_FIELDS: MechanismExceptionDef[] = [
  { key: 'conditions', label: '什么情况下可能出现例外', control: 'multi', options: EXCEPTION_CONDITION_OPTIONS, hint: '只记录低频例外，不改变常态画像。' },
  { key: 'behavior', label: '例外情况下，人物可能出现什么表现', control: 'textarea', placeholder: '例如：平时善于理性分析，但在重要关系受到严重威胁时，可能放弃原有的分析习惯，直接采取冲动行动。' },
  { key: 'frequency', label: '这种例外出现的频率', control: 'single', options: EXCEPTION_FREQUENCY_OPTIONS },
  { key: 'layers', label: '关联层级', control: 'multi', options: EXCEPTION_LAYER_OPTIONS, hint: '例外行为关联到哪些层级。' },
  { key: 'recovery', label: '例外结束后，人物通常如何恢复', control: 'textarea', placeholder: '例如：恢复独处、重新获得资源、关系威胁解除、经过一段时间冷静。' },
]

// =====================================================================
// 默认值与归一化
// =====================================================================

function asString(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter((item) => item !== '')
  if (value === null || value === undefined) return []
  const text = String(value).trim()
  return text ? [text] : []
}

function asObject(value: unknown): Record<string, any> {
  return typeof value === 'object' && value && !Array.isArray(value) ? value as Record<string, any> : {}
}

/** 取某个特征在层对象中的默认值。 */
function defaultFeatureValue(def: MechanismFeatureDef): any {
  if (def.defaultValue !== undefined) return def.defaultValue
  if (def.control === 'multi' || def.control === 'order') return []
  if (def.control === 'slider') return 50
  return ''
}

/** 按控件类型规整取值。 */
function coerceFeatureValue(def: MechanismFeatureDef, value: unknown): any {
  if (def.control === 'multi' || def.control === 'order') return asStringArray(value)
  if (def.control === 'slider') {
    if (value === '' || value === null || value === undefined) return def.defaultValue ?? 50
    const num = Number(value)
    if (!Number.isFinite(num)) return def.defaultValue ?? 50
    return Math.max(0, Math.min(100, Math.round(num)))
  }
  return asString(value)
}

/** 列出层定义中全部需要归一化的特征（主导 / 次要 / 其他 / 运行特征）。 */
export function listLayerFeatures(layer: MechanismLayerDef): MechanismFeatureDef[] {
  return [layer.dominant, layer.secondary, layer.otherNote, ...layer.features].filter(
    (item): item is MechanismFeatureDef => Boolean(item),
  )
}

/** 创建单个层级的初始状态。 */
export function createInitialMechanismLayer(id: MechanismLayerId): Record<string, any> {
  const layer = MECHANISM_LAYER_MAP[id]
  const out: Record<string, any> = {
    stability: '',
    note: '',
    actualPerformance: '',
    custom: '',
    specificData: {},
  }
  for (const feature of listLayerFeatures(layer)) setByPath(out, feature.key, defaultFeatureValue(feature))
  for (const legacy of layer.legacyFields) out.specificData[legacy.key] = ''
  return out
}

/** 归一化单个层级：补齐新结构，保留历史字段与未知键。 */
export function normalizeMechanismLayer(id: MechanismLayerId, raw: unknown): Record<string, any> {
  const layer = MECHANISM_LAYER_MAP[id]
  const source = asObject(raw)
  // 深合并历史数据（mergeDeep 返回新对象），保留未知键；再按控件类型规整已知路径。
  const out = mergeDeep(createInitialMechanismLayer(id), source)
  for (const feature of listLayerFeatures(layer)) {
    setByPath(out, feature.key, coerceFeatureValue(feature, getByPath(out, feature.key)))
  }
  out.stability = asString(out.stability)
  out.note = asString(out.note)
  out.actualPerformance = asString(out.actualPerformance)
  out.custom = asString(out.custom)
  if (typeof out.specificData !== 'object' || out.specificData === null || Array.isArray(out.specificData)) out.specificData = {}
  return out
}

/** 归一化条件性例外模块。 */
export function normalizeMechanismException(raw: unknown): Record<string, any> {
  const source = asObject(raw)
  return {
    conditions: asStringArray(source.conditions),
    behavior: asString(source.behavior),
    frequency: asString(source.frequency),
    layers: asStringArray(source.layers),
    recovery: asString(source.recovery),
  }
}

/** 归一化整份 L0-L7 数据。 */
export function normalizeMechanismData(raw: unknown): Record<string, any> {
  const source = asObject(raw)
  const out: Record<string, any> = {}
  for (const layer of MECHANISM_LAYERS) out[layer.id] = normalizeMechanismLayer(layer.id, source[layer.id])
  out.exception = normalizeMechanismException(source.exception)
  // 保留未知顶层键，不丢弃既有资料。
  for (const [key, value] of Object.entries(source)) {
    if (key in out) continue
    out[key] = deepClone(value)
  }
  return out
}

/** 创建模块 03 的初始状态。 */
export function createInitialMechanismData(): Record<string, any> {
  return normalizeMechanismData({})
}

/** 判断层级稳定程度是否已由创作者明确设定。 */
export function isMechanismStabilitySet(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== ''
}
