/**
 * 人物种子编辑器 · 06 人物故事线（完整生命线 + 自由时间指针 + 任意时点状态还原）。
 *
 * 交互结构：
 * - **A 生命线导航**：一条连续时间轴，覆盖出生 → 童年 → … → 老年 → 死亡 → 死后。
 *   各生命阶段作为轴上的分段标签（年龄范围可配置），故事节点以标记落在轴上。
 *   时间指针可在轴上自由拖动、点击定位、输入年龄或日期定位，指针位置清晰可见。
 * - **B 当前时点信息**：始终显示当前年龄、生命阶段、日期与简要状态，随指针同步。
 * - **C 当前时点内容**：生命经历 / 人物状态 / 状态变化 / 状态产物 / 相关事件，可切换。
 * - **D 故事节点编辑**：统一节点编辑，三段式填写入口，高级信息折叠，支持增删改复制导入。
 *
 * 时态原则：时间轴是连续的，故事节点是离散的；不把时间轴做成只能点击节点切换的列表。
 * 指针是交互态，不是人物永久经历；指针停在哪里，哪里就是人物当前时点。
 */
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { MultiPicker, TextArea, TextField } from './CharacterInputs'
import {
  type LifeSpan,
  type LifeStage,
  type LifelineData,
  type TimelineNode,
  type StateChange,
} from '../../character/lifeline'
import {
  birthYearKey,
  buildSnapshot,
  defaultCursorTime,
  timeKeyOf,
} from '../../character/lifelineState'
import type { RelationRecord } from '../../character/relationships'

/** 节点编辑定位目标：'lifeline' 或节点 ID。 */
export interface CharacterLifelineProfileProps {
  lifeSpan: LifeSpan
  onLifeSpanChange: (patch: Partial<LifeSpan>) => void

  lifeline: LifelineData
  onEntryTimeChange: (entryTime: string) => void

  // —— 节点 CRUD ——
  onNodeFieldChange: (nodeId: string, field: string, value: any) => void
  onAddNode: () => void
  onRemoveNode: (nodeId: string) => void
  onCopyNode: (nodeId: string) => void
  onMoveNode: (nodeId: string, direction: -1 | 1) => void
  onImportGlobalEvents: () => void

  // —— 当前时点状态产物（种子基础 + 关系） ——
  relations: RelationRecord[]
  seedPersonality: Record<string, unknown>
  seedMotivation: Record<string, unknown>
  seedAbilities: Record<string, unknown>
  seedCognition: Record<string, unknown>
  seedGoals: Record<string, unknown>
  seedSocialIdentity: Record<string, unknown>
  seedResources: Record<string, unknown>
  seedOther: Record<string, unknown>

  // —— 模拟衔接 ——
  onEnterSimulation: () => void
  onNavigate?: (page: string) => void
}

/** 状态分组渲染文案。 */
const STATE_GROUP_LABELS: Record<string, string> = {
  personality: '人格结构',
  motivation: '动力状态',
  abilities: '能力与经验',
  cognition: '认知与信念',
  goals: '目标与动机',
  relationships: '人际关系',
  socialIdentity: '社会身份',
  resources: '物质资源',
  other: '其他状态产物',
}

const EVENT_DOMAINS = ['资源冲击', '关系扰动', '地位评价', '意义扰动', '控制失效', '机会变化', '慢性压力', '存在转变']
const EVENT_CATEGORIES = ['资源事件', '关系事件', '地位事件', '认知事件', '身体事件', '机会事件', '危机事件', '转折事件', '其他']

/** 可折叠区块。 */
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

/** 数值或文本展示。 */
function ValueList({ entries, emptyHint }: { entries: Array<[string, unknown]>; emptyHint: string }) {
  const visible = entries.filter(([, value]) => value !== '' && value !== undefined && value !== null && !(Array.isArray(value) && value.length === 0))
  if (visible.length === 0) return <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>{emptyHint}</p>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {visible.map(([key, value]) => {
        const display = Array.isArray(value) ? value.join('、') : String(value)
        return (
          <div key={key} style={{ display: 'flex', gap: '8px', fontSize: '12px' }}>
            <span style={{ color: 'var(--text-muted)', minWidth: '72px', flexShrink: 0 }}>{STATE_GROUP_LABELS[key] || key}</span>
            <span style={{ color: 'var(--text-main)' }}>{display}</span>
          </div>
        )
      })}
    </div>
  )
}

