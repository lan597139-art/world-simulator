/**
 * 人物种子编辑器 · 人生主题（模块 03）填写界面。
 *
 * 设计逻辑与五引擎模块（02）对应，分为三层：
 * 1. **五引擎动力画像**：动力从哪里来，人物倾向于怎样驱动自己；
 * 2. **六大生存容纳主题**：动力落在哪里，人物在人生中承载什么；
 * 3. **引擎 × 主题关联**：某种动力如何支撑、消耗或影响某个主题领域。
 *
 * 硬约束：
 * - 主题整体状态由创作者单独判断，不根据五引擎分数计算；
 * - 引擎与主题是多对多关联，关联性质由创作者手动确认，不自动推断；
 * - 保留各主题的理论定义、基准稳态与脆弱过载红线，历史字段不丢失。
 */
import {
  ENGINE_KEYS,
  ENGINE_META,
} from '../../character/engineProfile'
import {
  SANDBOX_META,
  SANDBOX_ORDER,
  SANDBOX_STATUS_OPTIONS,
  ENGINE_LINK_ROLE_OPTIONS,
  RN_RELATION_FIELDS,
  type SandboxId,
  type SandboxFieldDef,
} from '../../character/sandboxProfile'
import { useState } from 'react'
import { MultiPicker, RadioPicker, TextField, TextArea, RecordEditor } from './CharacterInputs'

export interface CharacterSandboxProfileProps {
  /** `reality_conditions` 的当前状态。 */
  data: Record<string, any>
  /** 修改主题字段；`store` 指明字段存放位置。 */
  onFieldChange: (boxId: string, fieldKey: string, value: any, store: SandboxFieldDef['store']) => void
  /** 修改主题整体状态。 */
  onStatusChange: (boxId: string, status: string) => void
  /** 修改某组结构化记录。 */
  onRecordsChange: (boxId: string, recordsKey: string, records: Record<string, any>[]) => void
  /** 修改 RN 动态关系对象列表。 */
  onRelationsChange: (boxId: string, relations: Record<string, any>[]) => void
  /** 修改某个引擎在该主题中的关联。 */
  onEngineLinkChange: (boxId: string, engineKey: string, field: string, value: any) => void
  /** 当前展开的主题。 */
  activeSandbox: string | null
  /** 展开或收起某个主题。 */
  onActiveSandboxChange: (id: string | null) => void
}

