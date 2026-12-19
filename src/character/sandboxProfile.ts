/**
 * 人物种子编辑器 · 现实承载条件（模块 04）数据结构。
 *
 * 设计逻辑（与五引擎模块 02 对应）：
 * - **五引擎**是人物的动力来源，描述人物倾向于怎样驱动自己；
 * - **六大沙盒**是这些动力实际作用、承载与消耗的现实领域，描述人物拥有什么、
 *   缺少什么、目前运行得怎么样；
 * - **引擎 × 沙盒**是两者之间的多对多关联，说明某种动力如何支撑、消耗或影响
 *   某个现实领域。
 *
 * 三条硬约束：
 * 1. 引擎分数与沙盒状态互不推导：沙盒状态由创作者单独判断，关联关系也由创作者
 *    手动确认，系统不根据分数自动生成；
 * 2. 五引擎与六沙盒是多对多关系，不设固定一对一映射；
 * 3. 历史字段（`actualPerformance` / `overloadPerformance` / `relations` 等）全部
 *    保留并归一化，不因改造而丢失。
 */
import { ENGINE_KEYS, type EngineKey } from './engineProfile'

export type SandboxFieldType = 'text' | 'textarea' | 'select' | 'tags' | 'number'

/** 字段在沙盒对象中的存放位置。 */
export type SandboxFieldStore = 'fields' | 'tags' | 'performance' | 'box'

export interface SandboxFieldDef {
  key: string
  label: string
  type: SandboxFieldType
  store: SandboxFieldStore
  options?: string[]
  placeholder?: string
  hint?: string
}

export interface RecordSubFieldDef {
  key: string
  label: string
  type: SandboxFieldType
  options?: string[]
  placeholder?: string
}

export interface SandboxRecordDef {
  key: string
  label: string
  fields: RecordSubFieldDef[]
}

export interface SandboxMeta {
  id: SandboxId
  code: string
  name: string
  sub: string
  coreQuestion: string
  theory: string
  stable: string
  overload: string
  fields: SandboxFieldDef[]
  records: SandboxRecordDef[]
}

export const SANDBOX_IDS = ['PN', 'AN', 'RN', 'IN', 'MN', 'FN'] as const
export type SandboxId = (typeof SANDBOX_IDS)[number]

/** 沙盒整体状态：由创作者单独判断，不根据五引擎分数计算。 */
export const SANDBOX_STATUS_OPTIONS = ['稳健', '成长', '脆弱', '过载', '缺失', '未知'] as const
export type SandboxStatus = (typeof SANDBOX_STATUS_OPTIONS)[number]

/** 引擎在某个沙盒中的作用性质。 */
export const ENGINE_LINK_ROLE_OPTIONS = ['主要支撑', '辅助支撑', '消耗冲突', '暂无明显影响', '尚未判断'] as const
export type EngineLinkRole = (typeof ENGINE_LINK_ROLE_OPTIONS)[number]

/** RN 动态关系对象列表的字段结构。 */
export const RN_RELATION_FIELDS: RecordSubFieldDef[] = [
  { key: 'name', label: '对象姓名', type: 'text' },
  { key: 'relationType', label: '关系类型', type: 'select', options: ['伴侣', '密友', '亲属', '导师', '学生', '长期合伙人', '其他'] },
  { key: 'status', label: '关系状态', type: 'select', options: ['稳定', '疏远', '冲突', '失联', '已结束', '其他'] },
  { key: 'trust', label: '信任程度', type: 'select', options: ['非常信任', '比较信任', '一般', '缺乏信任', '无法信任'] },
  { key: 'confide', label: '是否能够倾诉', type: 'select', options: ['能', '不能', '视情况'] },
  { key: 'help', label: '是否能够寻求帮助', type: 'select', options: ['能', '不能', '视情况'] },
  { key: 'responsibility', label: '是否愿意相互承担责任', type: 'select', options: ['愿意', '不愿意', '视情况'] },
  { key: 'note', label: '补充描述', type: 'textarea' },
]

