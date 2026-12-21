/**
 * 人物种子编辑器的通用填写控件。
 *
 * 从「人格动力结构」与「人生主题」两个模块中抽取的重复控件，统一维护：
 * 字段外壳、单行文本、长文本、多选标签、单选、结构化记录列表。
 * 控件只负责展示与回调，不关心数据存放位置。
 */
import { useState, type CSSProperties, type ReactNode } from 'react'
import type { RecordSubFieldDef } from '../../character/sandboxProfile'
import type { MechanismAnchor } from '../../character/mechanismProfile'

/** 字段外壳：标签 + 可选提示 + 内容。 */
export function FieldShell({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      {hint && <small style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{hint}</small>}
      {children}
    </div>
  )
}

/** 多选 / 自定义标签按钮的统一样式。 */
export function chipButtonStyle(active: boolean): CSSProperties {
  return {
    padding: '6px 12px',
    borderRadius: '999px',
    border: `1px solid ${active ? 'var(--primary-color)' : 'var(--card-border)'}`,
    background: active ? 'color-mix(in srgb, var(--primary-color) 14%, transparent)' : 'transparent',
    color: active ? 'var(--primary-color)' : 'var(--text-main)',
    cursor: 'pointer',
    fontSize: '12px',
    lineHeight: '1.4',
    textAlign: 'left',
    transition: 'all .15s ease',
  }
}

/** 单行文本输入。 */
export function TextField({
  label, value, onChange, placeholder, hint,
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string }) {
  return (
    <FieldShell label={label} hint={hint}>
      <input
        type="text"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
      />
    </FieldShell>
  )
}

/** 自由补充文本框。 */
export function TextArea({
  label, value, onChange, placeholder, rows = 3, hint,
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; hint?: string }) {
  return (
    <FieldShell label={label} hint={hint}>
      <textarea
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={rows}
        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)', resize: 'vertical' }}
      />
    </FieldShell>
  )
}

/** 多选标签选择器：预设选项可多选，并允许自定义新增。 */
export function MultiPicker({
  label, options, selected, onChange, hint, placeholder, allowCustom = true,
}: {
  label: string
  options: string[]
  selected: string[]
  onChange: (v: string[]) => void
  hint?: string
  placeholder?: string
  allowCustom?: boolean
}) {
  const [custom, setCustom] = useState('')
  const safeSelected = Array.isArray(selected) ? selected : []
  const toggle = (value: string) => {
    onChange(safeSelected.includes(value) ? safeSelected.filter((item) => item !== value) : [...safeSelected, value])
  }
  const addCustom = () => {
    const next = custom.trim()
    if (!next) return
    if (!safeSelected.includes(next)) onChange([...safeSelected, next])
    setCustom('')
  }
  return (
    <FieldShell label={label} hint={hint}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {options.map((option) => (
          <button key={option} type="button" onClick={() => toggle(option)} style={chipButtonStyle(safeSelected.includes(option))}>
            {option}
          </button>
        ))}
      </div>
      {allowCustom && (
        <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
          <input
            type="text"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addCustom()
              }
            }}
            placeholder={placeholder || '输入自定义选项后回车添加'}
            style={{ flex: 1, padding: '7px 10px', fontSize: '12px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
          />
          <button type="button" onClick={addCustom} style={chipButtonStyle(false)}>添加</button>
        </div>
      )}
    </FieldShell>
  )
}

