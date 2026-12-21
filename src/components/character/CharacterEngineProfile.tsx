/**
 * 人物种子编辑器 · 人格动力结构（模块 02）填写界面。
 *
 * 由创作者手动评估五种动力的强度，并补充人物遇到重大问题时的优先反应。
 * - 五个 0—100 滑动条由创作者手动拖动，下方行为选项只是人物设定，不自动推导分数；
 * - 每个引擎单独填写日常表现、压力情境与补充描述；
 * - 优先反应仅作为动力画像的补充信息，不改变五个引擎的分数。
 */
import { useState, type ReactNode } from 'react'
import {
  ENGINE_KEYS,
  ENGINE_META,
  ENGINE_BEHAVIOR_OPTIONS,
  ENGINE_PRESSURE_OPTIONS,
  ENGINE_PRIORITY_OPTIONS,
  normalizeEngineValue,
} from '../../character/engineProfile'
import { MultiPicker, RadioPicker, TextArea } from './CharacterInputs'

export interface CharacterEngineProfileProps {
  /** `engines.ovtde` 的当前状态。 */
  data: Record<string, any>
  /** 修改某个引擎的字段。 */
  onEngineChange: (engineKey: string, field: string, value: any) => void
  /** `engines.dominance` 的当前状态（含优先反应）。 */
  dominance: Record<string, any>
  /** 修改优先反应相关字段。 */
  onDominanceChange: (field: string, value: any) => void
}

// =====================================================================
// 可折叠内容卡片
// =====================================================================

/** 可折叠内容卡片：标题栏点击收起/展开，默认收起。 */
function CollapsibleCard({
  title, hint, open, onToggle, children,
}: {
  title: string
  hint?: string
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
          <h3 style={{ margin: 0, fontSize: '15px', color: 'var(--text-main)' }}>{title}</h3>
          {hint ? <span style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>{hint}</span> : null}
        </span>
        <span style={{ flexShrink: 0, marginTop: '3px', fontSize: '12px', color: 'var(--primary-color)' }}>
          {open ? '收起 ▲' : '展开 ▼'}
        </span>
      </button>
      {open && <div style={{ marginTop: '16px' }}>{children}</div>}
    </div>
  )
}

// =====================================================================
// 主组件
// =====================================================================

export default function CharacterEngineProfile({ data, onEngineChange, dominance, onDominanceChange }: CharacterEngineProfileProps) {
  const [openEngines, setOpenEngines] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    for (const key of ENGINE_KEYS) init[key] = false
    return init
  })
  const [assessOpen, setAssessOpen] = useState(false)
  const [priorityOpen, setPriorityOpen] = useState(false)
  const toggleEngine = (key: string) => setOpenEngines((prev) => ({ ...prev, [key]: !prev[key] }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* 1. 性格强度评估 */}
      <CollapsibleCard
        title="1 · 性格强度评估"
        hint="拖动滑块评估人物对每种性格的依赖程度。"
        open={assessOpen}
        onToggle={() => setAssessOpen((v) => !v)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '26px' }}>
          {ENGINE_KEYS.map((key) => {
            const meta = ENGINE_META[key]
            const value = normalizeEngineValue(data[key]?.val)
            return (
              <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '14px', color: 'var(--text-main)' }}>{key} · {meta.label}（{meta.labelEn}）</strong>
                  <span style={{ fontSize: '11px', color: 'var(--primary-color)' }}>{meta.tagline}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{meta.question}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ width: '28px', textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>0</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={value}
                    onChange={(event) => onEngineChange(key, 'val', parseInt(event.target.value, 10))}
                    style={{ flex: 1, accentColor: 'var(--primary-color)' }}
                  />
                  <span style={{ width: '28px', fontSize: '12px', color: 'var(--text-muted)' }}>100</span>
                  <span style={{ width: '44px', textAlign: 'right', fontSize: '15px', fontWeight: 'bold', color: 'var(--text-main)' }}>{value}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '10px', color: 'var(--text-muted)' }}>
                  <span style={{ flex: 1 }}>{meta.low}</span>
                  <span style={{ flex: 1, textAlign: 'center' }}>{meta.mid}</span>
                  <span style={{ flex: 1, textAlign: 'right' }}>{meta.high}</span>
                </div>
              </div>
            )
          })}
        </div>
      </CollapsibleCard>

      {/* 2. 遇到重大问题时的优先反应 */}
      <CollapsibleCard
        title="2 · 遇到重大问题时的优先反应"
        open={priorityOpen}
        onToggle={() => setPriorityOpen((v) => !v)}
      >
        <RadioPicker
          options={ENGINE_PRIORITY_OPTIONS}
          value={dominance.priority}
          onChange={(v) => onDominanceChange('priority', v)}
        />
        <TextArea
          label="补充具体情境（选填）"
          value={dominance.priorityNote}
          onChange={(v) => onDominanceChange('priorityNote', v)}
          placeholder="例如：在多数情况下会先保证安全，但涉及原则问题时会先分析清楚。"
          rows={3}
        />
      </CollapsibleCard>

      {/* 3. 每个引擎的行为与压力 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {ENGINE_KEYS.map((key) => {
          const meta = ENGINE_META[key]
          const entry = data[key] || {}
          const isOpen = Boolean(openEngines[key])
          return (
            <div key={key} className="glass-card" style={{ overflow: 'hidden' }}>
              <button
                type="button"
                onClick={() => toggleEngine(key)}
                style={{
                  width: '100%', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  gap: '12px', background: isOpen ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left',
                }}
              >
                <span style={{ fontWeight: 'bold', color: 'var(--text-main)', fontSize: '15px' }}>
                  {key} · {meta.label}：{meta.sectionSubtitle}
                </span>
                <span style={{ color: 'var(--primary-color)', fontSize: '13px' }}>{isOpen ? '收起 ▲' : '展开 ▼'}</span>
              </button>
              {isOpen && (
                <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: '20px', borderTop: '1px solid var(--card-border)' }}>
                  <MultiPicker
                    label="这个人物通常会怎样表现？"
                    options={ENGINE_BEHAVIOR_OPTIONS[key]}
                    selected={entry.behaviors}
                    onChange={(v) => onEngineChange(key, 'behaviors', v)}
                    placeholder="输入自定义行为后回车添加"
                  />
                  <MultiPicker
                    label={meta.pressureQuestion}
                    options={ENGINE_PRESSURE_OPTIONS[key]}
                    selected={entry.pressures}
                    onChange={(v) => onEngineChange(key, 'pressures', v)}
                    placeholder="输入自定义情境后回车添加"
                  />
                  <TextArea
                    label="补充描述"
                    value={entry.note}
                    onChange={(v) => onEngineChange(key, 'note', v)}
                    placeholder={meta.noteHint}
                    rows={3}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>

    </div>
  )
}