export const SANDBOX_META: Record<SandboxId, SandboxMeta> = {
  PN: {
    id: 'PN',
    code: 'PN',
    name: '物理底盘',
    sub: '生理叙事 · 生存物质基础',
    coreQuestion: '这个人物有没有足够的现实资源活下去，并且活得踏实？',
    theory: '人物作为生物体存在的物质基础，包括身体与作息、饮食睡眠、居所、金钱、现金流和现实资源。',
    stable: '物理底盘健康、稳固。现金流与现实资源处于可控状态，生活空间有序，为人物持续行动提供生物学防护基础。',
    overload: '持续疲惫、身体报警、资源紧张、生活空间失控。对额外消耗变得敏感、易怒和抗拒。',
    fields: [
      { key: 'bodyState', label: '身体状态', type: 'select', store: 'fields', options: ['健康', '一般', '较差', '长期患病', '特殊体质', '非生物身体', '不适用'] },
      { key: 'energyState', label: '精力状态', type: 'select', store: 'fields', options: ['充沛', '较充沛', '一般', '容易疲惫', '长期疲惫'] },
      { key: 'sleepState', label: '睡眠情况', type: 'select', store: 'fields', options: ['规律', '偶尔不规律', '长期不规律', '睡眠不足', '特殊睡眠需求'] },
      { key: 'dietState', label: '饮食情况', type: 'select', store: 'fields', options: ['规律', '基本规律', '不规律', '饮食受限', '不需要正常饮食'] },
      { key: 'recovery', label: '身体恢复能力', type: 'select', store: 'fields', options: ['较强', '一般', '较弱', '未知'] },
      { key: 'economyState', label: '经济状况', type: 'select', store: 'fields', options: ['富裕', '宽裕', '普通', '拮据', '贫困', '无固定经济来源'] },
      { key: 'housing', label: '住房状况', type: 'select', store: 'fields', options: ['自有住房', '租住', '与他人同住', '组织提供', '临时居所', '无固定住所'] },
      { key: 'basicGuarantee', label: '基本生活保障', type: 'select', store: 'fields', options: ['充足', '基本满足', '经常不足', '严重不足'] },
      { key: 'resourceStability', label: '资源稳定性', type: 'select', store: 'fields', options: ['稳定充足', '基本稳定', '经常波动', '持续紧张', '严重不足'] },
      { key: 'livingSpace', label: '生活空间', type: 'select', store: 'fields', options: ['稳定有序', '普通居住环境', '拥挤但可维持', '混乱失控', '频繁迁移', '没有固定空间'] },
      { key: 'incomeSource', label: '收入来源', type: 'tags', store: 'tags', options: ['工资', '经营收入', '家族供养', '投资收益', '赏金', '任务报酬', '资源交换', '其他'] },
      { key: 'materialResources', label: '主要物质资源', type: 'tags', store: 'tags', options: ['资金', '食物', '住所', '交通工具', '医疗资源', '装备', '其他'] },
      { key: 'mainPressure', label: '当前主要压力来源', type: 'tags', store: 'tags', options: ['经济压力', '工作负担', '身体疾病', '睡眠不足', '居住条件', '家庭负担', '资源匮乏', '生存环境危险', '其他'] },
      { key: 'callableResources', label: '可调用的现实资源', type: 'tags', store: 'tags', options: [], hint: '关联人物已有的物品、住所、资金、交通工具、医疗设施、组织供给等，也允许自定义。' },
      { key: 'stableTags', label: '基准稳态下的人物表现', type: 'tags', store: 'performance', options: ['能够维持规律生活', '有足够的精力完成日常事务', '能够应对常规生活开支', '身体与生活环境能够支持正常行动', '其他'] },
      { key: 'overloadTags', label: '脆弱过载时的人物表现', type: 'tags', store: 'performance', options: ['容易疲惫或身体不适', '对额外消耗非常敏感', '开始忽略饮食和睡眠', '生活空间变得混乱', '因经济压力减少活动', '其他'] },
      { key: 'custom', label: '自定义补充', type: 'textarea', store: 'box' },
    ],
    records: [],
  },

  AN: {
    id: 'AN',
    code: 'AN',
    name: '能力进化',
    sub: '自我叙事 · 单机系统',
    coreQuestion: '脱离外部组织和身份标签之后，这个人物凭借自身能力能够独立完成什么？',
    theory: '人物脱离外部组织与身份标签后，凭借自身技能、经验与方法能够独立完成事务的能力积累。',
    stable: '技能与经验形成稳定积累，能够独立完成专业工作，并具备持续学习与复用经验的方法。',
    overload: '怀疑自身能力、逃避需要证明能力的任务，学习与工作效率下降，失去成长动力。',
    fields: [
      { key: 'growthGoal', label: '想要学习的能力', type: 'text', store: 'fields', placeholder: '例如：高级炼金术、异界语言、舰队指挥' },
      { key: 'growthTarget', label: '希望达到的水平', type: 'text', store: 'fields', placeholder: '例如：能够独立完成高阶炼金仪式' },
      { key: 'learningState', label: '当前学习状态', type: 'text', store: 'fields', placeholder: '例如：正在跟随导师学习，进度过半' },
      { key: 'growthMainGoal', label: '主要成长目标', type: 'text', store: 'fields', placeholder: '例如：成为能够独立开炉的炼金术士' },
      { key: 'independentAbility', label: '独立解决问题的能力', type: 'tags', store: 'tags', options: ['能独立制定计划', '能独立完成专业工作', '能独立处理突发问题', '能够组织和推进复杂任务', '能够从零开始学习新技能', '能够独立创造作品', '能够处理复杂人际问题', '能够解决现实生活问题', '需要他人指导才能完成复杂任务', '其他'] },
      { key: 'formedMethods', label: '已形成的方法', type: 'tags', store: 'tags', options: ['有固定工作方法', '有自己的学习方法', '有问题分析方法', '有成熟的创作流程', '有独立研究能力', '能够总结并复用经验', '主要依赖经验临场处理', '尚未形成稳定方法', '其他'] },
      { key: 'abilityStrengths', label: '能力优势', type: 'tags', store: 'tags', options: [], hint: '支持自定义，填写人物明显擅长的能力。' },
      { key: 'abilityWeaknesses', label: '能力短板', type: 'tags', store: 'tags', options: [], hint: '支持自定义，填写人物明显薄弱的能力。' },
      { key: 'abilityBottleneck', label: '当前能力瓶颈', type: 'tags', store: 'tags', options: ['缺少知识', '缺少实践经验', '缺少工具或资源', '缺少持续训练', '缺少反馈', '缺少独立完成的机会', '容易半途而废', '其他'] },
      { key: 'positiveFeedback', label: '正反馈来源', type: 'tags', store: 'tags', options: ['完成困难任务', '技能进步', '获得成果', '得到专业认可', '能够独立解决问题', '创造出新作品', '其他'] },
      { key: 'stableTags', label: '基准稳态下的人物表现', type: 'tags', store: 'performance', options: ['能够独立完成任务', '能够持续学习和成长', '能够复用已有经验', '能够解决复杂问题'] },
      { key: 'overloadTags', label: '脆弱过载时的人物表现', type: 'tags', store: 'performance', options: ['怀疑自己的能力', '逃避需要证明能力的任务', '学习和工作效率下降', '失去成长动力', '反复比较自己的能力', '其他'] },
      { key: 'custom', label: '自定义补充', type: 'textarea', store: 'box' },
    ],
    records: [
      {
        key: 'skills',
        label: '专业技能',
        fields: [
          { key: 'name', label: '技能名称', type: 'text', placeholder: '例如：炼金术' },
          { key: 'category', label: '技能类别', type: 'text', placeholder: '例如：学术 / 战斗 / 工艺' },
          { key: 'proficiency', label: '熟练程度', type: 'select', options: ['了解', '入门', '熟练', '精通', '专家级'] },
          { key: 'independent', label: '是否能够独立使用', type: 'select', options: ['能', '不能', '视情况'] },
          { key: 'teach', label: '是否能够教授他人', type: 'select', options: ['能', '不能', '视情况'] },
          { key: 'evidence', label: '相关证明或经历', type: 'textarea', placeholder: '例如：成功炼制三阶药水，并记录了完整配方' },
        ],
      },
      {
        key: 'practice',
        label: '实践经验',
        fields: [
          { key: 'field', label: '实践领域', type: 'text', placeholder: '例如：野外药材采集' },
          { key: 'action', label: '做过什么', type: 'text', placeholder: '例如：连续三年带队进入深山采药' },
          { key: 'duration', label: '持续时间', type: 'text', placeholder: '例如：三年' },
          { key: 'involvement', label: '参与程度', type: 'text', placeholder: '例如：全程主导' },
          { key: 'result', label: '实际结果', type: 'textarea', placeholder: '例如：整理出完整的药材图鉴' },
        ],
      },
      {
        key: 'projects',
        label: '项目经历',
        fields: [
          { key: 'name', label: '项目名称', type: 'text' },
          { key: 'type', label: '项目类型', type: 'text', placeholder: '例如：作品 / 任务 / 工程' },
          { key: 'role', label: '担任角色', type: 'text', placeholder: '例如：主创 / 协助' },
          { key: 'contribution', label: '具体贡献', type: 'textarea' },
          { key: 'completion', label: '完成情况', type: 'text', placeholder: '例如：已完成 / 进行中' },
          { key: 'learning', label: '获得的经验', type: 'textarea' },
        ],
      },
      {
        key: 'workHistory',
        label: '工作履历',
        fields: [
          { key: 'org', label: '单位 / 组织', type: 'text' },
          { key: 'position', label: '职位', type: 'text' },
          { key: 'period', label: '时间段', type: 'text', placeholder: '例如：某年—某年' },
          { key: 'description', label: '工作内容与成果', type: 'textarea' },
        ],
      },
    ],
  },

  RN: {
    id: 'RN',
    code: 'RN',
    name: '深度连接',
    sub: '关系叙事 · 局域网',
    coreQuestion: '这个人物有哪些真正稳定、可信任、可以相互支持的深度关系？',
    theory: '人物真正稳定、可信任、能够相互支持的深度关系网络，是人物获得情绪与现实支撑的局域网。',
    stable: '核心关系稳固，能够表达真实感受、给予和接受帮助，并维持长期信任。',
    overload: '回避重要关系、过度付出或压抑需求，对关系变化高度敏感，陷入消耗型关系。',
    fields: [
      { key: 'coreIntimacyCount', label: '核心亲密关系数量', type: 'number', store: 'fields', hint: '不要求精确，无法确定可留空。' },
      { key: 'importantFriendCount', label: '重要朋友数量', type: 'number', store: 'fields' },
      { key: 'longTermPartnerCount', label: '长期合作伙伴数量', type: 'number', store: 'fields' },
      { key: 'familyRelationCount', label: '家庭关系数量', type: 'number', store: 'fields' },
      { key: 'otherImportantCount', label: '其他重要关系数量', type: 'number', store: 'fields' },
      { key: 'relationStability', label: '关系稳定程度', type: 'select', store: 'fields', options: ['极其稳固', '相对稳定', '存在裂痕', '经常发生冲突', '随时可能断裂'] },
      { key: 'mutualSupport', label: '相互支持程度', type: 'select', store: 'fields', options: ['双向深度支持', '基本相互支持', '礼尚往来', '一方付出较多', '长期单向付出', '几乎没有支持'] },
      { key: 'relationBoundary', label: '关系边界', type: 'tags', store: 'tags', options: ['能够表达自己的真实想法', '能够拒绝对方', '能够尊重彼此的独立空间', '容易过度承担对方的责任', '容易压抑自己的需求', '关系中存在控制或依赖', '关系边界不清晰', '其他'] },
      { key: 'relationPressure', label: '主要关系压力', type: 'tags', store: 'tags', options: ['缺少亲密关系', '缺少信任', '容易被误解', '关系冲突频繁', '付出得不到回应', '关系突然中断', '过度依赖某个人', '难以建立长期关系', '其他'] },
      { key: 'availableSupport', label: '可获得的支持', type: 'tags', store: 'tags', options: ['情绪支持', '生活照顾', '经济支持', '专业帮助', '信息与建议', '危机援助', '陪伴', '其他'] },
      { key: 'stableTags', label: '基准稳态下的人物表现', type: 'tags', store: 'performance', options: ['能够表达真实感受', '能够给予和接受帮助', '能够维持长期信任', '能够处理关系冲突'] },
      { key: 'overloadTags', label: '脆弱过载时的人物表现', type: 'tags', store: 'performance', options: ['回避重要关系', '过度付出', '不愿表达真实需求', '对关系变化高度敏感', '陷入消耗型关系', '其他'] },
      { key: 'custom', label: '自定义补充', type: 'textarea', store: 'box' },
    ],
    records: [
      {
        key: 'trustObjects',
        label: '核心信任对象',
        fields: [
          { key: 'name', label: '对象姓名', type: 'text' },
          { key: 'relationType', label: '关系类型', type: 'select', options: ['伴侣', '密友', '亲属', '导师', '学生', '长期合伙人', '其他'] },
          { key: 'status', label: '关系状态', type: 'select', options: ['稳定', '疏远', '冲突', '失联', '已结束', '其他'] },
          { key: 'trust', label: '信任程度', type: 'select', options: ['非常信任', '比较信任', '一般', '缺乏信任', '无法信任'] },
          { key: 'confide', label: '是否能够倾诉', type: 'select', options: ['能', '不能', '视情况'] },
          { key: 'help', label: '是否能够寻求帮助', type: 'select', options: ['能', '不能', '视情况'] },
          { key: 'responsibility', label: '是否愿意相互承担责任', type: 'select', options: ['愿意', '不愿意', '视情况'] },
          { key: 'note', label: '补充描述', type: 'textarea' },
        ],
      },
    ],
  },

  IN: {
    id: 'IN',
    code: 'IN',
    name: '社会舞台',
    sub: '社会叙事 · 广域网',
    coreQuestion: '这个人物在社会结构中处于什么位置，拥有什么样的身份、影响力和社会资源？',
    theory: '人物在社会结构中的位置，包括身份、阶层、圈层、人脉与影响力，是人物获取社会资源的广域网。',
    stable: '能够利用已有社会资源，在组织中发挥作用，并维护自己的社会位置。',
    overload: '过度在意外界评价、害怕失去社会位置，回避公开竞争或被组织关系牵制。',
    fields: [
      { key: 'socialPosition', label: '所处阶层或社会位置', type: 'select', store: 'fields', options: ['上层', '中上层', '中层', '中下层', '底层', '边缘群体', '无明确阶层', '皇室', '贵族', '世家', '宗门核心', '普通弟子', '散修', '平民', '奴隶', '其他'] },
      { key: 'orgPosition', label: '组织内部职位', type: 'text', store: 'fields' },
      { key: 'decisionRights', label: '决策权限', type: 'text', store: 'fields' },
      { key: 'managementScope', label: '管理范围', type: 'text', store: 'fields' },
      { key: 'resourceAccess', label: '组织资源调用权限', type: 'text', store: 'fields' },
      { key: 'socialInfluence', label: '社会影响力', type: 'select', store: 'fields', options: ['举足轻重', '有较大影响', '小有名气', '普通', '透明边缘', '声名狼藉'] },
      { key: 'discoursePower', label: '话语权', type: 'select', store: 'fields', options: ['能够决定重要事项', '在重要决策中有发言权', '有一席之地', '主要服从他人安排', '人微言轻', '没有话语权'] },
      { key: 'publicReputation', label: '公众评价 / 社会声誉', type: 'select', store: 'fields', options: ['广受尊重', '普遍认可', '评价普通', '评价两极分化', '负面评价较多', '声名狼藉', '不为公众所知'] },
      { key: 'orgPowerPosition', label: '组织内的权力位置', type: 'select', store: 'fields', options: ['最高决策者', '核心管理者', '中层管理者', '普通成员', '外围成员', '被管理者', '无组织归属', '其他'] },
      { key: 'socialCircles', label: '所属圈层', type: 'tags', store: 'tags', options: ['学术圈', '商业圈', '政治圈', '艺术圈', '军事圈', '宗门圈', '贵族圈', '地方社群', '其他'] },
      { key: 'socialPressure', label: '主要社会压力', type: 'tags', store: 'tags', options: ['身份地位不稳定', '缺少社会认可', '缺少人脉资源', '组织内部竞争', '权力冲突', '社会舆论压力', '被边缘化', '身份受到质疑', '其他'] },
      { key: 'stableTags', label: '基准稳态下的人物表现', type: 'tags', store: 'performance', options: ['能够利用已有社会资源', '能够在组织中发挥作用', '能够维护自己的社会位置', '能够与不同圈层进行合作'] },
      { key: 'overloadTags', label: '脆弱过载时的人物表现', type: 'tags', store: 'performance', options: ['过度在意外界评价', '害怕失去社会位置', '回避公开竞争', '被组织关系牵制', '拒绝参与社会活动', '其他'] },
      { key: 'custom', label: '自定义补充', type: 'textarea', store: 'box' },
    ],
    records: [
      {
        key: 'connections',
        label: '人脉资源',
        fields: [
          { key: 'name', label: '人物名称', type: 'text' },
          { key: 'identity', label: '社会身份', type: 'text' },
          { key: 'org', label: '所属组织', type: 'text' },
          { key: 'relationType', label: '关系类型', type: 'text', placeholder: '例如：盟友 / 合作 / 师生' },
          { key: 'resources', label: '能够提供的资源', type: 'textarea' },
          { key: 'influenceScope', label: '影响范围', type: 'text', placeholder: '例如：在商会内可调度三成运力' },
        ],
      },
    ],
  },

  MN: {
    id: 'MN',
    code: 'MN',
    name: '意义导航',
    sub: '宏大叙事 · 统摄层',
    coreQuestion: '这个人物为什么而活，什么值得投入，什么事情不能妥协？',
    theory: '人物的价值取向、人生目标与不可妥协的原则，是统摄其行动方向的意义来源。',
    stable: '目标明确，行动与价值观一致，能够坚持长期追求并解释自己为什么做某件事。',
    overload: '对未来感到迷茫，原有目标失去吸引力，怀疑坚持的事情，产生空虚感或陷入价值冲突。',
    fields: [
      { key: 'longVision', label: '长期愿景', type: 'textarea', store: 'fields', placeholder: '想成为什么样的人？希望建立什么样的生活？希望世界发生什么改变？希望留下什么成果？' },
      { key: 'ultimatePursuit', label: '终极追求', type: 'select', store: 'fields', options: ['自我实现', '真相与知识', '自由与解放', '爱与联结', '秩序与稳定', '权力与影响', '创造与传承', '超越自我', '守护某种信念', '其他'] },
      { key: 'meaningDilemma', label: '当前意义困境', type: 'select', store: 'fields', options: ['不知道自己想要什么', '原有目标已经失效', '理想与现实冲突', '无法坚持原有信念', '失去重要的人生意义来源', '目标实现后感到空虚', '不知道未来方向', '没有明显困境', '其他'] },
      { key: 'coreValues', label: '核心价值观', type: 'tags', store: 'tags', options: ['自由', '安全', '爱与亲情', '责任', '忠诚', '公平', '正义', '权力', '成就', '知识', '真相', '秩序', '创造', '探索', '成长', '信仰', '集体', '个人尊严', '其他'] },
      { key: 'lifeGoals', label: '人生目标', type: 'tags', store: 'tags', options: ['获得幸福', '保护重要的人', '实现个人理想', '获得自由', '获得权力', '获得财富', '获得知识', '探索世界', '创造某种事业', '改变现有世界', '追求真理', '实现某种信念', '其他'] },
      { key: 'uncompromisable', label: '不可妥协的原则', type: 'tags', store: 'tags', options: ['不背叛重要的人', '不放弃个人尊严', '不伤害无辜者', '不接受被控制', '不放弃自由', '不违背信仰', '不放弃追求真相', '不牺牲重要的人', '不做违背底线的事情', '其他自定义'] },
      { key: 'importantBeliefs', label: '重要信念', type: 'tags', store: 'tags', options: ['善有善报', '实力决定一切', '人可以改变命运', '只有自己能够依靠', '关系比利益重要', '世界存在客观规律', '一切都可以被理解', '命运无法改变', '其他'] },
      { key: 'spiritualSupport', label: '精神支撑来源', type: 'tags', store: 'tags', options: ['家人', '伴侣', '朋友', '信仰', '理想', '事业', '知识', '创作', '责任', '个人荣誉', '其他'] },
      { key: 'meaningSources', label: '人生意义来源', type: 'tags', store: 'tags', options: ['爱与被爱', '创造价值', '帮助他人', '完成目标', '探索未知', '理解世界', '守护重要的人', '实现自由', '延续某种事业', '其他'] },
      { key: 'stableTags', label: '基准稳态下的人物表现', type: 'tags', store: 'performance', options: ['目标明确', '行动与价值观一致', '能够坚持长期追求', '能够解释自己为什么做某件事'] },
      { key: 'overloadTags', label: '脆弱过载时的人物表现', type: 'tags', store: 'performance', options: ['对未来感到迷茫', '原有目标失去吸引力', '怀疑自己坚持的事情', '产生空虚感', '陷入价值冲突', '其他'] },
      { key: 'custom', label: '自定义补充', type: 'textarea', store: 'box' },
    ],
    records: [
      {
        key: 'valueConflicts',
        label: '价值冲突',
        fields: [
          { key: 'partyA', label: '冲突双方 A', type: 'text', placeholder: '例如：自由' },
          { key: 'partyB', label: '冲突双方 B', type: 'text', placeholder: '例如：责任' },
          { key: 'priority', label: '通常优先选择哪一方', type: 'text', placeholder: '例如：通常优先选择自由' },
          { key: 'changeCondition', label: '什么情况下可能改变选择', type: 'textarea' },
        ],
      },
    ],
  },

  FN: {
    id: 'FN',
    code: 'FN',
    name: '系统运转',
    sub: '功能叙事 · 共识层',
    coreQuestion: '这个人物通过什么规则、流程和机制维持生活与工作稳定运行？',
    theory: '人物实际建立并维持生活与工作稳定运行的规则、流程与机制，是人物功能运转的共识层。',
    stable: '日常生活运行稳定，能够按流程完成工作、协调任务，并发现和修复机制问题。',
    overload: '日常安排混乱、任务积压、流程失效，反复改变计划或明知机制有问题却无法调整。',
    fields: [
      { key: 'decisionProcess', label: '决策流程', type: 'select', store: 'fields', options: ['自己独立决定', '收集信息后决定', '与他人协商决定', '由上级决定', '按规则自动执行', '视情况临时决定'] },
      { key: 'timeManagement', label: '时间管理方式', type: 'select', store: 'fields', options: ['固定时间表', '任务优先级安排', '按截止日期推进', '自由安排', '临时安排', '缺少管理方式'] },
      { key: 'taskManagement', label: '任务管理方式', type: 'select', store: 'fields', options: ['清单管理', '项目管理', '日历管理', '口头约定', '他人安排', '临时处理', '其他'] },
      { key: 'collaboration', label: '协作机制', type: 'select', store: 'fields', options: ['明确分工', '定期沟通', '统一指挥', '自由协作', '按流程交接', '缺少稳定协作机制'] },
      { key: 'ruleExecution', label: '规则执行方式', type: 'select', store: 'fields', options: ['严格执行', '原则上执行，允许调整', '根据情况灵活处理', '经常临时改变', '缺乏明确规则'] },
      { key: 'systemStability', label: '机制稳定程度', type: 'select', store: 'fields', options: ['极其稳定', '比较稳定', '一般', '经常变动', '濒临崩溃', '尚未形成机制'] },
      { key: 'orgManagement', label: '组织管理机制', type: 'textarea', store: 'fields', placeholder: '谁负责决策？谁负责执行？谁负责监督？如何分配资源？如何处理冲突？' },
      { key: 'dailyMechanisms', label: '日常生活机制', type: 'tags', store: 'tags', options: ['有固定作息', '有固定饮食安排', '有家务分工', '有生活管理方法', '有固定生活习惯'] },
      { key: 'workflowMechanisms', label: '工作流程', type: 'tags', store: 'tags', options: ['有固定工作流程', '有明确的工作步骤', '有任务交接机制', '有工作检查机制', '能够持续复用工作方法'] },
      { key: 'fixedHabits', label: '已形成的固定习惯', type: 'tags', store: 'tags', options: ['定期检查', '定期复盘', '记录重要信息', '提前准备', '固定时间完成任务', '及时整理', '按计划执行', '其他'] },
      { key: 'systemBottleneck', label: '现有系统的主要瓶颈', type: 'tags', store: 'tags', options: ['流程过于复杂', '分工不明确', '缺少执行能力', '信息传递不畅', '资源分配不合理', '规则不适用', '缺少反馈机制', '过度依赖某个人', '其他'] },
      { key: 'stableTags', label: '基准稳态下的人物表现', type: 'tags', store: 'performance', options: ['日常生活运行稳定', '能够按照流程完成工作', '能够协调不同任务', '能够发现并修复机制问题'] },
      { key: 'overloadTags', label: '脆弱过载时的人物表现', type: 'tags', store: 'performance', options: ['日常安排混乱', '任务积压', '流程失效', '反复改变计划', '明知机制有问题却无法调整', '其他'] },
      { key: 'custom', label: '自定义补充', type: 'textarea', store: 'box' },
    ],
    records: [
      {
        key: 'businessModel',
        label: '商业模式或经营机制',
        fields: [
          { key: 'business', label: '经营内容', type: 'text' },
          { key: 'income', label: '收入来源', type: 'text' },
          { key: 'cost', label: '成本支出', type: 'text' },
          { key: 'resourceAllocation', label: '资源分配', type: 'text' },
          { key: 'operations', label: '运营流程', type: 'textarea' },
        ],
      },
    ],
  },
}