/** 单选器：预设选项单选，并允许自定义新增。 */
export function RadioPicker({
  label, options, value, onChange, allowCustom = true, hint,
}: {
  label?: string
  options: string[]
  value: string
  onChange: (v: string) => void
  allowCustom?: boolean
  hint?: string
}) {
  const [custom, setCustom] = useState('')
  const current = value ?? ''
  const isCustom = allowCustom && current && !options.includes(current)
  const addCustom = () => {
    const next = custom.trim()
    if (!next) return
    onChange(next)
    setCustom('')
  }
  const body = (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 18px' }}>
        {options.map((option) => (
          <label key={option} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', fontSize: '13px', cursor: 'pointer', color: 'var(--text-main)', maxWidth: '100%' }}>
            <input type="radio" checked={current === option} onChange={() => onChange(option)} style={{ marginTop: '3px', accentColor: 'var(--primary-color)' }} />
            <span>{option}</span>
          </label>
        ))}
        {isCustom && (
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', fontSize: '13px', cursor: 'pointer', color: 'var(--primary-color)', maxWidth: '100%' }}>
            <input type="radio" checked style={{ marginTop: '3px', accentColor: 'var(--primary-color)' }} />
            <span>{current}</span>
          </label>
        )}
      </div>
      {allowCustom && (
        <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
          <input
            type="text"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addCustom()
              }
            }}
            placeholder="其他 / 自定义"
            style={{ flex: 1, padding: '7px 10px', fontSize: '12px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
          />
          <button type="button" onClick={addCustom} style={chipButtonStyle(false)}>添加</button>
        </div>
      )}
    </>
  )
  return label ? (
    <FieldShell label={label} hint={hint}>
      {body}
    </FieldShell>
  ) : (
    body
  )
}

/** 数值滑块：用于适合量化的相对指标，可提供刻度快速定位。 */
export function Slider({
  label, value, onChange, min = 0, max = 100, anchors, hint,
}: {
  label: string
  value: number | string
  onChange: (v: number) => void
  min?: number
  max?: number
  anchors?: MechanismAnchor[]
  hint?: string
}) {
  const num = Number(value)
  const safe = Number.isFinite(num) ? Math.max(min, Math.min(max, num)) : min
  return (
    <FieldShell label={label} hint={hint}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span style={{ width: '26px', textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>{min}</span>
        <input
          type="range"
          min={min}
          max={max}
          value={safe}
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ flex: 1, accentColor: 'var(--primary-color)' }}
        />
        <span style={{ width: '34px', textAlign: 'right', fontSize: '12px', color: 'var(--primary-color)', fontWeight: 600 }}>{safe}</span>
        <span style={{ width: '26px', textAlign: 'left', fontSize: '12px', color: 'var(--text-muted)' }}>{max}</span>
      </div>
      {anchors && anchors.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: '4px' }}>
          {anchors.map((anchor) => (
            <button
              key={anchor.value}
              type="button"
              onClick={() => onChange(anchor.value)}
              style={{ ...chipButtonStyle(safe === anchor.value), padding: '3px 10px', fontSize: '11px' }}
            >
              {anchor.value} · {anchor.label}
            </button>
          ))}
        </div>
      )}
    </FieldShell>
  )
}

const orderNavStyle: CSSProperties = {
  padding: '2px 8px',
  borderRadius: '6px',
  border: '1px solid var(--card-border)',
  background: 'transparent',
  color: 'var(--text-main)',
  cursor: 'pointer',
  fontSize: '12px',
  lineHeight: '1.2',
}

/** 优先级排序列表：拖拽或上下按钮调整顺序，可从候选池添加与移除。 */
export function OrderList({
  label, options, value, onChange, hint,
}: {
  label: string
  options: string[]
  value: string[]
  onChange: (v: string[]) => void
  hint?: string
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const ordered = Array.isArray(value) ? value.filter((item) => item !== '') : []
  const pool = options.filter((option) => !ordered.includes(option))

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= ordered.length) return
    const next = [...ordered]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    onChange(next)
  }
  const remove = (index: number) => onChange(ordered.filter((_, i) => i !== index))
  const add = (option: string) => onChange([...ordered, option])

  return (
    <FieldShell label={label} hint={hint}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {ordered.map((item, index) => (
          <div
            key={`${item}_${index}`}
            draggable
            onDragStart={() => setDragIndex(index)}
            onDragOver={(event) => { event.preventDefault(); setOverIndex(index) }}
            onDragEnd={() => { setDragIndex(null); setOverIndex(null) }}
            onDrop={(event) => {
              event.preventDefault()
              if (dragIndex !== null) move(dragIndex, index)
              setDragIndex(null)
              setOverIndex(null)
            }}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 10px', borderRadius: '8px',
              border: `1px solid ${overIndex === index ? 'var(--primary-color)' : 'var(--card-border)'}`,
              background: dragIndex === index ? 'color-mix(in srgb, var(--primary-color) 10%, transparent)' : 'var(--ws-surface-bg)',
              cursor: 'grab', fontSize: '12px', color: 'var(--text-main)',
            }}
          >
            <span style={{ color: 'var(--text-muted)', minWidth: '18px' }}>{index + 1}</span>
            <span style={{ flex: 1 }}>{item}</span>
            <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} style={{ ...orderNavStyle, opacity: index === 0 ? 0.4 : 1 }}>↑</button>
            <button type="button" onClick={() => move(index, index + 1)} disabled={index === ordered.length - 1} style={{ ...orderNavStyle, opacity: index === ordered.length - 1 ? 0.4 : 1 }}>↓</button>
            <button type="button" onClick={() => remove(index)} style={{ ...orderNavStyle, color: 'var(--danger-color)' }}>×</button>
          </div>
        ))}
        {ordered.length === 0 && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>尚未排序，可从下方候选池添加事项。</span>}
      </div>
      {pool.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
          {pool.map((option) => (
            <button key={option} type="button" onClick={() => add(option)} style={chipButtonStyle(false)}>+ {option}</button>
          ))}
        </div>
      )}
    </FieldShell>
  )
}

