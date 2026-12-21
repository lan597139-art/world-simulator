/**
 * 人物种子编辑器 · 人物故事线（合并 05 生命经历 / 06 人物初始状态 / 07 运行态与成长）。
 *
 * 设计原则：
 * - **前端填写尽量简单**：创作者只面对一条时间线。每个节点只展示三件事——
 *   发生了什么 / 人物如何理解 / 什么发生了变化（没有变化就留空）。
 * - **底层模型保持完整**：节点内容仍写入原有的 `life_history.events`（完整事件字段）、
 *   `initial_state`（初始状态）与 `runtime_state`（运行记录），只是不再拆成三张独立表格。
 * - **时态判断不取消**：故事线只做入口，不取消「这件事发生在何时、人物当时知道什么」的判断。
 *   节点按时间排序，创作者选择「进入模拟的位置」，初始状态由种子与截至该位置的已确认变化生成，
 *   需要时再手动调整；运行中的新变化记在对应故事线上，不覆盖种子。
 * - **种子、节点状态、运行记录分开存储**：本组件只负责呈现与编辑，不做数据合并。
 */
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import {
  MultiPicker,
  TextArea,
  TextField,
} from './CharacterInputs'
import {
  ENTRY_AFTER_LAST,
  ENTRY_BEFORE_FIRST,
  buildStorylineNodes,
  entryPointLabel,
  type StorylineData,
} from '../../character/storylineProfile'
import type { RelationRecord } from '../../character/relationships'
import type { GrowthEntry } from '../../api/characterRuntime'

interface RuntimeInfo {
  main_color: string
  version: number
  updated_at: string | null
  growth_log: GrowthEntry[]
}

export interface CharacterStorylineProfileProps {
  /** 生命事件（05 底层数据，完整模型）。 */
  events: Record<string, any>[]
  /** 历史沉积（05 底层数据）。 */
  deposits: Record<string, any>
  /** 故事线组织信息（节点引用 + 进入位置）。 */
  storyline: StorylineData
  onEntryPointChange: (entryPoint: string) => void

  // —— 事件编辑 ——
  onEventFieldChange: (eventId: string, field: string, value: any) => void
  onAddEvent: () => void
  onRemoveEvent: (eventId: string) => void
  onOpenGlobalEvents: () => void

  // —— 历史沉积编辑 ——
  onDepositFieldChange: (field: string, value: any) => void
  onAddTrajectory: () => void
  onUpdateTrajectory: (id: string, field: string, value: string) => void
  onRemoveTrajectory: (id: string) => void
  onAddCurrentInfluence: () => void
  onUpdateCurrentInfluence: (id: string, field: string, value: string) => void
  onRemoveCurrentInfluence: (id: string) => void

  // —— 初始状态编辑（06 底层数据） ——
  initialData: Record<string, any>
  initialGoals: Record<string, any>[]
  initialResources: Record<string, any>[]
  relations: RelationRecord[]
  onInitialFieldChange: (field: string, value: any) => void
  onAddInitialGoal: () => void
  onUpdateInitialGoal: (id: string, field: string, value: string) => void
  onRemoveInitialGoal: (id: string) => void
  onAddInitialResource: () => void
  onUpdateInitialResource: (id: string, field: string, value: string) => void
  onRemoveInitialResource: (id: string) => void

  // —— 运行态与成长（07 底层数据） ——
  runtimeInfo: RuntimeInfo
  growthReason: string
  growthEvents: string[]
  ovtdeData: Record<string, any>
  baselineEngines: Record<string, any>
  engineLabels: Record<string, string>
  stateLayer: 'seed' | 'runtime'
  onRuntimeFieldChange: (patch: Partial<RuntimeInfo>) => void
  onGrowthReasonChange: (value: string) => void
  onGrowthEventsChange: (ids: string[]) => void
  onRuntimeSave: () => void | Promise<void>
  onEnterRuntime: (moduleId: string) => void
  onNavigate?: (page: string) => void
}