export const SANDBOX_ORDER: SandboxId[] = [...SANDBOX_IDS]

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

function asRecordArray(value: unknown): Record<string, any>[] {
  if (Array.isArray(value)) return value.filter((item) => item && typeof item === 'object') as Record<string, any>[]
  return []
}

function coerceScalar(value: unknown, type: SandboxFieldType): any {
  if (type === 'number') {
    const text = String(value ?? '').trim()
    if (!text) return ''
    const num = Number(text)
    return Number.isFinite(num) ? num : ''
  }
  return asString(value)
}

/** 创建一个引擎关联单元格。 */
export function createEngineLink(): Record<string, any> {
  return { role: '', note: '' }
}

/** 创建某个沙盒的引擎关联矩阵（五个引擎各一个单元格）。 */
export function createEngineLinks(): Record<EngineKey, Record<string, any>> {
  const links: Record<string, any> = {}
  for (const key of ENGINE_KEYS) links[key] = createEngineLink()
  return links as Record<EngineKey, Record<string, any>>
}

/** 归一化引擎关联矩阵，保留未知引擎键。 */
export function normalizeEngineLinks(raw: unknown): Record<string, any> {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const links: Record<string, any> = createEngineLinks()
  for (const key of ENGINE_KEYS) {
    const cell = source[key]
    const base = typeof cell === 'object' && cell && !Array.isArray(cell) ? cell as Record<string, any> : {}
    links[key].role = asString(base.role)
    links[key].note = asString(base.note)
  }
  for (const [key, value] of Object.entries(source)) {
    if (links[key]) continue
    links[key] = { role: asString(value), note: '' }
  }
  return links
}

