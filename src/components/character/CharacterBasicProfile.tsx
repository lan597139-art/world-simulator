/**
 * 人物种子编辑器 · 基础档案表单。
 *
 * 按「基础填写」模块的分组组织：人物类型 → 身份识别 → 社会坐标 → 外在形象 →
 * 教育与知识背景 → 家庭与成长背景 → 人物简介 → 背景备注 → 其他基础信息。
 *
 * 交互规则：
 * - 单选使用标签组 / 下拉，多选使用可搜索、可取消的标签组；
 * - 所有选项组都支持自定义新增，自定义项作为独立数据保留；
 * - 可折叠分组：人物形象与各分组全部默认收起；
 * - 多条记录（教育经历、家庭成员、语言、常用物品、组织）各自独立成条，
 *   不塞进同一个文本框；
 * - 字段全部可留空，除人物名称外不强制填写。
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  APPEARANCE_TAG_OPTIONS,
  AURA_TAG_OPTIONS,
  BODY_FEATURE_OPTIONS,
  BODY_SHAPE_OPTIONS,
  BODY_TAG_OPTIONS,
  CHARACTER_ROLE_OPTIONS,
  CHARACTER_STATUS_OPTIONS,
  CHARACTER_TYPE_OPTIONS,
  CLOTHING_STYLE_OPTIONS,
  DEGREE_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  EDUCATION_TYPE_OPTIONS,
  EYE_COLOR_OPTIONS,
  EYE_SHAPE_OPTIONS,
  FAMILY_STRUCTURE_OPTIONS,
  GROWTH_ENVIRONMENT_OPTIONS,
  HABIT_OPTIONS,
  HAIR_COLOR_OPTIONS,
  HAIRSTYLE_OPTIONS,
  HOBBY_OPTIONS,
  INFO_VISIBILITY_OPTIONS,
  LANGUAGE_PROFICIENCY_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  ORG_JOIN_STATUS_OPTIONS,
  ORG_TYPE_OPTIONS,
  PROFESSION_FANTASY_OPTIONS,
  PROFESSION_REAL_OPTIONS,
  PROFESSION_STATUS_OPTIONS,
  QUALIFICATION_FANTASY_OPTIONS,
  QUALIFICATION_REAL_OPTIONS,
  SKIN_COLOR_OPTIONS,
  SOCIAL_IDENTITY_OPTIONS,
  SPECIAL_IDENTITY_OPTIONS,
  SPECIES_OPTIONS,
  STUDY_STATUS_OPTIONS,
  VOICE_TYPE_OPTIONS,
  WORLD_BINDING_OPTIONS,
  type BasicProfile,
} from '../../character/basicProfile'
import { listLocations, listOrganizations } from '../../api/structure'
import { resolveMediaUrl } from '../../api/media'
import CharacterRelationsProfile from './CharacterRelationsProfile'
import { normalizeRelations, type RelationRecord } from '../../character/relationships'

export interface CharacterBasicProfileProps {
  data: BasicProfile
  onFieldChange: (key: string, value: any) => void
  allWorlds: any[]
  selectedWorldId: string
  onWorldChange: (worldId: string) => void
  currentWorldId?: string
  onPersonaTypeChange: (value: 'npc' | 'self') => void
  onUploadAvatar: (file?: File) => void | Promise<void>
  onRemoveAvatar: () => void
  onUploadPortraits: (files?: FileList | null) => void | Promise<void>
  onRemovePortrait: (url: string) => void
  mediaBusy: boolean
  mediaError: string
  onPreview: (urls: string[], index: number) => void
}

// =====================================================================
// 基础控件
// =====================================================================

function FieldShell({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
      <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>{label}</label>
      {children}
      {hint && <small style={{ fontSize: '10px', color: 'var(--text-muted)', lineHeight: 1.4 }}>{hint}</small>}
    </div>
  )
}

function TextField({
  label, value, onChange, placeholder, hint, suggestions,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  hint?: string
  suggestions?: { id: string; name: string }[]
}) {
  const listId = `basic-list-${label}`
  return (
    <FieldShell label={label} hint={hint}>
      <input
        type="text"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        list={suggestions && suggestions.length ? listId : undefined}
        style={{ width: '100%', padding: '9px 12px', fontSize: '13px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
      />
      {suggestions && suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((item) => (
            <option key={item.id} value={item.name} />
          ))}
        </datalist>
      )}
    </FieldShell>
  )
}

function TextArea({
  label, value, onChange, placeholder, hint, rows = 3,
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string; rows?: number }) {
  return (
    <FieldShell label={label} hint={hint}>
      <textarea
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={rows}
        style={{ width: '100%', padding: '9px 12px', fontSize: '13px', resize: 'vertical', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
      />
    </FieldShell>
  )
}

function NumberField({
  label, value, onChange, placeholder, hint,
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string }) {
  return (
    <FieldShell label={label} hint={hint}>
      <input
        type="number"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        style={{ width: '100%', padding: '9px 12px', fontSize: '13px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
      />
    </FieldShell>
  )
}

function SelectField({
  label, value, options, onChange, placeholder, hint, allowCustom = false,
}: {
  label: string
  value: string
  options: string[]
  onChange: (v: string) => void
  placeholder?: string
  hint?: string
  allowCustom?: boolean
}) {
  const [custom, setCustom] = useState('')
  return (
    <FieldShell label={label} hint={hint}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <select
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          style={{ width: '100%', padding: '9px 12px', fontSize: '13px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
        >
          <option value="">{placeholder || '未选择'}</option>
          {options.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
          {value && !options.includes(value) && (
            <option value={value}>{value}（自定义）</option>
          )}
        </select>
        {allowCustom && (
          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type="text"
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              placeholder="自定义选项"
              style={{ flex: 1, padding: '7px 10px', fontSize: '12px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
            />
            <button
              type="button"
              onClick={() => {
                const next = custom.trim()
                if (!next) return
                onChange(next)
                setCustom('')
              }}
              style={chipButtonStyle(false)}
            >
              添加
            </button>
          </div>
        )}
      </div>
    </FieldShell>
  )
}

/**
 * 关联型文本框：优先从世界已有资料中选择（保留关联 ID），也允许手动输入
 * 自定义名称。输入内容与已有资料完全匹配时自动写回该资料的 ID。
 */
