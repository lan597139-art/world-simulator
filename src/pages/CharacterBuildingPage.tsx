import { useState, useEffect, useRef, type ReactNode } from 'react'
import { getCharacterRuntime, updateCharacterRuntime, type CharacterLayer, type GrowthEntry } from '../api/characterRuntime'
import { API_ORIGIN } from '../api/config'
import { recordMediaAsset, resolveMediaUrl, uploadMedia } from '../api/media'
import WorldExtractPanel from '../components/world/WorldExtractPanel'
import CharacterBasicProfile from '../components/character/CharacterBasicProfile'
import CharacterEngineProfile from '../components/character/CharacterEngineProfile'
import CharacterBigFiveProfile from '../components/character/CharacterBigFiveProfile'
import CharacterSandboxProfile from '../components/character/CharacterSandboxProfile'
import CharacterMechanismProfile from '../components/character/CharacterMechanismProfile'
import CharacterQualitiesProfile from '../components/character/CharacterQualitiesProfile'
import { useExtractFill } from '../worldExtract/useExtractFill'
import { useExtractCatalog } from '../worldExtract/catalog'
import { combineOutcomes } from '../worldExtract/apply'
import type { ExtractResult } from '../api/worldLibrary'
import { BASIC_PROFILE_EMPTY, normalizeBasicProfile } from '../character/basicProfile'
import {
  createInitialDominance,
  createInitialEngineProfile,
  normalizeDominance,
  normalizeEngineProfile,
} from '../character/engineProfile'
import {
  createInitialBigFive,
  createInitialCharacterQualities,
  normalizeBigFive,
  normalizeCharacterQualities,
  type BigFiveData,
  type CharacterQualities,
} from '../character/personalityProfile'
import {
  createInitialSandboxData,
  normalizeSandboxData,
} from '../character/sandboxProfile'
import {
  createInitialMechanismData,
  normalizeMechanismData,
  MECHANISM_LAYER_MAP,
  MECHANISM_LAYER_IDS_BY_LENGTH,
  type MechanismLayerId,
} from '../character/mechanismProfile'
import { deepClone, mergeDeep, isEmptyValue, setByPath } from '../utils/deepObject'
import '../styles/character-media.css'
// ================= 基础表单组件 =================
function TextField({ label, value, onChange, placeholder }: { label: string, value: string, onChange: (v: string) => void, placeholder?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} style={{ width: '100%', padding: '10px 12px', fontSize: '13px' }} />
    </div>
  )
}

function TextArea({ label, value, onChange, placeholder, rows = 3 }: { label: string, value: string, onChange: (v: string) => void, placeholder?: string, rows?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      <textarea value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={rows} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', resize: 'vertical' }} />
    </div>
  )
}