/** 归一化一条结构化记录。 */
function normalizeRecord(def: SandboxRecordDef, raw: unknown): Record<string, any> {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const record: Record<string, any> = { id: asString(source.id) || `rec_${Math.random().toString(36).slice(2, 10)}` }
  for (const sub of def.fields) record[sub.key] = coerceScalar(source[sub.key], sub.type)
  for (const [key, value] of Object.entries(source)) {
    if (record[key] !== undefined) continue
    record[key] = value
  }
  return record
}

/** 归一化一组结构化记录。 */
function normalizeRecords(def: SandboxRecordDef, raw: unknown): Record<string, any>[] {
  return asRecordArray(raw).map((item) => normalizeRecord(def, item))
}

/** 归一化 RN 动态关系对象列表（保留历史 name / type / desc 字段）。 */
function normalizeRelations(raw: unknown): Record<string, any>[] {
  return asRecordArray(raw).map((item) => {
    const record: Record<string, any> = {
      id: asString(item.id) || `rel_${Math.random().toString(36).slice(2, 10)}`,
      name: asString(item.name),
      relationType: asString(item.relationType || item.type),
      status: asString(item.status),
      trust: asString(item.trust),
      confide: asString(item.confide),
      help: asString(item.help),
      responsibility: asString(item.responsibility),
      note: asString(item.note || item.desc),
    }
    for (const [key, value] of Object.entries(item)) {
      if (record[key] !== undefined) continue
      record[key] = value
    }
    return record
  })
}

