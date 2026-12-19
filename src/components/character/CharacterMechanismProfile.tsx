/**
 * 人物种子编辑器 · L0-L7 人格运行与防御档案（模块 03）填写界面。
 *
 * 把原先「每层若干抽象文本框」的表单，改造成「人物运行模式 · 快速建模」：
 * - 每个层级使用统一的基本结构：常态特征（主导倾向 / 次要倾向 / 其他表现）、
 *   运行特征、稳定程度、补充说明；
 * - 每层使用适合自己的交互组件：滑块、单选、多选、等级选择、标签、排序；
 * - 条件性例外行为统一收敛到流程末尾，默认收起，不参与各层主导倾向判定；
 * - 已填写的五引擎与六沙盒信息仅作为参考展示，不直接决定 L0-L7 画像。
 *
 * 历史字段（`specificData.*` / `actualPerformance` / `custom`）全部保留，放在每层
 * 的「历史字段（保留）」折叠区，不作为主要填写入口，但继续随档案保存。
 */
import { useState, type CSSProperties } from 'react'
import { ENGINE_KEYS, ENGINE_META, normalizeEngineValue } from '../../character/engineProfile'
import { SANDBOX_META, SANDBOX_ORDER } from '../../character/sandboxProfile'
import {
  MECHANISM_LAYERS,
  MECHANISM_EXCEPTION_FIELDS,
  STABILITY_OPTIONS,
  type MechanismControlType,
  type MechanismFeatureDef,
} from '../../character/mechanismProfile'
import {
  MultiPicker,
  RadioPicker,
  Slider,
  OrderList,
  TextArea,
  TextField,
} from './CharacterInputs'

/** 供五引擎 / 六沙盒参考卡使用的已填写信息。 */
export interface MechanismReference {
  engines: Record<string, any>
  sandbox: Record<string, any>
}

export interface CharacterMechanismProfileProps {
  /** `defense_mechanisms` 的当前状态。 */
  data: Record<string, any>
  /** 修改某个层级的字段；`fieldKey` 为层对象内的相对路径。 */
  onLayerFieldChange: (layerId: string, fieldKey: string, value: any) => void
  /** 修改条件性例外模块字段。 */
  onExceptionFieldChange: (fieldKey: string, value: any) => void
  activeLayer: string | null
  onActiveLayerChange: (id: string | null) => void
  /** 已填写的五引擎与六沙盒，仅作参考。 */
  reference?: MechanismReference | null
}

/** 控件渲染所需的最小字段集合，兼容特征定义与例外字段定义。 */
type ControlSource = Pick<MechanismFeatureDef, 'label' | 'control' | 'options' | 'hint' | 'placeholder' | 'anchors'>

const STABILITY_STYLE: Record<string, CSSProperties> = {
  高度稳定: { background: 'color-mix(in srgb, #10b981 16%, transparent)', color: '#10b981' },
  比较稳定: { background: 'color-mix(in srgb, #3b82f6 16%, transparent)', color: '#3b82f6' },
  随条件变化: { background: 'color-mix(in srgb, #f59e0b 16%, transparent)', color: '#f59e0b' },
  尚未确定: { background: 'rgba(128,128,128,0.14)', color: 'var(--text-muted)' },
}

