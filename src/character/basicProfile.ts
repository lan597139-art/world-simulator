/**
 * 人物种子编辑器 · 基础档案数据结构。
 *
 * 本模块是「基础填写」的单一事实来源：选项目录、默认结构、以及旧档案的
 * 兼容归一化。所有字段最终都存放在人物的 `basic_profile` JSON 中，保持
 * 独立字段、不拼接、不推断。
 *
 * 设计约束（对应需求 10.3 / 10.4）：
 * - 单选 / 多选一律保存为结构化值（字符串或字符串数组），不合并成一段文本。
 * - 新增字段全部落在既有 `basic_profile` JSON 内，不改动数据库字段与保存接口。
 * - 旧人物档案缺少新字段时显示为空，不报错、不自动推断。
 * - 历史键（`age` / `nation` / `org` / `socialClass` / `profession` / `role` /
 *   `appearance` / `education` / `degree` / `background` / `gender` 等）必须保留，
 *   供既有 AI 上下文与旧数据继续读取。
 */

import { normalizeRelations } from './relationships'

export type BasicProfile = Record<string, any>

/** 通用多值 / 单值字符串数组的安全化。 */
function asStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return []
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'string' ? item : String(item ?? ''))).filter(Boolean)
  if (typeof value === 'string') return value.trim() ? [value.trim()] : []
  return [String(value)]
}

/** 通用对象数组的安全化，保留每个对象的原始字段。 */
function asRecordArray(value: unknown): Record<string, any>[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is Record<string, any> => Boolean(item) && typeof item === 'object')
}

// =====================================================================
// 选项目录（预设选项，均允许自定义新增，自定义项保留为独立数据）
// =====================================================================

/** 1. 人物类型 */
export const CHARACTER_TYPE_OPTIONS = [
  '普通人物',
  '主角',
  '重要配角',
  '次要配角',
  '反派人物',
  '重要 NPC',
  '功能性 NPC',
  '路人 / 群体角色',
  'AI伴侣自我人物（我）',
]

/** 2.1 人物状态 */
export const CHARACTER_STATUS_OPTIONS = [
  '正常存在',
  '已死亡',
  '失踪',
  '封印',
  '沉睡',
  '转世',
  '已退场',
  '未知',
]

/** 2.2 物种 */
export const SPECIES_OPTIONS = [
  '人类',
  '半人 / 混血',
  '仙族',
  '神族',
  '魔族',
  '妖族',
  '灵族',
  '鬼族',
  '兽族',
  '精灵族',
  '龙族',
  '机械生命',
  '人工智能',
  '植物生命',
  '元素生命',
]

/** 2.2 年龄阶段 */
export const AGE_STAGE_OPTIONS = [
  '婴幼年',
  '少年',
  '青年',
  '壮年',
  '中年',
  '老年',
  '不适用',
  '未知',
]

/** 2.2 年龄单位 */
export const AGE_UNIT_OPTIONS = ['岁', '月', '天']

/** 2.2 性别 */
export const GENDER_OPTIONS = ['男', '女', '非二元', '无性别', '未知']

/** 2.2 婚恋状态 */
export const MARITAL_STATUS_OPTIONS = [
  '未婚 / 单身',
  '恋爱中',
  '已婚',
  '已订婚',
  '离异',
  '丧偶',
  '关系状态复杂',
  '不适用',
  '未知',
]

/** 3.1 所属世界绑定方式 */
export const WORLD_BINDING_OPTIONS = ['独立存在 / 不绑定世界', '当前世界', '其他世界']

/** 3.4 组织类型 */
export const ORG_TYPE_OPTIONS = [
  '国家 / 政权机构',
  '皇室 / 朝廷',
  '宗门',
  '家族 / 世家',
  '学院 / 学派',
  '军事组织',
  '商会 / 商业组织',
  '帮派',
  '秘密组织',
  '宗教组织',
  '行会 / 职业组织',
  '冒险者公会',
]

/** 3.4 组织加入状态 */
export const ORG_JOIN_STATUS_OPTIONS = ['在职', '已退出', '被驱逐', '潜伏', '名义所属']

