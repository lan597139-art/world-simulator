import { useEffect, useState } from 'react'
import { ChevronDown, Check, AlertCircle, CircleDashed } from 'lucide-react'
import { getWorldProgress, getWorldProgressSnapshot, type WorldProgress, type WorldProgressSnapshot } from '../../api/worldProgress'

type Lang = 'zh' | 'en'

const GRADE_LABEL: Record<string, { zh: string; en: string }> = {
  rich: { zh: '建设完善', en: 'Rich' },
  developing: { zh: '完善中', en: 'Developing' },
  starting: { zh: '起步', en: 'Starting' },
  empty: { zh: '待建设', en: 'Sparse' },
}

const STATUS_LABEL: Record<string, { zh: string; en: string }> = {
  done: { zh: '已完成', en: 'Done' },
  partial: { zh: '进行中', en: 'In progress' },
  empty: { zh: '未开始', en: 'Empty' },
}

function t(lang: Lang, zh: string, en: string) {
  return lang === 'zh' ? zh : en
}

/**
 * 世界完善进度：卡片上展示总体进度，点击展开各类别实际值 / 目标值与建议。
 * 进度只统计真实数据，不虚构评分，也不触发任何灵果消费。
 */
export default function WorldProgressCard({
  worldId,
  lang,
}: {
  worldId: string
  lang: Lang
}) {
  const [snapshot, setSnapshot] = useState<WorldProgressSnapshot | null>(null)
  const [detail, setDetail] = useState<WorldProgress | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')
  const [loadingDetail, setLoadingDetail] = useState(false)

  useEffect(() => {
    let cancelled = false
    getWorldProgressSnapshot(worldId)
      .then((row) => { if (!cancelled) { setSnapshot(row); setError('') } })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : '进度读取失败') })
    return () => { cancelled = true }
  }, [worldId])

  const toggle = async () => {
    const next = !expanded
    setExpanded(next)
    if (next && !detail) {
      setLoadingDetail(true)
      try {
        setDetail(await getWorldProgress(worldId))
      } catch (err) {
        setError(err instanceof Error ? err.message : '进度读取失败')
      } finally {
        setLoadingDetail(false)
      }
    }
  }

  if (error && !snapshot) return null
  if (!snapshot) return null

  const percent = snapshot.percent
  const grade = GRADE_LABEL[snapshot.grade] || GRADE_LABEL.empty
  const barColor = percent >= 90 ? 'var(--ws-pal-green, #34d399)'
    : percent >= 60 ? 'var(--primary-color)'
    : percent >= 25 ? 'var(--ws-pal-amber, #fbbf24)'
    : 'var(--text-muted)'

  return (
    <div style={{ marginTop: 4, borderTop: '1px solid var(--card-border)', paddingTop: 10 }}>
      <button
        type="button"
        onClick={(event) => { event.stopPropagation(); void toggle() }}
        style={{
          display: 'flex', alignItems: 'center', gap: 8, width: '100%',
          background: 'transparent', border: 'none', cursor: 'pointer',
          color: 'var(--text-muted)', fontSize: 11, padding: 0, textAlign: 'left',
        }}
      >
        <span style={{ flex: 1 }}>{t(lang, '完善进度', 'Completeness')}</span>
        <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-main)' }}>{percent}%</span>
        <span style={{ color: barColor, fontSize: 10 }}>{t(lang, grade.zh, grade.en)}</span>
        <ChevronDown size={13} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
      </button>

      <div style={{ marginTop: 6, height: 6, borderRadius: 999, background: 'color-mix(in srgb, var(--text-main) 10%, transparent)', overflow: 'hidden' }}>
        <div style={{ width: `${percent}%`, height: '100%', background: barColor, transition: 'width 0.3s ease' }} />
      </div>

      {snapshot.next_hint ? (
        <p style={{ margin: '6px 0 0', fontSize: 10, color: 'var(--text-muted)' }}>
          {t(lang, '建议补充', 'Next')}：{snapshot.next_hint}
        </p>
      ) : null}

      {expanded ? (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {loadingDetail && !detail ? (
            <p style={{ margin: 0, fontSize: 10, color: 'var(--text-muted)' }}>…</p>
          ) : null}
          {detail ? detail.metrics.map((metric) => {
            const status = STATUS_LABEL[metric.status] || STATUS_LABEL.empty
            const Icon = metric.status === 'done' ? Check : metric.status === 'partial' ? AlertCircle : CircleDashed
            return (
              <div key={metric.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                <Icon size={12} style={{ color: metric.status === 'done' ? 'var(--ws-pal-green, #34d399)' : metric.status === 'partial' ? 'var(--ws-pal-amber, #fbbf24)' : 'var(--text-muted)', flexShrink: 0 }} />
                <span style={{ flex: 1, color: 'var(--text-main)' }}>{t(lang, metric.label_zh, metric.label_en)}</span>
                <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{metric.actual}/{metric.target}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>{t(lang, status.zh, status.en)}</span>
              </div>
            )
          }) : null}
          {error ? <p style={{ margin: 0, fontSize: 10, color: 'var(--danger-color, #f87171)' }}>{error}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
