/**
 * 加入作品：在写作工作台里，把当前章节选择进入已有的作品（书）。
 *
 * 写作与作品双向互通：写作完成的章节可以直接挑选作品加入，加入后作品目录
 * 会建立对应章节并记录写作字数，之后仍可从作品目录一键回到写作继续编辑。
 */
import { useMemo, useState } from 'react'
import { BookPlus, Check, Search, X } from 'lucide-react'
import type { CreativeWork } from '../../api/creativeWorks'

type Lang = 'zh' | 'en'

const SCENE_SHORT: Record<string, string> = {
  game: '游戏',
  literature: '文学',
  companion: '角色',
  diary: '日记',
}
const SCENE_SHORT_EN: Record<string, string> = {
  game: 'Game',
  literature: 'Literature',
  companion: 'Companion',
  diary: 'Diary',
}

function copy(lang: Lang) {
  return lang === 'zh'
    ? {
        eyebrow: 'WORK',
        title: '加入作品',
        hint: '选择要把当前章节加入的作品，章节会进入该作品的目录。',
        search: '搜索作品…',
        empty: '还没有作品。先到「我的作品」创建一部作品。',
        emptyFilter: '没有匹配的作品。',
        selected: '已选择',
        add: '加入作品',
        adding: '加入中…',
        close: '关闭',
        confirm: '确定加入',
      }
    : {
        eyebrow: 'WORK',
        title: 'Add to work',
        hint: 'Choose the work this chapter should enter; it will be added to its table of contents.',
        search: 'Search works…',
        empty: 'No works yet. Create one in My Works first.',
        emptyFilter: 'No matching works.',
        selected: 'selected',
        add: 'Add to work',
        adding: 'Adding…',
        close: 'Close',
        confirm: 'Confirm',
      }
}

export default function AddToWorkModal({
  lang,
  works,
  loading,
  storyTitle,
  onAdd,
  onClose,
}: {
  lang: Lang
  works: CreativeWork[]
  loading: boolean
  storyTitle: string
  onAdd: (workIds: string[]) => Promise<void>
  onClose: () => void
}) {
  const t = copy(lang)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const available = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return works
    return works.filter((work) => `${work.title} ${work.summary} ${work.category}`.toLowerCase().includes(needle))
  }, [works, query])

  const toggle = (workId: string) => {
    setSelected((prev) => (prev.includes(workId) ? prev.filter((id) => id !== workId) : [...prev, workId]))
  }

  const submit = async () => {
    if (selected.length === 0) return
    setBusy(true)
    try {
      await onAdd(selected)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cw-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="cw-modal cw-add-work" role="dialog" aria-modal="true" aria-labelledby="cw-add-work-title">
        <header className="cw-modal-head">
          <div>
            <span className="cw-eyebrow">{t.eyebrow}</span>
            <h2 id="cw-add-work-title">{t.title}</h2>
          </div>
          <button type="button" className="cw-icon-button" onClick={onClose} title={t.close}><X size={16} /></button>
        </header>
        <div className="cw-picker-body">
          <p className="cw-field-hint">
            <strong style={{ color: 'var(--text-main)' }}>《{storyTitle}》</strong> · {t.hint}
          </p>
          <div className="cw-search">
            <Search size={13} strokeWidth={1.8} aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.search} aria-label={t.search} />
            {query && <button type="button" onClick={() => setQuery('')}><X size={12} /></button>}
          </div>
          {loading ? (
            <div className="cw-chapter-loading">{lang === 'zh' ? '正在加载作品…' : 'Loading works…'}</div>
          ) : available.length === 0 ? (
            <div className="cw-chapter-empty">
              <BookPlus size={20} strokeWidth={1.3} aria-hidden="true" />
              <span>{query ? t.emptyFilter : t.empty}</span>
            </div>
          ) : (
            <div className="cw-picker-list">
              {available.map((work) => {
                const isSelected = selected.includes(work.id)
                const short = lang === 'zh' ? SCENE_SHORT[work.scene] || work.scene : SCENE_SHORT_EN[work.scene] || work.scene
                return (
                  <button
                    key={work.id}
                    type="button"
                    className={`cw-picker-item${isSelected ? ' is-selected' : ''}`}
                    onClick={() => toggle(work.id)}
                  >
                    <span className="cw-option-check"><Check size={11} /></span>
                    <span className="cw-picker-item-main">
                      <strong>{work.title}</strong>
                      <small>{short} · {work.category || (lang === 'zh' ? '未分类' : 'Uncategorized')}</small>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <footer className="cw-modal-foot">
          <span className="cw-picker-count">{selected.length} {t.selected}</span>
          <button type="button" className="cw-text-button" onClick={onClose} disabled={busy}>{t.close}</button>
          <button type="button" className="cw-primary-button" onClick={() => void submit()} disabled={selected.length === 0 || busy}>
            <BookPlus size={12} /> {busy ? t.adding : t.confirm}
          </button>
        </footer>
      </section>
    </div>
  )
}