/** 3.5 社会身份 */
export const SOCIAL_IDENTITY_OPTIONS = [
  '平民',
  '贵族 / 世家成员',
  '皇室成员',
  '官员',
  '统治者',
  '修士 / 修炼者',
  '宗门弟子',
  '宗门长老',
  '宗门掌门',
  '商人',
  '军人',
  '学者',
  '教师',
  '医者',
  '工匠',
  '艺术家',
  '奴仆 / 仆从',
  '佣兵',
  '冒险者',
  '流民 / 难民',
  '囚犯',
  '隐居者',
]

/** 3.6 职业（现实） */
export const PROFESSION_REAL_OPTIONS = [
  '行政 / 治理',
  '商业 / 经商',
  '农业 / 务农',
  '手工业 / 制造',
  '教育 / 研究',
  '医疗 / 医术',
  '军事 / 战斗',
  '艺术 / 创作',
  '服务 / 劳动',
  '交通 / 运输',
  '法律 / 司法',
  '媒体 / 信息',
  '科技 / 工程',
  '无固定职业',
]

/** 3.6 职业（幻想） */
export const PROFESSION_FANTASY_OPTIONS = [
  '修炼 / 求道',
  '炼丹',
  '炼器',
  '制符',
  '阵法',
  '灵植',
  '驯兽',
  '采矿',
  '采药',
  '佣兵',
  '护卫 / 侍从',
  '赏金猎人',
  '冒险者',
  '占卜 / 术士',
]

/** 3.6 职业状态 */
export const PROFESSION_STATUS_OPTIONS = ['在职', '兼职', '失业', '退休', '隐退']

/** 3.7 人物定位 */
export const CHARACTER_ROLE_OPTIONS = [
  '核心主角',
  '重要主角',
  '重要配角',
  '次要配角',
  '主要反派',
  '次要反派',
  '关键推动人物',
  '关系人物',
  '功能性 NPC',
  '背景人物',
  '群体角色',
]

/** 4.1 外貌印象 */
export const APPEARANCE_TAG_OPTIONS = [
  '清秀',
  '秀丽',
  '英俊',
  '俊美',
  '普通',
  '粗犷',
  '威严',
  '稚嫩',
  '成熟',
  '苍老',
  '冷峻',
  '温和',
  '精致',
  '明艳',
  '平凡',
  '特殊 / 非人类外貌',
]

/** 4.2 体型特征 */
export const BODY_TAG_OPTIONS = [
  '瘦弱',
  '纤细',
  '匀称',
  '健壮',
  '肌肉发达',
  '丰满',
  '高大',
  '矮小',
  '肥胖',
  '轻盈',
  '特殊体型',
]

/** 4.2 体态特征 */
export const BODY_SHAPE_OPTIONS = ['挺拔', '佝偻', '轻盈', '笨重', '灵活']

/** 4.3 肤色 */
export const SKIN_COLOR_OPTIONS = [
  '白皙',
  '白',
  '偏黄',
  '小麦色',
  '古铜色',
  '黝黑',
  '苍白',
  '红润',
  '特殊肤色',
]

/** 4.3 发型 */
export const HAIRSTYLE_OPTIONS = [
  '短发',
  '中长发',
  '长发',
  '卷发',
  '直发',
  '束发',
  '编发',
  '光头',
]

/** 4.3 发色 */
export const HAIR_COLOR_OPTIONS = [
  '黑色',
  '棕色',
  '金色',
  '银色',
  '白色',
  '红色',
  '蓝色',
  '绿色',
  '紫色',
  '渐变色',
]

/** 4.3 眼型 */
export const EYE_SHAPE_OPTIONS = ['圆眼', '杏眼', '细长眼', '凤眼', '下垂眼', '锐利眼']

/** 4.3 眼色 */
export const EYE_COLOR_OPTIONS = [
  '黑色',
  '棕色',
  '蓝色',
  '绿色',
  '灰色',
  '金色',
  '红色',
  '紫色',
  '异色瞳',
]

/** 4.3 显著身体特征 */
export const BODY_FEATURE_OPTIONS = [
  '胎记',
  '疤痕',
  '纹身',
  '胎痣',
  '异瞳',
  '尖耳',
  '兽耳',
  '尾巴',
  '鳞片',
  '角',
  '翅膀',
  '机械义体',
  '特殊纹路',
  '特殊器官',
]

