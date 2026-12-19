/**
 * 人物种子编辑器 · 人格动力结构（模块 02）填写界面。
 *
 * 目标：把原先的五引擎理论分析表单，改造成普通创作者能理解的自我评估界面。
 * - 保留五个 0—100 滑动条，由创作者手动评估动力强度；
 * - 用日常语言引导问题 + 具体行为选项 + 少量补充描述，替换十个抽象理论文本框；
 * - 新增跨引擎问题，判断人物遇到重大问题时的优先反应；
 * - 行为选项只是人物设定，不根据勾选数量自动推导引擎分数。
 */
import { useState } from 'react'
import {
  ENGINE_KEYS,
  ENGINE_META,
  ENGINE_BEHAVIOR_OPTIONS,
  ENGINE_PRESSURE_OPTIONS,
  ENGINE_PRIORITY_OPTIONS,
  DOMINANCE_MODE_OPTIONS,
  DOMINANCE_ENGINE_OPTIONS,
  normalizeEngineValue,
} from '../../character/engineProfile'
import { MultiPicker, RadioPicker, TextArea } from './CharacterInputs'

export interface CharacterEngineProfileProps {
  /** `engines.ovtde` 的当前状态。 */
  data: Record<string, any>
  /** 修改某个引擎的字段。 */
  onEngineChange: (engineKey: string, field: string, value: any) => void
  /** `engines.dominance` 的当前状态。 */
  dominance: Record<string, any>
  /** 修改主导关系字段。 */
  onDominanceChange: (field: string, value: any) => void
}

// =====================================================================
// 主组件
// =====================================================================

export default function CharacterEngineProfile({ data, onEngineChange, dominance, onDominanceChange }: CharacterEngineProfileProps) {
  const [openEngines, setOpenEngines] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    for (const key of ENGINE_KEYS) init[key] = true
    return init
  })
  const toggleEngine = (key: string) => setOpenEngines((prev) => ({ ...prev, [key]: !prev[key] }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* 说明 */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ margin: '0 0 10px 0', fontSize: '15px', color: 'var(--text-main)' }}>五引擎动力画像</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
          <p style={{ margin: 0 }}>请根据人物平时的表现，判断以下五种动力对这个人物有多重要。</p>
          <p style={{ margin: 0 }}>分数越高，代表人物越倾向于依靠这种方式满足自身需要、推动行动或维持状态。</p>
          <p style={{ margin: 0 }}>这不是能力评分，也不是好坏评价。一个人物可以同时拥有多个高分引擎。</p>
          <p style={{ margin: 0, color: 'var(--primary-color)' }}>下方行为选项是人物的设定，不会自动改变引擎分数；五个分数仍由你手动拖动决定。</p>
        </div>
      </div>

      {/* 1. 动力强度评估 */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ margin: '0 0 6px 0', fontSize: '15px', color: 'var(--text-main)' }}>1 · 动力强度评估</h3>
        <p style={{ margin: '0 0 24px 0', fontSize: '12px', color: 'var(--text-muted)' }}>拖动滑块评估人物对每种动力的依赖程度。</p>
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
      </div>

      {/* 2. 跨引擎优先反应 */}
      <div className="glass-card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '15px', color: 'var(--text-main)' }}>2 · 跨引擎优先反应</h3>
          <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
            当这个人物遇到重大问题时，通常最先做什么？这道题不改变五个引擎的分数，仅作为人物整体动力画像的补充信息。
          </p>
        </div>
        <RadioPicker
          label="遇到重大问题时的优先反应"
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
      </div>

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

      {/* 引擎主导关系 */}
      <div className="glass-card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <h3 style={{ margin: 0, fontSize: '15px', color: 'var(--text-main)' }}>引擎主导关系</h3>
        <MultiPicker
          label="运行模式（可多选）"
          options={DOMINANCE_MODE_OPTIONS}
          selected={dominance.mode}
          onChange={(v) => onDominanceChange('mode', v)}
        />
        <MultiPicker
          label="涉及的主导引擎（可多选）"
          options={DOMINANCE_ENGINE_OPTIONS}
          selected={dominance.engines}
          onChange={(v) => onDominanceChange('engines', v)}
        />
        <TextArea
          label="具体运行描述"
          value={dominance.description}
          onChange={(v) => onDominanceChange('description', v)}
          placeholder="例如：平时由 O 秩序主导，遇到极端危险时转为 V 锚定主导..."
          rows={3}
        />
      </div>
    </div>
  )
}
