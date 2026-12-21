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
  type SandboxId,
  type SandboxFieldDef,
} from '../../character/sandboxProfile'
import { type RelationRecord } from '../../character/relationships'
import { useState } from 'react'
import { MultiPicker, RadioPicker, TextField, TextArea, RecordEditor } from './CharacterInputs'

export interface CharacterSandboxProfileProps {
  /** `reality_conditions` 的当前状态。 */
  data: Record<string, any>
  /** 统一人物关系数据源（来自 `basic_profile.relationships`），供 RN / IN 引用，不重复填写。 */
  relations: RelationRecord[]
  /** 修改主题字段；`store` 指明字段存放位置。 */
  onFieldChange: (boxId: string, fieldKey: string, value: any, store: SandboxFieldDef['store']) => void
  /** 修改主题整体状态。 */
  onStatusChange: (boxId: string, status: string) => void
  /** 修改某组结构化记录。 */
  onRecordsChange: (boxId: string, recordsKey: string, records: Record<string, any>[]) => void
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

/** 引用展示统一关系数据（只读，不重复填写）。 */
function RelationReferenceList({
  title, hint, relations, emptyHint, columns,
}: {
  title: string
  hint: string
  relations: RelationRecord[]
  emptyHint: string
  columns: Array<'name' | 'relationType' | 'trust' | 'intimacy' | 'socialRelation' | 'organization'>
}) {
  const fieldLabel: Record<string, string> = {
    name: '关系对象',
    relationType: '关系类型',
    trust: '信任程度',
    intimacy: '亲密程度',
    socialRelation: '社会关系',
    organization: '组织关联',
  }
  const valueOf = (record: RelationRecord, key: string): string => {
    const value = record[key as keyof RelationRecord]
    if (Array.isArray(value)) return value.join('、')
    if (value === true) return '是'
    if (value === false) return '否'
    return value || '未填写'
  }
  const detailColumns = columns.filter((column) => column !== 'name')

  return (
    <div style={{ borderTop: '1px dashed var(--card-border)', paddingTop: '14px' }}>
      <h4 style={{ margin: '0 0 6px', fontSize: '13px', color: 'var(--text-main)' }}>{title}</h4>
      <p style={{ margin: '0 0 10px', fontSize: '12px', color: 'var(--text-muted)' }}>{hint}</p>
      {relations.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{emptyHint}</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {relations.map((item) => (
            <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12px', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'rgba(128,128,128,0.05)' }}>
              <strong style={{ color: 'var(--text-main)' }}>{item.name || '未命名'}</strong>
              <span style={{ color: 'var(--text-muted)', textAlign: 'right' }}>
                {detailColumns.map((column) => `${fieldLabel[column]}：${valueOf(item, column)}`).join(' · ')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function CharacterSandboxProfile({
  data, relations, onFieldChange, onStatusChange, onRecordsChange, onEngineLinkChange, activeSandbox, onActiveSandboxChange,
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
                    教育背景直接关联基础填写模块中的教育经历，不重复录入。本区只记录人物真正掌握的能力、技能熟练度与独立完成事务的经验；职业身份与社会地位见 03 IN，行动方式见 04 L4。
                  </p>
                )}
                {id === 'IN' && (
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    社会身份、职业身份与组织归属直接关联基础填写模块，不重复录入。本区只记录人物在社会结构中的位置与权力：阶层、影响力、话语权、职位与资源调用权限；能力本身见 03 AN。
                  </p>
                )}
                {id === 'PN' && (
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    本区只描述长期生存条件：身体、睡眠、饮食、经济、住房与资源。日常如何分配与恢复精力见 04 L1，如何承受消耗与恢复见 04 L2；稳定的个人偏好（喜欢阅读、饮茶、独处等）见 01 基础档案，不重复填写。
                  </p>
                )}
                {id === 'RN' && (
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    核心信任对象直接引用 01「人物关系」中标记为「核心」的关系，此处只展示引用结果，不重复填写。
                  </p>
                )}
                {id === 'MN' && (
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    本区记录价值观、人生目标与不可妥协的原则，回答「什么对人物重要」。观念本身（例如忠诚是什么）见 01 思想与观念印记，判断标准见 04 B，实际行为倾向见 04 C，不重复填写。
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

                {/* 结构化记录：人脉资源改为引用统一关系数据，不重复填写。 */}
                {meta.records.map((record) => {
                  if (id === 'IN' && record.key === 'connections') return null
                  return (
                    <RecordEditor
                      key={record.key}
                      title={record.label}
                      records={Array.isArray(box.records?.[record.key]) ? box.records[record.key] : []}
                      fields={record.fields}
                      onChange={(records) => onRecordsChange(id, record.key, records)}
                    />
                  )
                })}

                {/* RN 核心信任对象：引用统一关系数据中标记为「核心」的关系 */}
                {id === 'RN' && (
                  <RelationReferenceList
                    title="核心信任对象（引用统一关系数据）"
                    hint="核心关系在「人物关系」中统一记录，此处仅引用标记为「核心」的关系，不重复填写。"
                    relations={relations.filter((item) => item.isCore)}
                    emptyHint="暂无标记为核心的核心关系，请在「人物关系」中勾选「是」。"
                    columns={['name', 'relationType', 'trust']}
                  />
                )}

                {/* IN 人脉资源：引用统一关系数据中具有合作 / 组织关联的关系 */}
                {id === 'IN' && (
                  <RelationReferenceList
                    title="人脉资源（引用统一关系数据）"
                    hint="人脉在「人物关系」中统一记录，此处引用具有合作关系或组织关联的关系。"
                    relations={relations.filter((item) =>
                      item.relationType === '盟友' || item.relationType === '长期合伙人'
                      || item.socialRelation === '利益合作' || item.socialRelation === '组织隶属')}
                    emptyHint="暂无人脉关系，请在「人物关系」中添加并设置社会关系。"
                    columns={['name', 'socialRelation', 'organization']}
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