function ReferenceField({
  label, valueName, options, onChange, placeholder, hint,
}: {
  label: string
  valueName: string
  options: { id: string; name: string }[]
  onChange: (id: string, name: string) => void
  placeholder?: string
  hint?: string
}) {
  const listId = `basic-ref-${label}`
  return (
    <FieldShell label={label} hint={hint}>
      <input
        type="text"
        value={valueName ?? ''}
        onChange={(event) => {
          const text = event.target.value
          const hit = options.find((item) => item.name === text)
          onChange(hit ? hit.id : '', text)
        }}
        placeholder={placeholder}
        list={options.length ? listId : undefined}
        style={{ width: '100%', padding: '9px 12px', fontSize: '13px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
      />
      {options.length > 0 && (
        <datalist id={listId}>
          {options.map((item) => (
            <option key={item.id} value={item.name} />
          ))}
        </datalist>
      )}
    </FieldShell>
  )
}

const chipBaseStyle: CSSProperties = {
  padding: '6px 13px',
  borderRadius: '20px',
  fontSize: '12px',
  cursor: 'pointer',
  transition: 'all 0.2s',
  border: '1px solid var(--card-border)',
  background: 'transparent',
  color: 'var(--text-muted)',
}

function chipButtonStyle(active: boolean): CSSProperties {
  return {
    ...chipBaseStyle,
    borderColor: active ? 'var(--primary-color)' : 'var(--card-border)',
    background: active ? 'rgba(128, 128, 128, 0.16)' : 'transparent',
    color: active ? 'var(--primary-color)' : 'var(--text-muted)',
  }
}

function TagPicker({
  label, options, selected, onChange, allowCustom = true, hint, placeholder,
}: {
  label: string
  options: string[]
  selected: string[]
  onChange: (v: string[]) => void
  allowCustom?: boolean
  hint?: string
  placeholder?: string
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

function RadioPicker({
  label, options, value, onChange, allowCustom = true, hint,
}: {
  label: string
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
  return (
    <FieldShell label={label} hint={hint}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 16px' }}>
        {options.map((option) => (
          <label key={option} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', color: 'var(--text-main)' }}>
            <input type="radio" checked={current === option} onChange={() => onChange(option)} style={{ accentColor: 'var(--primary-color)' }} />
            {option}
          </label>
        ))}
        {isCustom && (
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', color: 'var(--primary-color)' }}>
            <input type="radio" checked style={{ accentColor: 'var(--primary-color)' }} />
            {current}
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
            placeholder="自定义选项"
            style={{ flex: 1, padding: '7px 10px', fontSize: '12px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
          />
          <button type="button" onClick={addCustom} style={chipButtonStyle(false)}>添加</button>
        </div>
      )}
    </FieldShell>
  )
}

function FieldGrid({ columns = 2, children }: { columns?: number; children: ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: '16px' }}>
      {children}
    </div>
  )
}

function Section({
  title, subtitle, hint, defaultOpen = false, children,
}: {
  title: string
  subtitle?: string
  hint?: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        style={{
          width: '100%', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: '12px', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
          <strong style={{ fontSize: '14px', color: 'var(--text-main)' }}>{title}</strong>
          {subtitle && <small style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{subtitle}</small>}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          {hint && <small style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{hint}</small>}
          <span style={{ fontSize: '12px', color: 'var(--primary-color)' }}>{open ? '收起 ▲' : '展开 ▼'}</span>
        </span>
      </button>
      {open && (
        <div style={{ padding: '4px 20px 20px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {children}
        </div>
      )}
    </section>
  )
}

/** 多条记录编辑器外壳。 */
function RecordList({
  label, items, onAdd, onRemove, renderItem, addLabel, hint,
}: {
  label: string
  items: Record<string, any>[]
  onAdd: () => void
  onRemove: (index: number) => void
  renderItem: (item: Record<string, any>, index: number) => ReactNode
  addLabel: string
  hint?: string
}) {
  return (
    <FieldShell label={label} hint={hint}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {items.length === 0 && (
          <div style={{ padding: '12px 14px', borderRadius: '8px', border: '1px dashed var(--card-border)', color: 'var(--text-muted)', fontSize: '12px' }}>
            暂无记录，点击下方按钮添加。
          </div>
        )}
        {items.map((item, index) => (
          <div key={index} style={{ padding: '14px', borderRadius: '10px', border: '1px solid var(--card-border)', background: 'color-mix(in srgb, var(--ws-surface-bg) 60%, transparent)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '12px', color: 'var(--text-main)' }}>记录 {index + 1}</strong>
              <button type="button" onClick={() => onRemove(index)} style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '13px' }}>移除</button>
            </div>
            {renderItem(item, index)}
          </div>
        ))}
        <button type="button" onClick={onAdd} style={{ alignSelf: 'flex-start', padding: '7px 14px', borderRadius: '8px', border: '1px dashed var(--card-border)', background: 'transparent', color: 'var(--primary-color)', cursor: 'pointer', fontSize: '12px' }}>
          ＋ {addLabel}
        </button>
      </div>
    </FieldShell>
  )
}

// =====================================================================
// 组织 / 地点引用
// =====================================================================

function useWorldReferences(worldId: string) {
  const [organizations, setOrganizations] = useState<{ id: string; name: string }[]>([])
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    if (!worldId) {
      setOrganizations([])
      setLocations([])
      return
    }
    let alive = true
    Promise.all([
      listOrganizations(worldId).catch(() => [] as any[]),
      listLocations(worldId).catch(() => [] as any[]),
    ])
      .then(([orgRows, locationRows]) => {
        if (!alive) return
        setOrganizations((orgRows || []).map((row: any) => ({ id: row.id, name: row.name })))
        setLocations((locationRows || []).map((row: any) => ({ id: row.id, name: row.name })))
      })
      .catch(() => {
        if (!alive) return
        setOrganizations([])
        setLocations([])
      })
    return () => {
      alive = false
    }
  }, [worldId])

  return { organizations, locations }
}

// =====================================================================
// 主组件
// =====================================================================

export default function CharacterBasicProfile({
  data, onFieldChange, allWorlds, selectedWorldId, onWorldChange, currentWorldId,
  onPersonaTypeChange,
  onUploadAvatar, onRemoveAvatar, onUploadPortraits, onRemovePortrait, mediaBusy, mediaError, onPreview,
}: CharacterBasicProfileProps) {
  const { organizations, locations } = useWorldReferences(selectedWorldId)
  const avatarInputRef = useRef<HTMLInputElement | null>(null)
  const portraitsInputRef = useRef<HTMLInputElement | null>(null)
  const portraits: string[] = Array.isArray(data.portraits) ? data.portraits : []
  const [visualsOpen, setVisualsOpen] = useState(false)
  const update = (key: string, value: any) => onFieldChange(key, value)

  // 所属世界：世界 ID 由页面顶层状态承载，绑定方式由世界选择推导并同步，
  // 避免「世界选择」与「绑定方式」两个控件互相脱节。
  const deriveWorldBinding = (id: string) => {
    if (!id) return WORLD_BINDING_OPTIONS[0]
    return id === (currentWorldId || '') ? WORLD_BINDING_OPTIONS[1] : WORLD_BINDING_OPTIONS[2]
  }
  const applyWorld = (id: string) => {
    onWorldChange(id)
    update('worldBinding', deriveWorldBinding(id))
  }
  const worldBinding = data.worldBinding || deriveWorldBinding(selectedWorldId)

  const characterType = data.characterType || ''
  const handleCharacterType = (value: string) => {
    onFieldChange('characterType', value)
    onPersonaTypeChange(value === 'AI伴侣自我人物（我）' ? 'self' : 'npc')
  }

  // 组织记录的增删改
  const orgs: Record<string, any>[] = Array.isArray(data.orgs) ? data.orgs : []
  const addOrg = () => update('orgs', [...orgs, { id: '', name: '', type: '', position: '', joinStatus: '在职', joinedAt: '' }])
  const updateOrg = (index: number, key: string, value: any) => {
    const next = orgs.map((item, i) => (i === index ? { ...item, [key]: value } : item))
    update('orgs', next)
  }
  const removeOrg = (index: number) => update('orgs', orgs.filter((_, i) => i !== index))

  // 教育经历
  const educations: Record<string, any>[] = Array.isArray(data.educationExperiences) ? data.educationExperiences : []
  const addEducation = () => update('educationExperiences', [...educations, { institution: '', educationType: '', major: '', studyStatus: '', enrollTime: '', graduateTime: '', note: '' }])
  const updateEducation = (index: number, key: string, value: any) => {
    update('educationExperiences', educations.map((item, i) => (i === index ? { ...item, [key]: value } : item)))
  }
  const removeEducation = (index: number) => update('educationExperiences', educations.filter((_, i) => i !== index))

  // 语言能力
  const languages: Record<string, any>[] = Array.isArray(data.languages) ? data.languages : []
  const addLanguage = () => update('languages', [...languages, { name: '', proficiency: '流利', scenario: '', canReadWrite: false }])
  const updateLanguage = (index: number, key: string, value: any) => {
    update('languages', languages.map((item, i) => (i === index ? { ...item, [key]: value } : item)))
  }
  const removeLanguage = (index: number) => update('languages', languages.filter((_, i) => i !== index))

  // 人物关系：统一数据源，存放于 `basic_profile.relationships`
  // 03 RN / 03 IN / 06 的关系信息都引用这里，不再各自维护一份。
  const relations: RelationRecord[] = normalizeRelations(data.relationships)
  const updateRelations = (next: RelationRecord[]) => update('relationships', next)

  // 常用物品
  const commonItems: Record<string, any>[] = Array.isArray(data.commonItems) ? data.commonItems : []
  const addCommonItem = () => update('commonItems', [...commonItems, { name: '', type: '', carry: true, specialMeaning: false, note: '' }])
  const updateCommonItem = (index: number, key: string, value: any) => {
    update('commonItems', commonItems.map((item, i) => (i === index ? { ...item, [key]: value } : item)))
  }
  const removeCommonItem = (index: number) => update('commonItems', commonItems.filter((_, i) => i !== index))

  const professionOptions = useMemo(() => [...PROFESSION_REAL_OPTIONS, ...PROFESSION_FANTASY_OPTIONS], [])
  const qualificationOptions = useMemo(() => [...QUALIFICATION_REAL_OPTIONS, ...QUALIFICATION_FANTASY_OPTIONS], [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* 人物形象：头像与立绘 */}
      <div className="glass-card cm-card">
        <div className="cm-head">
          <div>
            <span className="cm-eyebrow">Character visuals</span>
            <h3>人物形象</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', justifyContent: 'flex-end' }}>
            <span className="cm-hint">头像用于列表与关联作品识别；立绘可保存多张设定图。</span>
            <button
              type="button"
              onClick={() => setVisualsOpen((v) => !v)}
              aria-expanded={visualsOpen}
              style={{ border: 'none', background: 'transparent', color: 'var(--primary-color)', cursor: 'pointer', fontSize: '12px', padding: 0, flexShrink: 0 }}
            >
              {visualsOpen ? '收起 ▲' : '展开 ▼'}
            </button>
          </div>
        </div>
        {visualsOpen && (
          <>
            <div className="cm-layout">
          <div className="cm-avatar-block">
            <button type="button" className="cm-avatar-preview" onClick={() => data.avatar && onPreview([data.avatar], 0)} aria-label="预览人物头像">
              {data.avatar ? <img src={resolveMediaUrl(data.avatar)} alt="人物头像" /> : <span>{(data.name || '?').slice(0, 1)}</span>}
            </button>
            <div className="cm-actions">
              <input ref={avatarInputRef} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void onUploadAvatar(file) }} />
              <button type="button" className="cm-button" disabled={mediaBusy} onClick={() => avatarInputRef.current?.click()}>上传头像</button>
              {data.avatar && <button type="button" className="cm-text-button" onClick={onRemoveAvatar}>移除</button>}
            </div>
          </div>
          <div className="cm-portrait-block">
            <div className="cm-portrait-grid">
              {portraits.map((url, index) => (
                <div className="cm-portrait" key={url}>
                  <button type="button" className="cm-portrait-image" title="预览立绘" onClick={() => onPreview(portraits, index)}>
                    <img src={resolveMediaUrl(url)} alt="人物立绘" />
                  </button>
                  <button type="button" className="cm-portrait-remove" title="移除这张立绘" onClick={() => onRemovePortrait(url)}>×</button>
                </div>
              ))}
              <button type="button" className="cm-portrait-add" disabled={mediaBusy} onClick={() => portraitsInputRef.current?.click()}>
                <span>＋</span>
                <small>{mediaBusy ? '上传中…' : '添加立绘'}</small>
              </button>
            </div>
            <input ref={portraitsInputRef} type="file" accept="image/*" multiple hidden onChange={(event) => { const files = event.target.files; event.target.value = ''; void onUploadPortraits(files) }} />
          </div>
        </div>
            {mediaError && <div className="cm-error">图片上传失败：{mediaError}</div>}
          </>
        )}
      </div>

      {/* 1. 人物类型 */}
      <Section title="1 · 人物类型" subtitle="创作与系统用途分类，不直接决定性格、能力或剧情地位">
        <RadioPicker
          label="人物类型"
          options={CHARACTER_TYPE_OPTIONS}
          value={characterType}
          onChange={handleCharacterType}
          hint="「AI伴侣自我人物（我）」将作为 AI 伴侣互动中的「你」，每个世界最多一个。"
        />
      </Section>

      {/* 2.1 身份识别 */}
      <Section title="2.1 · 身份识别" subtitle="名称、别名、编号、头像、标签与状态">
        <FieldGrid columns={2}>
          <TextField label="人物名称（必填）" value={data.name} onChange={(v) => update('name', v)} placeholder="例如：张三" />
          <TextField label="人物编号" value={data.code} onChange={(v) => update('code', v)} placeholder="系统生成，可手动修改" />
          <TextField label="人物头像 URL（也可直接填写）" value={data.avatar} onChange={(v) => update('avatar', v)} placeholder="图片链接" />
          <TagPicker label="别名 / 昵称" options={[]} selected={data.aliases} onChange={(v) => update('aliases', v)} placeholder="常用名、昵称、化名、称号" />
          <TagPicker label="人物简介标签" options={[]} selected={data.profileTags} onChange={(v) => update('profileTags', v)} hint="用于快速识别人物特点，可自由填写。" />
        </FieldGrid>
        <RadioPicker label="人物状态" options={CHARACTER_STATUS_OPTIONS} value={data.status} onChange={(v) => update('status', v)} />
      </Section>

      {/* 2.2 基本属性 */}
      <Section title="2.2 · 基本属性" subtitle="物种、年龄、性别与婚恋状态">
        <FieldGrid columns={2}>
          <SelectField label="物种" options={SPECIES_OPTIONS} value={data.species} onChange={(v) => update('species', v)} allowCustom placeholder="选择或自定义物种" />
          <TextField label="具体种族" value={data.race} onChange={(v) => update('race', v)} placeholder="如：青云宗内门弟子" />
          <TextField label="血统来源" value={data.bloodline} onChange={(v) => update('bloodline', v)} placeholder="血脉、传承来源" />
          <TextField label="混血构成" value={data.mixedBlood} onChange={(v) => update('mixedBlood', v)} placeholder="如：人族 / 龙族" />
          <TextField label="物种特殊说明" value={data.speciesNote} onChange={(v) => update('speciesNote', v)} placeholder="种族相关的特殊设定" />
        </FieldGrid>
        <FieldGrid columns={4}>
          <NumberField label="实际年龄" value={data.actualAge} onChange={(v) => update('actualAge', v)} placeholder="数字" />
          <SelectField label="年龄单位" options={['岁', '月', '天']} value={data.ageUnit} onChange={(v) => update('ageUnit', v)} allowCustom placeholder="选择或自定义单位" />
          <NumberField label="外表年龄" value={data.apparentAge} onChange={(v) => update('apparentAge', v)} placeholder="数字" />
          <SelectField label="年龄阶段" options={['婴幼年', '少年', '青年', '壮年', '中年', '老年', '不适用', '未知']} value={data.ageStage} onChange={(v) => update('ageStage', v)} allowCustom placeholder="选择或自定义阶段" />
          <TextField label="出生日期 / 出生年份" value={data.birthDate} onChange={(v) => update('birthDate', v)} placeholder="如：公元前 1024 年" />
          <TextField label="生日" value={data.birthday} onChange={(v) => update('birthday', v)} placeholder="如：三月初三" />
          <TextField label="预估寿命" value={data.expectedLifespan} onChange={(v) => update('expectedLifespan', v)} placeholder="如：三百年" />
          <TextField label="当前生命阶段" value={data.lifeStage} onChange={(v) => update('lifeStage', v)} placeholder="补充说明" />
        </FieldGrid>
        <FieldGrid columns={2}>
          <SelectField label="性别" options={['男', '女', '非二元', '无性别', '未知']} value={data.gender} onChange={(v) => update('gender', v)} allowCustom placeholder="选择或自定义" />
          <TextField label="生理性别（选填）" value={data.biologicalSex} onChange={(v) => update('biologicalSex', v)} placeholder="不默认推断" />
          <TextField label="性别认同（选填）" value={data.genderIdentity} onChange={(v) => update('genderIdentity', v)} placeholder="不默认推断" />
          <TextField label="性别表现（选填）" value={data.genderPresentation} onChange={(v) => update('genderPresentation', v)} placeholder="不默认推断" />
          <TextField label="称谓 / 代词（选填）" value={data.pronouns} onChange={(v) => update('pronouns', v)} placeholder="如：他 / 她 / 其" />
        </FieldGrid>
        <FieldGrid columns={2}>
          <SelectField label="婚恋状态" options={MARITAL_STATUS_OPTIONS} value={data.maritalStatus} onChange={(v) => update('maritalStatus', v)} allowCustom placeholder="选择或自定义状态" />
          <TextField label="配偶 / 伴侣" value={data.spouse} onChange={(v) => update('spouse', v)} placeholder="优先从人物库选择" />
        </FieldGrid>
        <p style={{ margin: '0', fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
          亲密关系与家庭成员统一在下方「人物关系」中记录，此处不再重复填写，避免与 03、06 的关系信息冲突。
        </p>
      </Section>

      {/* 3.1 所属世界 */}
      <Section title="3 · 社会坐标" subtitle="所属世界、出生居住地、国家地区、组织、身份与职业">
        <FieldGrid columns={2}>
          <RadioPicker
            label="所属世界"
            options={WORLD_BINDING_OPTIONS}
            value={worldBinding}
            onChange={(v) => {
              if (v === WORLD_BINDING_OPTIONS[0]) applyWorld('')
              else if (v === WORLD_BINDING_OPTIONS[1] && currentWorldId) applyWorld(currentWorldId)
              else update('worldBinding', v)
            }}
            hint="绑定世界后，国家、地区、组织等选项优先读取该世界资料。"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>选择世界</label>
            <select
              value={selectedWorldId}
              onChange={(event) => applyWorld(event.target.value)}
              style={{ width: '100%', padding: '9px 12px', fontSize: '13px', outline: 'none', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)', color: 'var(--text-main)' }}
            >
              <option value="">无（独立存在，不绑定世界）</option>
              {allWorlds.map((world) => (
                <option key={world.id} value={world.id}>{world.name}</option>
              ))}
            </select>
            {currentWorldId && <small style={{ fontSize: '10px', color: 'var(--text-muted)' }}>当前世界：{allWorlds.find((world) => world.id === currentWorldId)?.name || currentWorldId}</small>}
          </div>
        </FieldGrid>

        <h4 style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-main)' }}>出生与居住地</h4>
        <FieldGrid columns={3}>
          <TextField label="出生地 · 国家 / 地区" value={data.birthCountry} onChange={(v) => update('birthCountry', v)} placeholder="可留空" />
          <TextField label="出生地 · 城市 / 地点" value={data.birthCity} onChange={(v) => update('birthCity', v)} placeholder="可留空" />
          <TextField label="出生地 · 具体地点" value={data.birthDetail} onChange={(v) => update('birthDetail', v)} placeholder="可留空" suggestions={locations} />
          <TextField label="当前所在地 · 国家 / 地区" value={data.currentCountry} onChange={(v) => update('currentCountry', v)} placeholder="可留空" />
          <TextField label="当前所在地 · 城市 / 地点" value={data.currentCity} onChange={(v) => update('currentCity', v)} placeholder="可留空" />
          <TextField label="当前所在地 · 具体地点" value={data.currentDetail} onChange={(v) => update('currentDetail', v)} placeholder="可从世界地点中选择或自定义" suggestions={locations} />
        </FieldGrid>

        <h4 style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-main)' }}>国家 / 地区</h4>
        <FieldGrid columns={2}>
          <TagPicker label="国籍 / 归属地区" options={[]} selected={data.nationalities} onChange={(v) => update('nationalities', v)} />
          <TextField label="出身地区" value={data.originRegion} onChange={(v) => update('originRegion', v)} placeholder="选填" />
          <TagPicker label="长期居住地区" options={[]} selected={data.residenceRegions} onChange={(v) => update('residenceRegions', v)} />
          <TagPicker label="其他特殊归属" options={[]} selected={data.specialAffiliation} onChange={(v) => update('specialAffiliation', v)} />
        </FieldGrid>

        <RecordList
          label="所属组织"
          items={orgs}
          onAdd={addOrg}
          onRemove={removeOrg}
          addLabel="添加组织"
          hint="优先关联世界中已有组织资料，组织名称与职位分开保存。"
          renderItem={(item, index) => (
            <FieldGrid columns={3}>
              <ReferenceField label="组织名称" valueName={item.name} options={organizations} onChange={(id, name) => { updateOrg(index, 'id', id); updateOrg(index, 'name', name) }} placeholder="从世界组织中选择或自定义" />
              <SelectField label="组织类型" options={ORG_TYPE_OPTIONS} value={item.type} onChange={(v) => updateOrg(index, 'type', v)} allowCustom placeholder="选择类型" />
              <TextField label="组织中的职位" value={item.position} onChange={(v) => updateOrg(index, 'position', v)} placeholder="如：内门弟子" />
              <SelectField label="加入状态" options={ORG_JOIN_STATUS_OPTIONS} value={item.joinStatus} onChange={(v) => updateOrg(index, 'joinStatus', v)} allowCustom placeholder="选择或自定义状态" />
              <TextField label="加入时间（选填）" value={item.joinedAt} onChange={(v) => updateOrg(index, 'joinedAt', v)} placeholder="如：开元三年" />
            </FieldGrid>
          )}
        />

        <FieldGrid columns={2}>
          <TagPicker label="社会身份（可多选）" options={SOCIAL_IDENTITY_OPTIONS} selected={data.socialIdentities} onChange={(v) => update('socialIdentities', v)} />
          <TagPicker label="职业（可多选）" options={professionOptions} selected={data.professions} onChange={(v) => update('professions', v)} />
        </FieldGrid>
        <FieldGrid columns={4}>
          <TextField label="主职业" value={data.mainProfession} onChange={(v) => update('mainProfession', v)} placeholder="选填" />
          <TextField label="副职业" value={data.subProfession} onChange={(v) => update('subProfession', v)} placeholder="选填" />
          <TextField label="职业等级 / 职称" value={data.professionLevel} onChange={(v) => update('professionLevel', v)} placeholder="选填" />
          <SelectField label="当前职业状态" options={PROFESSION_STATUS_OPTIONS} value={data.professionStatus} onChange={(v) => update('professionStatus', v)} allowCustom placeholder="选择或自定义状态" />
        </FieldGrid>
        <SelectField label="人物定位" options={CHARACTER_ROLE_OPTIONS} value={data.role} onChange={(v) => update('role', v)} allowCustom placeholder="选择或自定义人物定位" hint="创作层面的定位，不等同于世界内的社会身份。" />
      </Section>

      {/* 4. 外在形象 */}
      <Section title="4 · 外在形象" subtitle="可被观察到的外在特征，保留自由描述补充">
        <FieldGrid columns={2}>
          <TagPicker label="外貌印象" options={APPEARANCE_TAG_OPTIONS} selected={data.appearanceTags} onChange={(v) => update('appearanceTags', v)} />
          <TagPicker label="体型特征" options={BODY_TAG_OPTIONS} selected={data.bodyTags} onChange={(v) => update('bodyTags', v)} />
        </FieldGrid>
        <FieldGrid columns={4}>
          <NumberField label="身高" value={data.height} onChange={(v) => update('height', v)} placeholder="cm" />
          <NumberField label="体重" value={data.weight} onChange={(v) => update('weight', v)} placeholder="kg" />
          <SelectField label="体态特征" options={BODY_SHAPE_OPTIONS} value={data.bodyShape} onChange={(v) => update('bodyShape', v)} allowCustom placeholder="选择或自定义" />
          <SelectField label="肤色" options={SKIN_COLOR_OPTIONS} value={data.skinColor} onChange={(v) => update('skinColor', v)} allowCustom placeholder="选择或自定义" />
        </FieldGrid>
        <FieldGrid columns={2}>
          <SelectField label="发型" options={HAIRSTYLE_OPTIONS} value={data.hairstyle} onChange={(v) => update('hairstyle', v)} allowCustom placeholder="选择或自定义" />
          <SelectField label="发色" options={HAIR_COLOR_OPTIONS} value={data.hairColor} onChange={(v) => update('hairColor', v)} allowCustom placeholder="选择或自定义" />
          <SelectField label="眼型" options={EYE_SHAPE_OPTIONS} value={data.eyeShape} onChange={(v) => update('eyeShape', v)} allowCustom placeholder="选择或自定义" />
          <SelectField label="眼色" options={EYE_COLOR_OPTIONS} value={data.eyeColor} onChange={(v) => update('eyeColor', v)} allowCustom placeholder="选择或自定义" />
        </FieldGrid>
        <TagPicker label="显著身体特征" options={BODY_FEATURE_OPTIONS} selected={data.bodyFeatures} onChange={(v) => update('bodyFeatures', v)} />
        <TagPicker label="穿着风格" options={CLOTHING_STYLE_OPTIONS} selected={data.clothingStyles} onChange={(v) => update('clothingStyles', v)} />
        <FieldGrid columns={2}>
          <TextField label="常用服装" value={data.usualClothing} onChange={(v) => update('usualClothing', v)} placeholder="选填" />
          <TextField label="标志性配饰" value={data.signatureAccessories} onChange={(v) => update('signatureAccessories', v)} placeholder="选填" />
          <TextField label="武器 / 随身物品" value={data.weaponsItems} onChange={(v) => update('weaponsItems', v)} placeholder="选填" />
          <TextField label="特殊装备" value={data.specialEquipment} onChange={(v) => update('specialEquipment', v)} placeholder="选填" />
        </FieldGrid>
        <TagPicker label="整体气质（外在观感）" options={AURA_TAG_OPTIONS} selected={data.auraTags} onChange={(v) => update('auraTags', v)} hint="仅描述外在观感，不用于判定内在性格或人格动力。" />
        <FieldGrid columns={2}>
          <TagPicker label="声音类型" options={VOICE_TYPE_OPTIONS} selected={data.voiceTypes} onChange={(v) => update('voiceTypes', v)} />
          <TextField label="音色描述" value={data.voiceDesc} onChange={(v) => update('voiceDesc', v)} placeholder="选填" />
          <TextField label="说话速度" value={data.speakingSpeed} onChange={(v) => update('speakingSpeed', v)} placeholder="如：缓慢、干脆" />
          <TextField label="口音 / 方言" value={data.accent} onChange={(v) => update('accent', v)} placeholder="选填" />
          <TextField label="常用语气" value={data.commonTone} onChange={(v) => update('commonTone', v)} placeholder="选填" />
          <TextField label="特殊发声方式" value={data.specialVoice} onChange={(v) => update('specialVoice', v)} placeholder="选填" />
        </FieldGrid>
        <TextArea
          label="外貌补充描述"
          value={data.appearance}
          onChange={(v) => update('appearance', v)}
          placeholder="整体外观的第一印象、最易被注意到的特征、标签难以表达的细节、特殊种族或世界观相关的身体特征。"
          rows={4}
        />
      </Section>

      {/* 5. 教育与知识背景 */}
      <Section title="5 · 教育与知识背景" subtitle="教育经历、学历学位、职业资质与语言能力">
        <RecordList
          label="教育经历"
          items={educations}
          onAdd={addEducation}
          onRemove={removeEducation}
          addLabel="添加教育经历"
          hint="每条经历单独保存，不合并进同一文本框。"
          renderItem={(item, index) => (
            <FieldGrid columns={3}>
              <TextField label="院校 / 机构名称" value={item.institution} onChange={(v) => updateEducation(index, 'institution', v)} placeholder="如：青云宗" />
              <SelectField label="教育类型" options={EDUCATION_TYPE_OPTIONS} value={item.educationType} onChange={(v) => updateEducation(index, 'educationType', v)} allowCustom placeholder="选择类型" />
              <TagPicker label="专业 / 学习方向" options={[]} selected={item.major ? [item.major] : []} onChange={(v) => updateEducation(index, 'major', v.join('、'))} />
              <SelectField label="学习状态" options={STUDY_STATUS_OPTIONS} value={item.studyStatus} onChange={(v) => updateEducation(index, 'studyStatus', v)} allowCustom placeholder="选择或自定义状态" />
              <TextField label="入学时间（选填）" value={item.enrollTime} onChange={(v) => updateEducation(index, 'enrollTime', v)} placeholder="选填" />
              <TextField label="毕业时间（选填）" value={item.graduateTime} onChange={(v) => updateEducation(index, 'graduateTime', v)} placeholder="选填" />
              <TextArea label="补充说明" value={item.note} onChange={(v) => updateEducation(index, 'note', v)} placeholder="选填" rows={2} />
            </FieldGrid>
          )}
        />
        <FieldGrid columns={2}>
          <SelectField label="学历层级" options={EDUCATION_LEVEL_OPTIONS} value={data.educationLevel} onChange={(v) => update('educationLevel', v)} allowCustom placeholder="选择或自定义层级" />
          <SelectField label="学位" options={DEGREE_OPTIONS} value={data.degree} onChange={(v) => update('degree', v)} allowCustom placeholder="选择或自定义学位" />
        </FieldGrid>
        <FieldGrid columns={2}>
          <TagPicker label="资格证书与职业资质" options={qualificationOptions} selected={data.qualifications} onChange={(v) => update('qualifications', v)} />
          <TextField label="资质等级" value={data.qualificationLevel} onChange={(v) => update('qualificationLevel', v)} placeholder="如：高级" />
          <TextField label="认证机构" value={data.qualificationOrg} onChange={(v) => update('qualificationOrg', v)} placeholder="选填" />
          <TextField label="获得时间" value={data.qualificationDate} onChange={(v) => update('qualificationDate', v)} placeholder="选填" />
          <TextField label="证书状态" value={data.qualificationStatus} onChange={(v) => update('qualificationStatus', v)} placeholder="如：有效 / 已失效" />
        </FieldGrid>
        <RecordList
          label="语言能力"
          items={languages}
          onAdd={addLanguage}
          onRemove={removeLanguage}
          addLabel="添加语言"
          renderItem={(item, index) => (
            <FieldGrid columns={3}>
              <TextField label="语言名称" value={item.name} onChange={(v) => updateLanguage(index, 'name', v)} placeholder="可为虚构语言" />
              <SelectField label="熟练程度" options={LANGUAGE_PROFICIENCY_OPTIONS} value={item.proficiency} onChange={(v) => updateLanguage(index, 'proficiency', v)} allowCustom placeholder="选择或自定义程度" />
              <TextField label="使用场景" value={item.scenario} onChange={(v) => updateLanguage(index, 'scenario', v)} placeholder="如：日常 / 书面" />
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--text-main)' }}>
                <input type="checkbox" checked={Boolean(item.canReadWrite)} onChange={(event) => updateLanguage(index, 'canReadWrite', event.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                是否能够读写
              </label>
            </FieldGrid>
          )}
        />
      </Section>

      {/* 6. 家庭与成长背景 */}
      <Section title="6 · 家庭与成长背景" subtitle="基础家庭与成长环境，不展开完整生命经历">
        <FieldGrid columns={2}>
          <SelectField label="家庭结构" options={FAMILY_STRUCTURE_OPTIONS} value={data.familyStructure} onChange={(v) => update('familyStructure', v)} allowCustom placeholder="选择或自定义" />
          <TextField label="主要抚养者" value={data.primaryCaregiver} onChange={(v) => update('primaryCaregiver', v)} placeholder="选填" />
          <TextField label="成长地区" value={data.growthRegion} onChange={(v) => update('growthRegion', v)} placeholder="选填" />
          <TagPicker label="成长环境" options={GROWTH_ENVIRONMENT_OPTIONS} selected={data.growthEnvironment} onChange={(v) => update('growthEnvironment', v)} />
        </FieldGrid>
        <TextArea label="成长环境说明" value={data.growthEnvironmentNote} onChange={(v) => update('growthEnvironmentNote', v)} placeholder="补充说明" rows={2} />
        <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '14px' }}>
          <h4 style={{ margin: '0 0 8px', fontSize: '13px', color: 'var(--text-main)' }}>家庭成员（引用统一关系数据）</h4>
          <p style={{ margin: '0 0 10px', fontSize: '12px', color: 'var(--text-muted)' }}>
            家庭成员在「人物关系」中统一记录，此处仅展示引用结果，不重复填写。
          </p>
          {relations.filter((item) => item.relationType === '亲属' || item.socialRelation === '血缘亲属').length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无家庭成员记录，请在下方「人物关系」中添加。</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {relations
                .filter((item) => item.relationType === '亲属' || item.socialRelation === '血缘亲属')
                .map((item) => (
                  <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12px', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'rgba(128,128,128,0.05)' }}>
                    <strong style={{ color: 'var(--text-main)' }}>{item.name || '未命名'}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>{item.relationType || '亲属'} · {item.relationStatus || '状态未定'}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </Section>

      {/* 人物关系：统一数据源 */}
      <Section title="人物关系 · 统一数据源" subtitle="供 03 核心信任、03 人脉资源、06 当前关系状态引用">
        <CharacterRelationsProfile relations={relations} onChange={updateRelations} />
      </Section>

      {/* 7. 人物简介 */}
      <Section title="7 · 人物简介" subtitle="一段话概述基本身份与整体形象，不写完整生命经历">
        <TextArea
          label="人物简介"
          value={data.intro}
          onChange={(v) => update('intro', v)}
          placeholder="这个人物是谁？在世界中处于什么位置？具有什么身份特征？别人通常如何认识他 / 她？建议 50—300 字。"
          rows={4}
        />
      </Section>

      {/* 8. 背景备注与特殊设定 */}
      <Section title="8 · 背景备注与特殊设定" subtitle="特殊身份设定、身份补充与其他基础备注">
        <TagPicker label="特殊身份设定" options={SPECIAL_IDENTITY_OPTIONS} selected={data.specialIdentityTags} onChange={(v) => update('specialIdentityTags', v)} />
        <FieldGrid columns={2}>
          <TextField label="表面身份" value={data.surfaceIdentity} onChange={(v) => update('surfaceIdentity', v)} placeholder="选填" />
          <TextField label="真实身份" value={data.realIdentity} onChange={(v) => update('realIdentity', v)} placeholder="选填" />
          <TextField label="对外公开身份" value={data.publicIdentity} onChange={(v) => update('publicIdentity', v)} placeholder="选填" />
          <TextField label="隐藏身份" value={data.hiddenIdentity} onChange={(v) => update('hiddenIdentity', v)} placeholder="选填" />
          <SelectField label="身份是否为秘密" options={['是', '否', '尚未确定']} value={data.identitySecret} onChange={(v) => update('identitySecret', v)} allowCustom placeholder="选择或自定义" />
          <TextField label="知晓真实身份的人物" value={data.identityKnownBy} onChange={(v) => update('identityKnownBy', v)} placeholder="优先关联人物库" />
        </FieldGrid>
        <TextArea label="背景备注" value={data.background} onChange={(v) => update('background', v)} placeholder="特殊习俗、身份限制、世界观适配说明、需要 AI 特别注意的基础事实等。" rows={4} />
      </Section>

      {/* 9. 其他基础信息 */}
      <Section title="9 · 其他基础信息" subtitle="生活习惯、兴趣爱好、常用物品与信息知晓范围">
        <FieldGrid columns={2}>
          <TagPicker label="生活习惯" options={HABIT_OPTIONS} selected={data.habits} onChange={(v) => update('habits', v)} />
          <TagPicker label="兴趣与爱好" options={HOBBY_OPTIONS} selected={data.hobbies} onChange={(v) => update('hobbies', v)} />
        </FieldGrid>
        <FieldGrid columns={2}>
          <TextField label="饮食偏好" value={data.dietaryPreference} onChange={(v) => update('dietaryPreference', v)} placeholder="选填" />
          <TextField label="日常习惯" value={data.dailyHabits} onChange={(v) => update('dailyHabits', v)} placeholder="选填" />
          <TextField label="特殊生活需求" value={data.specialLifeNeeds} onChange={(v) => update('specialLifeNeeds', v)} placeholder="选填" />
          <TextField label="不喜欢的事物" value={data.dislikes} onChange={(v) => update('dislikes', v)} placeholder="选填" />
        </FieldGrid>
        <RecordList
          label="常用物品"
          items={commonItems}
          onAdd={addCommonItem}
          onRemove={removeCommonItem}
          addLabel="添加物品"
          hint="物品可关联世界已有物品资料。"
          renderItem={(item, index) => (
            <FieldGrid columns={3}>
              <TextField label="物品名称" value={item.name} onChange={(v) => updateCommonItem(index, 'name', v)} placeholder="物品名称" />
              <TextField label="物品类型" value={item.type} onChange={(v) => updateCommonItem(index, 'type', v)} placeholder="如：武器 / 信物" />
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--text-main)' }}>
                <input type="checkbox" checked={Boolean(item.carry)} onChange={(event) => updateCommonItem(index, 'carry', event.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                随身携带
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--text-main)' }}>
                <input type="checkbox" checked={Boolean(item.specialMeaning)} onChange={(event) => updateCommonItem(index, 'specialMeaning', event.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                具有特殊意义
              </label>
              <TextArea label="补充说明" value={item.note} onChange={(v) => updateCommonItem(index, 'note', v)} placeholder="选填" rows={2} />
            </FieldGrid>
          )}
        />
        <SelectField label="公开信息与隐私信息" options={INFO_VISIBILITY_OPTIONS} value={data.infoVisibility} onChange={(v) => update('infoVisibility', v)} allowCustom placeholder="选择或自定义知晓范围" hint="用于标记资料在剧情中的知晓范围，隐藏信息不会自动暴露给其他角色。" />
      </Section>
    </div>
  )
}
