import { useState, useEffect, useRef, type ReactNode } from 'react'
import { getCharacterRuntime, updateCharacterRuntime, type CharacterLayer, type GrowthEntry } from '../api/characterRuntime'
import { API_ORIGIN } from '../api/config'
import { recordMediaAsset, resolveMediaUrl, uploadMedia } from '../api/media'
import WorldExtractPanel from '../components/world/WorldExtractPanel'
import CharacterBasicProfile from '../components/character/CharacterBasicProfile'
import CharacterImprintsProfile from '../components/character/CharacterImprintsProfile'
import CharacterEngineProfile from '../components/character/CharacterEngineProfile'
import CharacterBigFiveProfile from '../components/character/CharacterBigFiveProfile'
import CharacterSandboxProfile from '../components/character/CharacterSandboxProfile'
import CharacterMechanismProfile from '../components/character/CharacterMechanismProfile'
import CharacterQualitiesProfile from '../components/character/CharacterQualitiesProfile'
import CharacterLifelineProfile from '../components/character/CharacterLifelineProfile'
import { useExtractFill } from '../worldExtract/useExtractFill'
import { useExtractCatalog } from '../worldExtract/catalog'
import { combineOutcomes } from '../worldExtract/apply'
import type { ExtractResult } from '../api/worldLibrary'
import { BASIC_PROFILE_EMPTY, normalizeBasicProfile } from '../character/basicProfile'
import { collectLegacyRelations, normalizeRelations } from '../character/relationships'
import {
  buildNodesFromEvents,
  emptyLifeSpan,
  emptyLifeline,
  normalizeLifeSpan,
  normalizeLifeline,
  type LifeSpan,
  type LifelineData,
  type TimelineNode,
} from '../character/lifeline'
import { buildSeedBase, buildSnapshot, defaultCursorTime } from '../character/lifelineState'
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
  { id: 'basic', number: '01', title: '基础档案', subtitle: 'Basic Profile', description: '人物是谁：身份、外貌、社会属性与关系。回答「这个人物的客观存在」。' },
  { id: 'imprints', number: '02', title: '扩展档案', subtitle: 'Extended Profile', description: '观念印记与美学偏好：人物形成的观念背景、文化影响与价值烙印。' },
  { id: 'engines', number: '03', title: '性格与内在需求', subtitle: 'Personality & Inner Needs', description: '' },
  { id: 'sandbox', number: '04', title: '人生主题', subtitle: 'Life Theme', description: '' },
  { id: 'mechanism', number: '05', title: '日常行为模式', subtitle: 'Daily Behavior Patterns', description: '' },
  { id: 'storyline', number: '06', title: '人物故事线', subtitle: 'Storyline', description: '合并生命经历、初始状态与运行态成长：一个时间线入口，每个节点只记录发生了什么、人物如何理解、什么发生了变化。' },
]

const cloneLayer = <T,>(value: T): T => JSON.parse(JSON.stringify(value))


