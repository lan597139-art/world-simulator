/**
 * 多级继承（M077）实体来源徽标。
 *
 * 在实体列表中标识该行是「本世界本地」「本地覆盖」还是「外部引用」，
 * 帮助用户理解编辑边界，避免误以为编辑会污染来源世界。
 */
export default function InheritedBadge({
  inherited,
  inheritedFromWorldId,
  isOverride,
  worldName,
  lang = 'zh',
  compact = false,
}: {
  inherited?: boolean
  inheritedFromWorldId?: string | null
  isOverride?: boolean
  worldName?: string | null
  lang?: 'zh' | 'en'
  compact?: boolean
}) {
  if (isOverride) {
    return (
      <span
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 4,
          padding: compact ? '1px 6px' : '2px 7px', borderRadius: 999,
          fontSize: compact ? 9 : 10, fontWeight: 600,
          background: 'rgba(217, 119, 6, 0.14)', color: '#b45309',
          border: '1px solid rgba(217, 119, 6, 0.35)',
        }}
      >
        {lang === 'zh' ? '本地覆盖' : 'Local override'}
      </span>
    )
  }
  if (inherited) {
    const source = worldName || (inheritedFromWorldId ? inheritedFromWorldId.slice(0, 8) : '')
    return (
      <span
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 4,
          padding: compact ? '1px 6px' : '2px 7px', borderRadius: 999,
          fontSize: compact ? 9 : 10, fontWeight: 600,
          background: 'rgba(99, 102, 241, 0.14)', color: 'var(--primary-color)',
          border: '1px solid rgba(99, 102, 241, 0.35)',
        }}
      >
        {lang === 'zh' ? '外部引用' : 'External reference'}
        {source ? ` · ${source}` : ''}
      </span>
    )
  }
  return null
}