/** 多选标签选择器（与页面内联实现保持一致的交互）。 */
function TagGroup({
  label, options, selected, onChange,
}: { label: string; options: string[]; selected?: string[]; onChange: (v: string[]) => void }) {
  const safeSelected = Array.isArray(selected) ? selected : []
  const toggle = (value: string) => {
    onChange(safeSelected.includes(value) ? safeSelected.filter((i) => i !== value) : [...safeSelected, value])
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {options.map((option) => {
          const active = safeSelected.includes(option)
          return (
            <button
              key={option}
              type="button"
              onClick={() => toggle(option)}
              style={{
                padding: '6px 14px', borderRadius: '20px',
                border: `1px solid ${active ? 'var(--primary-color)' : 'var(--card-border)'}`,
                fontSize: '12px', cursor: 'pointer', transition: 'all 0.2s',
                background: active ? 'rgba(128, 128, 128, 0.16)' : 'transparent',
                color: active ? 'var(--primary-color)' : 'var(--text-muted)',
              }}
            >
              {option}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** 单选选择器（与页面内联实现保持一致的交互）。 */
function RadioGroup({
  label, options, value, onChange,
}: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
        {options.map((option) => (
          <label key={option} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', color: 'var(--text-main)' }}>
            <input type="radio" checked={(value || '') === option} onChange={() => onChange(option)} style={{ accentColor: 'var(--primary-color)' }} />
            {option}
          </label>
        ))}
      </div>
    </div>
  )
}

/** 可折叠区块（与页面内联实现保持一致的交互）。 */
function Section({
  title, hint, extra, open, onToggle, children,
}: { title: string; hint?: string; extra?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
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
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }}>▼</span>
        </span>
      </button>
      {open && <div style={{ marginTop: '16px' }}>{children}</div>}
    </div>
  )
}

const EVENT_DOMAINS = ['资源冲击', '关系扰动', '地位评价', '意义扰动', '控制失效', '机会变化', '慢性压力', '存在转变']
const EVENT_ATTRIBUTIONS = ['自身', '他人', '家庭', '组织或制度', '社会环境', '外部偶然因素', '无法确定']
const EVENT_EMOTIONS = ['恐惧', '愤怒', '悲伤', '羞耻', '内疚', '焦虑', '喜悦', '兴奋', '释然', '麻木', '厌恶', '困惑']

/** 单个故事线节点：默认只展示三段，展开后显示完整事件记录。 */
function StorylineNodeCard({
  index, event, expanded, onToggle,
  onFieldChange, onRemove,
}: {
  index: number
  event: Record<string, any>
  expanded: boolean
  onToggle: () => void
  onFieldChange: (field: string, value: any) => void
  onRemove: () => void
}) {
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', left: '-29px', top: '20px', width: '14px', height: '14px', borderRadius: '50%', background: 'var(--primary-color)', border: '3px solid var(--bg-color)', zIndex: 1 }} />
      <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', overflow: 'hidden', background: 'rgba(128,128,128,0.06)' }}>
        <div
          onClick={onToggle}
          style={{ padding: '16px 20px', background: expanded ? 'rgba(128, 128, 128, 0.1)' : 'transparent', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.2s' }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
            <strong style={{ color: 'var(--primary-color)', fontSize: '15px' }}>{event.name || `事件 ${index + 1}`}</strong>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              ⏳ {event.startTime || '未记录时间'} {event.lifeStage && `· ${event.lifeStage}`}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
            <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(); }}
              style={{ border: 'none', background: 'transparent', color: 'var(--danger-color)', cursor: 'pointer', fontSize: '12px' }}>
              删除
            </button>
            <span style={{ color: 'var(--primary-color)', fontSize: '13px', fontWeight: 600 }}>{expanded ? '收起 ▲' : '展开 ▼'}</span>
          </div>
        </div>

        {expanded && (
          <div style={{ padding: '20px', borderTop: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* ① 发生了什么 */}
            <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.04)' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--primary-color)' }}>① 发生了什么</h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <TextField label="事件名称" value={event.name || ''} onChange={(v) => onFieldChange('name', v)} />
                <TextField label="发生时间" value={event.startTime || ''} onChange={(v) => onFieldChange('startTime', v)} placeholder="例如：公元 2020 年 / 某年秋季" />
                <TextField label="结束时间" value={event.endTime || ''} onChange={(v) => onFieldChange('endTime', v)} />
                <TextField label="人物当时年龄" value={event.age || ''} onChange={(v) => onFieldChange('age', v)} />
                <TextField label="人生阶段" value={event.lifeStage || ''} onChange={(v) => onFieldChange('lifeStage', v)} placeholder="童年、青春期、成年早期..." />
                <TextField label="发生地点" value={event.location || ''} onChange={(v) => onFieldChange('location', v)} />
                <div style={{ gridColumn: '1 / -1' }}>
                  <TextField label="相关人物" value={event.relatedPeople || ''} onChange={(v) => onFieldChange('relatedPeople', v)} />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
                <MultiPicker label="事件领域（可多选）" options={EVENT_DOMAINS} selected={Array.isArray(event.domain) ? event.domain : []} onChange={(v) => onFieldChange('domain', v)} hint="事件扰动发生在哪个领域。" />
                <RadioGroup label="事件极性" options={['威胁', '奖赏', '扩张', '稳定', '腐化']} value={event.polarity || ''} onChange={(v) => onFieldChange('polarity', v)} />
                <RadioGroup label="事件强度" options={['低', '中', '高']} value={event.intensity || ''} onChange={(v) => onFieldChange('intensity', v)} />
                <TextArea label="事件经过与客观事实描述" value={event.facts || ''} onChange={(v) => onFieldChange('facts', v)} rows={4} placeholder="只记录事件发生了什么，不写人物的主观解读。" />
                <TextArea label="事件自定义补充" value={event.custom || ''} onChange={(v) => onFieldChange('custom', v)} rows={2} />
              </div>
            </div>

            {/* ② 人物如何理解 */}
            <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.04)' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--primary-color)' }}>② 人物如何理解</h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <TextArea label="人物如何理解这件事" value={event.cognition || ''} onChange={(v) => onFieldChange('cognition', v)} />
                <TextArea label="人物赋予事件的意义" value={event.meaning || ''} onChange={(v) => onFieldChange('meaning', v)} />
                <TextField label="意义性质" value={event.meaningType || ''} onChange={(v) => onFieldChange('meaningType', v)} placeholder="例如：损失、背叛、机会、转折..." />
                <TextField label="判断确定程度" value={event.certainty || ''} onChange={(v) => onFieldChange('certainty', v)} placeholder="确信、怀疑、矛盾、无法判断..." />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
                <TextArea label="认知补充" value={event.cognitionCustom || ''} onChange={(v) => onFieldChange('cognitionCustom', v)} />
                <MultiPicker label="归因对象（可多选）" options={EVENT_ATTRIBUTIONS} selected={Array.isArray(event.attribution) ? event.attribution : []} onChange={(v) => onFieldChange('attribution', v)} hint="人物认为事件主要由什么造成。" />
                <TextField label="自定义归因" value={event.attributionCustom || ''} onChange={(v) => onFieldChange('attributionCustom', v)} />
                <MultiPicker label="主要情绪（可多选）" options={EVENT_EMOTIONS} selected={Array.isArray(event.emotions) ? event.emotions : []} onChange={(v) => onFieldChange('emotions', v)} hint="事件当时引发的情绪。" />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <TextField label="情绪持续时间" value={event.emotionDuration || ''} onChange={(v) => onFieldChange('emotionDuration', v)} />
                  <TextField label="心理冲击程度" value={event.psychologicalImpact || ''} onChange={(v) => onFieldChange('psychologicalImpact', v)} />
                </div>
                <TextArea label="长期反复出现的情绪反应" value={event.recurringEmotion || ''} onChange={(v) => onFieldChange('recurringEmotion', v)} />
                <TextArea label="情绪反应补充" value={event.emotionCustom || ''} onChange={(v) => onFieldChange('emotionCustom', v)} />
              </div>
            </div>

            {/* ③ 什么发生了变化 */}
            <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.04)' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--primary-color)' }}>③ 什么发生了变化（没有变化就留空）</h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <TextArea label="直接结果" value={event.directResult || ''} onChange={(v) => onFieldChange('directResult', v)} />
                <TextArea label="对现实生活的影响" value={event.lifeImpact || ''} onChange={(v) => onFieldChange('lifeImpact', v)} />
                <TextArea label="对关系的影响" value={event.relationshipImpact || ''} onChange={(v) => onFieldChange('relationshipImpact', v)} />
                <TextArea label="对价值观与信念的影响" value={event.beliefImpact || ''} onChange={(v) => onFieldChange('beliefImpact', v)} />
                <TextField label="是否形成长期影响" value={event.longTermImpact || ''} onChange={(v) => onFieldChange('longTermImpact', v)} />
                <TextArea label="相关后续事件" value={event.followUpEvents || ''} onChange={(v) => onFieldChange('followUpEvents', v)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
                <TextArea label="第一反应" value={event.firstReaction || ''} onChange={(v) => onFieldChange('firstReaction', v)} />
                <TextArea label="实际采取的行动" value={event.actualAction || ''} onChange={(v) => onFieldChange('actualAction', v)} />
                <TextArea label="防御或回避方式" value={event.defenseAvoidance || ''} onChange={(v) => onFieldChange('defenseAvoidance', v)} />
                <TextArea label="主动对抗方式" value={event.confrontation || ''} onChange={(v) => onFieldChange('confrontation', v)} />
                <TextArea label="是否寻求帮助及其方式" value={event.helpSeeking || ''} onChange={(v) => onFieldChange('helpSeeking', v)} />
                <TextArea label="最终应对方式" value={event.finalResponse || ''} onChange={(v) => onFieldChange('finalResponse', v)} />
                <TextArea label="行为补充" value={event.behaviorCustom || ''} onChange={(v) => onFieldChange('behaviorCustom', v)} />
                <TextArea label="结果补充" value={event.resultCustom || ''} onChange={(v) => onFieldChange('resultCustom', v)} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function CharacterStorylineProfile({
  events, deposits, storyline, onEntryPointChange,
  onEventFieldChange, onAddEvent, onRemoveEvent, onOpenGlobalEvents,
  onDepositFieldChange, onAddTrajectory, onUpdateTrajectory, onRemoveTrajectory,
  onAddCurrentInfluence, onUpdateCurrentInfluence, onRemoveCurrentInfluence,
  initialData, initialGoals, initialResources, relations,
  onInitialFieldChange, onAddInitialGoal, onUpdateInitialGoal, onRemoveInitialGoal,
  onAddInitialResource, onUpdateInitialResource, onRemoveInitialResource,
  runtimeInfo, growthReason, growthEvents, ovtdeData, baselineEngines, engineLabels, stateLayer,
  onRuntimeFieldChange, onGrowthReasonChange, onGrowthEventsChange, onRuntimeSave, onEnterRuntime, onNavigate,
}: CharacterStorylineProfileProps) {
  const [openNodes, setOpenNodes] = useState(false)
  const [openEntry, setOpenEntry] = useState(false)
  const [openInitial, setOpenInitial] = useState(false)
  const [openRuntime, setOpenRuntime] = useState(false)
  const [openDeposits, setOpenDeposits] = useState(false)
  const [expandedEvents, setExpandedEvents] = useState<string[]>([])

  const nodes = useMemo(() => buildStorylineNodes(events), [events])
  const entryPoint = storyline.entryPoint

  /** 截至「进入模拟的位置」已经发生、且已被创作者确认的事件。 */
  const experiencedEvents = useMemo(() => {
    if (entryPoint === ENTRY_AFTER_LAST) return events
    if (entryPoint === ENTRY_BEFORE_FIRST) return []
    const index = nodes.findIndex((node) => node.id === entryPoint || node.eventId === entryPoint)
    if (index < 0) return events
    return events.slice(0, index + 1)
  }, [events, nodes, entryPoint])

  const toggleEvent = (id: string) => {
    setExpandedEvents((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]))
  }

  const entryButtons: { key: string; label: string }[] = [
    { key: ENTRY_BEFORE_FIRST, label: '首个节点之前' },
    ...nodes.map((node) => ({ key: node.id, label: `${node.label} 之后` })),
    { key: ENTRY_AFTER_LAST, label: '末个节点之后' },
  ]

  const baselineValue = (key: string) => Number(baselineEngines?.[key]?.val ?? 0)
  const currentValue = (key: string) => Number(ovtdeData?.[key]?.val ?? 0)

  const entryStyle: CSSProperties = {
    padding: '6px 12px', borderRadius: '16px', border: '1px solid var(--card-border)',
    background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '12px',
  }
  const entryActiveStyle: CSSProperties = {
    ...entryStyle,
    border: '1px solid var(--primary-color)',
    background: 'rgba(128, 128, 128, 0.16)',
    color: 'var(--primary-color)',
    fontWeight: 600,
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* 顶部说明 */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ margin: '0 0 8px', fontSize: '16px', color: 'var(--primary-color)' }}>人物故事线</h3>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
          人物种子编辑器只负责<strong>常态底色</strong>：人物通常怎么想、怎么行动、有哪些稳定倾向。
          故事线负责记录<strong>经历与变化</strong>，每个节点只记录三件事：发生了什么、人物如何理解、什么发生了变化。
          创作者选定「进入模拟的位置」后，初始状态由种子与截至该位置已确认的变化生成，需要时再手动调整；
          运行中的新变化记在对应故事线上，不覆盖种子。底层仍分开保存种子、节点状态与运行记录，
          「这件事发生在何时、人物当时知道什么」的判断不会取消。
        </p>
      </div>

      {/* A. 故事线节点 */}
      <Section
        title="A. 故事线节点"
        hint="按时间轴记录经历。每个节点默认只展示三件事；展开可查看并编辑完整事件记录。"
        extra={
          <div style={{ display: 'flex', gap: '12px' }}>
            <button type="button" onClick={onOpenGlobalEvents}
              style={{ padding: '8px 14px', background: 'transparent', border: '1px solid var(--primary-color)', color: 'var(--primary-color)', borderRadius: '5px', cursor: 'pointer', fontWeight: 600 }}>
              📥 从世界事件库导入
            </button>
            <button type="button" onClick={onAddEvent}
              style={{ padding: '8px 14px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 600 }}>
              + 添加节点
            </button>
          </div>
        }
        open={openNodes}
        onToggle={() => setOpenNodes((v) => !v)}
      >
        <div style={{ position: 'relative', paddingLeft: '30px' }}>
          <div style={{ position: 'absolute', left: '8px', top: '10px', bottom: '0', width: '2px', background: 'var(--card-border)', borderRadius: '2px' }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {events.map((event, index) => (
              <StorylineNodeCard
                key={event.id}
                index={index}
                event={event}
                expanded={expandedEvents.includes(event.id)}
                onToggle={() => toggleEvent(event.id)}
                onFieldChange={(field, value) => onEventFieldChange(event.id, field, value)}
                onRemove={() => onRemoveEvent(event.id)}
              />
            ))}
            {events.length === 0 && (
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
                暂无故事线节点，点击「添加节点」开始建立人物时间线。
              </p>
            )}
          </div>
        </div>
      </Section>

      {/* B. 进入模拟的位置 */}
      <Section
        title="B. 进入模拟的位置"
        hint="选择故事从哪里开始。初始状态由种子底色与截至该位置已确认的变化生成，不必另填一遍；需要时可在 C 区手动调整。"
        open={openEntry}
        onToggle={() => setOpenEntry((v) => !v)}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {entryButtons.map((button) => (
            <button
              key={button.key}
              type="button"
              onClick={() => onEntryPointChange(button.key)}
              style={entryPoint === button.key ? entryActiveStyle : entryStyle}
            >
              {button.label}
            </button>
          ))}
        </div>
        <p style={{ margin: '0 0 12px', fontSize: '12px', color: 'var(--text-muted)' }}>
          当前位置：<strong style={{ color: 'var(--text-main)' }}>{entryPointLabel(entryPoint, nodes)}</strong>
        </p>

        <div style={{ border: '1px dashed var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.04)' }}>
          <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--primary-color)' }}>截至该位置的状态（自动汇总）</h4>
          <p style={{ margin: '0 0 8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            种子底色：主色调 {runtimeInfo.main_color}；{Object.entries(engineLabels)
              .map(([key, label]) => `${key}·${label} ${baselineValue(key)}`)
              .join('，')}。
          </p>
          {experiencedEvents.length === 0 ? (
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>该位置之前还没有已确认的经历，初始状态完全来自种子底色。</p>
          ) : (
            <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '12px', color: 'var(--text-main)', lineHeight: 1.8 }}>
              {experiencedEvents.map((event) => (
                <li key={event.id}>
                  <strong>{event.name || '未命名事件'}</strong>
                  {event.longTermImpact ? `：${event.longTermImpact}` : ''}
                </li>
              ))}
            </ol>
          )}
          <p style={{ margin: '10px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
            以上为自动汇总，用于说明初始状态的来源；具体初始值在 C 区填写，不在此重复录入。
          </p>
        </div>
      </Section>

      {/* C. 初始状态（进入模拟时点） */}
      <Section
        title="C. 初始状态（进入模拟时点）"
        hint="这是人物进入模拟时的状态快照，不是永久人格定义。关系状态引用「人物关系」统一数据源，不重复填写。"
        open={openInitial}
        onToggle={() => setOpenInitial((v) => !v)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>1. 当前能量</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextField label="当前能量状态" value={initialData.energyState || ''} onChange={(v) => onInitialFieldChange('energyState', v)} placeholder="例如：充足、一般、偏低、枯竭..." />
              <TextField label="状态表现描述" value={initialData.energyDescription || ''} onChange={(v) => onInitialFieldChange('energyDescription', v)} />
              <TextArea label="主要能量消耗来源" value={initialData.energyConsumption || ''} onChange={(v) => onInitialFieldChange('energyConsumption', v)} />
              <TextArea label="能量补充来源" value={initialData.energyRecovery || ''} onChange={(v) => onInitialFieldChange('energyRecovery', v)} />
            </div>
          </div>

          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>2. 当前压力</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextField label="当前压力状态" value={initialData.pressureState || ''} onChange={(v) => onInitialFieldChange('pressureState', v)} />
              <TextField label="压力持续时间" value={initialData.pressureDuration || ''} onChange={(v) => onInitialFieldChange('pressureDuration', v)} />
              <TextArea label="主要压力来源" value={initialData.pressureSource || ''} onChange={(v) => onInitialFieldChange('pressureSource', v)} />
              <TextArea label="压力对行为的影响" value={initialData.pressureImpact || ''} onChange={(v) => onInitialFieldChange('pressureImpact', v)} />
            </div>
          </div>

          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>3. 当前负荷</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextField label="当前负荷状态" value={initialData.loadState || ''} onChange={(v) => onInitialFieldChange('loadState', v)} />
              <TextField label="是否超负荷" value={initialData.isOverloaded || ''} onChange={(v) => onInitialFieldChange('isOverloaded', v)} placeholder="未超负荷 / 接近上限 / 已超负荷" />
              <TextArea label="当前承担的责任" value={initialData.responsibilities || ''} onChange={(v) => onInitialFieldChange('responsibilities', v)} />
              <TextArea label="任务数量或复杂程度" value={initialData.taskComplexity || ''} onChange={(v) => onInitialFieldChange('taskComplexity', v)} />
              <div style={{ gridColumn: '1 / -1' }}>
                <TextArea label="负荷来源" value={initialData.loadSource || ''} onChange={(v) => onInitialFieldChange('loadSource', v)} />
              </div>
            </div>
          </div>

          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>4. 当前情绪</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <TagGroup
                label="主要情绪（可多选）"
                options={['平静', '愉悦', '兴奋', '期待', '焦虑', '恐惧', '愤怒', '悲伤', '失望', '羞耻', '内疚', '厌倦', '麻木', '困惑']}
                selected={initialData.primaryEmotion}
                onChange={(v) => onInitialFieldChange('primaryEmotion', v)}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <TextField label="次要情绪" value={initialData.secondaryEmotion || ''} onChange={(v) => onInitialFieldChange('secondaryEmotion', v)} />
                <TextField label="情绪持续时间" value={initialData.emotionDuration || ''} onChange={(v) => onInitialFieldChange('emotionDuration', v)} />
                <TextArea label="情绪触发来源" value={initialData.emotionTrigger || ''} onChange={(v) => onInitialFieldChange('emotionTrigger', v)} />
                <TextArea label="情绪表现方式" value={initialData.emotionManifestation || ''} onChange={(v) => onInitialFieldChange('emotionManifestation', v)} />
              </div>
            </div>
          </div>

          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>5. 当前主要困境</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextArea label="当前主要困境" value={initialData.mainDilemma || ''} onChange={(v) => onInitialFieldChange('mainDilemma', v)} />
              <TextField label="困境所属领域" value={initialData.dilemmaDomain || ''} onChange={(v) => onInitialFieldChange('dilemmaDomain', v)} />
              <TextArea label="困境形成原因" value={initialData.dilemmaCause || ''} onChange={(v) => onInitialFieldChange('dilemmaCause', v)} />
              <TextField label="困境发展程度" value={initialData.dilemmaProgress || ''} onChange={(v) => onInitialFieldChange('dilemmaProgress', v)} />
              <TextField label="人物是否意识到困境" value={initialData.dilemmaAwareness || ''} onChange={(v) => onInitialFieldChange('dilemmaAwareness', v)} />
              <TextArea label="人物当前应对方式" value={initialData.dilemmaResponse || ''} onChange={(v) => onInitialFieldChange('dilemmaResponse', v)} />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>6. 当前主要目标</h4>
              <button type="button" onClick={onAddInitialGoal}
                style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                + 添加目标
              </button>
            </div>
            {initialGoals.map((goal, index) => (
              <div key={goal.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <strong style={{ fontSize: '13px', color: 'var(--primary-color)' }}>目标 {index + 1}</strong>
                  <button type="button" onClick={() => onRemoveInitialGoal(goal.id)}
                    style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <TextField label="目标内容" value={goal.name || ''} onChange={(v) => onUpdateInitialGoal(goal.id, 'name', v)} />
                  <TextField label="优先级" value={goal.priority || ''} onChange={(v) => onUpdateInitialGoal(goal.id, 'priority', v)} placeholder="主要目标 / 次要目标 / 暂缓目标" />
                  <TextArea label="目标形成原因" value={goal.reason || ''} onChange={(v) => onUpdateInitialGoal(goal.id, 'reason', v)} />
                  <TextArea label="希望实现的结果" value={goal.expectedResult || ''} onChange={(v) => onUpdateInitialGoal(goal.id, 'expectedResult', v)} />
                  <TextArea label="当前采取的行动" value={goal.currentAction || ''} onChange={(v) => onUpdateInitialGoal(goal.id, 'currentAction', v)} />
                  <TextArea label="当前阻碍" value={goal.obstacles || ''} onChange={(v) => onUpdateInitialGoal(goal.id, 'obstacles', v)} />
                  <div style={{ gridColumn: '1 / -1' }}>
                    <TextArea label="自定义补充" value={goal.custom || ''} onChange={(v) => onUpdateInitialGoal(goal.id, 'custom', v)} />
                  </div>
                </div>
              </div>
            ))}
            {initialGoals.length === 0 && <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无目标记录，点击上方添加。</p>}
          </div>

          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>7. 当前主导引擎</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <RadioGroup label="当前主导引擎" options={['O', 'V', 'T', 'D', 'E']} value={initialData.primaryEngine || ''} onChange={(v) => onInitialFieldChange('primaryEngine', v)} />
              <RadioGroup label="次要引擎" options={['无明确次要引擎', 'O', 'V', 'T', 'D', 'E']} value={initialData.secondaryEngine || ''} onChange={(v) => onInitialFieldChange('secondaryEngine', v)} />
              <RadioGroup label="引擎运行关系" options={['单引擎主导', '双引擎交替主导（振荡）', '多引擎平衡', '其他/自定义']} value={initialData.engineRelation || ''} onChange={(v) => onInitialFieldChange('engineRelation', v)} />
              <TextArea label="当前引擎运行表现" value={initialData.engineManifestation || ''} onChange={(v) => onInitialFieldChange('engineManifestation', v)} />
              <TextArea label="当前引擎的触发因素" value={initialData.engineTrigger || ''} onChange={(v) => onInitialFieldChange('engineTrigger', v)} />
              <TextArea label="引擎运行自定义补充" value={initialData.engineCustom || ''} onChange={(v) => onInitialFieldChange('engineCustom', v)} />
            </div>
          </div>

          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>8. 进入时点的关系状态（引用「人物关系」）</h4>
            <p style={{ margin: '0 0 10px', fontSize: '12px', color: 'var(--text-muted)' }}>关系状态在「人物关系」中统一记录，此处引用人物进入模拟时的关系状态，不重复填写。</p>
            {relations.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无关系记录，请在 01「人物关系」中添加。</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {relations.map((rel) => (
                  <div key={rel.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '12px 16px', background: 'rgba(128,128,128,0.04)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '13px' }}>
                      <strong style={{ color: 'var(--text-main)' }}>{rel.name || '未命名'}</strong>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {rel.relationType || '未选择类型'} · 状态：{rel.relationStatus || '未定'}{rel.isCore ? ' · 核心' : ''}
                      </span>
                    </div>
                    {rel.note && <p style={{ margin: '6px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>{rel.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4 style={{ fontSize: '14px', color: 'var(--primary-color)' }}>9. 当前资源状态</h4>
              <button type="button" onClick={onAddInitialResource}
                style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                + 添加资源
              </button>
            </div>
            {initialResources.map((resource, index) => (
              <div key={resource.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <strong style={{ fontSize: '13px', color: 'var(--primary-color)' }}>资源 {index + 1}</strong>
                  <button type="button" onClick={() => onRemoveInitialResource(resource.id)}
                    style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <TextField label="资源名称" value={resource.name || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'name', v)} />
                  <TextArea label="当前拥有的资源" value={resource.owned || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'owned', v)} />
                  <TextArea label="可调用的外部资源" value={resource.external || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'external', v)} />
                  <TextArea label="资源限制" value={resource.limitation || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'limitation', v)} />
                  <TextField label="当前最紧缺的资源" value={resource.scarcity || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'scarcity', v)} />
                  <TextField label="资源稳定性" value={resource.stability || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'stability', v)} />
                  <div style={{ gridColumn: '1 / -1' }}>
                    <TextArea label="资源对当前行动的影响" value={resource.impact || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'impact', v)} />
                    <div style={{ marginTop: '12px' }}>
                      <TextArea label="自定义补充" value={resource.custom || ''} onChange={(v) => onUpdateInitialResource(resource.id, 'custom', v)} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {initialResources.length === 0 && <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无资源记录。</p>}
          </div>

          <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '18px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextField label="状态记录名称" value={initialData.snapshotName || ''} onChange={(v) => onInitialFieldChange('snapshotName', v)} placeholder="例如：故事开始时 / 第一章初始状态" />
              <TextField label="状态记录时间" value={initialData.snapshotTime || ''} onChange={(v) => onInitialFieldChange('snapshotTime', v)} placeholder="填写故事内时间或现实记录时间" />
              <TextField label="人物所处人生阶段" value={initialData.lifeStage || ''} onChange={(v) => onInitialFieldChange('lifeStage', v)} />
              <div style={{ gridColumn: '1 / -1' }}>
                <TextArea label="当前状态总体描述" value={initialData.overallDescription || ''} onChange={(v) => onInitialFieldChange('overallDescription', v)} rows={3} />
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="自定义备注" value={initialData.snapshotNotes || ''} onChange={(v) => onInitialFieldChange('snapshotNotes', v)} rows={2} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* D. 运行态与成长 */}
      <Section
        title="D. 运行态与成长"
        hint="种子保持底色，运行态记录经历中形成的当前版本。新变化记在对应故事线上，不覆盖种子；只有发生变化时才新增成长日志。"
        extra={
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            当前层：{stateLayer === 'seed' ? '种子设定' : `运行态 v${runtimeInfo.version}`}
          </span>
        }
        open={openRuntime}
        onToggle={() => setOpenRuntime((v) => !v)}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
          <button type="button" onClick={() => onEnterRuntime('engines')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整五引擎当前值</button>
          <button type="button" onClick={() => onEnterRuntime('mechanism')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整防御机制</button>
          <button type="button" onClick={() => onEnterRuntime('sandbox')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整现实条件</button>
          <button type="button" onClick={() => onEnterRuntime('basic')} style={{ padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>调整观念印记</button>
        </div>

        <div style={{ marginBottom: '18px' }}>
          <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--primary-color)' }}>主色调</h4>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {Object.keys(engineLabels).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onRuntimeFieldChange({ main_color: key })}
                style={{
                  padding: '10px 14px', borderRadius: '8px', cursor: 'pointer',
                  border: runtimeInfo.main_color === key ? '1px solid var(--text-main)' : '1px solid var(--card-border)',
                  background: runtimeInfo.main_color === key ? 'rgba(128, 128, 128, 0.18)' : 'transparent',
                  color: 'var(--text-main)', textAlign: 'left',
                }}
              >
                <strong style={{ display: 'block', fontSize: '13px' }}>{key} · {engineLabels[key]}</strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>种子 {baselineValue(key)} → 当前 {currentValue(key)}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: '18px' }}>
          <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--primary-color)' }}>种子 vs 当前运行态</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {Object.keys(engineLabels).map((key) => {
              const before = baselineValue(key)
              const after = currentValue(key)
              const delta = after - before
              return (
                <div key={key} style={{ display: 'grid', gridTemplateColumns: '130px 1fr 92px', gap: '14px', alignItems: 'center' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-main)' }}>{key} · {engineLabels[key]}</div>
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
          <p style={{ margin: '12px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>浅色条 = 种子基线；深色终点 = 当前运行态。</p>
        </div>

        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '18px' }}>
          <h4 style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--primary-color)' }}>记录一次成长校准</h4>
          <TextArea label="成长理由 / 人物如何理解与归因" value={growthReason} onChange={onGrowthReasonChange} rows={3} placeholder="例如：人物第一次真正面对生死规则，把这次经历归因为“资源与信息差决定生存”，因此秩序与扩张上升，但锚定没有消失..." />
          <div style={{ marginTop: '14px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '8px' }}>关联生命经历（可多选）</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', maxHeight: '180px', overflowY: 'auto' }}>
              {events.length === 0 && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>还没有生命经历，先在 A 区记录。</span>}
              {events.map((event) => {
                const selected = growthEvents.includes(event.id)
                return (
                  <label key={event.id} style={{ display: 'flex', gap: '6px', alignItems: 'center', padding: '6px 10px', borderRadius: '16px', border: selected ? '1px solid var(--text-main)' : '1px solid var(--card-border)', fontSize: '12px', color: 'var(--text-main)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={selected} onChange={() => onGrowthEventsChange(selected ? growthEvents.filter((id) => id !== event.id) : [...growthEvents, event.id])} />
                    {event.name || '未命名经历'}
                  </label>
                )
              })}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '18px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => { void onRuntimeSave() }} style={{ padding: '9px 18px', borderRadius: '7px', background: 'var(--primary-color)', color: 'var(--primary-text)', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
              保存运行态并记录成长
            </button>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>只有发生变化时才会新增日志。</span>
          </div>
        </div>

        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '18px', marginTop: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ margin: 0, fontSize: '13px', color: 'var(--primary-color)' }}>成长日志</h4>
            {onNavigate ? (
              <button type="button" onClick={() => onNavigate('events')} style={{ padding: '6px 10px', borderRadius: '6px', background: 'transparent', color: 'var(--text-main)', border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: '12px' }}>
                大动作修改 → 去事件管理
              </button>
            ) : null}
          </div>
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
                      关联经历：{entry.source_event_ids.map((id: string) => events.find((event) => event.id === id)?.name || id).join('、')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      {/* E. 历史沉积与人格轨迹 */}
      <Section
        title="E. 历史沉积与人格轨迹"
        hint="事件长期形成的经验脚本与人格漂移。属于节点背后的稳定底色，不与单个节点重复描述。"
        open={openDeposits}
        onToggle={() => setOpenDeposits((v) => !v)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div>
            <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>1. 反复出现的经历模式</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextArea label="反复出现的事件类型" value={deposits.repeatedPatterns || ''} onChange={(v) => onDepositFieldChange('repeatedPatterns', v)} />
              <TextArea label="反复出现的关系模式" value={deposits.relationshipPatterns || ''} onChange={(v) => onDepositFieldChange('relationshipPatterns', v)} />
              <TextArea label="反复出现的现实困境" value={deposits.recurringDifficulties || ''} onChange={(v) => onDepositFieldChange('recurringDifficulties', v)} />
              <TextArea label="反复出现的机会与奖励" value={deposits.opportunitiesAndRewards || ''} onChange={(v) => onDepositFieldChange('opportunitiesAndRewards', v)} />
              <TextArea label="长期压力来源" value={deposits.chronicStress || ''} onChange={(v) => onDepositFieldChange('chronicStress', v)} />
              <TextArea label="人物对这些模式的认识" value={deposits.historicalUnderstanding || ''} onChange={(v) => onDepositFieldChange('historicalUnderstanding', v)} />
            </div>
          </div>

          <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '18px' }}>
            <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>2. 历史形成的心理与行为沉积</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextArea label="核心信念" value={deposits.coreBeliefs || ''} onChange={(v) => onDepositFieldChange('coreBeliefs', v)} />
              <TextArea label="长期执念" value={deposits.longTermObsession || ''} onChange={(v) => onDepositFieldChange('longTermObsession', v)} />
              <TextArea label="心理边界" value={deposits.psychologicalBoundaries || ''} onChange={(v) => onDepositFieldChange('psychologicalBoundaries', v)} />
              <TextArea label="防御倾向" value={deposits.defenseTendencies || ''} onChange={(v) => onDepositFieldChange('defenseTendencies', v)} />
              <TextArea label="行为习惯" value={deposits.behavioralHabits || ''} onChange={(v) => onDepositFieldChange('behavioralHabits', v)} />
              <TextArea label="关系模式" value={deposits.relationshipModels || ''} onChange={(v) => onDepositFieldChange('relationshipModels', v)} />
              <div style={{ gridColumn: '1 / -1' }}>
                <TextArea label="风险判断方式" value={deposits.riskJudgment || ''} onChange={(v) => onDepositFieldChange('riskJudgment', v)} />
              </div>
            </div>
          </div>

          <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>3. 人格轨迹漂移</h4>
              <button type="button" onClick={onAddTrajectory}
                style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                + 添加变化记录
              </button>
            </div>
            {deposits.trajectory?.map((item: Record<string, any>, index: number) => (
              <div key={item.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <strong style={{ color: 'var(--primary-color)', fontSize: '13px' }}>轨迹记录 {index + 1}</strong>
                  <button type="button" onClick={() => onRemoveTrajectory(item.id)}
                    style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <TextField label="发生时间/人生阶段" value={item.period || ''} onChange={(v) => onUpdateTrajectory(item.id, 'period', v)} />
                  <TextField label="相关经历" value={item.relatedExperience || ''} onChange={(v) => onUpdateTrajectory(item.id, 'relatedExperience', v)} />
                  <TextArea label="变化前的状态" value={item.beforeState || ''} onChange={(v) => onUpdateTrajectory(item.id, 'beforeState', v)} />
                  <TextArea label="变化后的状态" value={item.afterState || ''} onChange={(v) => onUpdateTrajectory(item.id, 'afterState', v)} />
                  <TextArea label="行为模式变化" value={item.behaviorChange || ''} onChange={(v) => onUpdateTrajectory(item.id, 'behaviorChange', v)} />
                  <TextArea label="动力倾向变化" value={item.engineChange || ''} onChange={(v) => onUpdateTrajectory(item.id, 'engineChange', v)} />
                  <TextArea label="长期保持稳定的部分" value={item.stableParts || ''} onChange={(v) => onUpdateTrajectory(item.id, 'stableParts', v)} />
                  <TextArea label="人物对自身变化的理解" value={item.selfUnderstanding || ''} onChange={(v) => onUpdateTrajectory(item.id, 'selfUnderstanding', v)} />
                </div>
              </div>
            ))}
          </div>

          <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4 style={{ fontSize: '14px', color: 'var(--text-main)' }}>4. 当前仍然存在的历史影响</h4>
              <button type="button" onClick={onAddCurrentInfluence}
                style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                + 添加历史影响
              </button>
            </div>
            {deposits.currentInfluences?.map((item: Record<string, any>, index: number) => (
              <div key={item.id} style={{ border: '1px solid var(--card-border)', borderRadius: '6px', padding: '16px', marginTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <strong style={{ color: 'var(--primary-color)', fontSize: '13px' }}>历史影响 {index + 1}</strong>
                  <button type="button" onClick={() => onRemoveCurrentInfluence(item.id)}
                    style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer' }}>删除</button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <TextField label="影响领域" value={item.domain || ''} onChange={(v) => onUpdateCurrentInfluence(item.id, 'domain', v)} />
                  <TextField label="来源事件" value={item.sourceEvent || ''} onChange={(v) => onUpdateCurrentInfluence(item.id, 'sourceEvent', v)} />
                  <TextArea label="当前表现" value={item.currentManifestation || ''} onChange={(v) => onUpdateCurrentInfluence(item.id, 'currentManifestation', v)} />
                  <TextField label="是否仍在持续" value={item.isOngoing || ''} onChange={(v) => onUpdateCurrentInfluence(item.id, 'isOngoing', v)} placeholder="持续 / 间歇出现 / 已结束" />
                  <TextField label="是否发生改变" value={item.hasChanged || ''} onChange={(v) => onUpdateCurrentInfluence(item.id, 'hasChanged', v)} />
                  <TextArea label="人物当前对此的看法" value={item.currentView || ''} onChange={(v) => onUpdateCurrentInfluence(item.id, 'currentView', v)} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </Section>
    </div>
  )
}
