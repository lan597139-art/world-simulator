/**
 * 作品（书）结构：章节目录。
 *
 * 作品本质是一本书：这里把作品的章节按顺序组织成目录，支持新增章节、
 * 从写作章节加入、重命名、排序与删除。关联了写作章节的条目会显示来源与
 * 字数，并可一键打开对应写作继续编辑，形成作品与写作的双向互通。
 */
import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileText,
  FolderPlus,
  ListOrdered,
  Pencil,
  Plus,
  Trash2,
  PenLine,
  X,
} from 'lucide-react'

type Lang = 'zh' | 'en'

import type { WorkChapter } from '../../api/creativeWorks'

const CHAPTER_STATUS_LABEL: Record<WorkChapter['status'], string> = {
  draft: '草稿',
  in_progress: '创作中',
  completed: '已完成',
  archived: '已归档',
}

function chapterCopy(lang: Lang) {
  return lang === 'zh'
    ? {
        heading: '目录',
        subheading: '作品结构',
        count: '章',
        words: '字',
        addManual: '新增章节',
        addFromWriting: '从写作加入',
        openWriting: '打开写作',
        rename: '重命名',
        save: '保存',
        cancel: '取消',
        deleteConfirm: '确定删除这一章吗？已关联的写作章节不会被删除。',
        noChapters: '还没有章节。先新增章节，或从写作里挑选章节加入这部作品。',
        emptyFilter: '没有可加入的写作章节。先在写作里完成一些内容。',
        manual: '作品章节',
        writing: '写作章节',
        linked: '已关联写作',
        untitled: '未命名章节',
        summary: '章节简介',
      }
    : {
        heading: 'Table of Contents',
        subheading: 'Book structure',
        count: 'ch.',
        words: 'words',
        addManual: 'Add chapter',
        addFromWriting: 'Add from writing',
        openWriting: 'Open writing',
        rename: 'Rename',
        save: 'Save',
        cancel: 'Cancel',
        deleteConfirm: 'Delete this chapter? The linked writing chapter is kept.',
        noChapters: 'No chapters yet. Add a chapter or pick one from writing to enter this work.',
        emptyFilter: 'No writing chapters available. Write some content first.',
        manual: 'Work chapter',
        writing: 'Writing chapter',
        linked: 'Linked to writing',
        untitled: 'Untitled chapter',
        summary: 'Chapter summary',
      }
}