function StabilityBadge({ status }: { status: string }) {
  if (!status) return <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>稳定程度未设定</span>
  const style = STABILITY_STYLE[status] || STABILITY_STYLE['尚未确定']
  return (
    <span style={{ ...style, padding: '3px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 600 }}>
      {status}
    </span>
  )
}

/** 按控件类型渲染单个特征。 */
function renderControl(
  source: ControlSource,
  value: any,
  onChange: (v: any) => void,
) {
  const control: MechanismControlType = source.control
  if (control === 'slider') {
    return (
      <Slider
        label={source.label}
        value={value ?? 0}
        onChange={onChange}
        anchors={source.anchors}
        hint={source.hint}
      />
    )
  }
  if (control === 'single') {
    return (
      <RadioPicker
        label={source.label}
        options={source.options || []}
        value={value ?? ''}
        onChange={onChange}
        hint={source.hint}
      />
    )
  }
  if (control === 'level') {
    return (
      <RadioPicker
        label={source.label}
        options={source.options || []}
        value={value ?? ''}
        onChange={onChange}
        allowCustom={false}
        hint={source.hint}
      />
    )
  }
  if (control === 'multi') {
    return (
      <MultiPicker
        label={source.label}
        options={source.options || []}
        selected={Array.isArray(value) ? value : []}
        onChange={onChange}
        hint={source.hint}
        placeholder={source.placeholder}
      />
    )
  }
  if (control === 'order') {
    return (
      <OrderList
        label={source.label}
        options={source.options || []}
        value={Array.isArray(value) ? value : []}
        onChange={onChange}
        hint={source.hint}
      />
    )
  }
  if (control === 'textarea') {
    return <TextArea label={source.label} value={value ?? ''} onChange={onChange} placeholder={source.placeholder} hint={source.hint} />
  }
  return <TextField label={source.label} value={value ?? ''} onChange={onChange} placeholder={source.placeholder} hint={source.hint} />
}

/** 五引擎 / 六沙盒参考卡：只展示，不参与 L0-L7 判定。 */
function ReferenceCard({ reference }: { reference: MechanismReference | null | undefined }) {
  if (!reference) return null
  const engines = reference.engines || {}
  const sandbox = reference.sandbox || {}
  return (
    <div className="glass-card" style={{ padding: '24px' }}>
      <h3 style={{ margin: '0 0 6px 0', fontSize: '15px', color: 'var(--text-main)' }}>参考：已填写的五引擎与六沙盒</h3>
      <p style={{ margin: '0 0 16px 0', fontSize: '12px', color: 'var(--text-muted)' }}>
        以下信息仅作参考，帮助理解人物动力与现实条件，不直接决定 L0-L7 的常态画像。
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>五引擎动力</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {ENGINE_KEYS.map((key) => (
              <span key={key} style={{ fontSize: '11px', padding: '3px 9px', borderRadius: '999px', background: 'rgba(128,128,128,0.1)', color: 'var(--text-main)' }}>
                {key} · {ENGINE_META[key].label}：{normalizeEngineValue(engines[key]?.val)}
              </span>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>六沙盒承载</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {SANDBOX_ORDER.map((id) => (
              <span key={id} style={{ fontSize: '11px', padding: '3px 9px', borderRadius: '999px', background: 'rgba(128,128,128,0.1)', color: 'var(--text-main)' }}>
                {SANDBOX_META[id].code} · {SANDBOX_META[id].name}：{sandbox[id]?.status || '未填写'}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function CharacterMechanismProfile({
  data, onLayerFieldChange, onExceptionFieldChange, activeLayer, onActiveLayerChange, reference,
}: CharacterMechanismProfileProps) {
  const [exceptionOpen, setExceptionOpen] = useState(false)

  const getLayer = (layerId: string) => data[layerId] || {}
  const getValue = (layerId: string, fieldKey: string) => {
    const layer = getLayer(layerId)
    const parts = fieldKey.split('.')
    let current: any = layer
    for (const part of parts) {
      if (current === null || current === undefined) return undefined
      current = current[part]
    }
    return current
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* 说明 */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ margin: '0 0 10px 0', fontSize: '15px', color: 'var(--text-main)' }}>人物运行模式 · 快速建模</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
          <p style={{ margin: 0 }}>这里描述人物在一般生活条件下，长期、反复表现出来的运行方式，不是某一次经历。</p>
          <p style={{ margin: 0 }}>每个层级使用统一结构：常态特征、运行特征、稳定程度、补充说明；条件性例外统一放在最后，默认收起。</p>
          <p style={{ margin: 0 }}>主导倾向是人物最常见的表现，不代表其他表现不可能出现；次要倾向也不是偶发事件，而是常态模式中的其他组成部分。</p>
          <p style={{ margin: 0, color: 'var(--primary-color)' }}>五引擎、六沙盒与 L0-L7 相互影响但不能互相替代：动力强不代表一定会这样运行，承载稳定也不代表没有防御机制。</p>
        </div>
      </div>

      <ReferenceCard reference={reference} />

      {/* L0-L7 层级卡片 */}
      {MECHANISM_LAYERS.map((layer) => {
        const isOpen = activeLayer === layer.id
        const layerData = getLayer(layer.id)
        const normalFeatures = layer.features.filter((feature) => feature.section === 'normal')
        const runtimeFeatures = layer.features.filter((feature) => feature.section === 'runtime')
        const normalControls: MechanismFeatureDef[] = [layer.dominant, layer.secondary, layer.otherNote, ...normalFeatures].filter(
          (item): item is MechanismFeatureDef => Boolean(item),
        )

        return (
          <div key={layer.id} className="glass-card" style={{ overflow: 'hidden' }}>
            <button
              type="button"
              onClick={() => onActiveLayerChange(isOpen ? null : layer.id)}
              style={{
                width: '100%', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                gap: '12px', background: isOpen ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 'bold', color: 'var(--primary-color)', fontSize: '16px', minWidth: '46px' }}>{layer.code}</span>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 'bold', color: 'var(--text-main)', fontSize: '15px' }}>{layer.name}</span>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>- {layer.role}</span>
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{layer.duty}</span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <StabilityBadge status={layerData.stability || ''} />
                <span style={{ color: 'var(--primary-color)', fontSize: '13px' }}>{isOpen ? '收起 ▲' : '展开 ▼'}</span>
              </div>
            </button>

            {isOpen && (
              <div style={{ padding: '24px', borderTop: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                {/* 理论详情（保留） */}
                <div style={{ background: 'rgba(128,128,128,0.06)', padding: '16px 20px', borderRadius: '8px', border: '1px dashed var(--card-border)' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '12px' }}>
                    <div>
                      <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>内部构成：</strong>
                      <span style={{ fontSize: '13px', color: 'var(--text-main)' }}>{layer.structures}</span>
                    </div>
                    <div>
                      <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>核心铁律：</strong>
                      <span style={{ fontSize: '13px', color: 'var(--text-main)' }}>{layer.rules}</span>
                    </div>
                  </div>
                  <div>
                    <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>职责：</strong>
                    <span style={{ fontSize: '13px', color: 'var(--text-main)' }}>{layer.duty}</span>
                  </div>
                </div>

                {/* 1 · 常态特征 */}
                <div>
                  <h4 style={{ margin: '0 0 14px 0', fontSize: '14px', color: 'var(--text-main)' }}>1 · 常态特征</h4>
                  <p style={{ margin: '0 0 16px 0', fontSize: '11px', color: 'var(--text-muted)' }}>
                    选择人物最典型、最常见的表现。主导倾向是单选，次要倾向是常态中的其他组成部分。
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 20px' }}>
                    {normalControls.map((feature) => (
                      <div key={feature.key} style={feature.control === 'textarea' || feature.control === 'order' || feature.control === 'slider' ? { gridColumn: '1 / -1' } : undefined}>
                        {renderControl(
                          feature,
                          getValue(layer.id, feature.key),
                          (value) => onLayerFieldChange(layer.id, feature.key, value),
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2 · 运行特征 */}
                {runtimeFeatures.length > 0 && (
                  <div>
                    <h4 style={{ margin: '0 0 14px 0', fontSize: '14px', color: 'var(--text-main)' }}>2 · 运行特征</h4>
                    <p style={{ margin: '0 0 16px 0', fontSize: '11px', color: 'var(--text-muted)' }}>
                      通过等级、滑块、标签、排序等方式补充具体情况。
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 20px' }}>
                      {runtimeFeatures.map((feature) => (
                        <div key={feature.key} style={feature.control === 'textarea' || feature.control === 'order' || feature.control === 'slider' ? { gridColumn: '1 / -1' } : undefined}>
                          {renderControl(
                            feature,
                            getValue(layer.id, feature.key),
                            (value) => onLayerFieldChange(layer.id, feature.key, value),
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3 · 稳定程度 */}
                <div>
                  <h4 style={{ margin: '0 0 14px 0', fontSize: '14px', color: 'var(--text-main)' }}>3 · 稳定程度</h4>
                  <RadioPicker
                    label={layer.stability.label}
                    options={[...STABILITY_OPTIONS]}
                    value={layerData.stability || ''}
                    onChange={(value) => onLayerFieldChange(layer.id, layer.stability.key, value)}
                    hint="由你单独判断该层运行模式的稳定程度，不根据五引擎分数计算。"
                  />
                </div>

                {/* 4 · 补充说明 */}
                <div>
                  <h4 style={{ margin: '0 0 14px 0', fontSize: '14px', color: 'var(--text-main)' }}>4 · 补充说明</h4>
                  <TextArea
                    label={layer.note.label}
                    value={layerData.note || ''}
                    onChange={(value) => onLayerFieldChange(layer.id, layer.note.key, value)}
                    placeholder="选填，补充该层未能用选项覆盖的情况。"
                    rows={2}
                  />
                </div>

                {/* 历史字段（保留） */}
                <details style={{ borderTop: '1px dashed var(--card-border)', margin: '4px 0 0' }}>
                  <summary style={{ cursor: 'pointer', fontSize: '12px', color: 'var(--text-muted)', padding: '10px 0' }}>
                    历史字段（保留，不再作为主要填写入口）
                  </summary>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 20px', paddingBottom: '12px' }}>
                    {layer.legacyFields.map((field) => (
                      <TextField
                        key={field.key}
                        label={field.label}
                        value={layerData.specificData?.[field.key] ?? ''}
                        onChange={(value) => onLayerFieldChange(layer.id, `specificData.${field.key}`, value)}
                      />
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 20px', paddingBottom: '8px' }}>
                    <TextArea
                      label="人物实际表现（历史文本）"
                      value={layerData.actualPerformance ?? ''}
                      onChange={(value) => onLayerFieldChange(layer.id, 'actualPerformance', value)}
                      rows={2}
                    />
                    <TextArea
                      label="自定义补充（历史文本）"
                      value={layerData.custom ?? ''}
                      onChange={(value) => onLayerFieldChange(layer.id, 'custom', value)}
                      rows={2}
                    />
                  </div>
                </details>
              </div>
            )}
          </div>
        )
      })}

      {/* 条件性例外模块 */}
      <div className="glass-card" style={{ overflow: 'hidden' }}>
        <button
          type="button"
          onClick={() => setExceptionOpen((open) => !open)}
          style={{
            width: '100%', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            gap: '12px', background: exceptionOpen ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 'bold', color: 'var(--primary-color)', fontSize: '16px' }}>⚠ 特殊条件下的例外行为</span>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>选填 · 默认收起</span>
          </div>
          <span style={{ color: 'var(--primary-color)', fontSize: '13px' }}>{exceptionOpen ? '收起 ▲' : '展开 ▼'}</span>
        </button>
        {exceptionOpen && (
          <div style={{ padding: '24px', borderTop: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ background: 'rgba(128,128,128,0.06)', padding: '14px 18px', borderRadius: '8px', border: '1px dashed var(--card-border)', fontSize: '12px', color: 'var(--text-muted)' }}>
              人物通常按照上述模式运行，但在少数特殊条件下可能出现偏离常态的行为或决策。这里仅记录低频例外，不改变常态画像。
              <br />
              例外行为不参与常态主导倾向的判定，不覆盖原本的 L0-L7 数据，也不会自动被 AI 当作人物的日常行为。
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 20px' }}>
              {MECHANISM_EXCEPTION_FIELDS.map((field) => (
                <div key={field.key} style={field.control === 'textarea' ? { gridColumn: '1 / -1' } : undefined}>
                  {renderControl(
                    field,
                    data.exception?.[field.key],
                    (value) => onExceptionFieldChange(field.key, value),
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