/** 归一化单个沙盒对象：补齐新结构，保留历史字段与未知键。 */
export function normalizeSandboxBox(id: SandboxId, raw: unknown): Record<string, any> {
  const meta = SANDBOX_META[id]
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}

  const box: Record<string, any> = {
    status: '',
    fields: {},
    tags: {},
    records: {},
    relations: [],
    stableTags: [],
    overloadTags: [],
    actualPerformance: '',
    overloadPerformance: '',
    custom: '',
    engineLinks: createEngineLinks(),
  }

  box.status = asString(source.status)

  const rawFields = typeof source.fields === 'object' && source.fields && !Array.isArray(source.fields) ? source.fields as Record<string, any> : {}
  const rawTags = typeof source.tags === 'object' && source.tags && !Array.isArray(source.tags) ? source.tags as Record<string, any> : {}
  const rawRecords = typeof source.records === 'object' && source.records && !Array.isArray(source.records) ? source.records as Record<string, any> : {}

  for (const def of meta.fields) {
    if (def.store === 'fields') box.fields[def.key] = coerceScalar(rawFields[def.key], def.type)
    else if (def.store === 'tags') box.tags[def.key] = asStringArray(rawTags[def.key])
    else if (def.store === 'performance') box[def.key] = asStringArray(source[def.key])
    else if (def.store === 'box') box[def.key] = asString(source[def.key])
  }

  for (const def of meta.records) box.records[def.key] = normalizeRecords(def, rawRecords[def.key])

  if (id === 'RN') box.relations = normalizeRelations(source.relations)

  box.actualPerformance = asString(source.actualPerformance)
  box.overloadPerformance = asString(source.overloadPerformance)
  box.engineLinks = normalizeEngineLinks(source.engineLinks)

  // 保留未知的顶层键，不丢弃既有资料。
  for (const [key, value] of Object.entries(source)) {
    if (key in box) continue
    box[key] = value
  }
  return box
}

/** 归一化整份现实承载条件数据。 */
export function normalizeSandboxData(raw: unknown): Record<string, any> {
  const source = typeof raw === 'object' && raw && !Array.isArray(raw) ? raw as Record<string, any> : {}
  const out: Record<string, any> = {}
  for (const id of SANDBOX_IDS) out[id] = normalizeSandboxBox(id, source[id])
  for (const [key, value] of Object.entries(source)) {
    if (key in out) continue
    out[key] = value
  }
  return out
}

/** 创建模块 04 的初始状态。 */
export function createInitialSandboxData(): Record<string, any> {
  return normalizeSandboxData({})
}

/** 判断沙盒整体状态是否已由创作者明确设定。 */
export function isSandboxStatusSet(status: unknown): boolean {
  return typeof status === 'string' && status.trim() !== ''
}
