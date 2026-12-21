/**
 * 人物种子编辑器 · 品格倾向与行为弱点（模块 04 子模块）填写界面。
 *
 * 七宗罪与七美德源于宗教伦理传统，不是经过统一科学验证的人格测量维度，
 * 这里作为品格与行为参考标签使用，而不是人格诊断。
 * 不强制七宗罪与七美德一一对应，也不规定一个人越有美德就越没有对应弱点。
 */
import { useState } from 'react'
import {
  SIN_ITEMS,
  VIRTUE_ITEMS,
  normalizeScore,
  type CharacterQualities,
  type QualityEntry,
  type QualityItem,
} from '../../character/personalityProfile'
import { MultiPicker, Slider, TextArea, TextField } from './CharacterInputs'

export interface CharacterQualitiesProfileProps {
  /** `engines.character_qualities` 的当前状态。 */
  data: CharacterQualities
  /** 修改某个倾向的字段；`group` 为 `sins` 或 `virtues`。 */
  onChange: (group: 'sins' | 'virtues', key: string, field: string, value: any) => void
}

/** 单个倾向卡片：表现程度常显，其余细节默认收起。 */
function QualityCard({
  item, entry, open, onToggle, onChange,
}: {
  item: QualityItem
  entry: QualityEntry
  open: boolean
  onToggle: () => void
  onChange: (field: string, value: any) => void
}) {
  return (
    <div className="glass-card" style={{ overflow: 'hidden' }}>
      <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 'bold', fontSize: '14px', color: 'var(--text-main)' }}>
              {item.traditional} · {item.label}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{item.desc}</div>
          </div>
          <button
            type="button"
            onClick={onToggle}
            style={{
              flexShrink: 0, padding: '4px 10px', fontSize: '12px', borderRadius: '6px', cursor: 'pointer',
              border: '1px solid var(--card-border)', background: open ? 'rgba(128, 128, 128, 0.14)' : 'transparent',
              color: 'var(--text-main)',
            }}
          >
            {open ? '收起 ▲' : '展开 ▼'}
          </button>
        </div>
        <Slider
          label="表现程度（0–100）"
          value={normalizeScore(entry.val, 0)}
          onChange={(v) => onChange('val', v)}
        />
      </div>
      {open && (
        <div style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '16px', borderTop: '1px solid var(--card-border)' }}>
          <MultiPicker
            label="常态表现"
            options={[]}
            selected={entry.behaviors}
            onChange={(v) => onChange('behaviors', v)}
            placeholder="输入具体行为标签后回车添加"
          />
          <MultiPicker
            label="适用情境"
            options={[]}
            selected={entry.situations}
            onChange={(v) => onChange('situations', v)}
            placeholder="输入情境标签后回车添加"
          />
          <TextField
            label="自我认知"
            value={entry.selfAware}
            onChange={(v) => onChange('selfAware', v)}
            placeholder="人物是否意识到这一倾向，以及如何看待它"
          />
          <TextArea
            label="补充说明"
            value={entry.note}
            onChange={(v) => onChange('note', v)}
            rows={2}
          />
        </div>
      )}
    </div>
  )
}

export default function CharacterQualitiesProfile({ data, onChange }: CharacterQualitiesProfileProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const toggle = (key: string) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }))

  const renderGroup = (
    group: 'sins' | 'virtues',
    title: string,
    subtitle: string,
    items: QualityItem[],
  ) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div>
        <h4 style={{ margin: '0 0 4px 0', fontSize: '15px', color: 'var(--text-main)' }}>{title}</h4>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>{subtitle}</p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {items.map((item) => (
          <QualityCard
            key={item.key}
            item={item}
            entry={data[group][item.key]}
            open={Boolean(open[item.key])}
            onToggle={() => toggle(item.key)}
            onChange={(field, value) => onChange(group, item.key, field, value)}
          />
        ))}
      </div>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
        七宗罪与七美德源于宗教伦理传统，不是经过统一科学验证的人格测量维度，这里作为品格与行为参考标签使用，而非人格诊断。
        不要求七宗罪与七美德一一对应，也不规定一个人越有美德就越没有对应弱点。
      </p>
      {renderGroup('sins', 'A. 七宗罪：行为弱点与欲望倾向', '人物在实际欲望、选择与行为中通常表现出的弱点倾向。', SIN_ITEMS)}
      <div style={{ borderTop: '1px dashed var(--card-border)' }} />
      {renderGroup('virtues', 'B. 七美德：品格优势与行为追求', '人物在实际选择与行为中通常体现出的品格优势。', VIRTUE_ITEMS)}
    </div>
  )
}
