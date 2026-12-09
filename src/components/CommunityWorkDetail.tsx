import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Gift,
  Heart,
  MessageCircle,
  Send,
  Share2,
  UserRound,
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
import { quadCheer, recordView, getCheerStatus, toggleCheer, type CheerActions } from '../api/socialCore'
import type { StoryItem } from '../api/writing'
import '../styles/community.css'
import '../styles/community-detail.css'

type Lang = 'zh' | 'en'

/** 探索统一作品详情的入口目标：本地创作、世界、OC 与社区公开作品。 */
export type CommunityDetailTarget =
  | { kind: 'story'; work: StoryItem }
  | { kind: 'public'; work: PublicWork }
  | { kind: 'world'; id: string; title: string; summary: string; meta: string }
  | { kind: 'character'; id: string; title: string; summary: string; meta: string; characterId: string; worldId: string }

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
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' })
}

const COPY = {
  zh: {
    story: '创作',
    public: '作品',
    worlds: '世界',
    characters: 'OC',
    draft: '草稿',
    intro: '简介',
    share: '分享',
    shared: '链接已复制',
    quad: '一键四连',
    quadFailed: '一键四连失败，请稍后重试',
    aiTitle: 'AI 互动',
    aiChat: '开始对话',
    aiRelations: '关系网络',
    aiEvents: '互动事件',
    aiMemories: '互动记忆',
    aiSimulation: '进入模拟',
    openWorld: '进入世界',
    openCharacters: '查看人物',
    openWorkbench: '在写作页打开',
    read: '沉浸阅读',
    author: '创作者',
    stats: '互动数据',
    view: '浏览',
    interaction: '互动',
    like: '点赞',
    favorite: '收藏',
    recommend: '推荐',
    comment: '评论',
    forward: '转发 · 分享',
    soon: '即将上线',
    freeTip: '免费打赏次数',
    tipFruit: '实际打赏灵果',
    content: '作品内容',
    comments: '评论',
    commentPlaceholder: '写下你的评论…',
    send: '发送',
    commentEmpty: '还没有评论，来说点什么吧。',
    paidTip: '付费打赏',
    paidTipHint: '消耗灵果的独立打赏，与一键四连的免费打赏相互独立、分别统计。',
    tipFruitBalance: '账户灵果',
    tipFruitTotal: '作品已收灵果',
    tip: '打赏',
    tipSuccess: '打赏成功',
    tipAmount: '灵果',
    tipInvalid: '请输入有效的打赏数量（1-9999）',
    unlike: '取消点赞',
    unfavorite: '取消收藏',
    unrecommend: '取消推荐',
    anonymous: '匿名创作者',
  },
  en: {
    story: 'Writing',
    public: 'Work',
    worlds: 'World',
    characters: 'OC',
    draft: 'Draft',
    intro: 'Intro',
    share: 'Share',
    shared: 'Link copied',
    quad: 'Quad',
    quadFailed: 'Quad action failed, please try again',
    aiTitle: 'AI interaction',
    aiChat: 'Start chat',
    aiRelations: 'Relationships',
    aiEvents: 'Events',
    aiMemories: 'Memories',
    aiSimulation: 'Open simulation',
    openWorld: 'Enter world',
    openCharacters: 'View characters',
    openWorkbench: 'Open in writing',
    read: 'Read',
    author: 'Creator',
    stats: 'Activity',
    view: 'Views',
    interaction: 'Interaction',
    like: 'Likes',
    favorite: 'Saves',
    recommend: 'Recs',
    comment: 'Comments',
    tip: 'Tip',
    forward: 'Forward · Share',
    soon: 'Coming soon',
    freeTip: 'Free tips',
    tipFruit: 'Fruit received',
    content: 'Content',
    comments: 'Comments',
    commentPlaceholder: 'Write a comment…',
    send: 'Send',
    commentEmpty: 'No comments yet — say something.',
    paidTip: 'Paid tip',
    paidTipHint: 'A separate fruit-consuming tip, counted independently from the free quad tip.',
    tipFruitBalance: 'Balance',
    tipFruitTotal: 'Fruit received',
    tipSuccess: 'Tip sent',
    tipAmount: 'fruit',
    tipInvalid: 'Enter a valid tip amount (1-9999)',
    unlike: 'Unlike',
    unfavorite: 'Unsave',
    unrecommend: 'Unrecommend',
    anonymous: 'Anonymous creator',
  },
}

