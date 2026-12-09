import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  List,
  MessageCircle,
  Minus,
  Moon,
  Plus,
  Send,
  Settings2,
  Share2,
  Sun,
  X,
} from 'lucide-react'
import {
  cheerQuad,
  commentOnWork,
  favoriteWork,
  likePublicWork,
  listComments,
  publicDetail,
  recommendPublicWork,
  tipPublicWork,
  unrecommendPublicWork,
  unlikePublicWork,
  type PublicWork,
} from '../api/community'
import { recordView } from '../api/socialCore'
import '../styles/community-reader.css'

type Lang = 'zh' | 'en'

type ReaderTheme = 'light' | 'sepia' | 'dark'

interface ReaderSettings {
  fontSize: number
  lineHeight: number
  theme: ReaderTheme
}

interface ReaderProgress {
  index: number
  ratio: number
}

const SETTINGS_KEY = 'ws.readerSettings'
const SETTING_FONT_MIN = 14
const SETTING_FONT_MAX = 22

const DEFAULT_SETTINGS: ReaderSettings = { fontSize: 17, lineHeight: 1.9, theme: 'light' }

const TIP_PRESETS = [5, 10, 20, 50]

const COPY: Record<Lang, Record<string, string>> = {
  zh: {
    back: '返回探索',
    font: '字号',
    line: '行距',
    theme: '主题',
    light: '浅色',
    sepia: '护眼',
    dark: '夜间',
    toc: '目录',
    settings: '设置',
    comments: '评论',
    share: '分享',
    chapter: '章节',
    chapterOne: '正文',
    totalChapters: '共 {n} 章',
    reading: '已读 {p}%',
    read: '已读',
    author: '作者',
    anonymous: '匿名创作者',
    like: '点赞',
    favorite: '收藏',
    recommend: '推荐',
    quad: '一键四连',
    tip: '打赏',
    comment: '评论',
    view: '浏览',
    noChapters: '这是一篇单篇作品，没有分章。',
    finish: '全文读完 · 感谢阅读，欢迎在下方互动',
    prev: '上一章',
    next: '下一章',
    empty: '作品内容暂时无法展示，可能尚未公开。',
    error: '阅读器加载失败',
    retry: '重新加载',
    noComments: '还没有评论，来说点什么吧。',
    commentPlaceholder: '写下你的评论…',
    send: '发送',
    tipHint: '消耗灵果的独立打赏，与一键四连的免费打赏相互独立。',
    tipAmount: '灵果',
    tipInvalid: '请输入有效的打赏数量（1-9999）',
    tipSuccess: '打赏成功',
    quadFailed: '一键四连失败，请稍后重试',
    liked: '已点赞',
    shared: '链接已复制',
    shareFail: '复制失败，请手动复制地址栏链接',
    commentSent: '评论已发送',
    small: '小',
    large: '大',
    commentsPanel: '评论',
    readingTime: '约 {n} 分钟读完',
  },
  en: {
    back: 'Back',
    font: 'Font',
    line: 'Line',
    theme: 'Theme',
    light: 'Light',
    sepia: 'Sepia',
    dark: 'Dark',
    toc: 'Contents',
    settings: 'Settings',
    comments: 'Comments',
    share: 'Share',
    chapter: 'Chapter',
    chapterOne: 'Reading',
    totalChapters: '{n} chapters',
    reading: '{p}% read',
    read: 'Read',
    author: 'Author',
    anonymous: 'Anonymous',
    like: 'Like',
    favorite: 'Save',
    recommend: 'Boost',
    quad: 'Quad',
    tip: 'Tip',
    comment: 'Comment',
    view: 'Views',
    noChapters: 'This is a single piece without chapters.',
    finish: 'Finished · thanks for reading, feel free to interact below',
    prev: 'Previous',
    next: 'Next',
    empty: 'The content is unavailable, possibly not public yet.',
    error: 'Failed to load the reader',
    retry: 'Retry',
    noComments: 'No comments yet. Be the first to say something.',
    commentPlaceholder: 'Write a comment…',
    send: 'Send',
    tipHint: 'A paid tip that uses fruit, separate from the free quad cheer.',
    tipAmount: 'fruit',
    tipInvalid: 'Enter a valid tip amount (1-9999)',
    tipSuccess: 'Tip sent',
    quadFailed: 'Quad action failed, please try again',
    liked: 'Liked',
    shared: 'Link copied',
    shareFail: 'Copy failed, please copy the address bar manually',
    commentSent: 'Comment sent',
    small: 'A',
    large: 'A',
    commentsPanel: 'Comments',
    readingTime: 'About {n} min to read',
  },
}