const STATUS_STYLE: Record<string, { color: string; bg: string }> = {
  稳健: { color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
  成长: { color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)' },
  脆弱: { color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' },
  过载: { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)' },
  缺失: { color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.12)' },
  未知: { color: 'var(--text-muted)', bg: 'rgba(128, 128, 128, 0.12)' },
}

function StatusBadge({ status }: { status: string }) {
  const text = status || '未填写'
  const style = status ? (STATUS_STYLE[status] || STATUS_STYLE.未知) : STATUS_STYLE.未知
  return (
    <span style={{ fontSize: '11px', color: style.color, background: style.bg, padding: '3px 10px', borderRadius: '10px', whiteSpace: 'nowrap' }}>{text}</span>
  )
}

/** 渲染单个字段定义。 */
function renderField(
  def: SandboxFieldDef,
  box: Record<string, any>,
  boxId: string,
  onFieldChange: CharacterSandboxProfileProps['onFieldChange'],
) {
  const value = def.store === 'fields' ? box.fields?.[def.key] : def.store === 'tags' ? box.tags?.[def.key] : box[def.key]
  const change = (next: any) => onFieldChange(boxId, def.key, next, def.store)

  if (def.type === 'select') {
    return <RadioPicker label={def.label} options={def.options || []} value={value ?? ''} onChange={change} hint={def.hint} />
  }
  if (def.type === 'tags') {
    return (
      <MultiPicker
        label={def.label}
        options={def.options || []}
        selected={Array.isArray(value) ? value : []}
        onChange={change}
        hint={def.hint}
        placeholder={def.placeholder}
      />
    )
  }
  if (def.type === 'textarea') {
    return <TextArea label={def.label} value={value ?? ''} onChange={change} placeholder={def.placeholder} hint={def.hint} rows={3} />
  }
  return <TextField label={def.label} value={value ?? ''} onChange={change} placeholder={def.placeholder} hint={def.hint} />
}

/** 引擎 × 主题 动力关联块：五个引擎各一个单元格。 */
function EngineLinkBlock({
  boxId, box, onEngineLinkChange,
}: {
  boxId: string
  box: Record<string, any>
  onEngineLinkChange: CharacterSandboxProfileProps['onEngineLinkChange']
}) {
  return (
    <div className="cv-auto" style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '20px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div>
        <h4 style={{ margin: '0 0 6px 0', fontSize: '14px', color: 'var(--text-main)' }}>引擎 × 主题 动力关联</h4>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
          说明每种动力在这个主题中的作用。关联由你手动确认，系统不会根据引擎分数自动推断，也不会改变五个引擎的分数。
        </p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {ENGINE_KEYS.map((key) => {
          const meta = ENGINE_META[key]
          const link = box.engineLinks?.[key] || {}
          return (
            <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', borderRadius: '8px', border: '1px solid var(--card-border)', background: 'rgba(128,128,128,0.05)' }}>
              <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>{key} · {meta.label}（{meta.labelEn}）</strong>
              <RadioPicker
                label="这种动力在该主题中的作用"
                options={[...ENGINE_LINK_ROLE_OPTIONS]}
                value={link.role ?? ''}
                onChange={(v) => onEngineLinkChange(boxId, key, 'role', v)}
                allowCustom={false}
              />
              <TextArea
                label="具体表现或情境（选填）"
                value={link.note ?? ''}
                onChange={(v) => onEngineLinkChange(boxId, key, 'note', v)}
                placeholder="例如：为了维持生活安全，会主动储备资源。"
                rows={2}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** 可折叠内容卡片：标题栏点击收起/展开，默认收起。 */
function CollapsibleCard({
  title, hint, open, onToggle, children,
}: {
  title: string
  hint?: string
  open: boolean
  onToggle: () => void
  children: React.ReactNode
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

/** 引擎 × 主题 关联矩阵总览。 */
function MatrixOverview({
  data, onJump,
}: {
  data: Record<string, any>
  onJump: (boxId: SandboxId) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <CollapsibleCard
      title="引擎 × 主题 关联矩阵总览"
      hint="每个单元格显示该动力在此主题中的作用性质。点击单元格可跳转到对应主题进行编辑。"
      open={open}
      onToggle={() => setOpen((v) => !v)}
    >
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '8px 10px', color: 'var(--text-muted)', borderBottom: '1px solid var(--card-border)', whiteSpace: 'nowrap' }}>引擎</th>
              {SANDBOX_ORDER.map((id) => (
                <th key={id} style={{ textAlign: 'center', padding: '8px 10px', color: 'var(--text-main)', borderBottom: '1px solid var(--card-border)', whiteSpace: 'nowrap' }}>{SANDBOX_META[id].code}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ENGINE_KEYS.map((key) => (
              <tr key={key}>
                <th style={{ textAlign: 'left', padding: '8px 10px', color: 'var(--text-main)', borderBottom: '1px solid var(--card-border)', whiteSpace: 'nowrap' }}>
                  {key} · {ENGINE_META[key].label}
                </th>
                {SANDBOX_ORDER.map((id) => {
                  const role = data[id]?.engineLinks?.[key]?.role || ''
                  const active = role !== ''
                  return (
                    <td
                      key={id}
                      onClick={() => onJump(id)}
                      title={`${SANDBOX_META[id].name} · ${role || '未设定'}`}
                      style={{
                        textAlign: 'center', padding: '8px 10px', borderBottom: '1px solid var(--card-border)',
                        cursor: 'pointer', whiteSpace: 'nowrap',
                        color: active ? 'var(--primary-color)' : 'var(--text-muted)',
                        background: active ? 'color-mix(in srgb, var(--primary-color) 8%, transparent)' : 'transparent',
                      }}
                    >
                      {role || '—'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CollapsibleCard>
  )
}

/** RN 动态关系对象列表的字段结构见 `sandboxProfile.ts` 的 `RN_RELATION_FIELDS`。 */

export default function CharacterSandboxProfile({
  data, onFieldChange, onStatusChange, onRecordsChange, onRelationsChange, onEngineLinkChange, activeSandbox, onActiveSandboxChange,
}: CharacterSandboxProfileProps) {
  const [overviewOpen, setOverviewOpen] = useState(false)
  const jumpTo = (id: SandboxId) => {
    if (activeSandbox === id) onActiveSandboxChange(null)
    else onActiveSandboxChange(id)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* 主题整体状态总览 */}
      <CollapsibleCard
        title="主题整体状态"
        hint="每个主题单独判断当前状态，不由五引擎分数计算。「缺失」是明确判断该主题没有建立必要承载条件，与「未填写」不同。"
        open={overviewOpen}
        onToggle={() => setOverviewOpen((v) => !v)}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '12px' }}>
          {SANDBOX_ORDER.map((id) => {
            const box = data[id] || {}
            const meta = SANDBOX_META[id]
            const expanded = activeSandbox === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => jumpTo(id)}
                style={{
                  textAlign: 'left', padding: '14px 16px', borderRadius: '10px', cursor: 'pointer',
                  border: `1px solid ${expanded ? 'var(--primary-color)' : 'var(--card-border)'}`,
                  background: expanded ? 'color-mix(in srgb, var(--primary-color) 8%, transparent)' : 'var(--ws-surface-bg)',
                  display: 'flex', flexDirection: 'column', gap: '8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ fontSize: '14px', color: 'var(--primary-color)' }}>{meta.code}</strong>
                  <StatusBadge status={box.status || ''} />
                </div>
                <span style={{ fontSize: '13px', color: 'var(--text-main)', fontWeight: 600 }}>{meta.name}</span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{meta.sub}</span>
              </button>
            )
          })}
        </div>
      </CollapsibleCard>

      {/* 各主题 */}
      {SANDBOX_ORDER.map((id) => {
        const meta = SANDBOX_META[id]
        const box = data[id] || {}
        const isOpen = activeSandbox === id
        return (
          <div key={id} className="glass-card" style={{ overflow: 'hidden' }}>
            <button
              type="button"
              onClick={() => jumpTo(id)}
              style={{
                width: '100%', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                gap: '12px', background: isOpen ? 'rgba(128, 128, 128, 0.1)' : 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 'bold', color: 'var(--primary-color)', fontSize: '16px', minWidth: '40px' }}>{meta.code}</span>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 'bold', color: 'var(--text-main)', fontSize: '15px' }}>{meta.name}</span>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>- {meta.sub}</span>
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>核心问题：{meta.coreQuestion}</span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <StatusBadge status={box.status || ''} />
                <span style={{ color: 'var(--primary-color)', fontSize: '13px' }}>{isOpen ? '收起 ▲' : '展开 ▼'}</span>
              </div>
            </button>

            {isOpen && (
              <div style={{ padding: '24px', borderTop: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                {/* 理论详情（保留） */}
                <div style={{ background: 'rgba(128,128,128,0.06)', padding: '16px 20px', borderRadius: '8px', border: '1px dashed var(--card-border)' }}>
                  <div style={{ marginBottom: '12px' }}>
                    <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>理论定义：</strong>
                    <span style={{ fontSize: '13px', color: 'var(--text-main)' }}>{meta.theory}</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div>
                      <strong style={{ fontSize: '12px', color: '#10b981' }}>基准稳态运行：</strong>
                      <span style={{ fontSize: '13px', color: 'var(--text-main)' }}>{meta.stable}</span>
                    </div>
                    <div>
                      <strong style={{ fontSize: '12px', color: 'var(--danger-color)' }}>脆弱过载红线：</strong>
                      <span style={{ fontSize: '13px', color: 'var(--text-main)' }}>{meta.overload}</span>
                    </div>
                  </div>
                </div>

                {/* 整体状态 */}
                <RadioPicker
                  label="主题整体状态"
                  options={[...SANDBOX_STATUS_OPTIONS]}
                  value={box.status || ''}
                  onChange={(v) => onStatusChange(id, v)}
                  hint="由你单独判断，不根据五引擎分数计算。"
                />

                {/* 关联基础资料提示 */}
                {id === 'AN' && (
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    教育背景直接关联基础填写模块中的教育经历，不重复录入；工作履历可关联基础填写中的职业与组织信息，也允许补充历史经历。
                  </p>
                )}
                {id === 'IN' && (
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    社会身份与职业身份、组织归属直接关联基础填写模块，不重复录入；此处补充组织内部职位、决策权限、管理范围与资源调用权限。
                  </p>
                )}
                {id === 'RN' && (
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    核心信任对象可直接关联人物管理中的已有角色；下方动态关系对象列表继续保留，可添加或编辑。
                  </p>
                )}

                {/* 字段 */}
                <div className="cv-auto" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 20px' }}>
                  {meta.fields.map((def) => (
                    <div key={def.key} style={def.type === 'textarea' ? { gridColumn: '1 / -1' } : undefined}>
                      {renderField(def, box, id, onFieldChange)}
                    </div>
                  ))}
                </div>

                {/* 结构化记录 */}
                {meta.records.map((record) => (
                  <RecordEditor
                    key={record.key}
                    title={record.label}
                    records={Array.isArray(box.records?.[record.key]) ? box.records[record.key] : []}
                    fields={record.fields}
                    onChange={(records) => onRecordsChange(id, record.key, records)}
                  />
                ))}

                {/* RN 动态关系对象列表 */}
                {id === 'RN' && (
                  <RecordEditor
                    title="动态关系对象列表"
                    records={Array.isArray(box.relations) ? box.relations : []}
                    fields={RN_RELATION_FIELDS}
                    onChange={(relations) => onRelationsChange(id, relations)}
                    addLabel="+ 添加关系"
                    emptyHint="暂无关系对象，点击上方添加。"
                  />
                )}

                {/* 历史表现文本（保留，不再作为主要填写入口） */}
                <div style={{ borderTop: '1px dashed var(--card-border)', margin: '4px 0' }} />
                <div className="cv-auto" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 20px' }}>
                  <TextArea
                    label="基准稳态下的人物实际表现（历史文本）"
                    value={box.actualPerformance ?? ''}
                    onChange={(v) => onFieldChange(id, 'actualPerformance', v, 'box')}
                    rows={2}
                  />
                  <TextArea
                    label="过载时的人物实际表现（历史文本）"
                    value={box.overloadPerformance ?? ''}
                    onChange={(v) => onFieldChange(id, 'overloadPerformance', v, 'box')}
                    rows={2}
                  />
                </div>

                {/* 引擎关联 */}
                <EngineLinkBlock boxId={id} box={box} onEngineLinkChange={onEngineLinkChange} />
              </div>
            )}
          </div>
        )
      })}

      {/* 关联矩阵总览 */}
      <MatrixOverview data={data} onJump={jumpTo} />
    </div>
  )
}