/** 完整生命线组件（连续时间轴 + 自由指针）。 */
function LifelineAxis({
  lifeSpan, nodes, cursorTime, onCursorChange,
}: { lifeSpan: LifeSpan; nodes: TimelineNode[]; cursorTime: string; onCursorChange: (time: string) => void }) {
  const axisRef = useRef<HTMLDivElement | null>(null)
  const birthKey = timeKeyOf(lifeSpan.birthTime, '')
  const deathKey = timeKeyOf(lifeSpan.deathTime, lifeSpan.birthTime)
  const postEndKey = timeKeyOf(lifeSpan.posthumousEndTime, lifeSpan.birthTime)
  const cursorKey = timeKeyOf(cursorTime, lifeSpan.birthTime)

  // 轴的范围：出生 → 死后末端（若有）或最后一个明确节点，保证较长生命跨度可展开。
  const lastNodeKey = useMemo(() => {
    const keys = nodes.map((node) => timeKeyOf(node.eventTime, lifeSpan.birthTime)).filter((key): key is number => key !== null)
    return keys.length > 0 ? Math.max(...keys) : 0
  }, [nodes, lifeSpan.birthTime])

  const endKey = Math.max(deathKey ?? 0, postEndKey ?? 0, lastNodeKey)
  const startKey = birthKey ?? 0
  const span = Math.max(1, endKey - startKey)

  const pctOf = (key: number) => Math.max(0, Math.min(100, ((key - startKey) / span) * 100))

  // 每个阶段的视觉区间（仅展示有明确年龄边界的阶段）。
  const stageBands = lifeSpan.stages.filter((stage) => stage.minAge !== null || stage.maxAge !== null)
  const stageStartKey = (stage: LifeStage) => (stage.minAge !== null ? birthYearKey(lifeSpan.birthTime) + stage.minAge * 10000 : startKey)
  const stageEndKey = (stage: LifeStage) => (stage.maxAge !== null ? birthYearKey(lifeSpan.birthTime) + stage.maxAge * 10000 : endKey)

  const cursorPct = cursorKey === null ? null : pctOf(cursorKey)

  const handlePointer = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = axisRef.current?.getBoundingClientRect()
    if (!rect) return
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
    const key = Math.round(startKey + ratio * span)
    const years = Math.floor((key - birthYearKey(lifeSpan.birthTime)) / 10000)
    onCursorChange(String(Math.max(0, years)))
  }

  const axisStyle: CSSProperties = {
    position: 'relative',
    height: '112px',
    background: 'rgba(128,128,128,0.06)',
    borderRadius: '10px',
    border: '1px solid var(--card-border)',
    cursor: 'pointer',
    overflow: 'hidden',
    userSelect: 'none',
  }

  return (
    <div>
      {/* 阶段分段标签：同一连续轴上的分色带 */}
      <div style={{ position: 'relative', height: '18px', borderRadius: '8px', overflow: 'hidden', marginBottom: '10px' }}>
        {stageBands.map((stage) => {
          const left = pctOf(stageStartKey(stage))
          const right = pctOf(stageEndKey(stage))
          return (
            <div
              key={stage.id}
              title={`${stage.label}${stage.minAge !== null ? ` · ${stage.minAge}岁起` : ''}${stage.maxAge !== null ? ` · 至${stage.maxAge}岁` : ''}`}
              style={{
                position: 'absolute', top: 0, bottom: 0, left: `${left}%`, right: `${100 - (right ?? 100)}%`,
                background: 'rgba(128,128,128,0.18)', borderRight: '1px solid var(--card-border)',
                fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden',
              }}
            >
              {stage.label}
            </div>
          )
        })}
      </div>

      <div ref={axisRef} onMouseDown={handlePointer} style={axisStyle}>
        {/* 出生 */}
        {birthKey !== null && (
          <AxisMarker key="birth" pct={pctOf(birthKey)} color="var(--primary-color)" label="出生" />
        )}
        {/* 死亡 */}
        {deathKey !== null && (
          <AxisMarker key="death" pct={pctOf(deathKey)} color="var(--danger-color)" label="死亡" />
        )}
        {/* 死后末端 */}
        {postEndKey !== null && (
          <AxisMarker key="post" pct={pctOf(postEndKey)} color="var(--danger-color)" label="死后终点" dashed />
        )}
        {/* 故事节点标记 */}
        {nodes.map((node) => {
          const key = timeKeyOf(node.eventTime, lifeSpan.birthTime)
          if (key === null) return null
          const pct = pctOf(key)
          return (
            <AxisMarker
              key={node.id}
              pct={pct}
              color="var(--accent-color, var(--primary-color))"
              title={node.title}
              label={node.title}
              dot
            />
          )
        })}
        {/* 当前时间指针：清晰视觉标识 */}
        {cursorPct !== null && (
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${cursorPct}%`, width: '2px', background: 'var(--primary-color)', boxShadow: '0 0 6px rgba(128,128,128,0.6)' }}>
            <div style={{
              position: 'absolute', top: '-1px', left: '-14px', padding: '2px 8px',
              background: 'var(--primary-color)', color: 'var(--primary-text)', borderRadius: '4px',
              fontSize: '11px', whiteSpace: 'nowrap',
            }}>
              {cursorTime || '未定位'}
            </div>
          </div>
        )}
      </div>

      {/* 定位输入 */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
        <TextField
          label="按年龄定位"
          value={/^\d+$/.test(cursorTime) ? cursorTime : ''}
          onChange={(value) => {
            const age = value.trim()
            if (/^\d+$/.test(age)) {
              const birthYear = birthYearKey(lifeSpan.birthTime)
              onCursorChange(String(birthYear + Number(age) * 10000))
            }
          }}
          placeholder="例如：28"
        />
        <TextField
          label="按日期定位"
          value={/^\d{4}/.test(cursorTime) ? cursorTime : ''}
          onChange={(value) => {
            const date = value.trim()
            if (/^\d{4}/.test(date)) onCursorChange(date)
          }}
          placeholder="例如：2024-06 或 2024"
        />
        <button type="button" onClick={() => lifeSpan.birthTime && onCursorChange(lifeSpan.birthTime)}
          style={{ alignSelf: 'flex-end', padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>
          回到出生
        </button>
        {lifeSpan.deathTime && (
          <button type="button" onClick={() => onCursorChange(lifeSpan.deathTime)}
            style={{ alignSelf: 'flex-end', padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>
            回到死亡
          </button>
        )}
        <button type="button" onClick={() => {
          const last = [...nodes].reverse().find((node) => node.eventTime && !node.timeUncertain)
          if (last) onCursorChange(last.eventTime)
        }}
          style={{ alignSelf: 'flex-end', padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>
          跳到最近节点
        </button>
      </div>
    </div>
  )
}

/** 轴上的标记。 */
function AxisMarker({
  pct, color, label, title, dot, dashed,
}: { pct: number; color: string; label?: string; title?: string; dot?: boolean; dashed?: boolean }) {
  return (
    <div
      title={title || label}
      style={{
        position: 'absolute', top: '4px', bottom: '4px', left: `${pct}%`, transform: 'translateX(-50%)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none',
      }}
    >
      <div style={{
        width: dot ? '12px' : '2px', height: '34px', borderRadius: dot ? '4px' : '2px',
        background: color, border: dashed ? `2px dashed ${color}` : 'none',
      }} />
      {label && (
        <span style={{
          fontSize: '10px', color: 'var(--text-main)', whiteSpace: 'nowrap',
          maxWidth: '84px', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>{label}</span>
      )}
    </div>
  )
}

/** 单个故事节点编辑卡：三段式默认入口 + 高级信息折叠。 */
function NodeEditor({
  node, index, expanded, onToggle, onFieldChange, onRemove, onCopy, onMove,
}: {
  node: TimelineNode
  index: number
  expanded: boolean
  onToggle: () => void
  onFieldChange: (field: string, value: any) => void
  onRemove: () => void
  onCopy: () => void
  onMove: (direction: -1 | 1) => void
}) {
  return (
    <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', overflow: 'hidden', background: 'rgba(128,128,128,0.05)' }}>
      <div
        onClick={onToggle}
        style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', cursor: 'pointer', background: expanded ? 'rgba(128,128,128,0.1)' : 'transparent' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
          <strong style={{ fontSize: '14px', color: 'var(--primary-color)' }}>节点 {index + 1} · {node.title || '未命名事件'}</strong>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            ⏳ {node.eventTime || '时间不确定'} {node.timeUncertain && '（时间未定，不推断精确日期）'}
            {node.eventEndTime ? ` → ${node.eventEndTime}` : ''}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexShrink: 0, alignItems: 'center' }}>
          <button type="button" onClick={(e) => { e.stopPropagation(); onMove(-1) }} title="上移">↑</button>
          <button type="button" onClick={(e) => { e.stopPropagation(); onMove(1) }} title="下移">↓</button>
          <button type="button" onClick={(e) => { e.stopPropagation(); onCopy() }} style={{ border: 'none', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer', fontSize: '12px' }}>复制</button>
          <button type="button" onClick={(e) => { e.stopPropagation(); onRemove() }} style={{ border: 'none', background: 'transparent', color: 'var(--danger-color)', cursor: 'pointer', fontSize: '12px' }}>删除</button>
          <span style={{ color: 'var(--primary-color)', fontSize: '12px', fontWeight: 600 }}>{expanded ? '收起 ▲' : '展开 ▼'}</span>
        </div>
      </div>

      {expanded && (
        <div style={{ padding: '18px', borderTop: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* A. 发生了什么 */}
          <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.04)' }}>
            <h4 style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--primary-color)' }}>A. 发生了什么</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <TextField label="事件名称" value={node.title} onChange={(v) => onFieldChange('title', v)} />
              <div>
                <TextField label="发生时间" value={node.eventTime} onChange={(v) => onFieldChange('eventTime', v)} placeholder="日期或年龄，如 2024-06 / 18" />
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '12px', color: 'var(--text-main)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={node.timeUncertain} onChange={(e) => onFieldChange('timeUncertain', e.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                  时间不确定（不推断精确日期）
                </label>
              </div>
              <TextField label="结束时间（持续事件）" value={node.eventEndTime} onChange={(v) => onFieldChange('eventEndTime', v)} />
              <TextField label="人物当时年龄" value={node.age} onChange={(v) => onFieldChange('age', v)} />
              <TextField label="人生阶段" value={node.lifeStage} onChange={(v) => onFieldChange('lifeStage', v)} />
              <TextField label="发生地点" value={node.location} onChange={(v) => onFieldChange('location', v)} />
              <div style={{ gridColumn: '1 / -1' }}>
                <TextField label="相关人物" value={node.relatedCharacters} onChange={(v) => onFieldChange('relatedCharacters', v)} />
              </div>
              <MultiPicker label="事件领域（可多选）" options={EVENT_DOMAINS} selected={node.domain} onChange={(v) => onFieldChange('domain', v)} />
              <MultiPicker label="事件类别（可多选）" options={EVENT_CATEGORIES} selected={node.eventCategory ? [node.eventCategory] : []} onChange={(v) => onFieldChange('eventCategory', v[0] || '')} />
              <div style={{ gridColumn: '1 / -1' }}>
                <TextArea label="客观事件经过" value={node.eventDescription} onChange={(v) => onFieldChange('eventDescription', v)} rows={4} placeholder="只记录事件本身发生了什么，不写人物的主观解读。" />
              </div>
            </div>
          </div>

          {/* B. 人物如何理解 */}
          <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.04)' }}>
            <h4 style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--primary-color)' }}>B. 人物如何理解</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <TextArea label="当时知道什么" value={node.knowledgeAtTheTime} onChange={(v) => onFieldChange('knowledgeAtTheTime', v)} rows={3} />
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="当时如何理解和判断" value={node.subjectiveUnderstanding} onChange={(v) => onFieldChange('subjectiveUnderstanding', v)} rows={3} />
                </div>
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="当时的主观体验" value={node.subjectiveExperience} onChange={(v) => onFieldChange('subjectiveExperience', v)} rows={3} />
                </div>
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="后来是否产生新的理解" value={node.laterUnderstanding} onChange={(v) => onFieldChange('laterUnderstanding', v)} rows={2} />
                </div>
              </div>
              <div>
                <TextArea label="认知补充" value={node.cognitionCustom} onChange={(v) => onFieldChange('cognitionCustom', v)} rows={3} />
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="事件极性" value={node.polarity} onChange={(v) => onFieldChange('polarity', v)} rows={2} />
                </div>
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="事件强度" value={node.intensity} onChange={(v) => onFieldChange('intensity', v)} rows={2} />
                </div>
              </div>
            </div>
            <p style={{ margin: '12px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
              事件发生时间与人物得知时间可以不同；后来发现的真相不会覆盖人物当时真实存在的认知。
            </p>
          </div>

          {/* C. 什么发生了变化 */}
          <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.04)' }}>
            <h4 style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--primary-color)' }}>C. 什么发生了变化（没有变化就留空）</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <TextArea label="直接结果" value={node.directResult} onChange={(v) => onFieldChange('directResult', v)} />
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="对现实生活的影响" value={node.lifeImpact} onChange={(v) => onFieldChange('lifeImpact', v)} />
                </div>
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="对关系的影响" value={node.relationshipImpact} onChange={(v) => onFieldChange('relationshipImpact', v)} />
                </div>
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="对价值观与信念的影响" value={node.beliefImpact} onChange={(v) => onFieldChange('beliefImpact', v)} />
                </div>
              </div>
              <div>
                <TextArea label="是否形成长期影响" value={node.longTermImpact} onChange={(v) => onFieldChange('longTermImpact', v)} />
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="相关后续事件" value={node.followUpEvents} onChange={(v) => onFieldChange('followUpEvents', v)} />
                </div>
                <div style={{ marginTop: '12px' }}>
                  <TextArea label="结果补充" value={node.resultCustom} onChange={(v) => onFieldChange('resultCustom', v)} />
                </div>
              </div>
            </div>
            <p style={{ margin: '12px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
              允许只写事件不写变化；一个事件可引发多项变化，一项变化也可由多个事件共同造成。
            </p>
          </div>

          {/* 高级信息：结构化状态变化 */}
          <div style={{ border: '1px dashed var(--card-border)', borderRadius: '8px', padding: '14px', background: 'transparent' }}>
            <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--text-main)' }}>高级信息 · 结构化状态变化（可选，用于精确还原）</h4>
            <p style={{ margin: '0 0 12px', fontSize: '11px', color: 'var(--text-muted)' }}>
              不填也可：系统仍会按字段继承规则还原状态。填写后可精确追踪每项状态的来源，AI 生成的变化需人工确认。
            </p>
            <StateChangeEditor node={node} onFieldChange={onFieldChange} />
          </div>
        </div>
      )}
    </div>
  )
}

/** 节点内的结构化状态变化编辑器。 */
function StateChangeEditor({
  node, onFieldChange,
}: { node: TimelineNode; onFieldChange: (field: string, value: any) => void }) {
  const [changes, setChanges] = useState<StateChange[]>(node.stateChanges)
  const [targetField, setTargetField] = useState('personality.O')
  const [description, setDescription] = useState('')
  const [newValue, setNewValue] = useState('')

  const commit = (next: StateChange[]) => {
    setChanges(next)
    onFieldChange('stateChanges', next)
  }

  const add = () => {
    const change: StateChange = {
      id: `sc_${crypto.randomUUID()}`,
      targetField: targetField || 'personality.O',
      changeType: 'set',
      newValue,
      effectiveTime: node.eventTime,
      recordedTime: '',
      confidence: 'pending',
      description,
    }
    commit([...changes, change])
    setDescription('')
    setNewValue('')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: '10px', alignItems: 'end' }}>
        <div>
          <label style={{ fontSize: '11px', color: 'var(--text-main)' }}>目标字段</label>
          <select value={targetField} onChange={(e) => setTargetField(e.target.value)}
            style={{ width: '100%', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--card-border)', background: 'var(--bg-color)', color: 'var(--text-main)', fontSize: '12px' }}>
            {Object.keys(STATE_GROUP_LABELS).map((group) => (
              <optgroup key={group} label={STATE_GROUP_LABELS[group]}>
                {group === 'personality' ? ['O', 'V', 'D', 'E', 'T'].map((key) => (
                  <option key={key} value={`personality.${key}`}>{key}</option>
                )) : ['value', 'detail'].map((key) => (
                  <option key={key} value={`${group}.${key}`}>{key}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label style={{ fontSize: '11px', color: 'var(--text-main)' }}>更新规则</label>
          <select value='set' disabled
            style={{ width: '100%', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--card-border)', background: 'var(--bg-color)', color: 'var(--text-main)', fontSize: '12px' }}>
            <option value="set">覆盖</option>
            <option value="add">追加</option>
            <option value="delta">累加</option>
            <option value="mark">标记</option>
          </select>
        </div>
        <TextField label="新值" value={newValue} onChange={setNewValue} placeholder="数值或文本" />
        <button type="button" onClick={add}
          style={{ padding: '8px 12px', borderRadius: '6px', background: 'var(--primary-color)', color: 'var(--primary-text)', border: 'none', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}>
          + 添加
        </button>
      </div>
      <TextField label="变化说明" value={description} onChange={setDescription} placeholder="例如：经历背叛后对信任的判断更谨慎" />
      {changes.length === 0 ? (
        <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)' }}>暂无结构化变化。</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {changes.map((change) => (
            <div key={change.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '11px', borderBottom: '1px dashed var(--card-border)', paddingBottom: '6px' }}>
              <span style={{ color: 'var(--text-main)' }}>
                {change.targetField} · {change.changeType} → <strong>{Array.isArray(change.newValue) ? change.newValue.join('、') : String(change.newValue)}</strong>
                {change.description ? `（${change.description}）` : ''}
              </span>
              <span style={{ display: 'flex', gap: '8px', color: 'var(--text-muted)' }}>
                <span>{change.confidence === 'pending' ? '待确认' : '已确认'}</span>
                <button type="button" onClick={() => commit(changes.filter((item) => item.id !== change.id))} style={{ border: 'none', background: 'transparent', color: 'var(--danger-color)', cursor: 'pointer' }}>移除</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** 主组件。 */
export default function CharacterLifelineProfile({
  lifeSpan, onLifeSpanChange,
  lifeline, onEntryTimeChange,
  onNodeFieldChange, onAddNode, onRemoveNode, onCopyNode, onMoveNode, onImportGlobalEvents,
  relations, seedPersonality, seedMotivation, seedAbilities, seedCognition,
  seedGoals, seedSocialIdentity, seedResources, seedOther,
  onEnterSimulation, onNavigate,
}: CharacterLifelineProfileProps) {
  const [openAxis, setOpenAxis] = useState(true)
  const [openCurrent, setOpenCurrent] = useState(true)
  const [openContent, setOpenContent] = useState(true)
  const [openNodes, setOpenNodes] = useState(true)
  const [activeTab, setActiveTab] = useState<'experience' | 'state' | 'changes' | 'products' | 'related'>('experience')
  const [expandedNodes, setExpandedNodes] = useState<string[]>([])

  const cursorTime = lifeline.entryTime || defaultCursorTime(lifeSpan, lifeline.nodes)

  const snapshot = useMemo(
    () => buildSnapshot({
      lifeSpan,
      cursorTime,
      nodes: lifeline.nodes,
      seed: {
        personality: seedPersonality,
        motivation: seedMotivation,
        abilities: seedAbilities,
        cognition: seedCognition,
        goals: seedGoals,
        relationships: {},
        socialIdentity: seedSocialIdentity,
        resources: seedResources,
        other: seedOther,
      },
    }),
    [lifeSpan, cursorTime, lifeline.nodes, seedPersonality, seedMotivation, seedAbilities, seedCognition, seedGoals, seedSocialIdentity, seedResources, seedOther],
  )

  // 相关事件：时点附近的节点（按时间取最近的节点及其前后各一个）。
  const relatedNodes = useMemo(() => {
    const withKey = lifeline.nodes
      .map((node) => ({ node, key: timeKeyOf(node.eventTime, lifeSpan.birthTime) }))
      .filter((item): item is { node: TimelineNode; key: number } => item.key !== null)
      .sort((a, b) => a.key - b.key)
    const cursorKey = timeKeyOf(cursorTime, lifeSpan.birthTime)
    if (withKey.length === 0) return lifeline.nodes
    if (cursorKey === null) return lifeline.nodes.slice(0, 3)
    const idx = withKey.reduce((best, item, i) => Math.abs(item.key - cursorKey) < Math.abs(withKey[best].key - cursorKey) ? i : best, 0)
    const slice = withKey.slice(Math.max(0, idx - 1), idx + 2)
    // 保持与完整节点列表一致的顺序展示。
    return lifeline.nodes.filter((node) => slice.some((item) => item.node.id === node.id))
  }, [lifeline.nodes, cursorTime, lifeSpan.birthTime])

  const toggleNode = (id: string) => {
    setExpandedNodes((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* 顶部说明 */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ margin: '0 0 8px', fontSize: '16px', color: 'var(--primary-color)' }}>人物故事线 · 完整生命线</h3>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
          一条从出生到死后的连续时间轴。拖动时间指针到任意时点，系统自动还原该时点的人物状态。
          时间轴连续、故事节点离散：指针不必须停在节点上，也可以停在两个节点之间。
          种子是人物基础底色，经历形成的状态随时间逐步演化，二者不混同。
        </p>
      </div>

      {/* A. 生命线导航 */}
      <Section
        title="A. 生命线导航"
        hint="出生与死亡时间可配置，生命阶段年龄范围可配置。拖动时间轴或输入年龄/日期即可定位。"
        open={openAxis}
        onToggle={() => setOpenAxis((v) => !v)}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '18px' }}>
          <TextField label="出生时间" value={lifeSpan.birthTime} onChange={(v) => onLifeSpanChange({ birthTime: v })} placeholder="例如：2000-03" />
          <TextField label="死亡时间（未死亡留空）" value={lifeSpan.deathTime} onChange={(v) => onLifeSpanChange({ deathTime: v })} placeholder="例如：2078" />
          <TextField label="死后阶段终止时间（可选）" value={lifeSpan.posthumousEndTime} onChange={(v) => onLifeSpanChange({ posthumousEndTime: v })} placeholder="留空表示死后影响无限延伸" />
          <div>
            <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>生命阶段年龄范围（可配置）</label>
            <StageEditor lifeSpan={lifeSpan} onLifeSpanChange={onLifeSpanChange} />
          </div>
        </div>

        <LifelineAxis
          lifeSpan={lifeSpan}
          nodes={lifeline.nodes}
          cursorTime={cursorTime}
          onCursorChange={onEntryTimeChange}
        />
      </Section>

      {/* B. 当前时点信息 */}
      <Section
        title="B. 当前时点信息"
        hint="指针停在哪里，哪里就是人物当前时点。以下信息随指针同步更新。"
        open={openCurrent}
        onToggle={() => setOpenCurrent((v) => !v)}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
          <Stat label="当前年龄" value={snapshot.age || '—'} />
          <Stat label="当前生命阶段" value={snapshot.lifeStage || '—'} />
          <Stat label="当前时点" value={snapshot.timeLabel || '—'} />
          <Stat label="人物状态" value={snapshot.alive ? '在世' : '已进入死后阶段'} />
        </div>
        <div style={{ marginTop: '14px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" onClick={onEnterSimulation}
            style={{ padding: '9px 18px', borderRadius: '7px', background: 'var(--primary-color)', color: 'var(--primary-text)', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
            从该时点进入模拟
          </button>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('events')}
              style={{ padding: '9px 16px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>
              大动作修改 → 去事件管理
            </button>
          )}
        </div>
        <p style={{ margin: '12px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
          模拟起点只是被选择的时间截面：系统会还原该时点状态作为起点快照，模拟中的新经历继续写入这条生命线，不覆盖种子，也不覆盖已确认的历史节点。
        </p>
      </Section>

      {/* C. 当前时点内容 */}
      <Section
        title="C. 当前时点内容"
        hint="截至该时点已形成的经历、状态、变化与产物。状态按时间逻辑还原，而非按录入顺序拼接。"
        open={openContent}
        onToggle={() => setOpenContent((v) => !v)}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {([
            ['experience', '生命经历'],
            ['state', '人物状态'],
            ['changes', '状态变化'],
            ['products', '状态产物'],
            ['related', '相关事件'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              style={{
                padding: '7px 14px', borderRadius: '16px', cursor: 'pointer', fontSize: '12px',
                border: activeTab === key ? '1px solid var(--primary-color)' : '1px solid var(--card-border)',
                background: activeTab === key ? 'rgba(128, 128, 128, 0.16)' : 'transparent',
                color: activeTab === key ? 'var(--primary-color)' : 'var(--text-muted)',
              }}
            >{label}</button>
          ))}
        </div>

        {activeTab === 'experience' && (
          snapshot.experiences.length === 0 ? (
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>该时点之前还没有已确认的经历。</p>
          ) : (
            <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '13px', color: 'var(--text-main)', lineHeight: 1.9 }}>
              {snapshot.experiences.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>
                  <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}> · {item.eventTime || '时间不确定'}</span>
                </li>
              ))}
            </ol>
          )
        )}

        {activeTab === 'state' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {(['personality', 'motivation', 'abilities', 'cognition', 'goals', 'relationships', 'socialIdentity', 'resources', 'other'] as const).map((group) => (
              <div key={group} style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px' }}>
                <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--primary-color)' }}>{STATE_GROUP_LABELS[group]}</h4>
                <ValueList entries={Object.entries(snapshot[group] as Record<string, unknown>)} emptyHint="该时点没有已形成的此类状态，继承此前有效状态或种子底色。" />
              </div>
            ))}
          </div>
        )}

        {activeTab === 'changes' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {snapshot.pendingChanges.length > 0 && (
              <div>
                <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--warning-color, #d97706)' }}>
                  待确认（{snapshot.pendingChanges.length}）
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '6px', fontWeight: 400 }}>AI 生成但尚未人工确认，不参与状态还原</span>
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {snapshot.pendingChanges.map((change) => (
                    <div key={change.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px dashed var(--card-border)', paddingBottom: '8px', fontSize: '12px' }}>
                      <span style={{ color: 'var(--text-main)' }}>
                        <strong style={{ color: 'var(--warning-color, #d97706)' }}>{STATE_GROUP_LABELS[change.targetField.split('.')[0]] || change.targetField.split('.')[0]}</strong>
                        {' · '}{change.targetField} · {change.changeType} → <strong>{Array.isArray(change.newValue) ? change.newValue.join('、') : String(change.newValue)}</strong>
                      </span>
                      <span style={{ color: 'var(--text-muted)', textAlign: 'right' }}>
                        {change.effectiveTime}<br />来源：{change.sourceTitle}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div>
              <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--primary-color)' }}>
                已生效（{snapshot.changes.length}）
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '6px', fontWeight: 400 }}>按时间顺序应用，每项可追溯到来源节点</span>
              </h4>
              {snapshot.changes.length === 0 ? (
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>截至该时点没有已生效的结构化状态变化。</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {snapshot.changes.map((change) => (
                    <div key={change.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderBottom: '1px dashed var(--card-border)', paddingBottom: '8px', fontSize: '12px' }}>
                      <span style={{ color: 'var(--text-main)' }}>
                        {change.sincePrevious && <span style={{ color: 'var(--primary-color)', marginRight: '4px' }}>新增</span>}
                        <strong style={{ color: 'var(--primary-color)' }}>{STATE_GROUP_LABELS[change.targetField.split('.')[0]] || change.targetField.split('.')[0]}</strong>
                        {' · '}{change.targetField} · {change.changeType} → <strong>{Array.isArray(change.newValue) ? change.newValue.join('、') : String(change.newValue)}</strong>
                      </span>
                      <span style={{ color: 'var(--text-muted)', textAlign: 'right' }}>
                        {change.effectiveTime}<br />来源：{change.sourceTitle}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'products' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px' }}>
              <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--primary-color)' }}>人际关系（引用人物关系）</h4>
              {relations.length === 0 ? (
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>暂无关系记录，请在 01「人物关系」中添加。</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {relations.map((rel) => (
                    <div key={rel.id} style={{ fontSize: '12px' }}>
                      <strong style={{ color: 'var(--text-main)' }}>{rel.name || '未命名'}</strong>
                      <span style={{ color: 'var(--text-muted)' }}> · {rel.relationType || '未选择类型'} · 状态：{rel.relationStatus || '未定'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px' }}>
              <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--primary-color)' }}>能力、经验与资源</h4>
              <ValueList entries={[['abilities', snapshot.abilities], ['resources', snapshot.resources], ['socialIdentity', snapshot.socialIdentity]]} emptyHint="该时点尚未形成此类产物。" />
            </div>
          </div>
        )}

        {activeTab === 'related' && (
          relatedNodes.length === 0 ? (
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>时点附近暂无故事节点。</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {relatedNodes.map((node) => (
                <div key={node.id} style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '12px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                    <strong style={{ fontSize: '13px', color: 'var(--primary-color)' }}>{node.title}</strong>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>⏳ {node.eventTime || '时间不确定'}</span>
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                    {node.eventDescription || node.subjectiveUnderstanding || '（暂无描述）'}
                  </p>
                </div>
              ))}
            </div>
          )
        )}
      </Section>

      {/* D. 故事节点编辑 */}
      <Section
        title="D. 故事节点编辑"
        hint="所有经历统一记录在生命线上，不再区分历史经历、初始状态、运行状态。三段式入口默认展开，其余放在高级信息。"
        extra={
          <div style={{ display: 'flex', gap: '12px' }}>
            <button type="button" onClick={onImportGlobalEvents}
              style={{ padding: '8px 14px', background: 'transparent', border: '1px solid var(--primary-color)', color: 'var(--primary-color)', borderRadius: '5px', cursor: 'pointer', fontWeight: 600 }}>
              📥 从世界事件库导入
            </button>
            <button type="button" onClick={onAddNode}
              style={{ padding: '8px 14px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 600 }}>
              + 添加节点
            </button>
          </div>
        }
        open={openNodes}
        onToggle={() => setOpenNodes((v) => !v)}
      >
        <p style={{ margin: '0 0 14px', fontSize: '12px', color: 'var(--text-muted)' }}>
          新增节点默认使用当前时间指针所在位置作为事件时间，可再修改。修改历史节点后，后续时点状态会随之重新计算。
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {lifeline.nodes.map((node, index) => (
            <NodeEditor
              key={node.id}
              node={node}
              index={index}
              expanded={expandedNodes.includes(node.id)}
              onToggle={() => toggleNode(node.id)}
              onFieldChange={(field, value) => onNodeFieldChange(node.id, field, value)}
              onRemove={() => onRemoveNode(node.id)}
              onCopy={() => onCopyNode(node.id)}
              onMove={(direction) => onMoveNode(node.id, direction)}
            />
          ))}
          {lifeline.nodes.length === 0 && (
            <p style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
              暂无故事节点，点击「添加节点」开始记录人物的完整生命线。
            </p>
          )}
        </div>
      </Section>
    </div>
  )
}

/** 生命阶段编辑。 */
function StageEditor({ lifeSpan, onLifeSpanChange }: { lifeSpan: LifeSpan; onLifeSpanChange: (patch: Partial<LifeSpan>) => void }) {
  const [editing, setEditing] = useState(false)
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)}
        style={{ marginTop: '8px', padding: '8px 12px', borderRadius: '6px', border: '1px dashed var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer', fontSize: '12px' }}>
        {lifeSpan.stages.map((stage) => `${stage.label}${stage.minAge ?? 0}-${stage.maxAge ?? '∞'}`).join(' / ')}
      </button>
    )
  }
  const patchStage = (id: string, patch: Partial<LifeStage>) => {
    onLifeSpanChange({ stages: lifeSpan.stages.map((stage) => (stage.id === id ? { ...stage, ...patch } : stage)) })
  }
  return (
    <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {lifeSpan.stages.map((stage) => (
        <div key={stage.id} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr auto', gap: '6px', alignItems: 'center' }}>
          <TextField label="阶段" value={stage.label} onChange={(v) => patchStage(stage.id, { label: v })} />
          <TextField label="起始年龄" value={stage.minAge === null ? '' : String(stage.minAge)} onChange={(v) => patchStage(stage.id, { minAge: v === '' ? null : Number(v) })} />
          <TextField label="结束年龄" value={stage.maxAge === null ? '' : String(stage.maxAge)} onChange={(v) => patchStage(stage.id, { maxAge: v === '' ? null : Number(v) })} />
        </div>
      ))}
      <button type="button" onClick={() => setEditing(false)}
        style={{ alignSelf: 'flex-start', padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer' }}>
        完成
      </button>
    </div>
  )
}

/** 小统计块。 */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '14px', background: 'rgba(128,128,128,0.05)' }}>
      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px' }}>{label}</div>
      <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--primary-color)' }}>{value}</div>
    </div>
  )
}