/** 结构化记录列表编辑器：每条记录包含若干子字段，可新增与删除。 */
export function RecordEditor({
  title, records, fields, onChange, addLabel = '添加一条', emptyHint = '暂无记录，点击上方添加。',
}: {
  title: string
  records: Record<string, any>[]
  fields: RecordSubFieldDef[]
  onChange: (records: Record<string, any>[]) => void
  addLabel?: string
  emptyHint?: string
}) {
  const update = (index: number, fieldKey: string, value: any) => {
    onChange(records.map((record, i) => (i === index ? { ...record, [fieldKey]: value } : record)))
  }
  const add = () => {
    const record: Record<string, any> = { id: `rec_${Date.now().toString(36)}` }
    for (const sub of fields) record[sub.key] = sub.type === 'tags' ? [] : ''
    onChange([...records, record])
  }
  const remove = (index: number) => onChange(records.filter((_, i) => i !== index))

  return (
    <div style={{ border: '1px solid var(--card-border)', borderRadius: '8px', padding: '16px', background: 'rgba(128,128,128,0.06)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <h4 style={{ margin: 0, fontSize: '14px', color: 'var(--text-main)' }}>{title}</h4>
        <button type="button" onClick={add} style={{ padding: '6px 12px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>{addLabel}</button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {records.map((record, index) => (
          <div key={record.id || index} style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '12px', borderRadius: '6px', border: '1px solid var(--card-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => remove(index)} style={{ padding: '6px 10px', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger-color)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>删除</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              {fields.map((sub) => {
                const value = record[sub.key]
                if (sub.type === 'textarea') {
                  return (
                    <div key={sub.key} style={{ gridColumn: '1 / -1' }}>
                      <TextArea label={sub.label} value={value ?? ''} onChange={(v) => update(index, sub.key, v)} placeholder={sub.placeholder} rows={2} />
                    </div>
                  )
                }
                if (sub.type === 'select') {
                  return (
                    <div key={sub.key} style={{ gridColumn: '1 / -1' }}>
                      <RadioPicker label={sub.label} options={sub.options || []} value={value ?? ''} onChange={(v) => update(index, sub.key, v)} allowCustom={false} />
                    </div>
                  )
                }
                if (sub.type === 'tags') {
                  return (
                    <div key={sub.key} style={{ gridColumn: '1 / -1' }}>
                      <MultiPicker label={sub.label} options={sub.options || []} selected={Array.isArray(value) ? value : []} onChange={(v) => update(index, sub.key, v)} />
                    </div>
                  )
                }
                return <TextField key={sub.key} label={sub.label} value={value ?? ''} onChange={(v) => update(index, sub.key, v)} placeholder={sub.placeholder} />
              })}
            </div>
          </div>
        ))}
        {records.length === 0 && <span style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>{emptyHint}</span>}
      </div>
    </div>
  )
}
