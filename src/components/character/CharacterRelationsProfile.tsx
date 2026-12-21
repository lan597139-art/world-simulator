/**
 * 人物种子编辑器 · 人物关系统一编辑界面。
 *
 * 这是人物关系的**唯一填写入口**：03 RN 的核心信任对象、03 IN 的人脉资源、
 * 06 的当前关系状态都只引用这里的记录，不再各自维护一份关系列表。
 *
 * 交互规则：
 * - 每条关系记录独立成卡，默认收起；
 * - 每张卡片展示关系对象、类型、状态、核心标记，展开后可编辑全部字段；
 * - 支持「标记为核心关系」，供 RN 直接引用；
 * - 所有字段可留空，除关系对象外不强制填写。
 */
import { useState } from 'react'
import {
  MultiPicker,
  RadioPicker,
  TextField,
  TextArea,
} from './CharacterInputs'
import {
  INTIMACY_OPTIONS,
  ORGANIZATION_LINK_OPTIONS,
  RELATIONSHIP_STATUS_OPTIONS,
  RELATIONSHIP_TYPE_OPTIONS,
  SOCIAL_RELATION_OPTIONS,
  SUPPORT_OPTIONS,
  TRUST_OPTIONS,
  createRelationRecord,
  isBlankRelation,
  type RelationRecord,
} from '../../character/relationships'

export interface CharacterRelationsProfileProps {
  /** 统一关系记录列表（存放在 `basic_profile.relationships`）。 */
  relations: RelationRecord[]
  /** 更新关系记录列表。 */
  onChange: (relations: RelationRecord[]) => void
}

/** 单张关系卡片（默认收起）。 */
function RelationCard({
  record,
  open,
  onToggle,
  onChange,
  onRemove,
}: {
  record: RelationRecord
  open: boolean
  onToggle: () => void
  onChange: (patch: Partial<RelationRecord>) => void
  onRemove: () => void
}) {
  return (
    <div className="glass-card" style={{ padding: '16px' }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px',
          padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
          <strong style={{ fontSize: '14px', color: 'var(--text-main)' }}>
            {record.name || '未命名关系'}
            {record.isCore && <span style={{ marginLeft: '8px', fontSize: '11px', color: 'var(--primary-color)', border: '1px solid var(--primary-color)', borderRadius: '4px', padding: '1px 6px' }}>核心</span>}
          </strong>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {record.relationType || '未选择类型'} · {record.relationStatus || '状态未定'}
          </span>
        </span>
        <span style={{ flexShrink: 0, marginTop: '3px', fontSize: '12px', color: 'var(--primary-color)' }}>
          {open ? '收起 ▲' : '展开 ▼'}
        </span>
      </button>

      {open && (
        <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onRemove}
              style={{ border: 'none', background: 'none', color: 'var(--danger-color)', cursor: 'pointer', fontSize: '12px' }}
            >
              删除这条关系
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <TextField label="关系对象" value={record.name} onChange={(v) => onChange({ name: v })} placeholder="人物名称" />
            <RadioPicker label="关系类型" options={RELATIONSHIP_TYPE_OPTIONS} value={record.relationType} onChange={(v) => onChange({ relationType: v })} hint="选择或自定义类型" />
            <RadioPicker label="当前关系状态" options={RELATIONSHIP_STATUS_OPTIONS} value={record.relationStatus} onChange={(v) => onChange({ relationStatus: v })} hint="选择或自定义状态" />
            <RadioPicker label="信任程度" options={TRUST_OPTIONS} value={record.trust} onChange={(v) => onChange({ trust: v })} hint="选择或自定义" />
            <RadioPicker label="亲密程度" options={INTIMACY_OPTIONS} value={record.intimacy} onChange={(v) => onChange({ intimacy: v })} hint="选择或自定义" />
            <RadioPicker label="社会关系" options={SOCIAL_RELATION_OPTIONS} value={record.socialRelation} onChange={(v) => onChange({ socialRelation: v })} hint="选择或自定义" />
            <RadioPicker label="组织关联" options={ORGANIZATION_LINK_OPTIONS} value={record.organization} onChange={(v) => onChange({ organization: v })} hint="选择或自定义" />
            <RadioPicker label="是否属于核心关系" options={['是', '否']} value={record.isCore ? '是' : '否'} onChange={(v) => onChange({ isCore: v === '是' })} allowCustom={false} />
          </div>
          <MultiPicker label="支持能力（可多选）" options={SUPPORT_OPTIONS} selected={record.support} onChange={(v) => onChange({ support: v })} hint="人物能够从这段关系中获得什么支持。" />
          <TextArea label="补充说明" value={record.note} onChange={(v) => onChange({ note: v })} rows={2} placeholder="特殊背景、冲突或关系细节" />
        </div>
      )}
    </div>
  )
}

export default function CharacterRelationsProfile({ relations, onChange }: CharacterRelationsProfileProps) {
  const [openId, setOpenId] = useState<string | null>(null)

  const update = (id: string, patch: Partial<RelationRecord>) => {
    onChange(relations.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const remove = (id: string) => {
    onChange(relations.filter((item) => item.id !== id))
    if (openId === id) setOpenId(null)
  }

  const add = () => {
    onChange([...relations, createRelationRecord()])
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
        人物关系在此统一记录。03 人生主题的「核心信任对象」「人脉资源」与 06 的「当前关系状态」
        都只引用这里的关系，不再重复填写。
      </p>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={add}
          style={{ padding: '8px 14px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
        >
          + 添加关系
        </button>
      </div>

      {relations.length === 0 && (
        <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>暂无关系记录。</p>
      )}

      {relations.map((record) => (
        <RelationCard
          key={record.id}
          record={record}
          open={openId === record.id}
          onToggle={() => setOpenId((current) => (current === record.id ? null : record.id))}
          onChange={(patch) => update(record.id, patch)}
          onRemove={() => remove(record.id)}
        />
      ))}

      {relations.some(isBlankRelation) && (
        <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)' }}>
          空的关系记录不会丢失，保存时仍会保留，但建议删除或补全。
        </p>
      )}
    </div>
  )
}