const TIME_PRESETS = [
  { id: 'poverty', name: '极度时间贫困', desc: '除工作外几乎没有私人时间' }, { id: 'redundancy', name: '极度时间冗余', desc: '每天大量时间无所事事' },
  { id: 'night_owl', name: '昼夜颠倒', desc: '夜间工作者、夜行动物' }, { id: 'racing', name: '分秒必争', desc: '精确到分钟的时间安排' },
  { id: 'fragmented', name: '碎片化生存', desc: '永远被打断，无法专心做一件事' },
  { id: 'fixed', name: '固定规律', desc: '作息与日程长期固定、可预期' },
  { id: 'flexible', name: '弹性安排', desc: '有大致框架，但允许随时调整' },
  { id: 'free', name: '自由支配', desc: '时间基本由自己掌控' }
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
        // 人物关系：把散落在 01/03/06 的旧关系字段提升到统一数据源，避免同一关系被重复记录。
        const loadedRelations = normalizeRelations(loadedBasic.relationships)
        const liftedRelations = loadedRelations.length === 0
          ? collectLegacyRelations({
              basic: loadedBasic,
              reality: data.reality_conditions || {},
              initial: data.initial_state || {},
            })
          : []
        const loadedBasicWithRelations = liftedRelations.length > 0
          ? { ...loadedBasic, relationships: liftedRelations }
          : loadedBasic
        setCharData(prev => ({ ...prev, ...loadedBasicWithRelations }))
        // 基线只取接口返回的已保存数据，避免混入切换人物前的残留状态，导致空字段被误判为「用户改动」。
        charBaselineRef.current = deepClone(loadedBasicWithRelations)
        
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

          // 7.1 人物生命线：优先使用已保存的 life_span / lifeline；旧档案没有时从生命事件迁移。
          // 组织信息随 life_history 一同存储（同一 JSON 列），无需改动数据库表结构。
          setLifeSpanData(normalizeLifeSpan(raw.life_span))

          const loadedLifeline = normalizeLifeline(raw.lifeline)
          if (loadedLifeline.nodes.length > 0) {
            setLifelineData(loadedLifeline)
          } else {
            // 旧档案迁移：把 life_history.events 的全部原文字段转换为生命线节点，不丢任何数据。
            const migrated = buildNodesFromEvents(safeEvents)
            const entryTime = defaultCursorTime(
              normalizeLifeSpan(raw.life_span),
              migrated,
            )
            setLifelineData({ nodes: migrated, entryTime, snapshots: {} })
          }
          // 旧档案若使用 storyline.entryPoint（节点 ID / 首前 / 末后），映射为具体时间。
          if (!raw.lifeline && raw.storyline) {
            const oldEntry = typeof raw.storyline.entryPoint === 'string' ? raw.storyline.entryPoint : ''
            const nodes = Array.isArray(raw.storyline.nodes) ? raw.storyline.nodes : []
            let mappedEntry = ''
            if (oldEntry === '__before_first__') mappedEntry = normalizeLifeSpan(raw.life_span).birthTime
            else if (oldEntry === '__after_last__') mappedEntry = defaultCursorTime(normalizeLifeSpan(raw.life_span), buildNodesFromEvents(safeEvents))
            else {
              const ref = nodes.find((item: any) => item && (item.id === oldEntry || item.eventId === oldEntry))
              if (ref) {
                const hit = loadedLifeline.nodes.find((node) => node.sourceEventId === ref.eventId || node.title === (ref.label || ''))
                mappedEntry = hit?.eventTime || ref.timeLabel || ''
              }
            }
            if (mappedEntry) setLifelineData((prev) => ({ ...prev, entryTime: mappedEntry }))
          }
        }

        // 8. 初始状态
        initialBaselineRef.current = deepClone(data.initial_state?.initialData || {})
        if (data.initial_state) {
          if (data.initial_state.initialData) setInitialData(data.initial_state.initialData);
          if (data.initial_state.initialGoals) setInitialGoals(data.initial_state.initialGoals);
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
  // 人物生命线：完整生命范围（life_span）与故事线组织信息（lifeline）。
  // lifeline 的节点承载全部生命经历；事件镜像（life_history.events）仅在保存时由节点派生，保持旧读取方兼容。
  const [lifeSpanData, setLifeSpanData] = useState<LifeSpan>(emptyLifeSpan)
  const [lifelineData, setLifelineData] = useState<LifelineData>(emptyLifeline)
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
  // 选中全局事件后，一键导入到生命线（作为故事节点）
  const handleImportGlobalEvent = (gEvent: any) => {
    alert("正在导入事件：" + gEvent.name);
    // 检查是否已经导入过（防止重复）
    const isExist = lifelineData.nodes.some(node => node.sourceEventId === gEvent.id);
    if (isExist) return alert("该事件已存在于人物生命线中");

    // 从全局事件创建一条生命线节点，基础信息来自世界事件库。
    const newNode = createNode({
      title: gEvent.name,
      eventTime: gEvent.story_time || '',
      eventDescription: gEvent.description || '',
      domain: Array.isArray(gEvent.domain) ? gEvent.domain : [],
      polarity: gEvent.polarity || '',
      intensity: gEvent.intensity || '',
      location: gEvent.location_id || '',
      sourceEventId: gEvent.id,
      source: 'import',
    });

    setLifelineData(prev => ({ ...prev, nodes: [...prev.nodes, newNode] }));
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

  // 05 日常行为模式中 A 区块的折叠状态
  const [openTimeSection, setOpenTimeSection] = useState(false)
  // 03 性格与内在需求 A / B / C / D 子模块折叠状态
  const [openOvtdeSection, setOpenOvtdeSection] = useState(false)
  const [openBigFiveSection, setOpenBigFiveSection] = useState(false)
  const [openCognitionSection, setOpenCognitionSection] = useState(false)
  // 03 时间条件卡片折叠状态
  const [openTimeConditionSection, setOpenTimeConditionSection] = useState(false)
  // 03 D 品格倾向与行为弱点卡片折叠状态
  const [openQualitiesSection, setOpenQualitiesSection] = useState(false)
  // 05/06/07 已合并为「人物故事线」，完整生命线折叠状态由 CharacterLifelineProfile 内部管理。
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

  // ================= 人物生命线节点 CRUD（新模型为唯一编辑源） =================

  /** 创建一条新的空节点；默认时间取当前指针位置。 */
  const createNode = (overrides: Record<string, any> = {}): TimelineNode => ({
    id: crypto.randomUUID(),
    title: '',
    eventTime: lifelineData.entryTime || defaultCursorTime(lifeSpanData, lifelineData.nodes),
    eventEndTime: '',
    timeUncertain: false,
    eventCategory: '',
    eventDescription: '',
    domain: [],
    polarity: '',
    intensity: '',
    location: '',
    age: '',
    lifeStage: '',
    relatedCharacters: '',
    knowledgeAtTheTime: '',
    subjectiveUnderstanding: '',
    subjectiveExperience: '',
    laterUnderstanding: '',
    cognitionCustom: '',
    directResult: '',
    lifeImpact: '',
    relationshipImpact: '',
    beliefImpact: '',
    longTermImpact: '',
    followUpEvents: '',
    resultCustom: '',
    stateChanges: [],
    source: 'manual',
    sourceEventId: '',
    relatedNodeIds: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  })

  const updateNodeField = (nodeId: string, field: string, value: any) => {
    setLifelineData(prev => ({
      ...prev,
      // 节点改动后清空已缓存快照：快照只是缓存，后续重新生成。
      snapshots: {},
      nodes: prev.nodes.map(node => node.id === nodeId ? { ...node, [field]: value, updatedAt: new Date().toISOString() } : node),
    }))
  }

  const addNode = () => {
    setLifelineData(prev => ({ ...prev, snapshots: {}, nodes: [...prev.nodes, createNode()] }))
  }

  const removeNode = (nodeId: string) => {
    setLifelineData(prev => ({ ...prev, snapshots: {}, nodes: prev.nodes.filter(node => node.id !== nodeId) }))
  }

  const copyNode = (nodeId: string) => {
    setLifelineData(prev => {
      const index = prev.nodes.findIndex(node => node.id === nodeId)
      if (index < 0) return prev
      const source = prev.nodes[index]
      const cloned = createNode({
        ...source,
        id: crypto.randomUUID(),
        title: `${source.title || '未命名事件'}（副本）`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      const next = [...prev.nodes]
      next.splice(index + 1, 0, cloned)
      return { ...prev, snapshots: {}, nodes: next }
    })
  }

  const moveNode = (nodeId: string, direction: -1 | 1) => {
    setLifelineData(prev => {
      const index = prev.nodes.findIndex(node => node.id === nodeId)
      const target = index + direction
      if (index < 0 || target < 0 || target >= prev.nodes.length) return prev
      const next = [...prev.nodes]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return { ...prev, snapshots: {}, nodes: next }
    })
  }

  const updateLifeSpan = (patch: Partial<LifeSpan>) => {
    setLifeSpanData(prev => ({ ...prev, ...patch }))
    // 出生 / 死亡时间与阶段范围变化会改变年龄与时间键，清空旧快照。
    setLifelineData(prev => (prev.snapshots && Object.keys(prev.snapshots).length > 0 ? { ...prev, snapshots: {} } : prev))
  }

  /** 新节点 → 旧事件镜像，供 biography / multipath 等旧读取方使用，保存时派生。 */
  const nodeToLegacyEvent = (node: TimelineNode) => ({
    id: node.id,
    name: node.title,
    startTime: node.eventTime,
    endTime: node.eventEndTime,
    age: node.age,
    lifeStage: node.lifeStage,
    location: node.location,
    relatedPeople: node.relatedCharacters,
    domain: node.domain,
    polarity: node.polarity,
    intensity: node.intensity,
    facts: node.eventDescription,
    cognition: node.subjectiveUnderstanding,
    cognitionCustom: node.cognitionCustom,
    attribution: [],
    emotions: [],
    directResult: node.directResult,
    lifeImpact: node.lifeImpact,
    relationshipImpact: node.relationshipImpact,
    beliefImpact: node.beliefImpact,
    longTermImpact: node.longTermImpact,
    followUpEvents: node.followUpEvents,
    resultCustom: node.resultCustom,
    source: node.source,
    source_event_id: node.sourceEventId,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  })

  /** 旧事件字段值 → 新生命线节点（AI 提取 / 导入时使用，保证新模型为唯一编辑源）。 */
  const legacyValuesToNode = (values: Record<string, any>, overrides: Record<string, any> = {}): TimelineNode => createNode({
    title: values.name || values.title || '',
    eventTime: values.startTime || values.eventTime || '',
    eventEndTime: values.endTime || '',
    timeUncertain: Boolean(values.timeUncertain),
    eventCategory: values.eventCategory || '',
    eventDescription: values.facts || values.eventDescription || '',
    domain: Array.isArray(values.domain) ? values.domain : [],
    polarity: values.polarity || '',
    intensity: values.intensity || '',
    location: values.location || '',
    age: values.age || '',
    lifeStage: values.lifeStage || '',
    relatedCharacters: values.relatedPeople || values.relatedCharacters || '',
    knowledgeAtTheTime: values.knowledgeAtTheTime || '',
    subjectiveUnderstanding: values.cognition || values.subjectiveUnderstanding || '',
    subjectiveExperience: values.subjectiveExperience || '',
    laterUnderstanding: values.laterUnderstanding || '',
    cognitionCustom: values.cognitionCustom || '',
    directResult: values.directResult || '',
    lifeImpact: values.lifeImpact || '',
    relationshipImpact: values.relationshipImpact || '',
    beliefImpact: values.beliefImpact || '',
    longTermImpact: values.longTermImpact || '',
    followUpEvents: values.followUpEvents || '',
    resultCustom: values.resultCustom || '',
    source: overrides.source || values.source || 'manual',
    sourceEventId: overrides.sourceEventId || values.sourceEventId || values.source_event_id || '',
    ...overrides,
  })

  // 种子基础底色：由稳定种子字段构造，作为任意时点状态还原的起点（未发生变化的字段从这里继承）。
  const seedBase = buildSeedBase(
    { ovtde: ovtdeData, dominance },
    mechanismData,
    sandboxData,
    individualData,
  )

  /** 从当前时间指针进入模拟：还原该时点状态并作为模拟起点快照缓存，再切换到运行态。 */
  const handleEnterSimulation = () => {
    const cursor = lifelineData.entryTime || defaultCursorTime(lifeSpanData, lifelineData.nodes)
    if (!cursor) {
      alert('请先在生命线上选择一个时点，再进入模拟。')
      return
    }
    const snapshot = buildSnapshot({
      lifeSpan: lifeSpanData,
      cursorTime: cursor,
      nodes: lifelineData.nodes,
      seed: seedBase,
    })
    setLifelineData((prev) => ({
      ...prev,
      entryTime: cursor,
      // 快照只是缓存，真实数据源始终是节点与种子；修改历史节点后重新生成。
      snapshots: { ...prev.snapshots, [String(snapshot.timeKey)]: snapshot },
    }))
    switchStateLayer('runtime')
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

  // 当前人物的多个目标
  const [initialGoals, setInitialGoals] = useState<
    { id: string; name: string; priority: string; reason: string; expectedResult: string; currentAction: string; obstacles: string; custom: string }[]
  >([])

  // 当前资源
  const [initialResources, setInitialResources] = useState<
    { id: string; name: string; owned: string; external: string; limitation: string; scarcity: string; stability: string; impact: string; custom: string }[]
  >([])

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
    if (layer === 'runtime') setActiveModule('storyline')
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
        life_history: {
          deposits: historyData.deposits,
          // 事件镜像由生命线节点派生，保证运行态保存后生命线与事件镜像一致。
          events: lifelineData.nodes.map((node) => nodeToLegacyEvent(node)),
          life_span: normalizeLifeSpan(lifeSpanData),
          lifeline: normalizeLifeline(lifelineData),
        },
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
      // ✅ 1. 从生命线节点派生事件镜像，再找出尚未同步到 05 世界事件库的本地节点。
      const mirroredEvents = lifelineData.nodes.map((node) => nodeToLegacyEvent(node));
      const localNodes = selectedWorldId ? lifelineData.nodes.filter((node) => !node.sourceEventId) : [];
      let updatedEvents = [...mirroredEvents];
      const sourceEventIdByNodeId: Record<string, string> = {};

      if (localNodes.length > 0) {
        console.log(`发现 ${localNodes.length} 个未同步的本地节点，准备同步到 05 仓库...`);
        
        for (const node of localNodes) {
          // 构造全局事件数据
          const newGlobalEvent = {
            world_id: selectedWorldId,
            name: node.title,
            description: node.eventDescription || '暂无描述',
            story_time: node.eventTime || '',
            domain: node.domain || [],
            polarity: node.polarity || '稳定',
            intensity: node.intensity || '中',
            location_id: node.location || '',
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
            // 把生成好的全局事件 ID 记下来，回填给该生命线节点
            sourceEventIdByNodeId[node.id] = createdEvent.id;
            updatedEvents = updatedEvents.map((e: any) =>
              e.id === node.id ? { ...e, source_event_id: createdEvent.id } : e
            );
          }
        }
      }

      // ✅ 2. 同步完毕后，把带上了 source_event_id 的最新履历保存进人物档案
      // 生命线节点是编辑的唯一真实源；事件镜像在保存时派生，保持旧读取方兼容。
      const syncedNodes = lifelineData.nodes.map((node) =>
        sourceEventIdByNodeId[node.id] ? { ...node, sourceEventId: sourceEventIdByNodeId[node.id] } : node
      )
      const characterData = {
        world_id: selectedWorldId, 
        name: charData.name,
        basic_profile: charData,
        engines: { ovtde: ovtdeData, dominance: dominance, big_five: bigFiveData, character_qualities: characterQualities },
        defense_mechanisms: normalizeMechanismData(mechanismData),
        reality_conditions: normalizeSandboxData(sandboxData),
        thought_imprints: individualData,
        // 生命线节点是编辑的唯一真实源；事件镜像在保存时派生，保持旧读取方兼容。
        life_history: {
          // 历史沉积字段保留，作为派生依据的原始记录。
          deposits: historyData.deposits,
          events: updatedEvents, // 使用同步后的镜像数据
          // 完整生命范围与生命线组织信息（节点 + 时间指针）随同一 JSON 列存储，不新增表字段。
          life_span: normalizeLifeSpan(lifeSpanData),
          lifeline: {
            ...normalizeLifeline(lifelineData),
            nodes: syncedNodes,
          },
        },
        initial_state: {
          initialData,
          initialGoals,
          // 初始关系状态直接引用统一人物关系数据源，不再单独维护一份。
          initialRelations: normalizeRelations(charData.relationships),
          initialResources,
        },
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
    (values) => legacyValuesToNode(values),
    (item) => {
      setLifelineData((prev) => {
        const sig = JSON.stringify(Object.entries(item).filter(([, v]) => !isEmptyValue(v)))
        const exists = prev.nodes.some((g: any) => JSON.stringify(Object.entries(g).filter(([, v]) => !isEmptyValue(v))) === sig)
        if (exists) return prev
        return { ...prev, nodes: [...prev.nodes, item as any] }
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

          {/* 模块 02：扩展档案 */}
          {currentModule.id === 'imprints' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <WorldExtractPanel
                title="扩展档案 · AI 提取"
                worldId={selectedWorldId}
                page="character-building"
                outcome={characterOutcome}
                onFill={setExtractResult}
                description={fillDescription}
                onDescriptionChange={setFillDescription}
              />
              <div className="glass-card" style={{ padding: '24px' }}>
                <h3 style={{ margin: '0 0 8px', fontSize: '16px', color: 'var(--primary-color)' }}>扩展档案</h3>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
                  记录人物形成的观念背景、文化影响与价值烙印。观念回答「人物认为是什么」，价值观回答「有多重要」（04 人生主题），
                  认知偏好回答「依据什么判断」（03 性格与内在需求），品格倾向回答「实际怎么做」（03 性格与内在需求），行为模式回答「通常怎样维护」——
                  本区只填写观念层面，不与后几层重复。
                </p>
              </div>
              <CharacterImprintsProfile
                data={individualData}
                onFieldChange={updateInd}
                onAddImprint={addImprint}
                onUpdateImprint={updateImprint}
                onRemoveImprint={removeImprint}
              />
            </div>
          )}

          {/* 模块 03 */}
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
              <CollapsibleSection
                title="C. 认知与判断偏好"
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
                title="D. 品格倾向与行为弱点"
                hint="品格倾向描述人物在实际欲望、选择与行为中通常表现出的倾向，与认知评价标准不同：后者判断一件事是否合理、正确或值得，本区记录人物实际呈现出的行为倾向。"
                open={openQualitiesSection}
                onToggle={() => setOpenQualitiesSection((v) => !v)}
              >
                <CharacterQualitiesProfile
                  data={characterQualities}
                  onChange={updateCharacterQualities}
                />
              </CollapsibleSection>
            </div>
          )}

          {/* 模块 04 */}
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
                relations={normalizeRelations(charData.relationships)}
                onFieldChange={updateSandboxField}
                onStatusChange={(boxId, status) => updateSandboxField(boxId, 'status', status, 'box')}
                onRecordsChange={updateSandboxRecords}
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

          {/* 模块 05 */}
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
                title="A. 时间分配与生活节奏"
                hint="本区只记录时间分配与使用习惯。睡眠、饮食、作息等长期生存条件见 03 PN 物理底盘；时间管理方式见 03 FN 系统运转，避免重复填写。"
                open={openTimeSection}
                onToggle={() => setOpenTimeSection((v) => !v)}
              >
                <TagGroup label="时间分配类型（多选）" options={TIME_PRESETS} selected={individualData.timePresets} onChange={v => updateInd('timePresets', v)} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginTop: '20px' }}>
                  <TextField label="工作时间" value={individualData.workTime} onChange={v => updateInd('workTime', v)} placeholder="如：晨起至午；工作的组织方式见 03 FN" />
                  <TextField label="休息方式" value={individualData.restStyle} onChange={v => updateInd('restStyle', v)} placeholder="如：午睡、散步；生理恢复条件见 04 L2" />
                  <div style={{ gridColumn: '1 / -1' }}><TextArea label="时间使用习惯与补充说明" value={individualData.timeCustom} onChange={v => updateInd('timeCustom', v)} rows={2} placeholder="补充时间分配细节，不与 03 PN 的作息条件重复。" /></div>
                </div>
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

                  {/* ================= 模块 06：人物故事线（合并生命经历、初始状态与运行态成长） ================= */}
                  {currentModule.id === 'storyline' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                      <WorldExtractPanel
                        title="人物故事线 · AI 提取"
                        worldId={selectedWorldId}
                        page="character-building"
                        outcome={characterOutcome}
                        onFill={setExtractResult}
                        description={fillDescription}
                        onDescriptionChange={setFillDescription}
                      />
                      <CharacterLifelineProfile
                        lifeSpan={lifeSpanData}
                        onLifeSpanChange={updateLifeSpan}
                        lifeline={lifelineData}
                        onEntryTimeChange={(entryTime) => setLifelineData((prev) => ({ ...prev, entryTime }))}
                        onNodeFieldChange={updateNodeField}
                        onAddNode={addNode}
                        onRemoveNode={removeNode}
                        onCopyNode={copyNode}
                        onMoveNode={moveNode}
                        onImportGlobalEvents={() => void loadGlobalEvents()}
                        relations={normalizeRelations(charData.relationships)}
                        seedPersonality={seedBase.personality}
                        seedMotivation={seedBase.motivation}
                        seedAbilities={seedBase.abilities}
                        seedCognition={seedBase.cognition}
                        seedGoals={seedBase.goals}
                        seedSocialIdentity={seedBase.socialIdentity}
                        seedResources={seedBase.resources}
                        seedOther={seedBase.other}
                        onEnterSimulation={handleEnterSimulation}
                        onNavigate={onNavigate}
                      />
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