/** 4.4 穿着风格 */
export const CLOTHING_STYLE_OPTIONS = [
  '日常便服',
  '正式服装',
  '古典服饰',
  '宗门服饰',
  '华贵服饰',
  '朴素服饰',
  '战斗装备',
  '轻便装束',
  '传统民族服饰',
  '制服',
  '职业装',
  '礼服',
  '运动装',
]

/** 4.5 整体气质 */
export const AURA_TAG_OPTIONS = [
  '温和',
  '清冷',
  '活泼',
  '沉稳',
  '威严',
  '疏离',
  '慵懒',
  '儒雅',
  '凌厉',
  '神秘',
  '自然亲和',
  '端庄',
  '张扬',
  '朴实',
  '阴郁',
  '轻佻',
]

/** 4.6 声音类型 */
export const VOICE_TYPE_OPTIONS = [
  '清亮',
  '低沉',
  '温润',
  '沙哑',
  '尖细',
  '磁性',
  '柔和',
  '冷淡',
  '洪亮',
  '机械音',
  '非人类声音',
]

/** 5.1 教育类型 */
export const EDUCATION_TYPE_OPTIONS = [
  '普通教育',
  '职业教育',
  '师徒传承',
  '宗门教育',
  '家族教育',
  '学院教育',
  '军事训练',
  '私人指导',
  '自学',
  '未接受系统教育',
]

/** 5.1 学习状态 */
export const STUDY_STATUS_OPTIONS = [
  '在读',
  '已毕业',
  '中途退出',
  '曾经学习',
  '未接受系统教育',
  '不适用',
]

/** 5.2 学历层级 */
export const EDUCATION_LEVEL_OPTIONS = [
  '无',
  '小学',
  '初中',
  '高中 / 中专',
  '专科',
  '本科',
  '硕士研究生',
  '博士研究生',
  '不适用',
  '未知',
]

/** 5.2 学位 */
export const DEGREE_OPTIONS = ['无学位', '学士', '硕士', '博士', '不适用', '未知']

/** 5.3 资格证书（现实） */
export const QUALIFICATION_REAL_OPTIONS = [
  '教师资格',
  '医师资格',
  '律师资格',
  '工程技术资格',
  '职业技能证书',
]

/** 5.3 资格证书（幻想） */
export const QUALIFICATION_FANTASY_OPTIONS = [
  '炼丹师',
  '炼器师',
  '制符师',
  '阵法师',
  '医师',
  '灵植师',
  '驯兽师',
]

/** 5.4 语言熟练程度 */
export const LANGUAGE_PROFICIENCY_OPTIONS = [
  '母语',
  '流利',
  '熟练',
  '基础',
  '仅能理解',
  '不会',
]

/** 6.1 家庭结构 */
export const FAMILY_STRUCTURE_OPTIONS = [
  '双亲家庭',
  '单亲家庭',
  '隔代抚养',
  '大家庭',
  '独自生活',
  '孤儿',
  '无家庭关系',
  '非传统家庭结构',
  '未知',
]

/** 6.2 家庭成员关系类型 */
export const FAMILY_RELATION_OPTIONS = [
  '父亲',
  '母亲',
  '养父',
  '养母',
  '兄弟',
  '姐妹',
  '祖父母',
  '外祖父母',
  '子女',
  '监护人',
  '其他亲属',
  '其他重要关系',
]

/** 6.2 家庭关系状态 */
export const FAMILY_RELATION_STATUS_OPTIONS = ['正常', '疏远', '失联', '冲突', '已故', '未知']

/** 6.3 成长环境 */
export const GROWTH_ENVIRONMENT_OPTIONS = [
  '富裕家庭',
  '普通家庭',
  '贫困家庭',
  '贵族 / 世家环境',
  '宗门环境',
  '皇室环境',
  '军事环境',
  '学术环境',
  '商业环境',
  '孤儿院 / 收容机构',
  '流浪生活',
  '独自成长',
]

/** 8.1 特殊身份设定 */
export const SPECIAL_IDENTITY_OPTIONS = [
  '身份隐藏',
  '身份伪装',
  '双重身份',
  '多重身份',
  '特殊血脉',
  '特殊体质',
  '身份存疑',
  '身份待揭露',
  '真实身份与表面身份不同',
  '非常规存在',
]