function TagGroup({ label, options, selected, onChange }: { label: string, options: any[], selected?: string[], onChange: (v: string[]) => void }) {
  const safeSelected = Array.isArray(selected) ? selected : []; // ✅ 核心修复：如果是 undefined，自动变成空数组
  
  const toggle = (val: string) => {
    const arr = safeSelected.includes(val) ? safeSelected.filter(i => i !== val) : [...safeSelected, val]
    onChange(arr)
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {options.map(opt => {
          const id = typeof opt === 'string' ? opt : opt.id
          const name = typeof opt === 'string' ? opt : opt.name
          const desc = typeof opt === 'string' ? '' : opt.desc
          
          const isActive = safeSelected.includes(id)
          return (
            <button 
              key={id} 
              type="button" 
              onClick={() => toggle(id)} 
              title={desc}
              style={{ 
                padding: '6px 14px', 
                borderRadius: '20px', 
                border: `1px solid ${isActive ? 'var(--primary-color)' : 'var(--card-border)'}`, 
                fontSize: '12px', 
                cursor: 'pointer', 
                transition: 'all 0.2s', 
                background: isActive ? 'rgba(128, 128, 128, 0.16)' : 'transparent', 
                color: isActive ? 'var(--primary-color)' : 'var(--text-muted)' 
              }}
            >
              {name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function RadioGroup({ label, options, value, onChange }: { label: string, options: string[], value: string, onChange: (v: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
        {options.map(opt => (
          <label key={opt} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', color: 'var(--text-main)' }}>
           <input type="radio" checked={(value || '') === opt} onChange={() => onChange(opt)} style={{ accentColor: 'var(--primary-color)' }} />
            {opt}
          </label>
        ))}
      </div>
    </div>
  )
}

/** 认知方向卡片：为八种判断标准分配「主导 / 次要 / 较少 / 不采用」。 */
function CognitionDirectionCard({
  def, dominant, secondary, rare, onPick,
}: {
  def: { id: string, name: string, desc: string }
  dominant: string[]
  secondary: string[]
  rare: string[]
  onPick: (tier: 'dominant' | 'secondary' | 'rare' | null) => void
}) {
  const tier = dominant.includes(def.id) ? 'dominant' : secondary.includes(def.id) ? 'secondary' : rare.includes(def.id) ? 'rare' : null
  const options: { key: 'dominant' | 'secondary' | 'rare' | null; label: string }[] = [
    { key: 'dominant', label: '主导' },
    { key: 'secondary', label: '次要' },
    { key: 'rare', label: '较少' },
    { key: null, label: '不采用' },
  ]
  return (
    <div className="glass-card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)' }}>{def.name}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{def.desc}</div>
        </div>
        <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
          {options.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => onPick(opt.key)}
              style={{
                padding: '4px 10px', fontSize: '11px', borderRadius: '6px', cursor: 'pointer',
                border: `1px solid ${tier === opt.key ? 'var(--primary-color)' : 'var(--card-border)'}`,
                background: tier === opt.key ? 'color-mix(in srgb, var(--primary-color) 14%, transparent)' : 'transparent',
                color: tier === opt.key ? 'var(--primary-color)' : 'var(--text-muted)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** 可折叠区块：标题栏点击收起/展开，收起时不渲染正文；extra 可放置常驻操作按钮。 */
function CollapsibleSection({
  title, hint, extra, open, onToggle, children,
}: {
  title: string
  hint?: string
  extra?: ReactNode
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className="glass-card" style={{ padding: '24px' }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px',
          padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: '16px', color: 'var(--primary-color)' }}>{title}</h3>
          {hint ? <span style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>{hint}</span> : null}
        </span>
        <span style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flexShrink: 0, marginTop: '3px' }}>
          {extra}
          <span
            style={{
              fontSize: '11px', color: 'var(--text-muted)',
              transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease',
            }}
          >
            ▼
          </span>
        </span>
      </button>
      {open && <div style={{ marginTop: '16px' }}>{children}</div>}
    </div>
  )
}

// ================= 1. 模块与元数据定义 =================
const CHARACTER_MODULES = [
  { id: 'basic', number: '01', title: '基础档案', subtitle: 'Basic Profile', description: '' },
  { id: 'engines', number: '02', title: '性格与内在需求', subtitle: 'Personality & Inner Needs', description: '' },
  { id: 'sandbox', number: '03', title: '人生主题', subtitle: 'Life Theme', description: '' },
  { id: 'mechanism', number: '04', title: '日常行为模式', subtitle: 'Daily Behavior Patterns', description: '' },
  { id: 'history', number: '05', title: '生命经历与历史沉积', subtitle: 'Life Experience', description: '成长经历、重要关系、历史事件与长期形成的经验脚本。' },
  { id: 'initial', number: '06', title: '人物初始状态', subtitle: 'Initial State', description: '人物进入世界模拟时的初始运行状态。' },
  { id: 'growth', number: '07', title: '运行态与成长', subtitle: 'Runtime & Growth', description: '种子保持底色，当前运行态随经历、认知与选择持续变化。' },
]

const cloneLayer = <T,>(value: T): T => JSON.parse(JSON.stringify(value))


const ENGINE_LABELS: Record<string, string> = {
  V: '锚定 / 安全',
  O: '秩序 / 可控',
  D: '动能 / 突破',
  E: '扩张 / 资源',
  T: '超越 / 意义',
}

const TIME_PRESETS = [
  { id: 'poverty', name: '极度时间贫困', desc: '除工作外几乎没有私人时间' }, { id: 'redundancy', name: '极度时间冗余', desc: '每天大量时间无所事事' },
  { id: 'night_owl', name: '昼夜颠倒', desc: '夜间工作者、夜行动物' }, { id: 'racing', name: '分秒必争', desc: '精确到分钟的时间安排' },
  { id: 'fragmented', name: '碎片化生存', desc: '永远被打断，无法专心做一件事' },
  { id: 'fixed', name: '固定规律', desc: '作息与日程长期固定、可预期' },
  { id: 'flexible', name: '弹性安排', desc: '有大致框架，但允许随时调整' },
  { id: 'free', name: '自由支配', desc: '时间基本由自己掌控' }
]

const MARRIAGE_PRESETS = [
  { id: 'clan', name: '宗族婚制', desc: '家族契约' }, { id: 'honor', name: '部族荣誉婚', desc: '荣誉载体' }, { id: 'caste', name: '等级内婚制', desc: '种姓宿命' },
  { id: 'romantic', name: '浪漫爱神论', desc: '灵魂契合/为爱殉情' }, { id: 'equal', name: '伙伴式平等婚姻', desc: '平权契约' }, { id: 'free_love', name: '自由情欲论', desc: '性与爱分离' },
  { id: 'celibacy', name: '禁欲独身主义', desc: '情欲是枷锁' }, { id: 'anti_love', name: '厌爱独身主义', desc: '亲密带来伤害' }, { id: 'breeding', name: '生育至上主义', desc: '繁衍是唯一目的' },
  { id: 'open', name: '开放关系', desc: '知情同意' }, { id: 'commune', name: '群婚/公社共居制', desc: '财产与后代共有' }, { id: 'platonic_marriage', name: '情爱分离沙龙', desc: '精神恋爱与婚姻解绑' },
  { id: 'patriarchy_extreme', name: '父权原教旨主义', desc: '男尊女卑' }, { id: 'gender_separatism', name: '激进性别分离', desc: '两性隔绝' }, { id: 'anti_natalism', name: '反生育主义', desc: '繁衍是原罪' }, { id: 'fertility_cult', name: '生殖崇拜', desc: '生育神圣化' },
  { id: 'platonic', name: '柏拉图式纯爱', desc: '精神同频' }, { id: 'contract', name: '契约婚恋', desc: '彻底商业化' }, { id: 'queer', name: '酷儿谱系', desc: '性别连续光谱' }
]

const SPECIES_PRESETS = [
  { id: 'elf', name: '精灵/长生种', desc: '永恒主义/慢爱恋/千年羁绊' },
  { id: 'orc', name: '兽人/虫族', desc: '群体意识/族群优先/程序化繁衍' },
  { id: 'undead', name: '亡灵/吸血鬼', desc: '虚无永恒/嫉妒生者/占有欲' },
  { id: 'ai', name: '智械/AI', desc: '绝对逻辑/最优解/缺乏本能情欲' }
]

const RELIGION_PRESETS = [
  { id: 'doomsday', name: '末世论/审判日', desc: '天灾/战争/救世主/末世重建' },
  { id: 'ascetic', name: '苦修/受虐救赎', desc: '肉体痛苦/灵魂洗涤/苦难救赎' },
  { id: 'machine_cult', name: '机械神教', desc: '血肉不洁/机械神圣/技术崇拜' },
  { id: 'cthulhu', name: '克苏鲁/深渊信仰', desc: '人类渺小/不可名状/深渊崇拜' },
  { id: 'hedonism_extreme', name: '绝对享乐主义', desc: '极端刺激/感官享乐/反常规娱乐' }
]

const AESTHETICS_PRESETS = [
  { id: 'baroque', name: '古典/巴洛克', desc: '奢华、对称、繁复、追求神性' },
  { id: 'wasteland', name: '废土/拼凑主义', desc: '垃圾废铁造物、实用至上、油污与铁锈' },
  { id: 'minimalist', name: '极简/实用主义', desc: '白墙铁皮、高效无装饰' },
  { id: 'cyberpunk', name: '赛博/全息复古', desc: '霓虹灯、全息投影、虚幻感官' },
  { id: 'xianxia', name: '仙侠/飘逸主义', desc: '宽袍大袖、悬浮山、风水自然' },
  { id: 'gothic', name: '暗黑/哥特式', desc: '黑红配色、尖塔、阴森恐怖' }
]

/** 认知与判断偏好：人物评价事物时依据的标准，用用户语言表达，避免 MBTI 术语。 */
const COGNITION_DIRECTIONS = [
  { id: 'Fe', name: '关系反馈导向', desc: '关注事情是否带来互惠、回应与关系改善' },
  { id: 'Fi', name: '内在价值导向', desc: '关注事情是否符合自己的原则、感受与价值认同' },
  { id: 'Ni', name: '长期方向导向', desc: '关注事情是否符合长远目标与发展方向' },
  { id: 'Ne', name: '可能性探索导向', desc: '关注事情能否打开新机会、新思路与其他可能' },
  { id: 'Si', name: '经验可靠导向', desc: '关注事情是否有经验依据、是否经过验证' },
  { id: 'Se', name: '现实反馈导向', desc: '关注事情是否产生实际效果、能否得到直接反馈' },
  { id: 'Te', name: '效率成果导向', desc: '关注事情能否有效推进、达成目标并产生收益' },
  { id: 'Ti', name: '逻辑一致导向', desc: '关注事情是否合理、正确、前后一致' },
]

/** 人物通常如何评价不同对象，同一人物可在不同对象上采用不同标准。 */
const EVALUATION_TARGETS = [
  { id: 'things', name: '对事物与信息的评价' },
  { id: 'people', name: '对他人及关系的评价' },
  { id: 'actions', name: '对行动与行为的评价' },
  { id: 'results', name: '对结果与成果的评价' },
  { id: 'opportunities', name: '对机会与风险的评价' },
  { id: 'self', name: '对自身的评价' },
]


// ================= 2. 页面主体 =================
export default function CharacterBuildingPage({ 
  characterId, 
  worldId, 
  onBack,
  initialModule = 'basic',
  onNavigate,
}: { 
  characterId: string, 
  worldId?: string, 
  onBack?: () => void,
  initialModule?: string,
  onNavigate?: (page: string) => void,
}) {

// 在组件内部：
const [selectedWorldId, setSelectedWorldId] = useState(worldId || '') // 记录当前选择的世界
const [personaType, setPersonaType] = useState<'npc' | 'self'>('npc')
const [allWorlds, setAllWorlds] = useState<any[]>([]) // 记录所有世界的列表

// 在 useEffect 里加载所有世界：
useEffect(() => {
  // 从后端获取世界列表
  fetch("http://127.0.0.1:8000/api/worlds")
    .then(res => res.json())
    .then(data => setAllWorlds(data))
    .catch(err => console.error("获取世界列表失败", err))
}, [])
  // ✅ 新增：如果有 characterId，则从后端拉取详情并回填
  useEffect(() => {
    if (!characterId) return;

    fetch(`http://127.0.0.1:8000/api/characters/${characterId}`)
      .then(res => {
        if (!res.ok) throw new Error("获取人物详情失败");
        return res.json();
      })
      .then(data => {
        // 1. 基础档案：归一化为新结构，保留历史键、补齐新字段，旧数据缺失时显示为空。
        const loadedBasic = normalizeBasicProfile(data.basic_profile, data.name || '')
        setCharData(prev => ({ ...prev, ...loadedBasic }))
        // 基线只取接口返回的已保存数据，避免混入切换人物前的残留状态，导致空字段被误判为「用户改动」。
        charBaselineRef.current = deepClone(loadedBasic)
        
        // 2. 绑定世界
        if (data.world_id) setSelectedWorldId(data.world_id);
        if (data.persona_type === 'self') setPersonaType('self');

        // 3. 五引擎与主导关系：归一化后写入，旧档案缺失新字段时显示为空。
        const loadedOvtde = normalizeEngineProfile(data.engines?.ovtde)
        const loadedDominance = normalizeDominance(data.engines?.dominance)
        ovtdeBaselineRef.current = deepClone(loadedOvtde)
        dominanceBaselineRef.current = deepClone(loadedDominance)
        setOvtdeData(loadedOvtde)
        setDominance(loadedDominance)

        // 3.1 性格特征（大五人格）与品格倾向（七宗罪 / 七美德）：归一化后写入，旧档案缺失新字段时显示为空。
        const loadedBigFive = normalizeBigFive(data.engines?.big_five)
        const loadedQualities = normalizeCharacterQualities(data.engines?.character_qualities)
        bigFiveBaselineRef.current = deepClone(loadedBigFive)
        qualitiesBaselineRef.current = deepClone(loadedQualities)
        setBigFiveData(loadedBigFive)
        setCharacterQualities(loadedQualities)

        // 4. 机制层：归一化后写入，旧档案缺失新字段时显示为空。
        const loadedMechanism = normalizeMechanismData(data.defense_mechanisms || {})
        mechanismBaselineRef.current = deepClone(loadedMechanism)
        setMechanismData(loadedMechanism)

        // 5. 主题层：归一化后写入，旧档案缺失新字段时显示为空。
        const loadedSandbox = normalizeSandboxData(data.reality_conditions || {})
        sandboxBaselineRef.current = deepClone(loadedSandbox)
        setSandboxData(loadedSandbox)

        // 6. 思想钢印
        individualBaselineRef.current = deepClone(data.thought_imprints || {})
        if (data.thought_imprints) setIndividualData(prev => {
          const next = { ...prev, ...data.thought_imprints }
          // 兼容旧档案：把原有的“八种认知功能”选择迁移到主导/次要两档，避免历史数据丢失。
          if (Array.isArray(next.cogPresets) && next.cogPresets.length > 0 && !Array.isArray(next.cognitionDominant)) {
            next.cognitionDominant = next.cogPresets.slice(0, 2)
            next.cognitionSecondary = next.cogPresets.slice(2)
          }
          // 兼容旧档案：把原有结果标准文本并入认知补充说明。
          if (!next.cognitionNote && (next.mostImportantStandard || next.secondaryStandard)) {
            next.cognitionNote = [next.mostImportantStandard, next.secondaryStandard].filter(Boolean).join('；')
          }
          return next
        });

                // 7. 生命经历（安全校验，防止格式不全导致白屏）
        if (data.life_history) {
          const raw = data.life_history;
          const safeEvents = Array.isArray(raw.events) ? raw.events : (Array.isArray(raw) ? raw : []);
          const nextDeposits = {
            repeatedPatterns: raw.deposits?.repeatedPatterns || '',
            relationshipPatterns: raw.deposits?.relationshipPatterns || '',
            recurringDifficulties: raw.deposits?.recurringDifficulties || '',
            opportunitiesAndRewards: raw.deposits?.opportunitiesAndRewards || '',
            chronicStress: raw.deposits?.chronicStress || '',
            historicalUnderstanding: raw.deposits?.historicalUnderstanding || '',
            coreBeliefs: raw.deposits?.coreBeliefs || '',
            longTermObsession: raw.deposits?.longTermObsession || '',
            psychologicalBoundaries: raw.deposits?.psychologicalBoundaries || '',
            defenseTendencies: raw.deposits?.defenseTendencies || '',
            behavioralHabits: raw.deposits?.behavioralHabits || '',
            relationshipModels: raw.deposits?.relationshipModels || '',
            riskJudgment: raw.deposits?.riskJudgment || '',
            trajectory: Array.isArray(raw.deposits?.trajectory) ? raw.deposits.trajectory : [],
            currentInfluences: Array.isArray(raw.deposits?.currentInfluences) ? raw.deposits.currentInfluences : []
          }
          depositsBaselineRef.current = deepClone(nextDeposits)
          setHistoryData({ events: safeEvents, deposits: nextDeposits });
        }

        // 8. 初始状态
        initialBaselineRef.current = deepClone(data.initial_state?.initialData || {})
        if (data.initial_state) {
          if (data.initial_state.initialData) setInitialData(data.initial_state.initialData);
          if (data.initial_state.initialGoals) setInitialGoals(data.initial_state.initialGoals);
          if (data.initial_state.initialRelations) setInitialRelations(data.initial_state.initialRelations);
          if (data.initial_state.initialResources) setInitialResources(data.initial_state.initialResources);
        }

        // 9. 稳定种子快照 + 当前运行态
        seedLayerRef.current = {
          engines: data.engines || {},
          defense_mechanisms: data.defense_mechanisms || {},
          reality_conditions: data.reality_conditions || {},
          thought_imprints: data.thought_imprints || {},
        }
        getCharacterRuntime(characterId)
          .then((view) => {
            runtimeLayerRef.current = {
              engines: view.runtime.engines || {},
              defense_mechanisms: view.runtime.defense_mechanisms || {},
              reality_conditions: view.runtime.reality_conditions || {},
              thought_imprints: view.runtime.thought_imprints || {},
            }
            setRuntimeInfo({
              main_color: view.runtime.main_color || 'O',
              version: view.runtime.version || 0,
              updated_at: view.runtime.updated_at || null,
              growth_log: view.runtime.growth_log || [],
            })
            growthBaselineRef.current = deepClone({ main_color: view.runtime.main_color || 'O', growthReason: '', growthEvents: [] })
          })
          .catch((err) => console.error('加载人物运行态失败', err))
      })
      .catch(err => {
        console.error("加载人物详情失败", err);
        alert("加载人物详情失败，请检查后端是否正常");
      });
  }, [characterId]);
  const [activeModule, setActiveModule] = useState(initialModule)
  const [stateLayer, setStateLayer] = useState<'seed' | 'runtime'>('seed')
  const [showRuntimeInfo, setShowRuntimeInfo] = useState(false)
  const [moduleNavOpen, setModuleNavOpen] = useState(false)

  useEffect(() => {
    if (!moduleNavOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModuleNavOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [moduleNavOpen])
  const [runtimeInfo, setRuntimeInfo] = useState<{
    main_color: string
    version: number
    updated_at: string | null
    growth_log: GrowthEntry[]
  }>({ main_color: 'O', version: 0, updated_at: null, growth_log: [] })
  const [growthReason, setGrowthReason] = useState('')
  const [growthEvents, setGrowthEvents] = useState<string[]>([])
  const seedLayerRef = useRef<CharacterLayer | null>(null)
  const runtimeLayerRef = useRef<CharacterLayer | null>(null)
    // ✅ 新增：用于记录当前展开了哪些事件卡片
  const [expandedEvents, setExpandedEvents] = useState<string[]>([]);
  
  const toggleEvent = (id: string) => {
    setExpandedEvents(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };
    // ✅ 新增：用于拉取 05 的全局事件，并在弹窗中展示
  const [globalEvents, setGlobalEvents] = useState<any[]>([]);
  const [isEventImportModalOpen, setIsEventImportModalOpen] = useState(false);

  // 拉取当前世界的全局事件
  const loadGlobalEvents = async () => {
    const wId = selectedWorldId || worldId;
    if (!wId) return alert("请先绑定世界");
    
    alert("准备拉取世界ID为: " + wId + " 的事件");
    
    try {
      const res = await fetch(`http://127.0.0.1:8000/api/events?world_id=${wId}`);
      if (!res.ok) throw new Error(`网络请求失败，状态码: ${res.status}`);
      const data = await res.json();
      
      alert("拉取到 " + data.length + " 个事件");
      
      setGlobalEvents(data);
      setIsEventImportModalOpen(true); 
    } catch (err: any) {
      console.error("报错了:", err);
      alert("拉取失败：" + err.message);
    }
  };
  // 选中全局事件后，一键导入到人物履历中
  const handleImportGlobalEvent = (gEvent: any) => {
    alert("正在导入事件：" + gEvent.name);
    // 检查是否已经导入过（防止重复）
    const isExist = historyData.events.some(e => e.source_event_id === gEvent.id);
    if (isExist) return alert("该事件已存在于人物履历中");

        // 创建一条新的个人履历，基础信息从全局事件拿
    const newEvent = {
      ...createEvent(), // 用你原本的 createEvent() 初始化所有空白字段
      id: crypto.randomUUID(),
      name: gEvent.name,
      startTime: gEvent.story_time || '',
      facts: gEvent.description || '', // 客观事实
      domain: gEvent.domain || [],
      polarity: gEvent.polarity,
      intensity: gEvent.intensity,
      location: gEvent.location_id || '',
      source_event_id: gEvent.id // ✅ 核心：记录它关联了哪个全局事件！
    };

    setHistoryData(prev => ({
      ...prev,
      events: [...prev.events, newEvent]
    }));
    
    // 自动展开这个新导入的卡片
    setExpandedEvents(prev => [...prev, newEvent.id]);
    setIsEventImportModalOpen(false);
  };
  // ✅ 01 基础档案（必须放在函数体内的最上面）
  // 初始结构来自 basicProfile 的默认档案，保证新旧字段都有明确映射、旧数据可读。
  const [charData, setCharData] = useState<Record<string, any>>({ ...BASIC_PROFILE_EMPTY })
  const [fillDescription, setFillDescription] = useState('')
  // 当前页面的 AI 提取结果（所有模块共用，各填充钩子按自己的子表单过滤）。
  const [extractResult, setExtractResult] = useState<ExtractResult | null>(null)
  const [mediaBusy, setMediaBusy] = useState(false)
  const [mediaError, setMediaError] = useState('')
  const [previewUrls, setPreviewUrls] = useState<string[]>([])
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const openImagePreview = (urls: string[], index: number) => {
    if (!urls[index]) return
    setPreviewUrls(urls)
    setPreviewIndex(index)
  }
  const stepPreview = (delta: number) => {
    if (previewIndex === null || previewUrls.length < 2) return
    setPreviewIndex((previewIndex + delta + previewUrls.length) % previewUrls.length)
  }

  const mediaPath = (url: string) => (url.startsWith(API_ORIGIN) ? url.slice(API_ORIGIN.length) : url)
  const uploadCharacterAvatar = async (file?: File) => {
    if (!file) return
    setMediaBusy(true)
    setMediaError('')
    try {
      const uploaded = await uploadMedia(file)
      setCharData(prev => ({ ...prev, avatar: mediaPath(uploaded.file_url) }))
      await recordMediaAsset({
        title: `人物头像 · ${charData.name || '未命名人物'}`,
        fileUrl: uploaded.file_url,
        mimeType: uploaded.mime_type,
        fileSize: uploaded.file_size,
        description: '人物头像',
      }).catch(() => undefined)
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : String(error))
    } finally {
      setMediaBusy(false)
    }
  }
  const uploadCharacterPortraits = async (files?: FileList | null) => {
    if (!files?.length) return
    setMediaBusy(true)
    setMediaError('')
    try {
      const uploadedRows = await Promise.all([...files].slice(0, 8).map((file) => uploadMedia(file)))
      setCharData(prev => ({ ...prev, portraits: [...(Array.isArray(prev.portraits) ? prev.portraits : []), ...uploadedRows.map(row => mediaPath(row.file_url))] }))
      await Promise.all(uploadedRows.map((row) => recordMediaAsset({
        title: `人物立绘 · ${charData.name || '未命名人物'}`,
        fileUrl: row.file_url,
        mimeType: row.mime_type,
        fileSize: row.file_size,
        description: '人物立绘 / 三视图 / 参考图',
      }).catch(() => undefined)))
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : String(error))
    } finally {
      setMediaBusy(false)
    }
  }
  const removePortrait = (url: string) => setCharData(prev => ({ ...prev, portraits: (Array.isArray(prev.portraits) ? prev.portraits : []).filter((item: string) => item !== url) }))
  const updateChar = (field: string, val: any) => setCharData(prev => ({ ...prev, [field]: val }))

  // 02 引擎
  const [ovtdeData, setOvtdeData] = useState<Record<string, any>>(() => createInitialEngineProfile())
  const updateOvtde = (key: string, field: string, val: any) => setOvtdeData(prev => ({ ...prev, [key]: { ...prev[key], [field]: val } }))
  const [dominance, setDominance] = useState<Record<string, any>>(() => createInitialDominance())
  const updateDominance = (field: string, value: any) => setDominance(prev => ({ ...prev, [field]: value }))

  // 02 B. 性格特征（大五人格）
  const [bigFiveData, setBigFiveData] = useState<BigFiveData>(() => createInitialBigFive())
  const updateBigFive = (key: string, field: string, val: any) =>
    setBigFiveData(prev => ({ ...prev, [key]: { ...(prev[key] || { val: 50, note: '' }), [field]: val } }))

  // 04 品格倾向（七宗罪 / 七美德）
  const [characterQualities, setCharacterQualities] = useState<CharacterQualities>(() => createInitialCharacterQualities())
  const updateCharacterQualities = (group: 'sins' | 'virtues', key: string, field: string, value: any) =>
    setCharacterQualities(prev => ({ ...prev, [group]: { ...prev[group], [key]: { ...(prev[group][key] || { val: 0, behaviors: [], situations: [], selfAware: '', note: '' }), [field]: value } } }))

  // 04 机制层（L0-L7 日常行为模式）
  const [mechanismData, setMechanismData] = useState<Record<string, any>>(() => createInitialMechanismData())
  const defaultMechanismRef = useRef(mechanismData)
  const [activeLayer, setActiveLayer] = useState<string | null>(null)
  // 按相对路径写回层级字段，兼容嵌套对象（如 `env.economy`）与历史字段（`specificData.*`）。
  const updateMechanismField = (layerId: string, fieldKey: string, val: any) => {
    setMechanismData(prev => {
      const layer = { ...(prev[layerId] || {}) }
      setByPath(layer, fieldKey, val)
      return { ...prev, [layerId]: layer }
    })
  }
  const updateMechanismExceptionField = (fieldKey: string, val: any) => {
    setMechanismData(prev => {
      const exception = { ...(prev.exception || {}) }
      setByPath(exception, fieldKey, val)
      return { ...prev, exception }
    })
  }

  // 03 主题层（人生主题）
  const [sandboxData, setSandboxData] = useState<Record<string, any>>(() => createInitialSandboxData())
  const defaultSandboxRef = useRef(sandboxData)
  const [activeSandbox, setActiveSandbox] = useState<string | null>(null)

  // 按字段存放位置写回主题状态，兼容 fields / tags / 整体表现 / 主题级文本。
  const updateSandboxField = (boxId: string, fieldKey: string, val: any, store: 'fields' | 'tags' | 'performance' | 'box' = 'fields') => {
    setSandboxData(prev => {
      const box = { ...(prev[boxId] || {}) }
      if (store === 'tags') box.tags = { ...(box.tags || {}), [fieldKey]: val }
      else if (store === 'performance' || store === 'box') box[fieldKey] = val
      else box.fields = { ...(box.fields || {}), [fieldKey]: val }
      return { ...prev, [boxId]: box }
    })
  }

  const updateSandboxRecords = (boxId: string, recordsKey: string, records: Record<string, any>[]) => {
    setSandboxData(prev => ({ ...prev, [boxId]: { ...(prev[boxId] || {}), records: { ...(prev[boxId]?.records || {}), [recordsKey]: records } } }))
  }

  const updateSandboxRelations = (boxId: string, relations: Record<string, any>[]) => {
    setSandboxData(prev => ({ ...prev, [boxId]: { ...(prev[boxId] || {}), relations } }))
  }

  const updateSandboxEngineLink = (boxId: string, engineKey: string, field: string, val: any) => {
    setSandboxData(prev => {
      const box = { ...(prev[boxId] || {}) }
      const links = { ...(box.engineLinks || {}) }
      links[engineKey] = { ...(links[engineKey] || { role: '', note: '' }), [field]: val }
      box.engineLinks = links
      return { ...prev, [boxId]: box }
    })
  }

     // 个体特征：时间条件、观念印记与认知判断（原 05 模块解散后按归属拆分渲染，数据仍统一保存在 thought_imprints）
  const [individualData, setIndividualData] = useState({
    timePresets: [] as string[], dailyRoutine: '', workTime: '', restStyle: '', timeAutonomy: '', paceDesc: '', timePressure: '', timeCustom: '',
    marriagePresets: [] as string[], marriageUnderstand: '', loveUnderstand: '', sexAttitude: '', mateStandard: '', intimacyBoundary: '', loyaltyDuty: '', marriageCustom: '',
    speciesPresets: [] as string[], speciesType: '', groupRelation: '', isIndependent: '', lifeDeathView: '', breedingMechanism: '', intimacyMechanism: '', attitudeToOthers: '', speciesCustom: '',
    religionPresets: [] as string[], faithTarget: '', coreDogma: '', absoluteTaboo: '', salvationView: '', hereticAttitude: '', hasMissionary: '', forceBelieve: '', religionCustom: '',
    imprints: [] as { id: string, figure: string, thoughts: string, level: string, opposed: string, source: string, principles: string, taboos: string }[],
    aestheticPresets: [] as string[], dressStyle: '', archPref: '', colorPref: '', artMusicPref: '', aestheticTaboo: '', languageTone: '', aestheticCustom: '',
    // 认知与判断偏好：主导标准（1–2 项）、次要标准、较少采用、评价对象、补充说明
    cognitionDominant: [] as string[], cognitionSecondary: [] as string[], cognitionRare: [] as string[],
    evaluationTargets: [] as string[], cognitionNote: '',
    // 以下为历史字段，保留兼容，不再作为主要填写入口
    prefPresets: [] as string[], cogPresets: [] as string[], mostImportantStandard: '', secondaryStandard: '', unacceptableResult: '', conflictResolution: '', typicalCase: '', cognitiveCustom: ''
  })
  const defaultIndividualRef = useRef(individualData)
  const updateInd = (field: string, val: any) => setIndividualData(prev => ({ ...prev, [field]: val }))
  /** 认知与判断偏好：为某个判断标准分配主导 / 次要 / 较少 / 不采用，主导标准最多 2 项。 */
  const pickCognition = (id: string, tier: 'dominant' | 'secondary' | 'rare' | null) => {
    setIndividualData(prev => {
      const without = (arr: string[]) => arr.filter((x) => x !== id)
      if (tier === 'dominant') {
        if (prev.cognitionDominant.includes(id)) return prev
        return { ...prev, cognitionDominant: [...prev.cognitionDominant, id].slice(0, 2), cognitionSecondary: without(prev.cognitionSecondary), cognitionRare: without(prev.cognitionRare) }
      }
      if (tier === 'secondary') {
        if (prev.cognitionSecondary.includes(id)) return prev
        return { ...prev, cognitionSecondary: [...prev.cognitionSecondary, id], cognitionDominant: without(prev.cognitionDominant), cognitionRare: without(prev.cognitionRare) }
      }
      if (tier === 'rare') {
        if (prev.cognitionRare.includes(id)) return prev
        return { ...prev, cognitionRare: [...prev.cognitionRare, id], cognitionDominant: without(prev.cognitionDominant), cognitionSecondary: without(prev.cognitionSecondary) }
      }
      return { ...prev, cognitionDominant: without(prev.cognitionDominant), cognitionSecondary: without(prev.cognitionSecondary), cognitionRare: without(prev.cognitionRare) }
    })
  }

  
  const addImprint = () => {
    updateInd('imprints', [...individualData.imprints, { id: Date.now().toString(), figure: '', thoughts: '', level: '', opposed: '', source: '', principles: '', taboos: '' }])
  }
  const updateImprint = (id: string, field: string, val: string) => {
    updateInd('imprints', individualData.imprints.map(item => item.id === id ? { ...item, [field]: val } : item))
  }
  const removeImprint = (id: string) => {
    updateInd('imprints', individualData.imprints.filter(item => item.id !== id))
  }

  const [openB, setOpenB] = useState<string | null>(null)
  // 04 日常行为模式中 A / B 区块的折叠状态
  const [openTimeSection, setOpenTimeSection] = useState(false)
  const [openCognitionSection, setOpenCognitionSection] = useState(false)
  // 01 思想与观念印记外层卡片折叠状态
  const [openImprintSection, setOpenImprintSection] = useState(false)
  // 02 A / B 子模块折叠状态
  const [openOvtdeSection, setOpenOvtdeSection] = useState(false)
  const [openBigFiveSection, setOpenBigFiveSection] = useState(false)
  // 03 时间条件卡片折叠状态
  const [openTimeConditionSection, setOpenTimeConditionSection] = useState(false)
  // 04 C 品格倾向与行为弱点卡片折叠状态
  const [openQualitiesSection, setOpenQualitiesSection] = useState(false)
  // 05 生命时间线 / 历史沉积卡片折叠状态
  const [openTimelineSection, setOpenTimelineSection] = useState(false)
  const [openDepositsSection, setOpenDepositsSection] = useState(false)
  // 06 人物初始状态 A/B/C/D 卡片折叠状态
  const [openInitialInternal, setOpenInitialInternal] = useState(false)
  const [openInitialAction, setOpenInitialAction] = useState(false)
  const [openInitialExternal, setOpenInitialExternal] = useState(false)
  const [openInitialSnapshot, setOpenInitialSnapshot] = useState(false)
  // 07 运行态与成长卡片折叠状态
  const [openMainColor, setOpenMainColor] = useState(false)
  const [openSeedVsRuntime, setOpenSeedVsRuntime] = useState(false)
  const [openGrowthCalibration, setOpenGrowthCalibration] = useState(false)
  const [openGrowthLog, setOpenGrowthLog] = useState(false)
    // ================= 05 生命经历与历史沉积 =================

  const createEvent = () => ({
    source_event_id: '', 
    id: crypto.randomUUID(),
    name: '',
    startTime: '',
    endTime: '',
    age: '',
    lifeStage: '',
    location: '',
    relatedPeople: '',
    domain: [] as string[],
    polarity: '',
    intensity: '',
    facts: '',
    custom: '',

    // B1 事件认知
    cognition: '',
    meaning: '',
    meaningType: '',
    certainty: '',
    cognitionCustom: '',

    // B2 归因对象
    attribution: [] as string[],
    attributionCustom: '',

    // B3 情绪与心理反应
    emotions: [] as string[],
    emotionDuration: '',
    psychologicalImpact: '',
    recurringEmotion: '',
    emotionCustom: '',

    // B4 行为反应
    firstReaction: '',
    actualAction: '',
    defenseAvoidance: '',
    confrontation: '',
    helpSeeking: '',
    finalResponse: '',
    behaviorCustom: '',

    // B5 事件结果与后续影响
    directResult: '',
    lifeImpact: '',
    relationshipImpact: '',
    beliefImpact: '',
    longTermImpact: '',
    followUpEvents: '',
    resultCustom: ''
  })

  const [historyData, setHistoryData] = useState<{
    events: ReturnType<typeof createEvent>[]
    deposits: {
      repeatedPatterns: string
      relationshipPatterns: string
      recurringDifficulties: string
      opportunitiesAndRewards: string
      chronicStress: string
      historicalUnderstanding: string

      coreBeliefs: string
      longTermObsession: string
      psychologicalBoundaries: string
      defenseTendencies: string
      behavioralHabits: string
      relationshipModels: string
      riskJudgment: string

      trajectory: {
        id: string
        period: string
        beforeState: string
        afterState: string
        relatedExperience: string
        behaviorChange: string
        engineChange: string
        stableParts: string
        selfUnderstanding: string
      }[]

      currentInfluences: {
        id: string
        domain: string
        sourceEvent: string
        currentManifestation: string
        isOngoing: string
        hasChanged: string
        currentView: string
      }[]
    }
  }>({
    events: [],
    deposits: {
      repeatedPatterns: '',
      relationshipPatterns: '',
      recurringDifficulties: '',
      opportunitiesAndRewards: '',
      chronicStress: '',
      historicalUnderstanding: '',

      coreBeliefs: '',
      longTermObsession: '',
      psychologicalBoundaries: '',
      defenseTendencies: '',
      behavioralHabits: '',
      relationshipModels: '',
      riskJudgment: '',

      trajectory: [],
      currentInfluences: []
    }
  })

  const updateHistoryEvent = (eventId: string, field: string, value: any) => {
    setHistoryData(prev => ({
      ...prev,
      events: prev.events.map(event =>
        event.id === eventId ? { ...event, [field]: value } : event
      )
    }))
  }

  const addHistoryEvent = () => {
    setHistoryData(prev => ({
      ...prev,
      events: [...prev.events, createEvent()]
    }))
  }

  const removeHistoryEvent = (eventId: string) => {
    setHistoryData(prev => ({
      ...prev,
      events: prev.events.filter(event => event.id !== eventId)
    }))
  }

  const updateDeposit = (field: string, value: any) => {
    setHistoryData(prev => ({
      ...prev,
      deposits: { ...prev.deposits, [field]: value }
    }))
  }

  const addTrajectory = () => {
    setHistoryData(prev => ({
      ...prev,
      deposits: {
        ...prev.deposits,
        trajectory: [
          ...prev.deposits.trajectory,
          {
            id: crypto.randomUUID(),
            period: '',
            beforeState: '',
            afterState: '',
            relatedExperience: '',
            behaviorChange: '',
            engineChange: '',
            stableParts: '',
            selfUnderstanding: ''
          }
        ]
      }
    }))
  }

  const updateTrajectory = (id: string, field: string, value: string) => {
    setHistoryData(prev => ({
      ...prev,
      deposits: {
        ...prev.deposits,
        trajectory: prev.deposits.trajectory.map(item =>
          item.id === id ? { ...item, [field]: value } : item
        )
      }
    }))
  }

  const removeTrajectory = (id: string) => {
    setHistoryData(prev => ({
      ...prev,
      deposits: {
        ...prev.deposits,
        trajectory: prev.deposits.trajectory.filter(item => item.id !== id)
      }
    }))
  }

  const addCurrentInfluence = () => {
    setHistoryData(prev => ({
      ...prev,
      deposits: {
        ...prev.deposits,
        currentInfluences: [
          ...prev.deposits.currentInfluences,
          {
            id: crypto.randomUUID(),
            domain: '',
            sourceEvent: '',
            currentManifestation: '',
            isOngoing: '',
            hasChanged: '',
            currentView: ''
          }
        ]
      }
    }))
  }

  const updateCurrentInfluence = (id: string, field: string, value: string) => {
    setHistoryData(prev => ({
      ...prev,
      deposits: {
        ...prev.deposits,
        currentInfluences: prev.deposits.currentInfluences.map(item =>
          item.id === id ? { ...item, [field]: value } : item
        )
      }
    }))
  }

  const removeCurrentInfluence = (id: string) => {
    setHistoryData(prev => ({
      ...prev,
      deposits: {
        ...prev.deposits,
        currentInfluences: prev.deposits.currentInfluences.filter(item => item.id !== id)
      }
    }))
  }


  // ================= 07 人物初始状态 =================

  const [initialData, setInitialData] = useState({
    // A. 内部状态
    energyState: '',
    energyDescription: '',
    energyConsumption: '',
    energyRecovery: '',
    pressureState: '',
    pressureSource: '',
    pressureDuration: '',
    pressureImpact: '',
    loadState: '',
    responsibilities: '',
    taskComplexity: '',
    isOverloaded: '',
    loadSource: '',
    primaryEmotion: [] as string[],
    secondaryEmotion: '',
    emotionDuration: '',
    emotionTrigger: '',
    emotionManifestation: '',

    // B. 行动状态
    mainDilemma: '',
    dilemmaDomain: '',
    dilemmaCause: '',
    dilemmaProgress: '',
    dilemmaAwareness: '',
    dilemmaResponse: '',

    primaryEngine: '',
    secondaryEngine: '',
    engineRelation: '',
    engineManifestation: '',
    engineTrigger: '',
    engineCustom: '',

    // D. 快照元信息
    snapshotName: '',
    snapshotTime: '',
    lifeStage: '',
    overallDescription: '',
    snapshotNotes: ''
  })

  const updateInitial = (field: string, value: any) => {
    setInitialData(prev => ({ ...prev, [field]: value }))
  }

  // 当前人物的多个目标
  const [initialGoals, setInitialGoals] = useState<
    { id: string; name: string; priority: string; reason: string; expectedResult: string; currentAction: string; obstacles: string; custom: string }[]
  >([])

  const addInitialGoal = () => {
    setInitialGoals(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: '',
        priority: '',
        reason: '',
        expectedResult: '',
        currentAction: '',
        obstacles: '',
        custom: ''
      }
    ])
  }

  const updateInitialGoal = (id: string, field: string, value: string) => {
    setInitialGoals(prev => prev.map(item =>
      item.id === id ? { ...item, [field]: value } : item
    ))
  }

  const removeInitialGoal = (id: string) => {
    setInitialGoals(prev => prev.filter(item => item.id !== id))
  }

  // 当前重要关系
  const [initialRelations, setInitialRelations] = useState<
    { id: string; person: string; type: string; nature: string; stability: string; conflict: string; support: string; subjectiveFeeling: string; custom: string }[]
  >([])

  const addInitialRelation = () => {
    setInitialRelations(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        person: '',
        type: '',
        nature: '',
        stability: '',
        conflict: '',
        support: '',
        subjectiveFeeling: '',
        custom: ''
      }
    ])
  }

  const updateInitialRelation = (id: string, field: string, value: string) => {
    setInitialRelations(prev => prev.map(item =>
      item.id === id ? { ...item, [field]: value } : item
    ))
  }

  const removeInitialRelation = (id: string) => {
    setInitialRelations(prev => prev.filter(item => item.id !== id))
  }

  // 当前资源
  const [initialResources, setInitialResources] = useState<
    { id: string; name: string; owned: string; external: string; limitation: string; scarcity: string; stability: string; impact: string; custom: string }[]
  >([])

  const addInitialResource = () => {
    setInitialResources(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: '',
        owned: '',
        external: '',
        limitation: '',
        scarcity: '',
        stability: '',
        impact: '',
        custom: ''
      }
    ])
  }

  const updateInitialResource = (id: string, field: string, value: string) => {
    setInitialResources(prev => prev.map(item =>
      item.id === id ? { ...item, [field]: value } : item
    ))
  }

  const removeInitialResource = (id: string) => {
    setInitialResources(prev => prev.filter(item => item.id !== id))
  }

  const currentModule = CHARACTER_MODULES.find(item => item.id === activeModule)!

  const applyLayerSnapshot = (snap: CharacterLayer) => {
    const nextOvtde = cloneLayer(normalizeEngineProfile(snap.engines?.ovtde || {}))
    const nextDominance = cloneLayer(normalizeDominance(snap.engines?.dominance))
    const nextBigFive = cloneLayer(normalizeBigFive((snap.engines as Record<string, any>)?.big_five || {}))
    const nextQualities = cloneLayer(normalizeCharacterQualities((snap.engines as Record<string, any>)?.character_qualities || {}))
    const nextMechanism = cloneLayer(normalizeMechanismData({ ...(defaultMechanismRef.current || {}), ...((snap.defense_mechanisms || {}) as Record<string, any>) }))
    const nextSandbox = cloneLayer(normalizeSandboxData({ ...(defaultSandboxRef.current || {}), ...((snap.reality_conditions || {}) as Record<string, any>) }))
    const nextIndividual = { ...cloneLayer(defaultIndividualRef.current), ...cloneLayer((snap.thought_imprints || {}) as any) }
    // 切换编辑层视为「已保存基线」，避免把上一层的未保存改动误判为需保护。
    ovtdeBaselineRef.current = deepClone(nextOvtde)
    dominanceBaselineRef.current = deepClone(nextDominance)
    bigFiveBaselineRef.current = deepClone(nextBigFive)
    qualitiesBaselineRef.current = deepClone(nextQualities)
    mechanismBaselineRef.current = deepClone(nextMechanism)
    sandboxBaselineRef.current = deepClone(nextSandbox)
    individualBaselineRef.current = deepClone(nextIndividual)
    setOvtdeData(nextOvtde)
    setDominance(nextDominance)
    setBigFiveData(nextBigFive)
    setCharacterQualities(nextQualities)
    setMechanismData(nextMechanism)
    setSandboxData(nextSandbox)
    setIndividualData(nextIndividual)
  }

  const switchStateLayer = (layer: 'seed' | 'runtime') => {
    if (layer === stateLayer) return
    const target = layer === 'seed' ? seedLayerRef.current : runtimeLayerRef.current
    if (!target) {
      alert(layer === 'runtime' ? '当前运行态尚未加载完成，请稍后再试。' : '种子快照尚未加载完成。')
      return
    }
    if (!window.confirm('切换编辑层会放弃当前尚未保存的修改，继续吗？')) return
    applyLayerSnapshot(target)
    setStateLayer(layer)
    if (layer === 'runtime') setActiveModule('growth')
  }

  const handleRuntimeSave = async () => {
    if (!characterId || characterId === 'new') {
      alert('请先保存人物种子，再记录运行态成长。')
      return
    }
    try {
      const view = await updateCharacterRuntime(characterId, {
        engines: { ovtde: ovtdeData as any, dominance: dominance as any, big_five: bigFiveData as any, character_qualities: characterQualities as any },
        defense_mechanisms: normalizeMechanismData(mechanismData),
        reality_conditions: normalizeSandboxData(sandboxData),
        thought_imprints: individualData,
        main_color: runtimeInfo.main_color,
        reason: growthReason.trim() || '作者校准当前运行态',
        source_event_ids: growthEvents,
        life_history: historyData,
      })
      runtimeLayerRef.current = {
        engines: view.runtime.engines || {},
        defense_mechanisms: view.runtime.defense_mechanisms || {},
        reality_conditions: view.runtime.reality_conditions || {},
        thought_imprints: view.runtime.thought_imprints || {},
      }
      setRuntimeInfo({
        main_color: view.runtime.main_color || 'O',
        version: view.runtime.version || 0,
        updated_at: view.runtime.updated_at || null,
        growth_log: view.runtime.growth_log || [],
      })
      setGrowthReason('')
      setGrowthEvents([])
      // 运行态保存成功，运行层字段基线刷新为已保存值。
      ovtdeBaselineRef.current = deepClone(normalizeEngineProfile(view.runtime.engines?.ovtde || {}))
      dominanceBaselineRef.current = deepClone(normalizeDominance(view.runtime.engines?.dominance))
      bigFiveBaselineRef.current = deepClone(normalizeBigFive((view.runtime.engines as Record<string, any>)?.big_five || {}))
      qualitiesBaselineRef.current = deepClone(normalizeCharacterQualities((view.runtime.engines as Record<string, any>)?.character_qualities || {}))
      mechanismBaselineRef.current = deepClone(normalizeMechanismData(view.runtime.defense_mechanisms || {}))
      sandboxBaselineRef.current = deepClone(normalizeSandboxData(view.runtime.reality_conditions || {}))
      individualBaselineRef.current = deepClone(view.runtime.thought_imprints || {})
      growthBaselineRef.current = deepClone({ main_color: view.runtime.main_color || 'O', growthReason: '', growthEvents: [] })
      if (view.entry) alert('🎉 已记录一次成长校准，种子设定保持不变。')
      else alert('当前运行态与上次一致，没有产生新的成长记录。')
    } catch (error: any) {
      alert(`❌ 运行态保存失败：${error.message || error}`)
    }
  }

      const handleSave = async () => {
    if (stateLayer === 'runtime' && characterId && characterId !== 'new') {
      await handleRuntimeSave()
      return
    }
    if (!String(charData.name || '').trim()) return alert('❌ 请填写人物名称！');
    // 所属世界允许「独立存在 / 不绑定世界」，因此除人物名称外不强制选择世界。

    try {
      // ✅ 1. 先找出那些在 03 里自建、还没同步到 05 的本地事件（未绑定世界时不做跨世界同步）
      const localEvents = selectedWorldId ? historyData.events.filter((e: any) => !e.source_event_id) : [];
      let updatedEvents = [...historyData.events];

      if (localEvents.length > 0) {
        console.log(`发现 ${localEvents.length} 个未同步的本地事件，准备同步到 05 仓库...`);
        
        for (const le of localEvents) {
          // 构造全局事件数据
          const newGlobalEvent = {
            world_id: selectedWorldId,
            name: le.name,
            description: le.facts || '暂无描述',
            story_time: le.startTime || '',
            domain: le.domain || [],
            polarity: le.polarity || '稳定',
            intensity: le.intensity || '中',
            location_id: le.location || '',
            participants: characterId && characterId !== 'new' ? [characterId] : [],
            storyline: '副线', // 默认归类为副线
            scale: '微观' // 默认归类为微观
          };

          // 发送到 05 的接口创建全局事件
          const evRes = await fetch("http://127.0.0.1:8000/api/events", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(newGlobalEvent)
          });

          if (evRes.ok) {
            const createdEvent = await evRes.json();
            // 把生成好的全局事件 ID 记下来，回填给 03 的这件事
            updatedEvents = updatedEvents.map((e: any) => 
              e.id === le.id ? { ...e, source_event_id: createdEvent.id } : e
            );
          }
        }
      }

      // ✅ 2. 同步完毕后，把带上了 source_event_id 的最新履历保存进人物档案
      const characterData = {
        world_id: selectedWorldId, 
        name: charData.name,
        basic_profile: charData,
        engines: { ovtde: ovtdeData, dominance: dominance, big_five: bigFiveData, character_qualities: characterQualities },
        defense_mechanisms: normalizeMechanismData(mechanismData),
        reality_conditions: normalizeSandboxData(sandboxData),
        thought_imprints: individualData,
        life_history: { ...historyData, events: updatedEvents }, // 使用同步后的数据
        initial_state: { initialData, initialGoals, initialRelations, initialResources },
        persona_type: personaType,
        ...(characterId && characterId !== 'new' ? {} : { idempotency_key: crypto.randomUUID() }),
      };

      const url = characterId && characterId !== 'new' 
        ? `http://127.0.0.1:8000/api/characters/${characterId}` 
        : "http://127.0.0.1:8000/api/characters";
      const method = characterId && characterId !== 'new' ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method: method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(characterData)
      });

      if (res.ok) {
        seedLayerRef.current = {
          engines: cloneLayer(characterData.engines),
          defense_mechanisms: cloneLayer(characterData.defense_mechanisms),
          reality_conditions: cloneLayer(characterData.reality_conditions),
          thought_imprints: cloneLayer(characterData.thought_imprints),
        }
        // 保存成功后刷新基线，后续提取可覆盖已保存内容，但仍保护未保存改动。
        charBaselineRef.current = deepClone(characterData.basic_profile || charData)
        ovtdeBaselineRef.current = deepClone(normalizeEngineProfile(characterData.engines?.ovtde || {}))
        dominanceBaselineRef.current = deepClone(normalizeDominance(characterData.engines?.dominance))
        bigFiveBaselineRef.current = deepClone(normalizeBigFive(characterData.engines?.big_five || {}))
        qualitiesBaselineRef.current = deepClone(normalizeCharacterQualities(characterData.engines?.character_qualities || {}))
        mechanismBaselineRef.current = deepClone(normalizeMechanismData(characterData.defense_mechanisms || {}))
        sandboxBaselineRef.current = deepClone(normalizeSandboxData(characterData.reality_conditions || {}))
        individualBaselineRef.current = deepClone(characterData.thought_imprints || {})
        depositsBaselineRef.current = deepClone(characterData.life_history?.deposits || {})
        initialBaselineRef.current = deepClone(characterData.initial_state?.initialData || {})
        growthBaselineRef.current = deepClone({ main_color: runtimeInfo.main_color, growthReason: '', growthEvents: [] })
        alert('🎉 人物种子已保存，且本地事件已成功同步到 05 仓库！');
        if (onBack) onBack(); 
      } else {
        const errText = await res.text();
        alert(`❌ 保存失败！状态码：${res.status}，原因：${errText}`);
      }
    } catch (error) {
      console.error('保存报错:', error);
      alert('❌ 网络请求失败，请检查后端是否开启');
    }
  };
  

  // ================= 全局提取结果 → 人物八大模块（不覆盖用户未保存内容） =================
  const charBaselineRef = useRef<Record<string, any> | null>(null)
  const ovtdeBaselineRef = useRef<Record<string, any> | null>(null)
  const dominanceBaselineRef = useRef<Record<string, any> | null>(null)
  const bigFiveBaselineRef = useRef<BigFiveData | null>(null)
  const qualitiesBaselineRef = useRef<CharacterQualities | null>(null)
  const mechanismBaselineRef = useRef<Record<string, any> | null>(null)
  const sandboxBaselineRef = useRef<Record<string, any> | null>(null)
  const individualBaselineRef = useRef<Record<string, any> | null>(null)
  const depositsBaselineRef = useRef<Record<string, any> | null>(null)
  const initialBaselineRef = useRef<Record<string, any> | null>(null)
  const growthBaselineRef = useRef<Record<string, any> | null>(null)

  const charAppliedVersion = useRef(-1)
  const ovtdeAppliedVersion = useRef(-1)
  const dominanceAppliedVersion = useRef(-1)
  const mechanismAppliedVersion = useRef(-1)
  const sandboxAppliedVersion = useRef(-1)
  const individualAppliedVersion = useRef(-1)
  const depositsAppliedVersion = useRef(-1)
  const initialAppliedVersion = useRef(-1)
  const growthAppliedVersion = useRef(-1)
  const arrayAppliedVersions = {
    initial_goals: useRef(-1),
    initial_relations: useRef(-1),
    initial_resources: useRef(-1),
    imprints: useRef(-1),
    events: useRef(-1),
    trajectory: useRef(-1),
    currentInfluences: useRef(-1),
    sandbox_relations: useRef(-1),
  }

  // 数组型子表单：每次提取新增一条（追加式，不覆盖已有条目）。
  const useArrayExtractFill = (
    form: string,
    keyFilter: (formKey: string) => boolean,
    buildItem: (values: Record<string, any>) => Record<string, any>,
    append: (item: Record<string, any>) => void,
    appliedVersion: { current: number },
    result: ExtractResult | null,
  ) => {
    const catalog = useExtractCatalog()
    useEffect(() => {
      if (!catalog || !result) return
      if (result.version === appliedVersion.current) return
      const fields = (catalog.fields || []).filter((f) => f.form === form && keyFilter(f.formKey || ''))
      if (fields.length === 0) return
      const values: Record<string, any> = {}
      for (const field of fields) {
        const value = result.values?.[field.key]
        if (isEmptyValue(value)) continue
        values[(field.formKey || '').split('.').pop() || field.key] = value
      }
      if (Object.keys(values).length === 0) {
        appliedVersion.current = result.version
        return
      }
      append(buildItem(values))
      appliedVersion.current = result.version
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [catalog, result, form, appliedVersion])
  }

  // 01 基础档案
  const basicFill = useExtractFill({
    page: 'character-building',
    form: 'basic',
    result: extractResult,
    current: charData,
    baseline: charBaselineRef.current,
    // `persona_type` 独立存于 personaType 状态，不由基础档案补丁写入，避免写进不可见字段。
    resolvePath: (field) => (field.formKey === 'persona_type' ? null : field.formKey || null),
    onPatch: (patch) => setCharData((prev) => mergeDeep(prev, patch)),
    appliedVersion: charAppliedVersion,
    onApplied: (patch) => {
      charBaselineRef.current = mergeDeep(charBaselineRef.current || {}, patch)
    },
  })

  // 02 人格动力结构：五引擎 + 优先反应
  const enginesDominanceFill = useExtractFill({
    page: 'character-building',
    form: 'engines',
    result: extractResult,
    current: dominance,
    baseline: dominanceBaselineRef.current,
    resolvePath: (field) => (field.formKey?.startsWith('dominance.') ? field.formKey.slice('dominance.'.length) : null),
    onPatch: (patch) => setDominance((prev) => mergeDeep(prev, patch)),
    appliedVersion: dominanceAppliedVersion,
    onApplied: (patch) => {
      dominanceBaselineRef.current = mergeDeep(dominanceBaselineRef.current || {}, patch)
    },
  })
  const enginesOvtdeFill = useExtractFill({
    page: 'character-building',
    form: 'engines',
    result: extractResult,
    current: ovtdeData,
    baseline: ovtdeBaselineRef.current,
    resolvePath: (field) => (/^[OVDET]\./.test(field.formKey || '') ? field.formKey : null),
    onPatch: (patch) => setOvtdeData((prev) => mergeDeep(prev, patch)),
    appliedVersion: ovtdeAppliedVersion,
    onApplied: (patch) => {
      ovtdeBaselineRef.current = mergeDeep(ovtdeBaselineRef.current || {}, patch)
    },
  })

  // 04 日常行为模式
  const mechanismFill = useExtractFill({
    page: 'character-building',
    form: 'mechanism',
    result: extractResult,
    current: mechanismData,
    baseline: mechanismBaselineRef.current,
    resolvePath: (field) => {
      const formKey = field.formKey || ''
      if (formKey.startsWith('exception.')) return formKey
      const layerId = MECHANISM_LAYER_IDS_BY_LENGTH.find((id) => formKey.startsWith(id + '.'))
      if (!layerId) return null
      const fieldKey = formKey.slice(layerId.length + 1)
      if (!fieldKey) return null
      // `L2.5` 这类层 id 本身含点，用方括号字面量避免被路径解析拆开。
      const layerKey = layerId.includes('.') ? `["${layerId}"]` : layerId
      // 历史文本字段存于 `Lx.specificData.*`；实际表现、自定义、稳定程度与补充说明为层直属字段；
      // 新增的快速建模字段直接按相对路径存于层级对象内。
      const legacyKeys = (MECHANISM_LAYER_MAP[layerId as MechanismLayerId]?.legacyFields || []).map((item) => item.key)
      if (legacyKeys.includes(fieldKey)) return `${layerKey}.specificData.${fieldKey}`
      return `${layerKey}.${fieldKey}`
    },
    onPatch: (patch) => setMechanismData((prev) => mergeDeep(prev, patch)),
    appliedVersion: mechanismAppliedVersion,
    onApplied: (patch) => {
      mechanismBaselineRef.current = mergeDeep(mechanismBaselineRef.current || {}, patch)
    },
  })

  // 03 人生主题（含 RN 关系数组，单独追加）
  const sandboxFill = useExtractFill({
    page: 'character-building',
    form: 'sandbox',
    result: extractResult,
    current: sandboxData,
    baseline: sandboxBaselineRef.current,
    resolvePath: (field) => {
      const formKey = field.formKey || ''
      if (formKey.startsWith('RN.relations.')) return null
      const parts = formKey.split('.')
      const boxId = parts[0]
      const fieldKey = parts.slice(1).join('.')
      if (!boxId || !fieldKey) return null
      // status / stableTags / overloadTags / custom / 历史文本存于主题根层级。
      if (['status', 'stableTags', 'overloadTags', 'actualPerformance', 'overloadPerformance', 'custom'].includes(fieldKey)) return `${boxId}.${fieldKey}`
      if (fieldKey.startsWith('tags.')) return `${boxId}.${fieldKey}`
      if (fieldKey.startsWith('engineLinks.')) return `${boxId}.${fieldKey}`
      return `${boxId}.fields.${fieldKey}`
    },
    onPatch: (patch) => setSandboxData((prev) => mergeDeep(prev, patch)),
    appliedVersion: sandboxAppliedVersion,
    onApplied: (patch) => {
      sandboxBaselineRef.current = mergeDeep(sandboxBaselineRef.current || {}, patch)
    },
  })

  // 观念印记与个体特征（钢印为数组，单独追加）
  const individualFill = useExtractFill({
    page: 'character-building',
    form: 'individual',
    result: extractResult,
    current: individualData,
    baseline: individualBaselineRef.current,
    resolvePath: (field) => (field.formKey?.startsWith('imprints.') ? null : field.formKey || null),
    onPatch: (patch) => setIndividualData((prev) => mergeDeep(prev, patch)),
    appliedVersion: individualAppliedVersion,
    onApplied: (patch) => {
      individualBaselineRef.current = mergeDeep(individualBaselineRef.current || {}, patch)
    },
  })

  // 05 生命经历：历史沉积为对象，事件 / 轨迹 / 当前影响为数组
  const historyFill = useExtractFill({
    page: 'character-building',
    form: 'history',
    result: extractResult,
    current: historyData.deposits,
    baseline: depositsBaselineRef.current,
    resolvePath: (field) => (field.formKey?.startsWith('deposits.') ? field.formKey.slice('deposits.'.length) : null),
    onPatch: (patch) => setHistoryData((prev) => ({ ...prev, deposits: mergeDeep(prev.deposits, patch) })),
    appliedVersion: depositsAppliedVersion,
    onApplied: (patch) => {
      depositsBaselineRef.current = mergeDeep(depositsBaselineRef.current || {}, patch)
    },
  })

  // 06 人物初始状态
  const initialFill = useExtractFill({
    page: 'character-building',
    form: 'initial',
    result: extractResult,
    current: initialData,
    baseline: initialBaselineRef.current,
    resolvePath: (field) => field.formKey || null,
    onPatch: (patch) => setInitialData((prev) => mergeDeep(prev, patch)),
    appliedVersion: initialAppliedVersion,
    onApplied: (patch) => {
      initialBaselineRef.current = mergeDeep(initialBaselineRef.current || {}, patch)
    },
  })

  // 07 运行态与成长种子
  const growthFill = useExtractFill({
    page: 'character-building',
    form: 'growth',
    result: extractResult,
    current: { main_color: runtimeInfo.main_color, growthReason, growthEvents },
    baseline: growthBaselineRef.current,
    resolvePath: (field) => field.formKey || null,
    onPatch: (patch) => {
      setRuntimeInfo((prev) => (patch.main_color !== undefined ? { ...prev, main_color: String(patch.main_color) } : prev))
      if (patch.growthReason !== undefined) setGrowthReason(String(patch.growthReason))
      if (Array.isArray(patch.growthEvents)) setGrowthEvents(patch.growthEvents as string[])
    },
    appliedVersion: growthAppliedVersion,
    onApplied: (patch) => {
      growthBaselineRef.current = mergeDeep(growthBaselineRef.current || {}, patch)
    },
  })

  // 整页一次填写：8 个模块共用同一份提取结果，这里汇总所有模块的填充情况用于提示。
  const characterOutcome = combineOutcomes([
    basicFill.outcome,
    enginesDominanceFill.outcome,
    enginesOvtdeFill.outcome,
    mechanismFill.outcome,
    sandboxFill.outcome,
    individualFill.outcome,
    historyFill.outcome,
    initialFill.outcome,
    growthFill.outcome,
  ])

  // 数组型子表单追加（同一提取版本每个表单最多追加一条）
  useArrayExtractFill(
    'initial_goals',
    () => true,
    (values) => ({ id: crypto.randomUUID(), ...values }),
    (item) => {
      setInitialGoals((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        if (prev.some((g) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)) return prev
        return [...prev, item as any]
      })
    },
    arrayAppliedVersions.initial_goals,
    extractResult,
  )
  useArrayExtractFill(
    'initial_relations',
    () => true,
    (values) => ({ id: crypto.randomUUID(), ...values }),
    (item) => {
      setInitialRelations((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        if (prev.some((g) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)) return prev
        return [...prev, item as any]
      })
    },
    arrayAppliedVersions.initial_relations,
    extractResult,
  )
  useArrayExtractFill(
    'initial_resources',
    () => true,
    (values) => ({ id: crypto.randomUUID(), ...values }),
    (item) => {
      setInitialResources((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        if (prev.some((g) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)) return prev
        return [...prev, item as any]
      })
    },
    arrayAppliedVersions.initial_resources,
    extractResult,
  )
  useArrayExtractFill(
    'individual',
    (formKey) => formKey.startsWith('imprints.'),
    (values) => ({ id: crypto.randomUUID(), ...values }),
    (item) => {
      setIndividualData((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        const exists = prev.imprints.some((g: any) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)
        if (exists) return prev
        return { ...prev, imprints: [...prev.imprints, item as any] }
      })
    },
    arrayAppliedVersions.imprints,
    extractResult,
  )
  useArrayExtractFill(
    'history',
    (formKey) => formKey.startsWith('events.'),
    (values) => ({ ...createEvent(), ...values }),
    (item) => {
      setHistoryData((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        const exists = prev.events.some((g: any) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)
        if (exists) return prev
        return { ...prev, events: [...prev.events, item as any] }
      })
    },
    arrayAppliedVersions.events,
    extractResult,
  )
  useArrayExtractFill(
    'history',
    (formKey) => formKey.startsWith('trajectory.'),
    (values) => ({ id: crypto.randomUUID(), ...values }),
    (item) => {
      setHistoryData((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        const exists = prev.deposits.trajectory.some((g: any) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)
        if (exists) return prev
        return { ...prev, deposits: { ...prev.deposits, trajectory: [...prev.deposits.trajectory, item as any] } }
      })
    },
    arrayAppliedVersions.trajectory,
    extractResult,
  )
  useArrayExtractFill(
    'history',
    (formKey) => formKey.startsWith('currentInfluences.'),
    (values) => ({ id: crypto.randomUUID(), ...values }),
    (item) => {
      setHistoryData((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        const exists = prev.deposits.currentInfluences.some((g: any) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)
        if (exists) return prev
        return { ...prev, deposits: { ...prev.deposits, currentInfluences: [...prev.deposits.currentInfluences, item as any] } }
      })
    },
    arrayAppliedVersions.currentInfluences,
    extractResult,
  )
  useArrayExtractFill(
    'sandbox',
    (formKey) => formKey.startsWith('RN.relations.'),
    (values) => ({ id: Date.now().toString(), ...values }),
    (item) => {
      setSandboxData((prev) => {
        const rn = prev.RN
        const rel = rn?.relations || []
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        const exists = rel.some((g: any) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)
        if (exists) return prev
        return { ...prev, RN: { ...rn, relations: [...rel, item] } }
      })
    },
    arrayAppliedVersions.sandbox_relations,
    extractResult,
  )

return (
    <div className="character-editor" style={{ backgroundColor: 'transparent', minHeight: '100%', paddingBottom: '2rem', position: 'relative' }}>
      <main className="character-main-full">
        
        {/* 👇 全新的顶部导航区域（极简版） 👇 */}
        <div style={{ padding: '0 2rem', marginBottom: '1rem' }}>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            
            {/* 左侧：胶囊按钮 + 旁边的描述小字 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <button
                type="button"
                onClick={() => setModuleNavOpen(v => !v)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '10px',
                  padding: '10px 20px', borderRadius: '24px',
                  background: 'var(--text-main)', color: 'var(--bg-color)',
                  border: 'none', cursor: 'pointer', fontWeight: 600,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.1)', transition: 'all 0.2s',
                  flexShrink: 0
                }}
              >
                <span style={{ fontSize: '14px', opacity: 0.8 }}>{currentModule.number}</span>
                <span style={{ fontSize: '15px' }}>{currentModule.title}</span>
                <span style={{ fontSize: '12px', marginLeft: '4px', opacity: 0.8 }}>{moduleNavOpen ? '收起导航 ▲' : '展开导航 ▼'}</span>
              </button>
              
              {/* 👇 你要移动的“小字描述” 👇 */}
              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {currentModule.description}
              </span>
            </div>

            {/* 右侧：状态切换与保存按钮 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ display: 'flex', padding: '3px', borderRadius: '8px', background: 'rgba(128,128,128,0.12)', border: '1px solid var(--card-border)' }}>
                <button 
                  type="button" 
                  onClick={() => switchStateLayer('seed')} 
                  style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', cursor: 'pointer', background: stateLayer === 'seed' ? 'var(--ws-surface-bg)' : 'transparent', color: stateLayer === 'seed' ? 'var(--text-main)' : 'var(--text-muted)', fontWeight: stateLayer === 'seed' ? 600 : 400 }}
                >
                  种子设定
                </button>
                <button 
                  type="button" 
                  onClick={() => {
                    switchStateLayer('runtime');
                    setShowRuntimeInfo(true);
                  }} 
                  style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', cursor: 'pointer', background: stateLayer === 'runtime' ? 'var(--ws-surface-bg)' : 'transparent', color: stateLayer === 'runtime' ? 'var(--text-main)' : 'var(--text-muted)', fontWeight: stateLayer === 'runtime' ? 600 : 400 }}
                >
                  当前运行态
                </button>
              </div>
              <button 
                onClick={handleSave} 
                style={{ padding: '8px 20px', background: 'var(--primary-color)', color: 'var(--primary-text)', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}
              >
                {stateLayer === 'seed' ? '保存种子' : '保存运行态'}
              </button>
            </div>

          </div>

          {/* 横向展开的卡片列表 */}
          {moduleNavOpen && (
            <div
              style={{
                display: 'flex', flexDirection: 'row', alignItems: 'stretch', gap: '12px',
                marginTop: '16px', overflowX: 'auto', paddingBottom: '8px'
              }}
            >
              {CHARACTER_MODULES.map(module => {
                const isActive = activeModule === module.id
                return (
                  <button
                    key={module.id}
                    type="button"
                    onClick={() => setActiveModule(module.id)}
                    style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                      padding: '16px', width: '160px',
                      background: 'var(--ws-surface-bg)',
                      color: 'var(--text-main)',
                      border: `1px solid ${isActive ? 'var(--text-main)' : 'var(--card-border)'}`,
                      borderRadius: '12px', cursor: 'pointer',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.05)', transition: 'all 0.2s',
                      textAlign: 'left', flexShrink: 0
                    }}
                  >
                    <span style={{ fontSize: '11px', marginBottom: '6px', opacity: 0.5 }}>{module.number}</span>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <strong style={{ fontSize: '14px', fontWeight: isActive ? 700 : 600 }}>{module.title}</strong>
                      <small style={{ fontSize: '11px', opacity: 0.6, lineHeight: 1.4, whiteSpace: 'normal', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {module.description}
                      </small>
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {/* 👇 彻底删除了下面这段，页面会立刻往上顶！ 👇 */}
          {/* <div style={{ marginTop: '1.5rem' }}> ... </div> */}

        </div>

        <section className="module-workspace-light"></section>

                       <section className="module-workspace-light">
          {/* 模块 01 */}
          {currentModule.id === 'basic' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <WorldExtractPanel
                title="人物 · AI 提取"
                worldId={selectedWorldId}
                page="character-building"
                outcome={characterOutcome}
                onFill={setExtractResult}
                description={fillDescription}
                onDescriptionChange={setFillDescription}
              />
              <CharacterBasicProfile
                data={charData}
                onFieldChange={updateChar}
                allWorlds={allWorlds}
                selectedWorldId={selectedWorldId}
                onWorldChange={setSelectedWorldId}
                currentWorldId={worldId}
                onPersonaTypeChange={setPersonaType}
                onUploadAvatar={uploadCharacterAvatar}
                onRemoveAvatar={() => setCharData(prev => ({ ...prev, avatar: '' }))}
                onUploadPortraits={uploadCharacterPortraits}
                onRemovePortrait={removePortrait}
                mediaBusy={mediaBusy}
                mediaError={mediaError}
                onPreview={openImagePreview}
              />
              <CollapsibleSection
                title="思想与观念印记"
                hint="记录人物形成的观念背景、文化影响与价值烙印。观念来源属于背景材料，不等同于人物实际的行为模式。"
                open={openImprintSection}
                onToggle={() => setOpenImprintSection((v) => !v)}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div className="glass-card" style={{ overflow: 'hidden' }}>
                    <button type="button" onClick={() => setOpenB(openB === 'B1' ? null : 'B1')} style={{ width: '100%', padding: '12px 16px', background: openB === 'B1' ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontWeight: 600, color: 'var(--text-main)' }}>B1. 婚恋与亲密观念 {openB === 'B1' ? '▲' : '▼'}</button>
                    {openB === 'B1' && (
                      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <TagGroup label="婚恋范式 (多选)" options={MARRIAGE_PRESETS} selected={individualData.marriagePresets} onChange={v => updateInd('marriagePresets', v)} />
                        <TextArea label="对婚姻的理解" value={individualData.marriageUnderstand} onChange={v => updateInd('marriageUnderstand', v)} rows={2} />
                        <TextArea label="对爱情的独立理解" value={individualData.loveUnderstand} onChange={v => updateInd('loveUnderstand', v)} rows={2} />
                        <TextArea label="对性与亲密关系的态度" value={individualData.sexAttitude} onChange={v => updateInd('sexAttitude', v)} rows={2} />
                        <TextArea label="择偶标准与关系边界" value={individualData.mateStandard} onChange={v => updateInd('mateStandard', v)} rows={2} />
                        <TextField label="对忠诚、占有、独立与责任的理解" value={individualData.loyaltyDuty} onChange={v => updateInd('loyaltyDuty', v)} />
                        <TextField label="自定义补充" value={individualData.marriageCustom} onChange={v => updateInd('marriageCustom', v)} />
                      </div>
                    )}
                  </div>

                  <div className="glass-card" style={{ overflow: 'hidden' }}>
                    <button type="button" onClick={() => setOpenB(openB === 'B2' ? null : 'B2')} style={{ width: '100%', padding: '12px 16px', background: openB === 'B2' ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontWeight: 600, color: 'var(--text-main)' }}>B2. 异种与跨物种观念 {openB === 'B2' ? '▲' : '▼'}</button>
                    {openB === 'B2' && (
                      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <TextField label="物种/种族类型 (人类可跳过)" value={individualData.speciesType} onChange={v => updateInd('speciesType', v)} />
                        <TagGroup label="预设类型 (多选)" options={SPECIES_PRESETS} selected={individualData.speciesPresets} onChange={v => updateInd('speciesPresets', v)} />
                        <TextArea label="个体与群体关系" value={individualData.groupRelation} onChange={v => updateInd('groupRelation', v)} rows={2} />
                        <TextField label="个体意识独立性" value={individualData.isIndependent} onChange={v => updateInd('isIndependent', v)} />
                        <TextArea label="生命与死亡观" value={individualData.lifeDeathView} onChange={v => updateInd('lifeDeathView', v)} rows={2} />
                        <TextArea label="繁衍机制" value={individualData.breedingMechanism} onChange={v => updateInd('breedingMechanism', v)} rows={2} />
                        <TextField label="亲密关系机制" value={individualData.intimacyMechanism} onChange={v => updateInd('intimacyMechanism', v)} />
                        <TextField label="对其他物种态度" value={individualData.attitudeToOthers} onChange={v => updateInd('attitudeToOthers', v)} />
                        <TextField label="自定义补充" value={individualData.speciesCustom} onChange={v => updateInd('speciesCustom', v)} />
                      </div>
                    )}
                  </div>

                  <div className="glass-card" style={{ overflow: 'hidden' }}>
                    <button type="button" onClick={() => setOpenB(openB === 'B3' ? null : 'B3')} style={{ width: '100%', padding: '12px 16px', background: openB === 'B3' ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontWeight: 600, color: 'var(--text-main)' }}>B3. 宗教、信仰与亚文化 {openB === 'B3' ? '▲' : '▼'}</button>
                    {openB === 'B3' && (
                      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <TagGroup label="信仰类型 (多选)" options={RELIGION_PRESETS} selected={individualData.religionPresets} onChange={v => updateInd('religionPresets', v)} />
                        <TextField label="信仰对象" value={individualData.faithTarget} onChange={v => updateInd('faithTarget', v)} />
                        <TextArea label="核心教义" value={individualData.coreDogma} onChange={v => updateInd('coreDogma', v)} rows={2} />
                        <TextField label="绝对禁忌" value={individualData.absoluteTaboo} onChange={v => updateInd('absoluteTaboo', v)} />
                        <TextArea label="救赎观 / 对异教徒态度" value={individualData.salvationView} onChange={v => updateInd('salvationView', v)} rows={2} />
                        <TextField label="传教倾向" value={individualData.hasMissionary} onChange={v => updateInd('hasMissionary', v)} />
                        <TextField label="是否强制他人信仰" value={individualData.forceBelieve} onChange={v => updateInd('forceBelieve', v)} />
                        <TextField label="自定义补充" value={individualData.religionCustom} onChange={v => updateInd('religionCustom', v)} />
                      </div>
                    )}
                  </div>

                  <div className="glass-card" style={{ overflow: 'hidden' }}>
                    <button type="button" onClick={() => setOpenB(openB === 'B4' ? null : 'B4')} style={{ width: '100%', padding: '12px 16px', background: openB === 'B4' ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontWeight: 600, color: 'var(--text-main)' }}>B4. 历史人物与虚构角色影响 {openB === 'B4' ? '▲' : '▼'}</button>
                    {openB === 'B4' && (
                      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>可同时受多人观念影响，添加独立卡片记录。</span>
                          <button type="button" onClick={addImprint} style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>+ 添加观念卡片</button>
                        </div>
                        {individualData.imprints.map((imp) => (
                          <div key={imp.id} style={{ padding: '16px', background: 'rgba(128,128,128,0.06)', borderRadius: '6px', border: '1px dashed var(--card-border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ fontWeight: 'bold', fontSize: '13px', color: 'var(--primary-color)' }}>观念印记 #{imp.id.slice(-4)}</span>
                              <button type="button" onClick={() => removeImprint(imp.id)} style={{ color: 'var(--danger-color)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px' }}>删除</button>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                              <TextField label="影响人物/原型" value={imp.figure} onChange={v => updateImprint(imp.id, 'figure', v)} placeholder="孔子/尼采/大贤者梅林..." />
                              <TextField label="当前认同程度" value={imp.level} onChange={v => updateImprint(imp.id, 'level', v)} placeholder="狂热/部分认同/批判性吸收..." />
                              <TextField label="具体观念或偏好" value={imp.thoughts} onChange={v => updateImprint(imp.id, 'thoughts', v)} />
                              <TextField label="矛盾或反对的观念" value={imp.opposed} onChange={v => updateImprint(imp.id, 'opposed', v)} />
                              <TextField label="形成来源" value={imp.source} onChange={v => updateImprint(imp.id, 'source', v)} placeholder="家族教育/禁书/经历..." />
                              <TextField label="对人物的影响" value={imp.principles} onChange={v => updateImprint(imp.id, 'principles', v)} />
                              <div style={{ gridColumn: '1 / -1' }}>
                                <TextField label="底线与执念（对人物的影响）" value={imp.taboos} onChange={v => updateImprint(imp.id, 'taboos', v)} />
                              </div>
                            </div>
                          </div>
                        ))}
                        {individualData.imprints.length === 0 && <span style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>暂无观念印记</span>}
                      </div>
                    )}
                  </div>

                  <div className="glass-card" style={{ overflow: 'hidden' }}>
                    <button type="button" onClick={() => setOpenB(openB === 'B5' ? null : 'B5')} style={{ width: '100%', padding: '12px 16px', background: openB === 'B5' ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontWeight: 600, color: 'var(--text-main)' }}>B5. 个人美学与艺术偏好 {openB === 'B5' ? '▲' : '▼'}</button>
                    {openB === 'B5' && (
                      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <TagGroup label="美学风格 (多选)" options={AESTHETICS_PRESETS} selected={individualData.aestheticPresets} onChange={v => updateInd('aestheticPresets', v)} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                          <TextField label="穿衣风格" value={individualData.dressStyle} onChange={v => updateInd('dressStyle', v)} />
                          <TextField label="建筑与空间偏好" value={individualData.archPref} onChange={v => updateInd('archPref', v)} />
                          <TextField label="色彩偏好" value={individualData.colorPref} onChange={v => updateInd('colorPref', v)} />
                          <TextField label="艺术与音乐偏好" value={individualData.artMusicPref} onChange={v => updateInd('artMusicPref', v)} />
                          <TextField label="审美禁忌" value={individualData.aestheticTaboo} onChange={v => updateInd('aestheticTaboo', v)} />
                          <TextField label="语言腔调与表达风格" value={individualData.languageTone} onChange={v => updateInd('languageTone', v)} />
                        </div>
                        <TextField label="自定义补充" value={individualData.aestheticCustom} onChange={v => updateInd('aestheticCustom', v)} />
                      </div>
                    )}
                  </div>
                </div>
              </CollapsibleSection>
              {previewIndex !== null && previewUrls[previewIndex] && (
                <div className="cm-lightbox" role="dialog" aria-modal="true" aria-label="人物形象预览" onClick={() => setPreviewIndex(null)}>
                  <button type="button" className="cm-lightbox-close" onClick={() => setPreviewIndex(null)} aria-label="关闭预览">×</button>
                  {previewUrls.length > 1 && <button type="button" className="cm-lightbox-nav is-prev" onClick={(event) => { event.stopPropagation(); stepPreview(-1) }} aria-label="上一张">‹</button>}
                  <img src={resolveMediaUrl(previewUrls[previewIndex])} alt="人物形象预览" onClick={(event) => event.stopPropagation()} />
                  {previewUrls.length > 1 && <button type="button" className="cm-lightbox-nav is-next" onClick={(event) => { event.stopPropagation(); stepPreview(1) }} aria-label="下一张">›</button>}
                  {previewUrls.length > 1 && <div className="cm-lightbox-count">{previewIndex + 1} / {previewUrls.length}</div>}
                </div>
              )}
            </div>
          )}

          {/* 模块 02 */}
          {currentModule.id === 'engines' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <WorldExtractPanel
                title="性格与内在需求 · AI 提取"
                worldId={selectedWorldId}
                page="character-building"
                outcome={characterOutcome}
                onFill={setExtractResult}
                description={fillDescription}
                onDescriptionChange={setFillDescription}
              />
              <CollapsibleSection
                title="A. 内在动力（OVTDE）"
                hint="OVTDE 与「大五人格」不是同一套理论：本区填写人物的内在动力与需求，下方 B 区填写相对稳定的性格特征。"
                open={openOvtdeSection}
                onToggle={() => setOpenOvtdeSection((v) => !v)}
              >
                <CharacterEngineProfile
                  data={ovtdeData}
                  onEngineChange={updateOvtde}
                  dominance={dominance}
                  onDominanceChange={updateDominance}
                />
              </CollapsibleSection>
              <CollapsibleSection
                title="B. 性格特征（大五人格）"
                hint="大五人格描述人物相对稳定的性格特征，是连续维度而非五种人格类型，高低也不直接代表好坏。"
                open={openBigFiveSection}
                onToggle={() => setOpenBigFiveSection((v) => !v)}
              >
                <CharacterBigFiveProfile
                  data={bigFiveData}
                  onChange={updateBigFive}
                />
              </CollapsibleSection>
            </div>
          )}

          {/* 模块 03 */}
          {currentModule.id === 'sandbox' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <WorldExtractPanel
                title="人生主题 · AI 提取"
                worldId={selectedWorldId}
                page="character-building"
                outcome={characterOutcome}
                onFill={setExtractResult}
                description={fillDescription}
                onDescriptionChange={setFillDescription}
              />
              <CharacterSandboxProfile
                data={sandboxData}
                onFieldChange={updateSandboxField}
                onStatusChange={(boxId, status) => updateSandboxField(boxId, 'status', status, 'box')}
                onRecordsChange={updateSandboxRecords}
                onRelationsChange={updateSandboxRelations}
                onEngineLinkChange={updateSandboxEngineLink}
                activeSandbox={activeSandbox}
                onActiveSandboxChange={setActiveSandbox}
              />
              <CollapsibleSection
                title="时间条件"
                hint="时间自主权与时间压力属于人物的现实生活条件与约束；人物习惯如何安排时间，见 04 日常行为模式。"
                open={openTimeConditionSection}
                onToggle={() => setOpenTimeConditionSection((v) => !v)}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  <TextField label="时间自主权" value={individualData.timeAutonomy} onChange={v => updateInd('timeAutonomy', v)} />
                  <TextField label="主要时间压力来源" value={individualData.timePressure} onChange={v => updateInd('timePressure', v)} />
                </div>
              </CollapsibleSection>
            </div>
          )}

          {/* 模块 04 */}
          {currentModule.id === 'mechanism' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <WorldExtractPanel
                title="日常行为模式 · AI 提取"
                worldId={selectedWorldId}
                page="character-building"
                outcome={characterOutcome}
                onFill={setExtractResult}
                description={fillDescription}
                onDescriptionChange={setFillDescription}
              />
              <CollapsibleSection
                title="A. 时间安排与生活节奏"
                hint="时间自主权与主要时间压力来源属于现实条件，见 03 人生主题。"
                open={openTimeSection}
                onToggle={() => setOpenTimeSection((v) => !v)}
              >
                <TagGroup label="时间分配类型 (多选)" options={TIME_PRESETS} selected={individualData.timePresets} onChange={v => updateInd('timePresets', v)} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginTop: '20px' }}>
                  <TextField label="日常作息" value={individualData.dailyRoutine} onChange={v => updateInd('dailyRoutine', v)} />
                  <TextField label="工作时间" value={individualData.workTime} onChange={v => updateInd('workTime', v)} />
                  <TextField label="休息方式" value={individualData.restStyle} onChange={v => updateInd('restStyle', v)} />
                  <div style={{ gridColumn: '1 / -1' }}><TextArea label="日常生活节奏" value={individualData.paceDesc} onChange={v => updateInd('paceDesc', v)} rows={2} /></div>
                  <div style={{ gridColumn: '1 / -1' }}><TextArea label="时间使用习惯与补充说明" value={individualData.timeCustom} onChange={v => updateInd('timeCustom', v)} rows={2} /></div>
                </div>
              </CollapsibleSection>

              <CollapsibleSection
                title="B. 认知与判断偏好"
                hint="人物通常依据什么标准理解事物、评价关系、判断结果和作出选择。八种倾向不是固定人格类型，同一人物可同时拥有多套标准，也可在不同对象上采用不同标准。"
                open={openCognitionSection}
                onToggle={() => setOpenCognitionSection((v) => !v)}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {COGNITION_DIRECTIONS.map((def) => (
                    <CognitionDirectionCard
                      key={def.id}
                      def={def}
                      dominant={individualData.cognitionDominant}
                      secondary={individualData.cognitionSecondary}
                      rare={individualData.cognitionRare}
                      onPick={(tier) => pickCognition(def.id, tier)}
                    />
                  ))}
                </div>
                <div style={{ borderTop: '1px dashed var(--card-border)', margin: '20px 0' }}></div>
                <TagGroup label="评价对象（可多选）" options={EVALUATION_TARGETS} selected={individualData.evaluationTargets} onChange={v => updateInd('evaluationTargets', v)} />
                <div style={{ marginTop: '16px' }}>
                  <TextArea label="补充说明" value={individualData.cognitionNote} onChange={v => updateInd('cognitionNote', v)} rows={2} />
                </div>
              </CollapsibleSection>

              <CollapsibleSection
                title="C. 品格倾向与行为弱点"
                hint="品格倾向描述人物在实际欲望、选择与行为中通常表现出的倾向，与认知评价标准不同：后者判断一件事是否合理、正确或值得，本区记录人物实际呈现出的行为倾向。"
                open={openQualitiesSection}
                onToggle={() => setOpenQualitiesSection((v) => !v)}
              >
                <CharacterQualitiesProfile
                  data={characterQualities}
                  onChange={updateCharacterQualities}
                />
              </CollapsibleSection>

              <CharacterMechanismProfile
                data={mechanismData}
                onLayerFieldChange={updateMechanismField}
                onExceptionFieldChange={updateMechanismExceptionField}
                activeLayer={activeLayer}
                onActiveLayerChange={setActiveLayer}
              />
            </div>
          )}

                  {/* ================= 模块 05：生命经历与历史沉积 ================= */}
{currentModule.id === 'history' && (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
  <WorldExtractPanel
    title="生命经历与历史沉积 · AI 提取"
    worldId={selectedWorldId}
    page="character-building"
    outcome={characterOutcome}
    onFill={setExtractResult}
    description={fillDescription}
    onDescriptionChange={setFillDescription}
  />
    <div className="glass-card" style={{ padding: '24px' }}>
      <h3 style={{ margin: '0 0 8px', fontSize: '16px', color: 'var(--primary-color)' }}>
        生命经历与历史沉积
      </h3>
      <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
        本模块记录人物经历过的事件、人物对事件的理解与反应，以及这些经历长期形成的心理和行为沉积。
        事件本身不直接决定行为；人物的认知、归因与判断共同构成事件对其后续运行的影响。
      </p>
    </div>

    {/* A. 生命时间线 */}
    <CollapsibleSection
      title="A. 生命时间线"
      hint="按时间轴记录经历，点击卡片可展开查看详细认知与行为。"
      extra={
        <div style={{ display: 'flex', gap: '12px' }}>
          <button type="button" onClick={loadGlobalEvents}
            style={{ padding: '8px 14px', background: 'transparent', border: '1px solid var(--primary-color)', color: 'var(--primary-color)', borderRadius: '5px', cursor: 'pointer', fontWeight: 600 }}>
            📥 从 05 导入事件
          </button>
          <button type="button" onClick={addHistoryEvent}
            style={{ padding: '8px 14px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 600 }}>
            + 自定义事件
          </button>
        </div>
      }
      open={openTimelineSection}
      onToggle={() => setOpenTimelineSection((v) => !v)}
    >
      <div style={{ position: 'relative', paddingLeft: '30px' }}>
        
        {/* 左侧垂直轴线 */}
        <div style={{ position: 'absolute', left: '8px', top: '10px', bottom: '0', width: '2px', background: 'var(--card-border)', borderRadius: '2px' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {historyData.events.map((event, index) => {
            const isExpanded = expandedEvents.includes(event.id);
            
            return (
              <div key={event.id} style={{ position: 'relative' }}>
                
                {/* 时间轴圆点 */}
                <div style={{ position: 'absolute', left: '-29px', top: '20px', width: '14px', height: '14px', borderRadius: '50%', background: 'var(--primary-color)', border: '3px solid var(--bg-color)', zIndex: 1 }} />

                <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', overflow: 'hidden', background: 'rgba(128,128,128,0.06)' }}>
                  
                  {/* 卡片头部：点击折叠/展开 */}
                  <div 
                    onClick={() => toggleEvent(event.id)}
                    style={{ padding: '16px 20px', background: isExpanded ? 'rgba(128, 128, 128, 0.1)' : 'transparent', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.2s' }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <strong style={{ color: 'var(--primary-color)', fontSize: '15px' }}>
                        {event.name || `事件 ${index + 1}`}
                      </strong>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        ⏳ {event.startTime || '未记录时间'} {event.lifeStage && `· ${event.lifeStage}`}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <button type="button" onClick={(e) => { e.stopPropagation(); removeHistoryEvent(event.id); }}
                        style={{ border: 'none', background: 'transparent', color: 'var(--danger-color)', cursor: 'pointer', fontSize: '12px' }}>
                        删除
                      </button>
                      <span style={{ color: 'var(--primary-color)', fontSize: '13px', fontWeight: 600 }}>{isExpanded ? '收起 ▲' : '展开 ▼'}</span>
                    </div>
                  </div>

                  {/* 卡片主体：展开时显示全部表单 */}
                  {isExpanded && (
                    <div style={{ padding: '20px', borderTop: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '20px' }}>
                      
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                        <TextField label="事件名称" value={event.name} onChange={v => updateHistoryEvent(event.id, 'name', v)} />
                        <TextField label="发生时间" value={event.startTime} onChange={v => updateHistoryEvent(event.id, 'startTime', v)} placeholder="例如：公元 2020 年 / 某年秋季" />
                        <TextField label="结束时间" value={event.endTime} onChange={v => updateHistoryEvent(event.id, 'endTime', v)} />
                        <TextField label="人物当时年龄" value={event.age} onChange={v => updateHistoryEvent(event.id, 'age', v)} />
                        <TextField label="人生阶段" value={event.lifeStage} onChange={v => updateHistoryEvent(event.id, 'lifeStage', v)} placeholder="童年、青春期、成年早期..." />
                        <TextField label="发生地点" value={event.location} onChange={v => updateHistoryEvent(event.id, 'location', v)} />
                        <div style={{ gridColumn: '1 / -1' }}>
                          <TextField label="相关人物" value={event.relatedPeople} onChange={v => updateHistoryEvent(event.id, 'relatedPeople', v)} />
                        </div>
                      </div>

                      {/* ✅ 防白屏：加了 Array.isArray 检查 */}
                      <TagGroup
                        label="事件领域（可多选）"
                        options={['资源冲击', '关系扰动', '地位评价', '意义扰动', '控制失效', '机会变化', '慢性压力', '存在转变']}
                        selected={Array.isArray(event.domain) ? event.domain : []}
                        onChange={v => updateHistoryEvent(event.id, 'domain', v)}
                      />

                      <RadioGroup label="事件极性" options={['威胁', '奖赏', '扩张', '稳定', '腐化']} value={event.polarity || ''} onChange={v => updateHistoryEvent(event.id, 'polarity', v)} />
                      <RadioGroup label="事件强度" options={['低', '中', '高']} value={event.intensity || ''} onChange={v => updateHistoryEvent(event.id, 'intensity', v)} />

                      <TextArea label="事件经过与客观事实描述" value={event.facts || ''} onChange={v => updateHistoryEvent(event.id, 'facts', v)} rows={4} placeholder="只记录事件发生了什么..." />
                      <TextArea label="事件自定义补充" value={event.custom || ''} onChange={v => updateHistoryEvent(event.id, 'custom', v)} rows={2} />

                      <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '20px' }}>
                        <h4 style={{ margin: '0 0 16px', color: 'var(--primary-color)', fontSize: '14px' }}>B. 事件认知与行为反应</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                          
                          <div>
                            <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>B1. 事件认知</strong>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '12px' }}>
                              <TextArea label="人物如何理解这件事" value={event.cognition || ''} onChange={v => updateHistoryEvent(event.id, 'cognition', v)} />
                              <TextArea label="人物赋予事件的意义" value={event.meaning || ''} onChange={v => updateHistoryEvent(event.id, 'meaning', v)} />
                              <TextField label="意义性质" value={event.meaningType || ''} onChange={v => updateHistoryEvent(event.id, 'meaningType', v)} placeholder="例如：损失、背叛、机会、转折..." />
                              <TextField label="判断确定程度" value={event.certainty || ''} onChange={v => updateHistoryEvent(event.id, 'certainty', v)} placeholder="确信、怀疑、矛盾、无法判断..." />
                            </div>
                            <div style={{ marginTop: '12px' }}>
                              <TextArea label="认知补充" value={event.cognitionCustom || ''} onChange={v => updateHistoryEvent(event.id, 'cognitionCustom', v)} />
                            </div>
                          </div>

                          <div>
                            <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>B2. 归因对象</strong>
                            <div style={{ marginTop: '12px' }}>
                              <TagGroup label="人物认为事件主要由什么造成（可多选）" options={['自身', '他人', '家庭', '组织或制度', '社会环境', '外部偶然因素', '无法确定']} selected={Array.isArray(event.attribution) ? event.attribution : []} onChange={v => updateHistoryEvent(event.id, 'attribution', v)} />
                            </div>
                            <div style={{ marginTop: '12px' }}>
                              <TextField label="自定义归因" value={event.attributionCustom || ''} onChange={v => updateHistoryEvent(event.id, 'attributionCustom', v)} />
                            </div>
                          </div>

                          <div>
                            <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>B3. 情绪与心理反应</strong>
                            <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                              <TagGroup label="主要情绪（可多选）" options={['恐惧', '愤怒', '悲伤', '羞耻', '内疚', '焦虑', '喜悦', '兴奋', '释然', '麻木', '厌恶', '困惑']} selected={Array.isArray(event.emotions) ? event.emotions : []} onChange={v => updateHistoryEvent(event.id, 'emotions', v)} />
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                                <TextField label="情绪持续时间" value={event.emotionDuration || ''} onChange={v => updateHistoryEvent(event.id, 'emotionDuration', v)} />
                                <TextField label="心理冲击程度" value={event.psychologicalImpact || ''} onChange={v => updateHistoryEvent(event.id, 'psychologicalImpact', v)} />
                              </div>
                              <TextArea label="长期反复出现的情绪反应" value={event.recurringEmotion || ''} onChange={v => updateHistoryEvent(event.id, 'recurringEmotion', v)} />
                              <TextArea label="情绪反应补充" value={event.emotionCustom || ''} onChange={v => updateHistoryEvent(event.id, 'emotionCustom', v)} />
                            </div>
                          </div>

                          <div>
                            <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>B4. 行为反应</strong>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '12px' }}>
                              <TextArea label="第一反应" value={event.firstReaction || ''} onChange={v => updateHistoryEvent(event.id, 'firstReaction', v)} />
                              <TextArea label="实际采取的行动" value={event.actualAction || ''} onChange={v => updateHistoryEvent(event.id, 'actualAction', v)} />
                              <TextArea label="防御或回避方式" value={event.defenseAvoidance || ''} onChange={v => updateHistoryEvent(event.id, 'defenseAvoidance', v)} />
                              <TextArea label="主动对抗方式" value={event.confrontation || ''} onChange={v => updateHistoryEvent(event.id, 'confrontation', v)} />
                              <TextArea label="是否寻求帮助及其方式" value={event.helpSeeking || ''} onChange={v => updateHistoryEvent(event.id, 'helpSeeking', v)} />
                              <TextArea label="最终应对方式" value={event.finalResponse || ''} onChange={v => updateHistoryEvent(event.id, 'finalResponse', v)} />
                            </div>
                            <div style={{ marginTop: '12px' }}>
                              <TextArea label="行为补充" value={event.behaviorCustom || ''} onChange={v => updateHistoryEvent(event.id, 'behaviorCustom', v)} />
                            </div>
                          </div>

                          <div>
                            <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>B5. 事件结果与后续影响</strong>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '12px' }}>
                              <TextArea label="直接结果" value={event.directResult || ''} onChange={v => updateHistoryEvent(event.id, 'directResult', v)} />
                              <TextArea label="对现实生活的影响" value={event.lifeImpact || ''} onChange={v => updateHistoryEvent(event.id, 'lifeImpact', v)} />
                              <TextArea label="对关系的影响" value={event.relationshipImpact || ''} onChange={v => updateHistoryEvent(event.id, 'relationshipImpact', v)} />
                              <TextArea label="对价值观与信念的影响" value={event.beliefImpact || ''} onChange={v => updateHistoryEvent(event.id, 'beliefImpact', v)} />
                              <TextField label="是否形成长期影响" value={event.longTermImpact || ''} onChange={v => updateHistoryEvent(event.id, 'longTermImpact', v)} />
                              <TextArea label="相关后续事件" value={event.followUpEvents || ''} onChange={v => updateHistoryEvent(event.id, 'followUpEvents', v)} />
                            </div>
                            <div style={{ marginTop: '12px' }}>
                              <TextArea label="结果补充" value={event.resultCustom || ''} onChange={v => updateHistoryEvent(event.id, 'resultCustom', v)} />
                            </div>
                          </div>

                        </div>
                      </div>
             {/* ✅ 新增：完成按钮 */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px', paddingTop: '16px', borderTop: '1px dashed var(--card-border)' }}>
              <button 
                type="button" 
                onClick={() => toggleEvent(event.id)} 
                style={{ padding: '8px 24px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}
              >
                ✅ 完成并收起
              </button>
            </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          
          {historyData.events.length === 0 && (
            <p style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
              暂无生命事件记录，点击“添加事件”开始建立人物时间线。
            </p>
          )}
        </div>
      </div>
    </CollapsibleSection>

    {/* C. 历史沉积与人格轨迹 */}
    <CollapsibleSection
      title="C. 历史沉积与人格轨迹"
      open={openDepositsSection}
      onToggle={() => setOpenDepositsSection((v) => !v)}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div>
          <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>C1. 反复出现的经历模式</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <TextArea label="反复出现的事件类型" value={historyData.deposits.repeatedPatterns || ''} onChange={v => updateDeposit('repeatedPatterns', v)} />
            <TextArea label="反复出现的关系模式" value={historyData.deposits.relationshipPatterns || ''} onChange={v => updateDeposit('relationshipPatterns', v)} />
            <TextArea label="反复出现的现实困境" value={historyData.deposits.recurringDifficulties || ''} onChange={v => updateDeposit('recurringDifficulties', v)} />
            <TextArea label="反复出现的机会与奖励" value={historyData.deposits.opportunitiesAndRewards || ''} onChange={v => updateDeposit('opportunitiesAndRewards', v)} />
            <TextArea label="长期压力来源" value={historyData.deposits.chronicStress || ''} onChange={v => updateDeposit('chronicStress', v)} />
            <TextArea label="人物对这些模式的认识" value={historyData.deposits.historicalUnderstanding || ''} onChange={v => updateDeposit('historicalUnderstanding', v)} />
          </div>
        </div>

        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '20px' }}>
          <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>C2. 历史形成的心理与行为沉积</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <TextArea label="核心信念" value={historyData.deposits.coreBeliefs || ''} onChange={v => updateDeposit('coreBeliefs', v)} />
            <TextArea label="长期执念" value={historyData.deposits.longTermObsession || ''} onChange={v => updateDeposit('longTermObsession', v)} />
            <TextArea label="心理边界" value={historyData.deposits.psychologicalBoundaries || ''} onChange={v => updateDeposit('psychologicalBoundaries', v)} />
            <TextArea label="防御倾向" value={historyData.deposits.defenseTendencies || ''} onChange={v => updateDeposit('defenseTendencies', v)} />
            <TextArea label="行为习惯" value={historyData.deposits.behavioralHabits || ''} onChange={v => updateDeposit('behavioralHabits', v)} />
            <TextArea label="关系模式" value={historyData.deposits.relationshipModels || ''} onChange={v => updateDeposit('relationshipModels', v)} />
            <div style={{ gridColumn: '1 / -1' }}>
              <TextArea label="风险判断方式" value={historyData.deposits.riskJudgment || ''} onChange={v => updateDeposit('riskJudgment', v)} />
            </div>
          </div>
        </div>

        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>C3. 人格轨迹漂移</h4>
            <button type="button" onClick={addTrajectory}
              style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              + 添加变化记录
            </button>
          </div>

          {historyData.deposits.trajectory.map((item, index) => (
            <div key={item.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                <strong style={{ color: 'var(--primary-color)', fontSize: '13px' }}>轨迹记录 {index + 1}</strong>
                <button type="button" onClick={() => removeTrajectory(item.id)}
                  style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <TextField label="发生时间/人生阶段" value={item.period || ''} onChange={v => updateTrajectory(item.id, 'period', v)} />
                <TextField label="相关经历" value={item.relatedExperience || ''} onChange={v => updateTrajectory(item.id, 'relatedExperience', v)} />
                <TextArea label="变化前的状态" value={item.beforeState || ''} onChange={v => updateTrajectory(item.id, 'beforeState', v)} />
                <TextArea label="变化后的状态" value={item.afterState || ''} onChange={v => updateTrajectory(item.id, 'afterState', v)} />
                <TextArea label="行为模式变化" value={item.behaviorChange || ''} onChange={v => updateTrajectory(item.id, 'behaviorChange', v)} />
                <TextArea label="动力倾向变化" value={item.engineChange || ''} onChange={v => updateTrajectory(item.id, 'engineChange', v)} />
                <TextArea label="长期保持稳定的部分" value={item.stableParts || ''} onChange={v => updateTrajectory(item.id, 'stableParts', v)} />
                <TextArea label="人物对自身变化的理解" value={item.selfUnderstanding || ''} onChange={v => updateTrajectory(item.id, 'selfUnderstanding', v)} />
              </div>
            </div>
          ))}
        </div>

        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>C4. 当前仍然存在的历史影响</h4>
            <button type="button" onClick={addCurrentInfluence}
              style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              + 添加历史影响
            </button>
          </div>

          {historyData.deposits.currentInfluences.map((item, index) => (
            <div key={item.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                <strong style={{ color: 'var(--primary-color)', fontSize: '13px' }}>历史影响 {index + 1}</strong>
                <button type="button" onClick={() => removeCurrentInfluence(item.id)}
                  style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <TextField label="影响领域" value={item.domain || ''} onChange={v => updateCurrentInfluence(item.id, 'domain', v)} />
                <TextField label="来源事件" value={item.sourceEvent || ''} onChange={v => updateCurrentInfluence(item.id, 'sourceEvent', v)} />
                <TextArea label="当前表现" value={item.currentManifestation || ''} onChange={v => updateCurrentInfluence(item.id, 'currentManifestation', v)} />
                <TextField label="是否仍在持续" value={item.isOngoing || ''} onChange={v => updateCurrentInfluence(item.id, 'isOngoing', v)} placeholder="持续 / 间歇出现 / 已结束" />
                <TextField label="是否发生改变" value={item.hasChanged || ''} onChange={v => updateCurrentInfluence(item.id, 'hasChanged', v)} />
                <TextArea label="人物当前对此的看法" value={item.currentView || ''} onChange={v => updateCurrentInfluence(item.id, 'currentView', v)} />
              </div>
                
            </div>
          ))}
        </div>
      </div>
    </CollapsibleSection>
  </div>
)}

{/* ================= 模块 07：运行态与成长 ================= */}
          {currentModule.id === 'growth' && (() => {
            const baselineEngines = (seedLayerRef.current?.engines?.ovtde || {}) as Record<string, any>
            const currentEngines = (ovtdeData || {}) as Record<string, any>
            const baselineValue = (key: string) => Number(baselineEngines?.[key]?.val ?? 0)
            const currentValue = (key: string) => Number(currentEngines?.[key]?.val ?? 0)
            const enterRuntime = (module: string) => {
              if (stateLayer !== 'runtime') {
                switchStateLayer('runtime')
              }
              setActiveModule(module)
            }
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <WorldExtractPanel
                  title="运行态与成长 · AI 提取"
                  worldId={selectedWorldId}
                  page="character-building"
                  outcome={characterOutcome}
                  onFill={setExtractResult}
                  description={fillDescription}
                  onDescriptionChange={setFillDescription}
                />
                <div className="glass-card" style={{ padding: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '18px', flexWrap: 'wrap' }}>
                    <div style={{ maxWidth: '720px' }}>
                      <h3 style={{ margin: '0 0 8px', fontSize: '16px', color: 'var(--text-main)' }}>种子是底色，运行态才是此刻的人</h3>
                      <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.8, color: 'var(--text-muted)' }}>
                        02–04 不再是一组永不变化的静态答案。种子记录长期倾向与初始条件；运行态记录人物在经历中形成的当前版本。
                        事件不会直接改写人物，真正进入运行态的是人物对事件的认知、归因、情绪与选择。主色调可以保持稳定，也可以缓慢漂移。
                      </p>
                    </div>
                    <div style={{ padding: '8px 12px', borderRadius: '20px', border: '1px solid var(--card-border)', background: 'rgba(128,128,128,0.1)', fontSize: '12px', color: 'var(--text-main)' }}>
                      当前层：{stateLayer === 'seed' ? '种子设定' : `运行态 v${runtimeInfo.version}`}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '18px' }}>
                    <button type="button" onClick={() => enterRuntime('engines')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整五引擎当前值</button>
                    <button type="button" onClick={() => enterRuntime('mechanism')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整防御机制</button>
                    <button type="button" onClick={() => enterRuntime('sandbox')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整现实条件</button>
                    <button type="button" onClick={() => enterRuntime('basic')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整观念印记</button>
                    <button type="button" onClick={() => setActiveModule('history')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'rgba(128,128,128,0.1)', color: 'var(--text-main)', cursor: 'pointer' }}>先回 05 记录经历 →</button>
                  </div>
                </div>

                <CollapsibleSection
                  title="主色调"
                  hint="主色调是长期底色，不是唯一引擎。允许其他引擎随情境升高，但不要轻易失去主色调。"
                  open={openMainColor}
                  onToggle={() => setOpenMainColor((v) => !v)}
                >
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {Object.keys(ENGINE_LABELS).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setRuntimeInfo((prev) => ({ ...prev, main_color: key }))}
                        style={{
                          padding: '10px 14px', borderRadius: '8px', cursor: 'pointer',
                          border: runtimeInfo.main_color === key ? '1px solid var(--text-main)' : '1px solid var(--card-border)',
                          background: runtimeInfo.main_color === key ? 'rgba(128,128,128,0.18)' : 'transparent',
                          color: 'var(--text-main)', textAlign: 'left',
                        }}
                      >
                        <strong style={{ display: 'block', fontSize: '13px' }}>{key} · {ENGINE_LABELS[key]}</strong>
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>种子 {baselineValue(key)} → 当前 {currentValue(key)}</span>
                      </button>
                    ))}
                  </div>
                </CollapsibleSection>

                <CollapsibleSection
                  title="种子 vs 当前运行态"
                  open={openSeedVsRuntime}
                  onToggle={() => setOpenSeedVsRuntime((v) => !v)}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {Object.keys(ENGINE_LABELS).map((key) => {
                      const before = baselineValue(key)
                      const after = currentValue(key)
                      const delta = after - before
                      return (
                        <div key={key} style={{ display: 'grid', gridTemplateColumns: '130px 1fr 92px', gap: '14px', alignItems: 'center' }}>
                          <div style={{ fontSize: '12px', color: 'var(--text-main)' }}>{key} · {ENGINE_LABELS[key]}</div>
                          <div style={{ position: 'relative', height: '10px', borderRadius: '999px', background: 'rgba(128,128,128,0.16)', overflow: 'hidden' }}>
                            <div style={{ position: 'absolute', inset: 0, width: `${Math.max(0, Math.min(100, before))}%`, background: 'rgba(128,128,128,0.45)' }} />
                            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.max(0, Math.min(100, after))}%`, borderRight: '2px solid var(--text-main)' }} />
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'right' }}>
                            {before} → {after} {delta !== 0 ? `(${delta > 0 ? '+' : ''}${delta})` : ''}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <p style={{ margin: '14px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>浅色条 = 种子基线；深色终点 = 当前运行态。</p>
                </CollapsibleSection>

                <CollapsibleSection
                  title="记录一次成长校准"
                  hint="先把 02–04 改成“经历之后的当前值”，再填写这次变化的理由并保存。系统会写一条成长日志和状态历史，种子本身不动。"
                  open={openGrowthCalibration}
                  onToggle={() => setOpenGrowthCalibration((v) => !v)}
                >
                  <TextArea label="成长理由 / 人物如何理解与归因" value={growthReason} onChange={setGrowthReason} rows={3} placeholder="例如：韩立第一次真正面对修仙界的生死规则，他把这次经历归因为“资源与信息差决定生存”，因此秩序与扩张上升，但锚定没有消失..." />
                  <div style={{ marginTop: '14px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '8px' }}>关联生命经历（可多选）</div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', maxHeight: '180px', overflowY: 'auto' }}>
                      {historyData.events.length === 0 && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>还没有生命经历，先去 05 记录。</span>}
                      {historyData.events.map((event: any) => {
                        const selected = growthEvents.includes(event.id)
                        return (
                          <label key={event.id} style={{ display: 'flex', gap: '6px', alignItems: 'center', padding: '6px 10px', borderRadius: '16px', border: selected ? '1px solid var(--text-main)' : '1px solid var(--card-border)', fontSize: '12px', color: 'var(--text-main)', cursor: 'pointer' }}>
                            <input type="checkbox" checked={selected} onChange={() => setGrowthEvents((prev) => selected ? prev.filter((id) => id !== event.id) : [...prev, event.id])} />
                            {event.name || '未命名经历'}
                          </label>
                        )
                      })}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', marginTop: '18px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => void handleRuntimeSave()} style={{ padding: '9px 18px', borderRadius: '7px', background: 'var(--primary-color)', color: 'var(--primary-text)', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
                      保存运行态并记录成长
                    </button>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>只有发生变化时才会新增日志。</span>
                  </div>
                </CollapsibleSection>

                <CollapsibleSection
                  title="成长日志"
                  extra={
                    onNavigate ? (
                      <button type="button" onClick={() => onNavigate('events')} style={{ padding: '6px 10px', borderRadius: '6px', background: 'transparent', color: 'var(--text-main)', border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: '12px' }}>
                        大动作修改 → 去事件管理
                      </button>
                    ) : undefined
                  }
                  open={openGrowthLog}
                  onToggle={() => setOpenGrowthLog((v) => !v)}
                >
                  {runtimeInfo.growth_log.length === 0 ? (
                    <p style={{ margin: '12px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>还没有成长校准。人物会保持种子状态，直到你确认第一次变化。</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '14px' }}>
                      {[...runtimeInfo.growth_log].reverse().map((entry) => (
                        <div key={entry.id} style={{ padding: '14px 16px', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'rgba(128,128,128,0.06)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>{entry.reason || '成长校准'}</strong>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{new Date(entry.at).toLocaleString()} · 主色调 {entry.main_color}</span>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                            {entry.changed_modules?.map((item: string) => <span key={item} style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '10px', background: 'rgba(128,128,128,0.14)', color: 'var(--text-muted)' }}>{item}</span>)}
                            {Object.entries(entry.engine_deltas || {}).map(([key, delta]: [string, any]) => <span key={key} style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '10px', border: '1px solid var(--card-border)', color: 'var(--text-main)' }}>{key} {Number(delta) > 0 ? '+' : ''}{delta}</span>)}
                          </div>
                          {entry.source_event_ids?.length > 0 && (
                            <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
                              关联经历：{entry.source_event_ids.map((id: string) => historyData.events.find((event: any) => event.id === id)?.name || id).join('、')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleSection>
              </div>
            )
          })()}

{/* ================= 模块 06：人物初始状态 ================= */}
{currentModule.id === 'initial' && (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
  <WorldExtractPanel
    title="人物初始状态 · AI 提取"
    worldId={selectedWorldId}
    page="character-building"
    outcome={characterOutcome}
    onFill={setExtractResult}
    description={fillDescription}
    onDescriptionChange={setFillDescription}
  />
    <div className="glass-card" style={{ padding: '24px' }}>
      <h3 style={{ margin: '0 0 8px', fontSize: '16px', color: 'var(--primary-color)' }}>人物初始状态</h3>
      <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
        本模块记录人物进入世界模拟时的当前状态。它是一个状态快照，不是人物的永久人格定义。
        所有信息均为人物当前状态的独立记录，不自动从前六个模块推算。
      </p>
    </div>

    {/* A. 内部状态 */}
    <CollapsibleSection
      title="A. 内部状态"
      open={openInitialInternal}
      onToggle={() => setOpenInitialInternal((v) => !v)}
    >

      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>1. 当前能量</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <TextField label="当前能量状态" value={initialData.energyState} onChange={v => updateInitial('energyState', v)} placeholder="例如：充足、一般、偏低、枯竭..." />
            <TextField label="状态表现描述" value={initialData.energyDescription} onChange={v => updateInitial('energyDescription', v)} />
            <TextArea label="主要能量消耗来源" value={initialData.energyConsumption} onChange={v => updateInitial('energyConsumption', v)} />
            <TextArea label="能量补充来源" value={initialData.energyRecovery} onChange={v => updateInitial('energyRecovery', v)} />
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>2. 当前压力</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <TextField label="当前压力状态" value={initialData.pressureState} onChange={v => updateInitial('pressureState', v)} />
            <TextField label="压力持续时间" value={initialData.pressureDuration} onChange={v => updateInitial('pressureDuration', v)} />
            <TextArea label="主要压力来源" value={initialData.pressureSource} onChange={v => updateInitial('pressureSource', v)} />
            <TextArea label="压力对行为的影响" value={initialData.pressureImpact} onChange={v => updateInitial('pressureImpact', v)} />
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>3. 当前负荷</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <TextField label="当前负荷状态" value={initialData.loadState} onChange={v => updateInitial('loadState', v)} />
            <TextField label="是否超负荷" value={initialData.isOverloaded} onChange={v => updateInitial('isOverloaded', v)} placeholder="未超负荷 / 接近上限 / 已超负荷" />
            <TextArea label="当前承担的责任" value={initialData.responsibilities} onChange={v => updateInitial('responsibilities', v)} />
            <TextArea label="任务数量或复杂程度" value={initialData.taskComplexity} onChange={v => updateInitial('taskComplexity', v)} />
            <div style={{ gridColumn: '1 / -1' }}>
              <TextArea label="负荷来源" value={initialData.loadSource} onChange={v => updateInitial('loadSource', v)} />
            </div>
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>4. 当前情绪</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <TagGroup
              label="主要情绪（可多选）"
              options={['平静', '愉悦', '兴奋', '期待', '焦虑', '恐惧', '愤怒', '悲伤', '失望', '羞耻', '内疚', '厌倦', '麻木', '困惑']}
              selected={initialData.primaryEmotion}
              onChange={v => updateInitial('primaryEmotion', v)}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <TextField label="次要情绪" value={initialData.secondaryEmotion} onChange={v => updateInitial('secondaryEmotion', v)} />
              <TextField label="情绪持续时间" value={initialData.emotionDuration} onChange={v => updateInitial('emotionDuration', v)} />
              <TextArea label="情绪触发来源" value={initialData.emotionTrigger} onChange={v => updateInitial('emotionTrigger', v)} />
              <TextArea label="情绪表现方式" value={initialData.emotionManifestation} onChange={v => updateInitial('emotionManifestation', v)} />
            </div>
          </div>
        </div>
      </div>
    </CollapsibleSection>

    {/* B. 行动状态 */}
    <CollapsibleSection
      title="B. 行动状态"
      open={openInitialAction}
      onToggle={() => setOpenInitialAction((v) => !v)}
    >

      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>1. 当前主要困境</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <TextArea label="当前主要困境" value={initialData.mainDilemma} onChange={v => updateInitial('mainDilemma', v)} />
            <TextField label="困境所属领域" value={initialData.dilemmaDomain} onChange={v => updateInitial('dilemmaDomain', v)} />
            <TextArea label="困境形成原因" value={initialData.dilemmaCause} onChange={v => updateInitial('dilemmaCause', v)} />
            <TextField label="困境发展程度" value={initialData.dilemmaProgress} onChange={v => updateInitial('dilemmaProgress', v)} />
            <TextField label="人物是否意识到困境" value={initialData.dilemmaAwareness} onChange={v => updateInitial('dilemmaAwareness', v)} />
            <TextArea label="人物当前应对方式" value={initialData.dilemmaResponse} onChange={v => updateInitial('dilemmaResponse', v)} />
          </div>
        </div>

        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>2. 当前主要目标</h4>
            <button type="button" onClick={addInitialGoal}
              style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              + 添加目标
            </button>
          </div>

          {initialGoals.map((goal, index) => (
            <div key={goal.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                <strong style={{ fontSize: '13px', color: 'var(--primary-color)' }}>目标 {index + 1}</strong>
                <button type="button" onClick={() => removeInitialGoal(goal.id)}
                  style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <TextField label="目标内容" value={goal.name} onChange={v => updateInitialGoal(goal.id, 'name', v)} />
                <TextField label="优先级" value={goal.priority} onChange={v => updateInitialGoal(goal.id, 'priority', v)} placeholder="主要目标 / 次要目标 / 暂缓目标" />
                <TextArea label="目标形成原因" value={goal.reason} onChange={v => updateInitialGoal(goal.id, 'reason', v)} />
                <TextArea label="希望实现的结果" value={goal.expectedResult} onChange={v => updateInitialGoal(goal.id, 'expectedResult', v)} />
                <TextArea label="当前采取的行动" value={goal.currentAction} onChange={v => updateInitialGoal(goal.id, 'currentAction', v)} />
                <TextArea label="当前阻碍" value={goal.obstacles} onChange={v => updateInitialGoal(goal.id, 'obstacles', v)} />
                <div style={{ gridColumn: '1 / -1' }}>
                  <TextArea label="自定义补充" value={goal.custom} onChange={v => updateInitialGoal(goal.id, 'custom', v)} />
                </div>
              </div>
            </div>
          ))}
          {initialGoals.length === 0 && <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无目标记录，点击上方添加。</p>}
        </div>

        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '20px' }}>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>3. 当前主导引擎</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <RadioGroup label="当前主导引擎" options={['O', 'V', 'T', 'D', 'E']} value={initialData.primaryEngine} onChange={v => updateInitial('primaryEngine', v)} />
            <RadioGroup label="次要引擎" options={['无明确次要引擎', 'O', 'V', 'T', 'D', 'E']} value={initialData.secondaryEngine} onChange={v => updateInitial('secondaryEngine', v)} />
            <RadioGroup label="引擎运行关系" options={['单引擎主导', '双引擎交替主导（振荡）', '多引擎平衡', '其他/自定义']} value={initialData.engineRelation} onChange={v => updateInitial('engineRelation', v)} />
            <TextArea label="当前引擎运行表现" value={initialData.engineManifestation} onChange={v => updateInitial('engineManifestation', v)} />
            <TextArea label="当前引擎的触发因素" value={initialData.engineTrigger} onChange={v => updateInitial('engineTrigger', v)} />
            <TextArea label="引擎运行自定义补充" value={initialData.engineCustom} onChange={v => updateInitial('engineCustom', v)} />
          </div>
        </div>
      </div>
    </CollapsibleSection>

    {/* C. 外部状态 */}
    <CollapsibleSection
      title="C. 外部状态"
      open={openInitialExternal}
      onToggle={() => setOpenInitialExternal((v) => !v)}
    >

      <div style={{ borderBottom: '1px dashed var(--card-border)', paddingBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>1. 当前关系状态</h4>
          <button type="button" onClick={addInitialRelation}
            style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
            + 添加关系
          </button>
        </div>

        {initialRelations.map((rel, index) => (
          <div key={rel.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
              <strong style={{ fontSize: '13px', color: 'var(--primary-color)' }}>关系对象 {index + 1}</strong>
              <button type="button" onClick={() => removeInitialRelation(rel.id)}
                style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <TextField label="关系对象" value={rel.person} onChange={v => updateInitialRelation(rel.id, 'person', v)} />
              <TextField label="关系类型" value={rel.type} onChange={v => updateInitialRelation(rel.id, 'type', v)} placeholder="伴侣、亲属、朋友、同事、敌对者..." />
              <TextField label="关系性质" value={rel.nature} onChange={v => updateInitialRelation(rel.id, 'nature', v)} />
              <TextField label="关系稳定性" value={rel.stability} onChange={v => updateInitialRelation(rel.id, 'stability', v)} />
              <TextArea label="主要冲突" value={rel.conflict} onChange={v => updateInitialRelation(rel.id, 'conflict', v)} />
              <TextArea label="关系支持" value={rel.support} onChange={v => updateInitialRelation(rel.id, 'support', v)} />
              <TextArea label="人物主观感受" value={rel.subjectiveFeeling} onChange={v => updateInitialRelation(rel.id, 'subjectiveFeeling', v)} />
              <TextArea label="自定义补充" value={rel.custom} onChange={v => updateInitialRelation(rel.id, 'custom', v)} />
            </div>
          </div>
        ))}
        {initialRelations.length === 0 && <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无关系记录。</p>}
      </div>

      <div style={{ paddingTop: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>2. 当前资源状态</h4>
          <button type="button" onClick={addInitialResource}
            style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
            + 添加资源
          </button>
        </div>

        {initialResources.map((resource, index) => (
          <div key={resource.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
              <strong style={{ fontSize: '13px', color: 'var(--primary-color)' }}>资源 {index + 1}</strong>
              <button type="button" onClick={() => removeInitialResource(resource.id)}
                style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <TextField label="资源名称" value={resource.name} onChange={v => updateInitialResource(resource.id, 'name', v)} />
              <TextArea label="当前拥有的资源" value={resource.owned} onChange={v => updateInitialResource(resource.id, 'owned', v)} />
              <TextArea label="可调用的外部资源" value={resource.external} onChange={v => updateInitialResource(resource.id, 'external', v)} />
              <TextArea label="资源限制" value={resource.limitation} onChange={v => updateInitialResource(resource.id, 'limitation', v)} />
              <TextField label="当前最紧缺的资源" value={resource.scarcity} onChange={v => updateInitialResource(resource.id, 'scarcity', v)} />
              <TextField label="资源稳定性" value={resource.stability} onChange={v => updateInitialResource(resource.id, 'stability', v)} />
              <div style={{ gridColumn: '1 / -1' }}>
                <TextArea label="资源对当前行动的影响" value={resource.impact} onChange={v => updateInitialResource(resource.id, 'impact', v)} />
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="自定义补充" value={resource.custom} onChange={v => updateInitialResource(resource.id, 'custom', v)} />
                </div>
              </div>
            </div>
          </div>
        ))}
        {initialResources.length === 0 && <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无资源记录。</p>}
      </div>
    </CollapsibleSection>

              {/* D. 初始状态快照元信息 */}
              <CollapsibleSection
                title="D. 初始状态快照信息"
                open={openInitialSnapshot}
                onToggle={() => setOpenInitialSnapshot((v) => !v)}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <TextField label="状态记录名称" value={initialData.snapshotName} onChange={v => updateInitial('snapshotName', v)} placeholder="例如：故事开始时 / 第一章初始状态" />
                  <TextField label="状态记录时间" value={initialData.snapshotTime} onChange={v => updateInitial('snapshotTime', v)} placeholder="填写故事内时间或现实记录时间" />
                  <TextField label="人物所处人生阶段" value={initialData.lifeStage} onChange={v => updateInitial('lifeStage', v)} />
                  <div style={{ gridColumn: '1 / -1' }}>
                    <TextArea label="当前状态总体描述" value={initialData.overallDescription} onChange={v => updateInitial('overallDescription', v)} rows={3} />
                    <div style={{ marginTop: '12px' }}>
                      <TextArea label="自定义备注" value={initialData.snapshotNotes} onChange={v => updateInitial('snapshotNotes', v)} rows={2} />
                    </div>
                  </div>
                </div>
              </CollapsibleSection>
            </div>
          )}

        </section>
      </main>
             {/* ✅ 全局事件导入弹窗 */}
      {isEventImportModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div className="glass-card" style={{ width: '600px', maxWidth: '100vw', boxSizing: 'border-box', maxHeight: '80vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-color)', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, color: 'var(--text-main)' }}>从全局事件库导入</h3>
              <button onClick={() => setIsEventImportModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
            </div>
            
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {globalEvents.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>该世界暂无 05 事件</div>
              ) : (
                globalEvents.map(ge => (
                  <div key={ge.id} style={{ padding: '16px', border: '1px solid var(--card-border)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{ge.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                        ⏳ {ge.story_time || '无时间'} | {ge.polarity} · {ge.intensity}
                      </div>
                    </div>
                    <button onClick={() => handleImportGlobalEvent(ge)}
                      style={{ padding: '6px 16px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}>
                      导入
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 👇 新增：运行态说明弹窗 👇 */}
      {showRuntimeInfo && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 9999 }}>
          <div className="glass-card" style={{ width: '500px', maxWidth: '100vw', boxSizing: 'border-box', padding: '24px', background: 'var(--bg-color)', display: 'flex', flexDirection: 'column', gap: '16px', boxShadow: '0 10px 40px rgba(0,0,0,0.2)' }}>
            <h3 style={{ margin: 0, fontSize: '18px', color: 'var(--text-main)' }}>运行态编辑说明</h3>
            <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.7, color: 'var(--text-main)' }}>
              你正在编辑<strong>当前运行态</strong>：02–04 的当前值会随经历、认知与选择变化，但不会覆盖种子底色。保存运行态会同步 05 的生命经历；01 基础档案与 06 初始状态仍属于种子层，请切回“种子设定”保存。事件本身不直接决定变化，先记录人物如何理解、归因和反应，再回到这里确认成长。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
              <button 
                onClick={() => setShowRuntimeInfo(false)} 
                style={{ padding: '8px 20px', background: 'var(--primary-color)', color: 'var(--primary-text)', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}