type CommentRow = { id: string; body: string; created_at?: string }

export default function CommunityWorkDetail({
  lang,
  user,
  target,
  onClose,
  onOpenProfile,
  onOpenWorkbench,
  onOpenWorld,
  onOpenCharacters,
  onOpenChat,
  onOpenRelationships,
  onOpenEvents,
  onOpenMemories,
  onOpenSimulation,
  onRead,
}: {
  lang: Lang
  user: { id: string; display_name: string } | null
  target: CommunityDetailTarget
  onClose: () => void
  onOpenProfile?: (userId: string) => void
  onOpenWorkbench: () => void
  onOpenWorld: () => void
  onOpenCharacters: () => void
  onOpenChat?: (worldId: string, characterId?: string) => void
  onOpenRelationships?: () => void
  onOpenEvents?: () => void
  onOpenMemories?: () => void
  onOpenSimulation?: () => void
  /** 打开作品沉浸式阅读器。 */
  onRead?: () => void
}) {
  const copy = COPY[lang]

  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'error' }>({ text: '', tone: 'ok' })
  const [shareState, setShareState] = useState<'idle' | 'copied'>('idle')
  const [work, setWork] = useState<PublicWork | null>(null)
  const [comments, setComments] = useState<CommentRow[]>([])
  const [commentBody, setCommentBody] = useState('')
  const [tipInput, setTipInput] = useState('')
  const [tipResult, setTipResult] = useState<{ amount: number; balance: number; tipFruitTotal: number } | null>(null)

  const isPublic = target.kind === 'public'
  const publicId = isPublic ? target.work.public_id : ''

  // BUG-7：非公开目标（世界 / OC / 故事线）没有专属互动表，统一走 UserCheer。
  const [cheerActions, setCheerActions] = useState<CheerActions>({})
  const cheerTargetType: 'character' | 'world' | 'storyline' =
    target.kind === 'character' ? 'character' : target.kind === 'world' ? 'world' : 'storyline'
  const cheerTargetId = target.kind === 'story' ? target.work.id : target.id

  useEffect(() => {
    if (isPublic) {
      setCheerActions({})
      return
    }
    let cancelled = false
    getCheerStatus(cheerTargetType, cheerTargetId)
      .then((result) => { if (!cancelled) setCheerActions(result.actions || {}) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [isPublic, cheerTargetType, cheerTargetId])

  const toggleCheerAction = async (kind: 'like' | 'favorite' | 'recommend' | 'tip') => {
    setBusy(kind)
    try {
      const result = await toggleCheer(cheerTargetType, cheerTargetId, kind)
      setCheerActions((prev) => ({ ...prev, [kind]: result.active }))
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : copy[kind], tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  // 打开详情即记录浏览历史，使个人中心「浏览历史」反映本次查看。
  useEffect(() => {
    setNotice({ text: '', tone: 'ok' })
    setShareState('idle')
    setTipResult(null)
    setTipInput('')
    setCommentBody('')
    const view = target.kind === 'story'
      ? { target_type: 'storyline' as const, target_id: target.work.id }
      : target.kind === 'world'
        ? { target_type: 'world' as const, target_id: target.id }
        : target.kind === 'character'
          ? { target_type: 'character' as const, target_id: target.characterId }
          : { target_type: 'work' as const, target_id: target.work.public_id }
    recordView(view.target_type, view.target_id).catch(() => undefined)
  }, [target])

  useEffect(() => {
    if (!isPublic) { setWork(null); return }
    let cancelled = false
    setWork(target.work)
    const loadDetail = async () => {
      try {
        const fresh = await publicDetail(target.work.public_id)
        if (!cancelled) setWork(fresh)
      } catch {
        /* keep the snapshot passed in from the card */
      }
    }
    void loadDetail()
    return () => { cancelled = true }
  }, [isPublic, target])

  useEffect(() => {
    if (!publicId) { setComments([]); return }
    let cancelled = false
    listComments(publicId)
      .then((rows) => { if (!cancelled) setComments(rows) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [publicId])

  const typeLabel = target.kind === 'story' ? copy.story
    : target.kind === 'public' ? copy.public
      : target.kind === 'world' ? copy.worlds : copy.characters
  const title = target.kind === 'story' ? target.work.title
    : target.kind === 'public' ? target.work.title : target.title
  const displayAuthor = isPublic
    ? (target.work.author_display || (target.work.anonymous ? copy.anonymous : copy.author))
    : user?.display_name || (lang === 'zh' ? '本地创作者' : 'Local creator')
  const authorUserId = isPublic ? target.work.author_user_id : user?.id || null

  const share = async () => {
    // 公开作品分享卡片链接（可定位到该作品），其余分享探索页入口。
    const url = publicId
      ? `${window.location.origin}${window.location.pathname}?page=community-reader&work=${encodeURIComponent(publicId)}`
      : `${window.location.origin}${window.location.pathname}?page=community`
    const ok = await copyText(url)
    setShareState(ok ? 'copied' : 'idle')
  }

  const runQuad = async () => {
    setBusy('quad')
    setNotice({ text: '', tone: 'ok' })
    try {
      if (isPublic) {
        await cheerQuad(publicId)
      } else {
        const kind = target.kind === 'character' ? 'character' : target.kind === 'world' ? 'world' : 'storyline'
        const targetId = target.kind === 'story' ? target.work.id : target.id
        await quadCheer(kind, targetId)
      }
      // BUG-8：一键四连成功后不再弹出提示，避免文案生硬与“打赏未消耗灵果”的歧义。
      if (isPublic) {
        try { setWork(await publicDetail(publicId)) } catch { /* keep previous */ }
      }
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : copy.quadFailed, tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  const toggleLike = async () => {
    if (!isPublic || !work) return
    setBusy('like')
    try {
      await (work.liked_by_me ? unlikePublicWork(publicId) : likePublicWork(publicId))
      setWork(await publicDetail(publicId))
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : copy.like, tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  const toggleFavorite = async () => {
    if (!isPublic || !work) return
    setBusy('favorite')
    try {
      await favoriteWork(publicId)
      setWork(await publicDetail(publicId))
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : copy.favorite, tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  const toggleRecommend = async () => {
    if (!isPublic || !work) return
    setBusy('recommend')
    try {
      const recommended = !work.recommended_by_me
      await (recommended ? recommendPublicWork(publicId) : unrecommendPublicWork(publicId))
      setWork(await publicDetail(publicId))
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : copy.recommend, tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  const addComment = async () => {
    if (!isPublic || !commentBody.trim()) return
    setBusy('comment')
    try {
      await commentOnWork(publicId, commentBody.trim())
      setCommentBody('')
      setComments(await listComments(publicId))
      setWork((current) => (current ? { ...current, comment_count: current.comment_count + 1 } : current))
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : copy.send, tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  const submitTip = async (amount: number) => {
    if (!isPublic) return
    if (!Number.isFinite(amount) || amount < 1 || amount > 9999) {
      setNotice({ text: copy.tipInvalid, tone: 'error' })
      return
    }
    setBusy('tip')
    try {
      const result = await tipPublicWork(publicId, amount)
      setTipResult({ amount: result.amount, balance: result.balance, tipFruitTotal: result.tip_fruit_total })
      setNotice({ text: `${copy.tipSuccess} · ${result.amount} ${copy.tipAmount}`, tone: 'ok' })
      setWork(await publicDetail(publicId))
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : copy.tip, tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  const authorNode = (
    <span className="cwd-meta-author">
      <UserRound size={13} aria-hidden="true" />
      {authorUserId && onOpenProfile
        ? (
          <button type="button" className="cwd-author-link" onClick={() => onOpenProfile(authorUserId)}>
            {displayAuthor}
          </button>
        )
        : <span>{displayAuthor}</span>}
    </span>
  )

  const snapshotItems = isPublic && work
    ? (work.content.snapshot.items || [])
        .slice()
        .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
    : []

  return (
    <div className="cwd-backdrop" onClick={onClose}>
      <article className="cwd-panel" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <header className="cwd-head">
          <div className="cwd-heading">
            <span className="cwd-badge">{typeLabel}</span>
            <h2 className="cwd-title">{title}</h2>
            <div className="cwd-meta">
              {authorNode}
              {target.kind === 'story' ? (
                <span>{target.work.status === 'published' ? (lang === 'zh' ? '已发布' : 'Published') : copy.draft}</span>
              ) : null}
              {isPublic && work ? (
                <>
                  <span>{copy.view} {work.view_count}</span>
                  <span>{copy.like} {work.like_count}</span>
                  <span>{copy.favorite} {work.favorite_count}</span>
                  <span>{copy.recommend} {work.recommend_count}</span>
                  <span>{copy.comment} {work.comment_count}</span>
                  <span>{copy.freeTip} {work.free_tip_count}</span>
                  <span>{copy.tipFruit} {work.tip_fruit_total}</span>
                </>
              ) : null}
            </div>
          </div>
          <button type="button" className="cwd-close" onClick={onClose} aria-label={lang === 'zh' ? '关闭' : 'Close'}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="cwd-body">
          {/* 简介 */}
          <section className="cwd-block">
            <div className="cwd-block-head"><span className="cwd-block-title">{copy.intro}</span></div>
            {target.kind === 'story' ? (
              target.work.plain_text?.trim() ? (
                <p className="cwd-prose">{target.work.plain_text}</p>
              ) : (
                <div className="cwd-empty">{lang === 'zh' ? '暂无内容' : 'No content yet'}</div>
              )
            ) : isPublic ? (
              <>
                {work?.summary?.trim() ? (
                  <p className="cwd-prose">{work.summary}</p>
                ) : (
                  <div className="cwd-empty-illustration">
                    <BookOpen size={30} aria-hidden="true" />
                    <span>{lang === 'zh' ? '暂无简介，内容持续完善中' : 'No summary yet'}</span>
                  </div>
                )}
                {snapshotItems.length > 0 && (
                  <div className="cwd-snapshot">
                    {snapshotItems.map((item, index) => (
                      <section className="cwd-snapshot-item" key={`${item.title || 'item'}-${index}`}>
                        {item.title ? <h3 className="cwd-snapshot-title">{item.title}</h3> : null}
                        {item.content ? <p className="cwd-prose">{item.content}</p> : <div className="cwd-empty">{lang === 'zh' ? '暂无内容' : 'No content yet'}</div>}
                      </section>
                    ))}
                  </div>
                )}
              </>
            ) : (
              target.summary ? (
                <p className="cwd-prose">{target.summary}</p>
              ) : (
                <div className="cwd-empty-illustration">
                  <BookOpen size={30} aria-hidden="true" />
                  <span>{lang === 'zh' ? '暂无简介，内容持续完善中' : 'No summary yet'}</span>
                </div>
              )
            )}
          </section>

          {notice.text ? (
            <p className={`cwd-notice ${notice.tone === 'ok' ? 'is-ok' : 'is-error'}`}>{notice.text}</p>
          ) : null}

          {/* 公开作品：互动操作（完整统计已在顶部简明展示，避免重复） */}
          {isPublic && work ? (
            <section className="cwd-block">
              <div className="cwd-interactions">
                <button type="button" className={`cwd-btn ${work.liked_by_me ? 'is-active' : ''}`} disabled={busy === 'like'} onClick={() => void toggleLike()}>
                  <Heart size={14} fill={work.liked_by_me ? 'currentColor' : 'none'} />{work.liked_by_me ? copy.unlike : copy.like}
                </button>
                <button type="button" className={`cwd-btn ${work.favorited_by_me ? 'is-active' : ''}`} disabled={busy === 'favorite'} onClick={() => void toggleFavorite()}>
                  <Bookmark size={14} fill={work.favorited_by_me ? 'currentColor' : 'none'} />{work.favorited_by_me ? copy.unfavorite : copy.favorite}
                </button>
                <button type="button" className={`cwd-btn ${work.recommended_by_me ? 'is-active' : ''}`} disabled={busy === 'recommend'} onClick={() => void toggleRecommend()}>
                  <Send size={14} aria-hidden="true" />{work.recommended_by_me ? copy.unrecommend : copy.recommend}
                </button>
                <button type="button" className="cwd-btn cwd-btn--quad" disabled={busy === 'quad'} onClick={() => void runQuad()}>
                  <Send size={14} aria-hidden="true" />{copy.quad}
                </button>
                {isPublic && onRead ? (
                  <button type="button" className="cwd-btn is-primary" onClick={onRead}>
                    <BookOpen size={14} aria-hidden="true" />{copy.read}
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* 付费打赏：与一键四连的免费打赏分离 */}
          {isPublic && work ? (
            <section className="cwd-block cwd-tip-panel">
              <div className="cwd-block-head">
                <span className="cwd-block-title">{copy.paidTip}</span>
                <span className="cwd-tip-total">{copy.tipFruitTotal} · {work.tip_fruit_total}</span>
              </div>
              <p className="cwd-tip-hint">{copy.paidTipHint}</p>
              <div className="cwd-tip-presets">
                {[5, 10, 50, 100].map((amount) => (
                  <button type="button" key={amount} className="cwd-btn cwd-tip-btn" disabled={busy === 'tip'} onClick={() => void submitTip(amount)}>
                    <Gift size={13} aria-hidden="true" />{amount}
                  </button>
                ))}
              </div>
              <div className="cwd-tip-custom">
                <input
                  className="cwd-input cwd-tip-input"
                  type="number"
                  min={1}
                  max={9999}
                  value={tipInput}
                  onChange={(event) => setTipInput(event.target.value)}
                  placeholder={lang === 'zh' ? '自定义数量' : 'Custom amount'}
                  aria-label={copy.tipAmount}
                />
                <button type="button" className="cwd-btn is-primary" disabled={busy === 'tip'} onClick={() => void submitTip(Number(tipInput))}>
                  {copy.tip}
                </button>
              </div>
              {tipResult ? (
                <p className="cwd-tip-result">
                  {copy.tipSuccess} {tipResult.amount} {copy.tipAmount} · {copy.tipFruitBalance} {tipResult.balance} · {copy.tipFruitTotal} {tipResult.tipFruitTotal}
                </p>
              ) : null}
            </section>
          ) : null}

          {/* BUG-7：非公开条目（世界 / OC / 本地创作）的互动栏，接入通用 UserCheer，按钮可用。
              评论仅公开作品支持，此处不再放置无后端支撑的死按钮。 */}
          {!isPublic ? (
            <section className="cwd-block">
              <div className="cwd-block-head"><span className="cwd-block-title">{copy.interaction}</span></div>
              <div className="cwd-interactions cwd-interactions--bar">
                <button type="button" className={`cwd-btn ${cheerActions.like ? 'is-active' : ''}`} disabled={busy === 'like'} onClick={() => void toggleCheerAction('like')}>
                  <Heart size={14} fill={cheerActions.like ? 'currentColor' : 'none'} />{cheerActions.like ? copy.unlike : copy.like}
                </button>
                <button type="button" className={`cwd-btn ${cheerActions.favorite ? 'is-active' : ''}`} disabled={busy === 'favorite'} onClick={() => void toggleCheerAction('favorite')}>
                  <Bookmark size={14} fill={cheerActions.favorite ? 'currentColor' : 'none'} />{cheerActions.favorite ? copy.unfavorite : copy.favorite}
                </button>
                <button type="button" className={`cwd-btn ${cheerActions.recommend ? 'is-active' : ''}`} disabled={busy === 'recommend'} onClick={() => void toggleCheerAction('recommend')}>
                  <Send size={14} aria-hidden="true" />{cheerActions.recommend ? copy.unrecommend : copy.recommend}
                </button>
                <button type="button" className={`cwd-btn ${cheerActions.tip ? 'is-active' : ''}`} disabled={busy === 'tip'} onClick={() => void toggleCheerAction('tip')}>
                  <Gift size={14} aria-hidden="true" />{copy.tip}
                </button>
                <button type="button" className="cwd-btn" onClick={() => void share()}>
                  <Share2 size={14} aria-hidden="true" />{shareState === 'copied' ? copy.shared : copy.forward}
                </button>
              </div>
            </section>
          ) : null}

          {/* OC 的 AI 互动：由探索承载，不再单开 AI 互动中心 */}
          {target.kind === 'character' && (onOpenChat || onOpenRelationships || onOpenEvents || onOpenMemories || onOpenSimulation) ? (
            <section className="cwd-block">
              <div className="cwd-block-head"><span className="cwd-block-title">{copy.aiTitle}</span></div>
              <div className="cwd-actions">
                {onOpenChat ? (
                  <button type="button" className="cwd-btn is-primary" onClick={() => onOpenChat(target.worldId, target.characterId)}>
                    <MessageCircle size={14} aria-hidden="true" />{copy.aiChat}
                  </button>
                ) : null}
                {onOpenRelationships ? (
                  <button type="button" className="cwd-btn" onClick={onOpenRelationships}>{copy.aiRelations}</button>
                ) : null}
                {onOpenEvents ? (
                  <button type="button" className="cwd-btn" onClick={onOpenEvents}>{copy.aiEvents}</button>
                ) : null}
                {onOpenMemories ? (
                  <button type="button" className="cwd-btn" onClick={onOpenMemories}>{copy.aiMemories}</button>
                ) : null}
                {onOpenSimulation ? (
                  <button type="button" className="cwd-btn" onClick={onOpenSimulation}>{copy.aiSimulation}</button>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* 世界 / OC 入口 */}
          {target.kind !== 'story' && !isPublic ? (
            <section className="cwd-actions">
              {target.kind === 'world' ? (
                <button type="button" className="cwd-btn is-primary" onClick={onOpenWorld}>
                  {copy.openWorld} <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              ) : null}
              {target.kind === 'character' ? (
                <button type="button" className="cwd-btn is-primary" onClick={onOpenCharacters}>
                  {copy.openCharacters} <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              ) : null}
              <button type="button" className="cwd-btn cwd-btn--quad" disabled={busy === 'quad'} onClick={() => void runQuad()}>
                <Send size={14} aria-hidden="true" />{copy.quad}
              </button>
            </section>
          ) : null}

          {target.kind === 'story' ? (
            <section className="cwd-actions">
              <button type="button" className="cwd-btn cwd-btn--quad" disabled={busy === 'quad'} onClick={() => void runQuad()}>
                <Send size={14} aria-hidden="true" />{copy.quad}
              </button>
              <button type="button" className="cwd-btn" onClick={() => void share()}>
                <Share2 size={14} aria-hidden="true" />{shareState === 'copied' ? copy.shared : copy.share}
              </button>
              <button type="button" className="cwd-btn is-primary" onClick={onOpenWorkbench}>
                {copy.openWorkbench} <ArrowUpRight size={13} aria-hidden="true" />
              </button>
            </section>
          ) : null}

          {/* 公开作品：评论列表 + 评论框 */}
          {isPublic ? (
            <section className="cwd-block">
              <div className="cwd-block-head"><span className="cwd-block-title">{copy.comments} · {comments.length}</span></div>
              {comments.length === 0 ? (
                <div className="cwd-empty">{copy.commentEmpty}</div>
              ) : (
                <div className="cwd-comments">
                  {comments.map((comment) => (
                    <div className="cwd-comment" key={comment.id}>
                      <span className="cwd-comment-meta">{comment.created_at ? formatDate(comment.created_at, lang) : ''}</span>
                      {comment.body}
                    </div>
                  ))}
                </div>
              )}
              <div className="cwd-comment-input" style={{ marginTop: 12 }}>
                <input
                  value={commentBody}
                  onChange={(event) => setCommentBody(event.target.value)}
                  placeholder={copy.commentPlaceholder}
                  onKeyDown={(event) => { if (event.key === 'Enter') void addComment() }}
                />
                <button type="button" className="cwd-btn is-primary" disabled={busy === 'comment'} onClick={() => void addComment()}>{copy.send}</button>
              </div>
            </section>
          ) : null}
        </div>

        <footer className="cwd-foot">
          <button type="button" className="cwd-btn" onClick={onClose}>{lang === 'zh' ? '关闭' : 'Close'}</button>
        </footer>
      </article>
    </div>
  )
}