/** 9.1 生活习惯 */
export const HABIT_OPTIONS = [
  '早起',
  '晚睡',
  '作息规律',
  '作息不规律',
  '喜欢独处',
  '喜欢热闹',
  '喜欢阅读',
  '喜欢运动',
  '喜欢饮茶',
  '喜欢饮酒',
  '喜欢烹饪',
  '喜欢收藏',
]

/** 9.2 兴趣与爱好 */
export const HOBBY_OPTIONS = [
  '阅读',
  '写作',
  '绘画',
  '音乐',
  '舞蹈',
  '运动',
  '烹饪',
  '园艺',
  '收藏',
  '旅行',
  '研究',
  '手工',
  '社交',
  '狩猎',
  '钓鱼',
  '修炼',
]

/** 9.4 公开信息与隐私信息 */
export const INFO_VISIBILITY_OPTIONS = ['公开信息', '仅熟人知晓', '隐藏信息', '尚未确定']

// =====================================================================
// 默认结构
// =====================================================================

/** 基础档案的完整默认结构（新建人物时使用，保存时只写入有值的字段）。 */
export const BASIC_PROFILE_EMPTY: BasicProfile = {
  // 2.1 基础身份
  name: '',
  aliases: [],
  code: '',
  avatar: '',
  portraits: [],
  profileTags: [],
  status: '',
  characterType: '',

  // 2.2 物种
  species: '',
  race: '',
  bloodline: '',
  mixedBlood: '',
  speciesNote: '',

  // 2.2 年龄
  actualAge: '',
  ageUnit: '',
  apparentAge: '',
  ageStage: '',
  birthDate: '',
  birthday: '',
  expectedLifespan: '',
  lifeStage: '',

  // 2.2 性别
  gender: '',
  biologicalSex: '',
  genderIdentity: '',
  genderPresentation: '',
  pronouns: '',

  // 2.2 婚恋状态
  maritalStatus: '',
  spouse: '',
  intimateRelations: [],

  // 人物关系：统一数据源，供 03 核心信任 / 03 人脉资源 / 06 当前关系状态引用
  relationships: [],

  // 3.1 所属世界（世界 ID 由页面顶层状态承载，这里保存绑定方式）
  worldBinding: '',

  // 3.2 出生与居住地
  birthCountry: '',
  birthCity: '',
  birthDetail: '',
  currentCountry: '',
  currentCity: '',
  currentDetail: '',

  // 3.3 国家 / 地区
  nationalities: [],
  originRegion: '',
  residenceRegions: [],
  specialAffiliation: [],

  // 3.4 所属组织
  orgs: [],

  // 3.5 社会身份
  socialIdentities: [],

  // 3.6 职业
  professions: [],
  mainProfession: '',
  subProfession: '',
  professionLevel: '',
  professionStatus: '',

  // 3.7 人物定位
  role: '',

  // 4.1 整体外貌
  appearanceTags: [],

  // 4.2 体型
  bodyTags: [],
  height: '',
  weight: '',
  bodyShape: '',

  // 4.3 肤色与身体特征
  skinColor: '',
  hairstyle: '',
  hairColor: '',
  eyeShape: '',
  eyeColor: '',
  bodyFeatures: [],

  // 4.4 穿着风格
  clothingStyles: [],
  usualClothing: '',
  signatureAccessories: '',
  weaponsItems: '',
  specialEquipment: '',

  // 4.5 整体气质
  auraTags: [],

  // 4.6 声音特征
  voiceTypes: [],
  voiceDesc: '',
  speakingSpeed: '',
  accent: '',
  commonTone: '',
  specialVoice: '',

  // 4.7 外貌补充描述（沿用旧键 `appearance`）
  appearance: '',

  // 5.1 教育经历
  educationExperiences: [],

  // 5.2 学历与学位
  educationLevel: '',
  degree: '',

  // 5.3 资格证书与职业资质
  qualifications: [],
  qualificationLevel: '',
  qualificationOrg: '',
  qualificationDate: '',
  qualificationStatus: '',

  // 5.4 语言能力
  languages: [],

  // 6.1 家庭结构
  familyStructure: '',

  // 6.2 重要家庭成员
  familyMembers: [],

  // 6.3 成长环境
  growthEnvironment: [],
  primaryCaregiver: '',
  growthRegion: '',
  growthEnvironmentNote: '',

  // 7 人物简介
  intro: '',

  // 8.1 特殊身份设定
  specialIdentityTags: [],

  // 8.2 身份补充
  surfaceIdentity: '',
  realIdentity: '',
  publicIdentity: '',
  hiddenIdentity: '',
  identitySecret: '',
  identityKnownBy: '',

  // 8.3 背景备注
  background: '',

  // 9.1 生活习惯
  habits: [],
  dietaryPreference: '',
  dailyHabits: '',
  specialLifeNeeds: '',
  dislikes: '',

  // 9.2 兴趣与爱好
  hobbies: [],

  // 9.3 常用物品
  commonItems: [],

  // 9.4 公开信息与隐私信息
  infoVisibility: '',
}