export default function WorkChaptersSection({
  lang,
  chapters,
  loading,
  onAddManual,
  onOpenPicker,
  onReorder,
  onUpdate,
  onDelete,
  onOpenWriting,
}: {
  lang: Lang
  chapters: WorkChapter[]
  loading: boolean
  onAddManual: () => void
  onOpenPicker: () => void
  onReorder: (chapterIds: string[]) => Promise<void>
  onUpdate: (chapter: WorkChapter, payload: { title?: string; summary?: string; status?: WorkChapter['status'] }) => Promise<void>
  onDelete: (chapter: WorkChapter) => Promise<void>
  onOpenWriting: (chapter: WorkChapter) => void
}) {
  const t = chapterCopy(lang)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [draftSummary, setDraftSummary] = useState('')

  const totalWords = chapters.reduce((sum, chapter) => sum + (chapter.word_count || 0), 0)

  const startEdit = (chapter: WorkChapter) => {
    setEditingId(chapter.id)
    setDraftTitle(chapter.title)
    setDraftSummary(chapter.summary || '')
  }

  const commitEdit = async (chapter: WorkChapter) => {
    const title = draftTitle.trim()
    const summary = draftSummary.trim()
    setEditingId(null)
    setSummaryOpen(false)
    const payload: { title?: string; summary?: string } = {}
    if (title && title !== chapter.title) payload.title = title
    if (summary && summary !== (chapter.summary || '')) payload.summary = summary
    if (Object.keys(payload).length === 0) return
    await onUpdate(chapter, payload)
  }

  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= chapters.length) return
    const next = [...chapters]
    ;[next[index], next[target]] = [next[target], next[index]]
    await onReorder(next.map((chapter) => chapter.id))
  }

  return (
    <section className="cw-detail-section cw-chapters">
      <div className="cw-chapter-head">
        <h3>
          <ListOrdered size={13} /> {t.heading}
          <small>{chapters.length} {t.count} · {totalWords} {t.words}</small>
        </h3>
        <div className="cw-chapter-add">
          <button type="button" className="cw-secondary-button" onClick={onAddManual}><Plus size={12} /> {t.addManual}</button>
          <button type="button" className="cw-secondary-button" onClick={onOpenPicker}><FolderPlus size={12} /> {t.addFromWriting}</button>
        </div>
      </div>
      <p className="cw-field-hint">{t.subheading}：作品按章节组织成目录，写作完成的章节可以选择进入作品。</p>

      {loading ? (
        <div className="cw-chapter-loading">{lang === 'zh' ? '正在加载目录…' : 'Loading chapters…'}</div>
      ) : chapters.length === 0 ? (
        <div className="cw-chapter-empty">
          <FileText size={20} strokeWidth={1.3} aria-hidden="true" />
          <span>{t.noChapters}</span>
        </div>
      ) : (
        <ol className="cw-chapter-list">
          {chapters.map((chapter, index) => (
            <li key={chapter.id} className={`cw-chapter-row${chapter.source === 'writing' ? ' is-writing' : ''}`}>
              <span className="cw-chapter-index">{index + 1}</span>
              <div className="cw-chapter-main">
                {editingId === chapter.id ? (
                  <>
                    <input
                      className="cw-chapter-input"
                      value={draftTitle}
                      maxLength={160}
                      autoFocus
                      onChange={(event) => setDraftTitle(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void commitEdit(chapter)
                        if (event.key === 'Escape') setEditingId(null)
                      }}
                    />
                    {summaryOpen && (
                      <input
                        className="cw-chapter-input"
                        value={draftSummary}
                        maxLength={200}
                        placeholder={t.summary}
                        onChange={(event) => setDraftSummary(event.target.value)}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <div className="cw-chapter-title-row">
                      <span className="cw-chapter-title">{chapter.title || t.untitled}</span>
                      <span className={`cw-chapter-badge is-${chapter.source}`}>{chapter.source === 'writing' ? t.writing : t.manual}</span>
                      <span className={`cw-chapter-status is-${chapter.status}`}>{CHAPTER_STATUS_LABEL[chapter.status]}</span>
                    </div>
                    <div className="cw-chapter-meta">
                      <span>{chapter.word_count || 0} {t.words}</span>
                      {chapter.story_title && <span className="cw-chapter-story">{chapter.story_title}</span>}
                    </div>
                    {chapter.summary && <div className="cw-chapter-summary">{chapter.summary}</div>}
                  </>
                )}
              </div>
              <div className="cw-chapter-actions">
                {editingId === chapter.id ? (
                  <>
                    <button type="button" className="cw-icon-button" title={t.save} onClick={() => void commitEdit(chapter)}><Check size={13} /></button>
                    <button type="button" className="cw-icon-button" title={t.cancel} onClick={() => setEditingId(null)}><X size={13} /></button>
                  </>
                ) : (
                  <>
                    <button type="button" className="cw-icon-button" title={t.rename} onClick={() => { setSummaryOpen(true); startEdit(chapter) }}><Pencil size={12} /></button>
                    {chapter.story_id && (
                      <button type="button" className="cw-icon-button" title={t.openWriting} onClick={() => onOpenWriting(chapter)}><PenLine size={12} /></button>
                    )}
                    <button type="button" className="cw-icon-button" disabled={index === 0} title={lang === 'zh' ? '上移' : 'Move up'} onClick={() => void move(index, -1)}><ArrowUp size={12} /></button>
                    <button type="button" className="cw-icon-button" disabled={index === chapters.length - 1} title={lang === 'zh' ? '下移' : 'Move down'} onClick={() => void move(index, 1)}><ArrowDown size={12} /></button>
                    <button type="button" className="cw-icon-button is-danger" title={lang === 'zh' ? '删除' : 'Delete'} onClick={() => void onDelete(chapter)}><Trash2 size={12} /></button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
