/**
 * 人物种子编辑器 · 性格特征（大五人格，模块 02 的 B 子模块）填写界面。
 *
 * 大五人格描述连续性格特征，不是五种人格类型；高低不直接代表好坏，
 * 因此每个维度仅提供 0—100 的连续滑块与补充描述，不生成人格类型结论。
 */
import { BIG_FIVE_DIMS, normalizeScore, type BigFiveData } from '../../character/personalityProfile'
import { Slider, TextArea } from './CharacterInputs'

export interface CharacterBigFiveProfileProps {
  /** `engines.big_five` 的当前状态。 */
  data: BigFiveData
  /** 修改某个维度的字段。 */
  onChange: (key: string, field: string, value: any) => void
}

export default function CharacterBigFiveProfile({ data, onChange }: CharacterBigFiveProfileProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {BIG_FIVE_DIMS.map((dim) => {
        const entry = data[dim.key]
        const value = normalizeScore(entry?.val)
        return (
          <div key={dim.key} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '14px', color: 'var(--text-main)' }}>{dim.label}</strong>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{dim.desc}</span>
            </div>
            <Slider
              label="表现程度（0–100，高低不代表好坏）"
              value={value}
              onChange={(v) => onChange(dim.key, 'val', v)}
            />
            <TextArea
              label="补充描述"
              value={entry?.note || ''}
              onChange={(v) => onChange(dim.key, 'note', v)}
              rows={2}
              placeholder="补充该维度在人物身上的典型表现，选填。"
            />
          </div>
        )
      })}
    </div>
  )
}