/** 需要保留为字符串数组的键。 */
const ARRAY_KEYS = [
  'aliases',
  'profileTags',
  'intimateRelations',
  'nationalities',
  'residenceRegions',
  'specialAffiliation',
  'socialIdentities',
  'professions',
  'appearanceTags',
  'bodyTags',
  'bodyFeatures',
  'clothingStyles',
  'auraTags',
  'voiceTypes',
  'qualifications',
  'growthEnvironment',
  'specialIdentityTags',
  'habits',
  'hobbies',
  'portraits',
]

/** 需要保留为对象数组的键。 */
const RECORD_KEYS = ['orgs', 'educationExperiences', 'languages', 'familyMembers', 'commonItems', 'relationships']

/**
 * 把旧档案 / 后端返回的 `basic_profile` 归一化为新结构。
 *
 * 原则：
 * - 不删除任何既有键，历史数据继续可读；
 * - 新键缺失时落为空值，不推断；
 * - 旧的单值字段（`nation` / `org` / `socialClass` / `profession`）在对应
 *   新数组为空时迁移为一条记录，便于新表单直接展示；
 * - `name` 为空时回退到人物顶层 `name`。
 */
export function normalizeBasicProfile(raw: unknown, fallbackName = ''): BasicProfile {
  const source: BasicProfile = Boolean(raw) && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as BasicProfile) } : {}
  const next: BasicProfile = { ...BASIC_PROFILE_EMPTY }

  // 1. 先原样保留历史键与未知键，不丢弃既有资料。
  for (const [key, value] of Object.entries(source)) {
    next[key] = value
  }

  // 2. 规范化数组型字段（含 `portraits`）。
  for (const key of ARRAY_KEYS) {
    next[key] = asStringArray(next[key])
  }
  for (const key of RECORD_KEYS) {
    next[key] = asRecordArray(next[key])
  }

  // 2.1 人物关系：统一数据源，按关系对象名称去重合并，避免跨模块重复记录。
  next.relationships = normalizeRelations(next.relationships)

  // 3. 字符串字段安全化。
  const STRING_KEYS = Object.keys(BASIC_PROFILE_EMPTY).filter(
    (key) => !ARRAY_KEYS.includes(key) && !RECORD_KEYS.includes(key),
  )
  for (const key of STRING_KEYS) {
    const value = next[key]
    next[key] = value === undefined || value === null ? '' : typeof value === 'string' ? value : String(value)
  }

  // 4. 名称回退。
  if (!String(next.name || '').trim()) next.name = String(fallbackName || '')

  // 5. 旧单值字段迁移到新结构（仅在新结构为空时执行，不覆盖已有内容）。
  if (!next.socialIdentities.length && source.socialClass) {
    next.socialIdentities = asStringArray(source.socialClass)
  }
  if (!next.professions.length && source.profession) {
    next.professions = asStringArray(source.profession)
  }
  if (!next.orgs.length && source.org) {
    next.orgs = [
      {
        id: '',
        name: String(source.org),
        type: '',
        position: '',
        joinStatus: '在职',
        joinedAt: '',
      },
    ]
  }

  return next
}

/** 空值判断（供组件复用，避免重复实现）。 */
export function isBlankBasicValue(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === 'object') return Object.keys(value as object).length === 0
  return false
}
