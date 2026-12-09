/**
 * 写作章节选择器：把写作产出的章节挑选进入作品（书）的目录。
 *
 * 写作与作品双向互通：写作完成的章节可以在这里选择加入作品，加入后作品目录
 * 会建立对应章节，并记录写作字数与来源，之后仍可一键回到写作继续编辑。
 */
import { useEffect, useMemo, useState } from 'react'
import { BookPlus, Search, X, Check } from 'lucide-react'

type Lang = 'zh' | 'en'

export type WritingStoryLite = {
  id: string
  title: string
  word_count: number
  world_id: string | null
  updated_at: string
}

function pickerCopy(lang: Lang) {
  return lang === 'zh'
    ? {
        eyebrow: 'WRITING',
        title: '从写作加入章节',
        hint: '选择写作里已完成的章节，按顺序加入这部作品。已加入的章节不会重复显示。',
        search: '搜索章节…',
        empty: '还没有写作章节。先去写作工作台完成一些内容。',
        added: '已加入作品',
        emptyFilter: '没有可加入的章节。',
        selected: '已选择',
        add: '加入作品',
        adding: '加入中…',
        close: '关闭',
      }
    : {
        eyebrow: 'WRITING',
        title: 'Add chapters from writing',
        hint: 'Pick finished writing chapters to add to this work in order. Already added chapters are hidden.',
        search: 'Search chapters…',
        empty: 'No writing chapters yet. Write some content first.',
        added: 'Added to work',
        emptyFilter: 'No chapters to add.',
        selected: 'selected',
        add: 'Add to work',
        adding: 'Adding…',
        close: 'Close',
      }
}

export default function ChapterPickerModal({
  lang,
  stories,
  loading,
  linkedStoryIds,
  onAdd,
  onClose,
}: {
  lang: Lang
  stories: WritingStoryLite[]
  loading: boolean
  linkedStoryIds: string[]
  onAdd: (storyIds: string[]) => Promise<void>
  onClose: () => void
}) {
  const t = pickerCopy(lang)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const linked = useMemo(() => new Set(linkedStoryIds), [linkedStoryIds])
  const available = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return stories.filter((story) => {
      if (story.id && linked.has(story.id)) return false
      if (!needle) return true
      return story.title.toLowerCase().includes(needle)
    })
  }, [stories, linked, query])

  useEffect(() => {
    setSelected((prev) => prev.filter((id) => available.some((story) => story.id === id)))
  }, [available])

  const toggle = (storyId: string) => {
    setSelected((prev) => (prev.includes(storyId) ? prev.filter((id) => id !== storyId) : [...prev, storyId]))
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
      <section className="cw-modal cw-picker" role="dialog" aria-modal="true" aria-labelledby="cw-picker-title">
        <header className="cw-modal-head">
          <div>
            <span className="cw-eyebrow">{t.eyebrow}</span>
            <h2 id="cw-picker-title">{t.title}</h2>
          </div>
          <button type="button" className="cw-icon-button" onClick={onClose} title={t.close}><X size={16} /></button>
        </header>
        <div className="cw-picker-body">
          <div className="cw-search">
            <Search size={13} strokeWidth={1.8} aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.search} aria-label={t.search} />
            {query && <button type="button" onClick={() => setQuery('')}><X size={12} /></button>}
          </div>
          <p className="cw-field-hint">{t.hint}</p>
          {loading ? (
            <div className="cw-chapter-loading">{lang === 'zh' ? '正在加载写作章节…' : 'Loading writing chapters…'}</div>
          ) : available.length === 0 ? (
            <div className="cw-chapter-empty">
              <BookPlus size={20} strokeWidth={1.3} aria-hidden="true" />
              <span>{query ? t.emptyFilter : t.empty}</span>
            </div>
          ) : (
            <div className="cw-picker-list">
              {available.map((story) => {
                const isSelected = selected.includes(story.id)
                return (
                  <button
                    key={story.id}
                    type="button"
                    className={`cw-picker-item${isSelected ? ' is-selected' : ''}`}
                    onClick={() => toggle(story.id)}
                  >
                    <span className="cw-option-check"><Check size={11} /></span>
                    <span className="cw-picker-item-main">
                      <strong>{story.title || (lang === 'zh' ? '未命名章节' : 'Untitled chapter')}</strong>
                      <small>{story.word_count || 0} {lang === 'zh' ? '字' : 'words'} · {story.world_id || (lang === 'zh' ? '未关联世界' : 'no world')}</small>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <footer className="cw-modal-foot">
          <span className="cw-picker-count">
            {selected.length} {t.selected}
          </span>
          <button type="button" className="cw-text-button" onClick={onClose} disabled={busy}>{t.close}</button>
          <button type="button" className="cw-primary-button" onClick={() => void submit()} disabled={selected.length === 0 || busy}>
            <BookPlus size={12} /> {busy ? t.adding : t.add}
          </button>
        </footer>
      </section>
    </div>
  )
}