function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(value).then(() => true).catch(() => false)
    }
  } catch {
    /* fall through */
  }
  return Promise.resolve(false)
}

function formatDate(value: string | null | undefined, lang: Lang) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

function loadSettings(): ReaderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>
    return {
      fontSize: Math.min(SETTING_FONT_MAX, Math.max(SETTING_FONT_MIN, Number(parsed.fontSize) || DEFAULT_SETTINGS.fontSize)),
      lineHeight: Math.min(2.4, Math.max(1.5, Number(parsed.lineHeight) || DEFAULT_SETTINGS.lineHeight)),
      theme: parsed.theme === 'sepia' || parsed.theme === 'dark' ? parsed.theme : 'light',
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

function progressKey(publicId: string) {
  return `ws.readerProgress.${publicId}`
}

function readProgress(publicId: string): ReaderProgress | null {
  try {
    const raw = localStorage.getItem(progressKey(publicId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ReaderProgress>
    if (typeof parsed.index !== 'number') return null
    return { index: parsed.index, ratio: Number(parsed.ratio) || 0 }
  } catch {
    return null
  }
}

function writeProgress(publicId: string, progress: ReaderProgress) {
  try {
    localStorage.setItem(progressKey(publicId), JSON.stringify(progress))
  } catch {
    /* ignore quota errors */
  }
}

interface ReaderChapter {
  title: string
  content: string
  date?: string | null
}

function toChapters(work: PublicWork): ReaderChapter[] {
  const items = work.content?.snapshot?.items
  if (!Array.isArray(items) || items.length === 0) return []
  return items.map((item, index) => ({
    title: item.title || `${COPY.zh.chapter} ${index + 1}`,
    content: item.content || '',
    date: typeof item.date === 'string' ? item.date : undefined,
  }))
}

interface Props {
  lang: Lang
  workId: string
  onBack: () => void
  onOpenProfile?: (userId: string) => void
}

export default function CommunityReaderPage({ lang, workId, onBack, onOpenProfile }: Props) {
  const copy = COPY[lang]
  const [work, setWork] = useState<PublicWork | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'fail'>('idle')
  const [chapters, setChapters] = useState<ReaderChapter[]>([])
  const [index, setIndex] = useState(0)
  const [comments, setComments] = useState<Array<{ id: string; body: string; created_at?: string }>>([])
  const [commentBody, setCommentBody] = useState('')
  const [tipOpen, setTipOpen] = useState(false)
  const [tipAmount, setTipAmount] = useState<number>(TIP_PRESETS[1])
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS)
  const [tocOpen, setTocOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const restoredRef = useRef(false)

  useEffect(() => {
    setSettings(loadSettings())
  }, [])

  useEffect(() => {
    setTipOpen(false)
    setCommentsOpen(false)
    setSettingsOpen(false)
    setTocOpen(false)
  }, [workId])

  // 加载作品详情（仅一次），并按章节切分。
  useEffect(() => {
    if (!workId) {
      setError(copy.error)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    setWork(null)
    setChapters([])
    restoredRef.current = false
    publicDetail(workId)
      .then((fresh) => {
        if (cancelled) return
        setWork(fresh)
        setChapters(toChapters(fresh))
        const saved = readProgress(workId)
        setIndex((saved && saved.index > 0 ? saved.index : 0))
      })
      .catch(() => {
        if (!cancelled) setError(copy.error)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    recordView('work', workId).catch(() => undefined)
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workId])

  // 加载评论。
  useEffect(() => {
    if (!workId) return
    let cancelled = false
    listComments(workId)
      .then((rows) => { if (!cancelled) setComments(rows) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [workId])

  const chapter = useMemo(() => chapters[index] || null, [chapters, index])

  const totalChars = useMemo(
    () => chapters.reduce((sum, item) => sum + item.content.length, 0),
    [chapters],
  )
  const minutes = Math.max(1, Math.round(totalChars / 350))

  // 记录进度（防抖，避免每次滚动都写 localStorage）。
  const saveProgress = useCallback(
    (nextIndex: number, value: number) => {
      if (!workId) return
      writeProgress(workId, { index: nextIndex, ratio: value })
    },
    [workId],
  )

  const progressTimer = useRef<number | null>(null)
  const [ratio, setRatio] = useState(0)

  const handleScroll = useCallback(() => {
    const node = scrollRef.current
    if (!node) return
    const max = node.scrollHeight - node.clientHeight
    const next = max > 0 ? Math.min(1, Math.max(0, node.scrollTop / max)) : 0
    setRatio(next)
    if (progressTimer.current) window.clearTimeout(progressTimer.current)
    progressTimer.current = window.setTimeout(() => {
      saveProgress(index, next)
    }, 400)
  }, [index, saveProgress])

  useEffect(() => () => {
    if (progressTimer.current) window.clearTimeout(progressTimer.current)
  }, [])

  // 首次加载完成后恢复上次阅读位置；之后用户切换章节则回到章首。
  useEffect(() => {
    if (loading || chapters.length === 0 || !scrollRef.current) return
    const node = scrollRef.current
    if (!restoredRef.current) {
      restoredRef.current = true
      const saved = readProgress(workId)
      const targetRatio = saved && saved.index === index ? saved.ratio : 0
      window.setTimeout(() => {
        const current = scrollRef.current
        if (!current) return
        const max = current.scrollHeight - current.clientHeight
        current.scrollTop = Math.max(0, max * targetRatio)
      }, 40)
      saveProgress(index, targetRatio)
      return
    }
    node.scrollTop = 0
    setRatio(0)
    saveProgress(index, 0)
  }, [index, loading, chapters.length, workId, saveProgress])

  const goChapter = useCallback((next: number) => {
    if (chapters.length === 0) return
    setIndex(Math.min(chapters.length - 1, Math.max(0, next)))
  }, [chapters.length])

  // 键盘快捷键：←/→ 章节，T 目录，S 设置，C 评论，Esc 关闭抽屉。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return
      if (event.key === 'ArrowLeft') { event.preventDefault(); goChapter(index - 1) }
      else if (event.key === 'ArrowRight') { event.preventDefault(); goChapter(index + 1) }
      else if (event.key === 't' || event.key === 'T') setTocOpen((open) => !open)
      else if (event.key === 's' || event.key === 'S') setSettingsOpen((open) => !open)
      else if (event.key === 'c' || event.key === 'C') setCommentsOpen((open) => !open)
      else if (event.key === 'Escape') { setTocOpen(false); setSettingsOpen(false); setCommentsOpen(false) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goChapter, index])

  useEffect(() => {
    const onPop = () => {
      if (!window.location.search.includes('page=community-reader')) onBack()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [onBack])

  const updateSettings = (patch: Partial<ReaderSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch }
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}?page=community-reader&work=${encodeURIComponent(workId)}`
    const ok = await copyText(url)
    setShareState(ok ? 'copied' : 'fail')
    if (ok) window.setTimeout(() => setShareState('idle'), 2600)
  }

  const runQuad = async () => {
    setBusy('quad')
    setNotice('')
    try {
      await cheerQuad(workId)
      // BUG-8：一键四连成功后不再弹出提示，避免文案生硬与“打赏未消耗灵果”的歧义。
      setWork((current) => current ? {
        ...current,
        liked_by_me: true,
        favorited_by_me: true,
        like_count: current.like_count + 1,
        favorite_count: current.favorite_count + 1,
        recommend_count: current.recommend_count + 1,
        free_tip_count: current.free_tip_count + 1,
      } : current)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.quadFailed)
    } finally {
      setBusy('')
    }
  }

  const toggleLike = async () => {
    setBusy('like')
    setNotice('')
    try {
      const liked = !work?.liked_by_me
      await (liked ? likePublicWork(workId) : unlikePublicWork(workId))
      setWork((current) => current ? {
        ...current,
        liked_by_me: liked,
        like_count: Math.max(0, current.like_count + (liked ? 1 : -1)),
      } : current)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.like)
    } finally {
      setBusy('')
    }
  }

  const toggleFavorite = async () => {
    setBusy('favorite')
    setNotice('')
    try {
      const favorited = !work?.favorited_by_me
      await favoriteWork(workId)
      setWork((current) => current ? {
        ...current,
        favorited_by_me: favorited,
        favorite_count: Math.max(0, current.favorite_count + (favorited ? 1 : -1)),
      } : current)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.favorite)
    } finally {
      setBusy('')
    }
  }

  const toggleRecommend = async () => {
    setBusy('recommend')
    setNotice('')
    try {
      const recommended = !work?.recommended_by_me
      await (recommended ? recommendPublicWork(workId) : unrecommendPublicWork(workId))
      setWork((current) => current ? {
        ...current,
        recommended_by_me: recommended,
        recommend_count: Math.max(0, current.recommend_count + (recommended ? 1 : -1)),
      } : current)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.recommend)
    } finally {
      setBusy('')
    }
  }

  const submitComment = async () => {
    const body = commentBody.trim()
    if (!body) return
    setBusy('comment')
    setNotice('')
    try {
      await commentOnWork(workId, body)
      setCommentBody('')
      const rows = await listComments(workId)
      setComments(rows)
      setWork((current) => current ? { ...current, comment_count: current.comment_count + 1 } : current)
      setNotice(copy.commentSent)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.send)
    } finally {
      setBusy('')
    }
  }

  const submitTip = async (amount: number) => {
    if (!Number.isFinite(amount) || amount < 1 || amount > 9999) {
      setNotice(copy.tipInvalid)
      return
    }
    setBusy('tip')
    setNotice('')
    try {
      await tipPublicWork(workId, amount)
      setNotice(`${copy.tipSuccess} · ${amount} ${copy.tipAmount}`)
      setWork((current) => current ? { ...current, tip_fruit_total: current.tip_fruit_total + amount } : current)
      setTipOpen(false)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.tip)
    } finally {
      setBusy('')
    }
  }

  const authorName = work?.author_display || (work?.anonymous ? copy.anonymous : copy.author)
  const authorUserId = work?.author_user_id || null
  const displayTitle = work?.title || ''

  const chapterLabel = (i: number) => (chapters.length <= 1 ? copy.chapterOne : `${copy.chapter} ${i + 1}`)
  const progressPercent = useMemo(() => {
    if (chapters.length === 0) return 0
    const read = chapters.slice(0, index).reduce((sum, item) => sum + item.content.length, 0)
    const add = chapter?.content.length || 0
    const total = totalChars || 1
    return Math.min(100, Math.round(((read + add * ratio) / total) * 100))
  }, [chapters, index, chapter, totalChars, ratio])

  const drawer = tocOpen ? (
    <aside className="rd-drawer" role="dialog" aria-label={copy.toc}>
      <div className="rd-drawer-head">
        <span>{copy.toc}</span>
        <button type="button" className="rd-icon-btn" onClick={() => setTocOpen(false)} aria-label={copy.toc}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="rd-drawer-body">
        {chapters.map((item, i) => (
          <button
            key={`${chapterLabel(i)}-${i}`}
            type="button"
            className={`rd-toc-item${i === index ? ' is-current' : ''}`}
            onClick={() => { goChapter(i); setTocOpen(false) }}
          >
            <span className="rd-toc-no">{chapters.length > 1 ? i + 1 : ''}</span>
            <span className="rd-toc-title">{item.title}</span>
            {i < index ? <Check size={14} className="rd-toc-check" aria-hidden="true" /> : null}
          </button>
        ))}
        {chapters.length === 0 ? <div className="rd-comment-empty">{copy.noChapters}</div> : null}
      </div>
    </aside>
  ) : null

  const settingsDrawer = settingsOpen ? (
    <aside className="rd-drawer" role="dialog" aria-label={copy.settings}>
      <div className="rd-drawer-head">
        <span>{copy.settings}</span>
        <button type="button" className="rd-icon-btn" onClick={() => setSettingsOpen(false)} aria-label={copy.settings}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="rd-drawer-body">
        <div className="rd-setting-group">
          <div className="rd-setting-label">{copy.font}</div>
          <div className="rd-seg">
            <button type="button" className="rd-font-btn" onClick={() => updateSettings({ fontSize: Math.max(SETTING_FONT_MIN, settings.fontSize - 1) })}>
              <Minus size={13} aria-hidden="true" />{copy.small}
            </button>
            <button type="button" className="rd-font-btn is-active" style={{ borderColor: 'var(--rd-accent)', color: 'var(--rd-accent)' }}>
              {settings.fontSize}
            </button>
            <button type="button" className="rd-font-btn" onClick={() => updateSettings({ fontSize: Math.min(SETTING_FONT_MAX, settings.fontSize + 1) })}>
              <Plus size={13} aria-hidden="true" />{copy.large}
            </button>
          </div>
        </div>
        <div className="rd-setting-group">
          <div className="rd-setting-label">{copy.line}</div>
          <div className="rd-seg">
            {[1.6, 1.9, 2.2].map((value) => (
              <button
                key={value}
                type="button"
                className={`rd-seg-btn${Math.abs(settings.lineHeight - value) < 0.01 ? ' is-active' : ''}`}
                onClick={() => updateSettings({ lineHeight: value })}
              >
                {value.toFixed(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="rd-setting-group">
          <div className="rd-setting-label">{copy.theme}</div>
          <div className="rd-seg">
            {(['light', 'sepia', 'dark'] as ReaderTheme[]).map((theme) => (
              <button
                key={theme}
                type="button"
                className={`rd-seg-btn${settings.theme === theme ? ' is-active' : ''}`}
                onClick={() => updateSettings({ theme })}
              >
                {theme === 'light' ? <Sun size={13} aria-hidden="true" /> : theme === 'sepia' ? <BookOpen size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}
                {copy[theme]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  ) : null

  const commentsDrawer = commentsOpen ? (
    <aside className="rd-drawer" role="dialog" aria-label={copy.commentsPanel}>
      <div className="rd-drawer-head">
        <span>{copy.commentsPanel} · {comments.length}</span>
        <button type="button" className="rd-icon-btn" onClick={() => setCommentsOpen(false)} aria-label={copy.commentsPanel}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="rd-drawer-body">
        {comments.length === 0 ? <div className="rd-comment-empty">{copy.noComments}</div> : null}
        {comments.map((row) => (
          <article key={row.id} className="rd-comment">
            <p className="rd-comment-body">{row.body}</p>
            <div className="rd-comment-time">{formatDate(row.created_at, lang) || ''}</div>
          </article>
        ))}
      </div>
      <form className="rd-comment-form" onSubmit={(event) => { event.preventDefault(); void submitComment() }}>
        <input
          className="rd-comment-input"
          value={commentBody}
          placeholder={copy.commentPlaceholder}
          onChange={(event) => setCommentBody(event.target.value)}
          aria-label={copy.commentPlaceholder}
        />
        <button type="submit" className="rd-comment-send" disabled={busy === 'comment' || !commentBody.trim()}>
          {copy.send}
        </button>
      </form>
    </aside>
  ) : null

  const drawersOpen = tocOpen || settingsOpen || commentsOpen

  return (
    <div className="rd-root" data-theme={settings.theme} style={{ ['--rd-font-size' as string]: `${settings.fontSize}px`, ['--rd-line-height' as string]: String(settings.lineHeight) }}>
      <div className="rd-top">
        <button type="button" className="rd-back" onClick={onBack} aria-label={copy.back}>
          <ArrowLeft size={16} aria-hidden="true" />
        </button>
        <div className="rd-top-titles">
          <h1 className="rd-top-title">{displayTitle}</h1>
          <div className="rd-top-author">
            {authorUserId && onOpenProfile ? (
              <button type="button" className="rd-author-link" onClick={() => onOpenProfile(authorUserId)}>
                {authorName}
              </button>
            ) : (
              <span>{authorName}</span>
            )}
          </div>
        </div>
        <div className="rd-top-actions">
          <button type="button" className={`rd-icon-btn${tocOpen ? ' is-active' : ''}`} onClick={() => setTocOpen((open) => !open)} title={copy.toc} aria-label={copy.toc}>
            <List size={15} aria-hidden="true" />
          </button>
          <button type="button" className={`rd-icon-btn${settingsOpen ? ' is-active' : ''}`} onClick={() => setSettingsOpen((open) => !open)} title={copy.settings} aria-label={copy.settings}>
            <Settings2 size={15} aria-hidden="true" />
          </button>
          <button type="button" className={`rd-icon-btn${commentsOpen ? ' is-active' : ''}`} onClick={() => setCommentsOpen((open) => !open)} title={copy.comments} aria-label={copy.comments}>
            <MessageCircle size={15} aria-hidden="true" />
          </button>
          <button type="button" className="rd-icon-btn" onClick={() => void share()} title={copy.share} aria-label={copy.share}>
            <Share2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="rd-progress">
        <div className="rd-progress-bar" style={{ width: `${progressPercent}%` }} />
      </div>

      {notice ? <div className={`rd-notice ${notice.includes('成功') || notice === copy.commentSent ? 'is-ok' : 'is-error'}`}>{notice}</div> : null}
      {!notice && shareState === 'copied' ? <div className="rd-notice is-ok">{copy.shared}</div> : null}
      {!notice && shareState === 'fail' ? <div className="rd-notice is-error">{copy.shareFail}</div> : null}

      {loading ? (
        <div className="rd-state">{lang === 'zh' ? '正在加载作品…' : 'Loading work…'}</div>
      ) : error ? (
        <div className="rd-state rd-state-error">
          {copy.error}
          <div>
            <button type="button" onClick={() => void publicDetail(workId).then((fresh) => { setWork(fresh); setChapters(toChapters(fresh)); setLoading(false); setError('') }).catch(() => setError(copy.error))}>
              {copy.retry}
            </button>
          </div>
        </div>
      ) : (
        <div className="rd-main" ref={scrollRef} onScroll={handleScroll}>
          <div className="rd-scroll">
            {chapters.length > 0 ? (
              <>
                <div className="rd-chapter-head">
                  <span className="rd-chapter-index">
                    {chapterLabel(index)} · {copy.totalChapters.replace('{n}', String(chapters.length))}
                    <span style={{ marginLeft: 10, opacity: 0.8 }}>· {copy.readingTime.replace('{n}', String(minutes))}</span>
                  </span>
                  <h2 className="rd-chapter-title">{chapter?.title}</h2>
                  {chapter?.date ? <div className="rd-chapter-date">{formatDate(chapter.date, lang)}</div> : null}
                </div>
                <p className="rd-prose">{chapter?.content || ''}</p>

                <div className="rd-chapter-nav">
                  <button type="button" className="rd-nav-btn" disabled={index === 0} onClick={() => goChapter(index - 1)}>
                    <ChevronLeft size={14} aria-hidden="true" />
                    {copy.prev}
                  </button>
                  <span className="rd-nav-label">{index + 1} / {chapters.length}</span>
                  <button type="button" className="rd-nav-btn" disabled={index >= chapters.length - 1} onClick={() => goChapter(index + 1)}>
                    {copy.next}
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>

                {index >= chapters.length - 1 ? <div className="rd-finish">{copy.finish}</div> : null}
              </>
            ) : (
              <div className="rd-chapter-head">
                <h2 className="rd-chapter-title">{displayTitle}</h2>
                <p className="rd-prose">{chapter ? chapter.content : copy.empty}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {tipOpen ? (
        <div className="rd-tip-panel">
          <div className="rd-tip-row">
            {TIP_PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                className={`rd-tip-preset${tipAmount === value ? ' is-active' : ''}`}
                onClick={() => setTipAmount(value)}
              >
                {value}
              </button>
            ))}
            <input
              className="rd-tip-input"
              type="number"
              min={1}
              max={9999}
              value={tipAmount}
              onChange={(event) => setTipAmount(Number(event.target.value))}
              aria-label={copy.tip}
            />
            <button type="button" className="rd-tip-send" onClick={() => void submitTip(tipAmount)} disabled={busy === 'tip'}>
              {copy.tip}
            </button>
          </div>
          <div className="rd-tip-hint">{copy.tipHint}</div>
        </div>
      ) : null}

      <div className="rd-bottom">
        <button type="button" className={`rd-action${work?.liked_by_me ? ' is-on' : ''}`} onClick={() => void toggleLike()} disabled={busy === 'like'} title={copy.like}>
          <Heart size={15} aria-hidden="true" />
          <span className="rd-action-count">{work?.like_count ?? 0}</span>
        </button>
        <button type="button" className={`rd-action${work?.favorited_by_me ? ' is-on' : ''}`} onClick={() => void toggleFavorite()} disabled={busy === 'favorite'} title={copy.favorite}>
          <Bookmark size={15} aria-hidden="true" />
          <span className="rd-action-count">{work?.favorite_count ?? 0}</span>
        </button>
        <button type="button" className={`rd-action${work?.recommended_by_me ? ' is-on' : ''}`} onClick={() => void toggleRecommend()} disabled={busy === 'recommend'} title={copy.recommend}>
          <Send size={15} aria-hidden="true" />
          <span className="rd-action-count">{work?.recommend_count ?? 0}</span>
        </button>
        <button type="button" className="rd-action" onClick={() => setCommentsOpen(true)} title={copy.comment}>
          <MessageCircle size={15} aria-hidden="true" />
          <span className="rd-action-count">{work?.comment_count ?? 0}</span>
        </button>
        <div className="rd-spacer" />
        <button type="button" className="rd-quad" onClick={() => void runQuad()} disabled={busy === 'quad'} title={copy.quad}>
          <Send size={13} aria-hidden="true" />
          {copy.quad}
        </button>
        <button type="button" className="rd-action" onClick={() => setTipOpen((open) => !open)} title={copy.tip}>
          <BookOpen size={15} aria-hidden="true" />
          <span className="rd-action-count">{work?.tip_fruit_total ?? 0}</span>
        </button>
      </div>

      {drawersOpen ? <div className="rd-scrim" onClick={() => { setTocOpen(false); setSettingsOpen(false); setCommentsOpen(false) }} /> : null}
      {drawer}
      {settingsDrawer}
      {commentsDrawer}
    </div>
  )
}
