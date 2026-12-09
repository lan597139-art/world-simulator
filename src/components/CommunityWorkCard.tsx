import {
  ArrowUpRight,
  Bookmark,
  Eye,
  Gift,
  Globe2,
  Hash,
  Heart,
  MessageCircle,
  PenLine,
  Send,
  Share2,
  ThumbsUp,
  UserRound,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { PublicWork } from '../api/community'
import '../styles/community.css'

type Lang = 'zh' | 'en'

/** 作者创作等级（与后端 user_analytics 口径一致）。 */
type AuthorLevel = NonNullable<PublicWork['author_level']>

export type CommunityWorkCardType = 'works' | 'worlds' | 'characters' | 'storylines'

/** 卡片交互统计；缺省字段不展示，避免出现无意义的 0 值。 */
export type CommunityWorkCardStats = {
  view?: number
  like?: number
  favorite?: number
  recommend?: number
  comment?: number
  freeTip?: number
  tipFruit?: number
}

const CARD_COPY: Record<Lang, {
  free: string
  quad: string
  openWork: string
  openWorld: string
  openCharacters: string
  openStoryline: string
  view: string
  like: string
  favorite: string
  recommend: string
  comment: string
  freeTip: string
  tipFruit: string
  tip: string
  share: string
  shared: string
  tipChoose: string
  tipDone: string
  commentPlaceholder: string
  commentSend: string
  commentDone: string
}> = {
  zh: {
    free: '阅读',
    quad: '一键四连',
    openWork: '阅读作品',
    openWorld: '进入世界',
    openCharacters: '查看人物',
    openStoryline: '查看剧情',
    view: '浏览',
    like: '点赞',
    favorite: '收藏',
    recommend: '推荐',
    comment: '评论',
    freeTip: '免费打赏',
    tipFruit: '灵果',
    tip: '打赏',
    share: '卡片链接',
    shared: '已复制',
    tipChoose: '选择灵果',
    tipDone: '已打赏',
    commentPlaceholder: '说点什么…',
    commentSend: '发送',
    commentDone: '评论已发送',
  },
  en: {
    free: 'Read',
    quad: 'Quad',
    openWork: 'Read work',
    openWorld: 'Enter world',
    openCharacters: 'View characters',
    openStoryline: 'View storyline',
    view: 'Views',
    like: 'Likes',
    favorite: 'Saves',
    recommend: 'Recs',
    comment: 'Comments',
    freeTip: 'Free tips',
    tipFruit: 'fruit',
    tip: 'Tip',
    share: 'Card link',
    shared: 'Copied',
    tipChoose: 'Choose fruit',
    tipDone: 'Tipped',
    commentPlaceholder: 'Add a comment…',
    commentSend: 'Send',
    commentDone: 'Comment sent',
  },
}

const TYPE_ICON: Record<CommunityWorkCardType, LucideIcon> = {
  works: PenLine,
  worlds: Globe2,
  characters: UserRound,
  storylines: Globe2,
}

function Avatar({ name, avatar, size = 22 }: { name: string; avatar?: string; size?: number }) {
  const initial = (name || '?').trim().slice(0, 1) || '?'
  if (avatar) {
    return <img className="cwc-avatar-img" src={avatar} alt="" width={size} height={size} />
  }
  return <span className="cwc-avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>{initial}</span>
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number }) {
  return (
    <span className="cwc-stat" title={`${label} ${value}`}>
      <Icon size={11} aria-hidden="true" />
      <em>{value}</em>
      <span>{label}</span>
    </span>
  )
}

/** 打赏预设灵果数量。 */
const TIP_PRESETS = [1, 6, 18, 66, 188]

/** 可点亮的交互统计按钮；未激活时与普通统计一致，激活时填充强调色。 */
function StatButton({
  icon: Icon,
  label,
  value,
  active = false,
  tone = 'primary',
  busy = false,
  onClick,
}: {
  icon: LucideIcon
  label: string
  value: number
  active?: boolean
  tone?: 'primary' | 'like' | 'tip'
  busy?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`cwc-stat-btn${active ? ' is-on' : ''}${tone !== 'primary' ? ` is-${tone}` : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        if (busy) return
        onClick()
      }}
      disabled={busy}
      title={`${label} ${value}`}
      aria-pressed={active}
    >
      <span className="cwc-stat-icon"><Icon size={11} aria-hidden="true" /></span>
      <em>{value}</em>
      <span>{label}</span>
    </button>
  )
}

/**
 * 探索统一内容卡片模板（封面导览）。
 *
 * 世界、作品、OC 共用封面 + 标题 + 创作者 + 摘要 + 标签 + 互动统计的结构；
 * 封面缺省时使用统一默认封面。点击卡片打开详情，点击创作者打开社交资料，
 * 点击 #话题进入话题聚合视图。
 */
export default function CommunityWorkCard({
  lang,
  type,
  typeLabel,
  title,
  summary,
  content,
  cover,
  author,
  authorUserId,
  authorLevel,
  avatar,
  tags,
  hashtags,
  updatedAt,
  stats,
  interactionId,
  liked,
  favorited,
  recommended,
  tipped,
  meta,
  entryLabel,
  onOpen,
  onOpenAuthor,
  onOpenTag,
  onQuad,
  onShare,
  onRead,
  onLike,
  onFavorite,
  onRecommend,
  onTip,
  onComment,
  onNotice,
}: {
  lang: Lang
  type: CommunityWorkCardType
  typeLabel: string
  title: string
  summary?: string
  /** 兼容旧的正文摘要字段。 */
  content?: string
  cover?: string
  author?: string
  authorUserId?: string | null
  /** 作者创作等级；提供时在作者名后展示真实等级，替换模板占位。 */
  authorLevel?: AuthorLevel | null
  avatar?: string
  /** 题材标签名。 */
  tags?: string[]
  /** #话题名。 */
  hashtags?: string[]
  updatedAt?: string | null
  stats?: CommunityWorkCardStats
  /** 可交互目标 id（作品 public_id）。提供时交互按钮可用；缺省时统计仅展示不可点。 */
  interactionId?: string
  liked?: boolean
  favorited?: boolean
  recommended?: boolean
  /** 当前视图者是否已对该目标打赏（用于点亮打赏按钮）。 */
  tipped?: boolean
  meta?: string
  entryLabel: string
  onOpen: () => void
  onOpenAuthor?: () => void
  onOpenTag?: (tag: string) => void
  onQuad?: () => void
  /** 复制卡片链接；返回是否成功，用于显示「已复制」。 */
  onShare?: () => boolean | Promise<boolean>
  /** 打开沉浸式阅读器；提供时主按钮进入阅读，点击卡片本身仍打开详情。 */
  onRead?: () => void
  onLike?: (id: string) => void | Promise<void>
  onFavorite?: (id: string) => void | Promise<void>
  onRecommend?: (id: string) => void | Promise<void>
  /** 打赏；返回是否成功，用于显示短暂成功态。 */
  onTip?: (id: string, amount: number) => boolean | Promise<boolean>
  /** 评论；返回是否成功，用于显示短暂成功态。 */
  onComment?: (id: string, body: string) => boolean | Promise<boolean>
  /** 交互失败提示（由页面侧展示通知，避免卡片内部重复处理）。 */
  onNotice?: (message: string) => void
}) {
  const copy = CARD_COPY[lang]
  const [shared, setShared] = useState(false)
  useEffect(() => {
    if (!shared) return
    const timer = window.setTimeout(() => setShared(false), 2600)
    return () => window.clearTimeout(timer)
  }, [shared])

  const targetId = typeof interactionId === 'string' ? interactionId : ''
  const canInteract = targetId.length > 0

  const [tipOpen, setTipOpen] = useState(false)
  const [tipDone, setTipDone] = useState('')
  const [tipBusy, setTipBusy] = useState(false)
  const [commentOpen, setCommentOpen] = useState(false)
  const [commentBody, setCommentBody] = useState('')
  const [commentDone, setCommentDone] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)

  useEffect(() => {
    if (!tipDone) return
    const timer = window.setTimeout(() => setTipDone(''), 2400)
    return () => window.clearTimeout(timer)
  }, [tipDone])

  useEffect(() => {
    if (!commentDone) return
    const timer = window.setTimeout(() => setCommentDone(''), 2400)
    return () => window.clearTimeout(timer)
  }, [commentDone])

  const reportError = (reason: unknown, fallback: string) => {
    onNotice?.(reason instanceof Error && reason.message ? reason.message : fallback)
  }

  const handleLike = () => {
    if (!canInteract || !onLike) return
    void Promise.resolve(onLike(targetId)).catch(() => undefined)
  }

  const handleFavorite = () => {
    if (!canInteract || !onFavorite) return
    void Promise.resolve(onFavorite(targetId)).catch(() => undefined)
  }

  const handleRecommend = () => {
    if (!canInteract || !onRecommend) return
    void Promise.resolve(onRecommend(targetId)).catch(() => undefined)
  }

  const handleTipToggle = () => {
    if (tipOpen) {
      setTipOpen(false)
      setTipDone('')
    } else {
      setCommentOpen(false)
      setTipOpen(true)
    }
  }

  const handleTip = async (amount: number) => {
    if (!canInteract || !onTip || tipBusy) return
    setTipBusy(true)
    try {
      const ok = await onTip(targetId, amount)
      if (ok) {
        setTipOpen(false)
        setTipDone(`${copy.tipDone} ${amount} ${copy.tipFruit}`)
      }
    } catch (reason) {
      reportError(reason, copy.tipDone)
    } finally {
      setTipBusy(false)
    }
  }

  const handleCommentToggle = () => {
    if (commentOpen) {
      setCommentOpen(false)
      setCommentDone('')
    } else {
      setTipOpen(false)
      setCommentOpen(true)
    }
  }

  const handleCommentSend = async () => {
    const body = commentBody.trim()
    if (!canInteract || !onComment || !body || commentBusy) return
    setCommentBusy(true)
    try {
      const ok = await onComment(targetId, body)
      if (ok) {
        setCommentBody('')
        setCommentOpen(false)
        setCommentDone(copy.commentDone)
      }
    } catch (reason) {
      reportError(reason, copy.commentSend)
    } finally {
      setCommentBusy(false)
    }
  }

  const Icon = TYPE_ICON[type]
  const body = summary ?? content ?? ''
  // 作者真实等级（真实数据驱动）；无等级时不展示，避免出现模板占位文本。
  const levelNode = authorLevel
    ? <span className="cwc-author-level">Lv.{authorLevel.level} · {authorLevel.label}</span>
    : null
  const authorNode = author
    ? (
      <div className="cwc-author-row">
        <Avatar name={author} avatar={avatar} />
        {onOpenAuthor && authorUserId
          ? (
            <button type="button" className="cwc-author-name" onClick={(event) => { event.stopPropagation(); onOpenAuthor() }}>
              {author}
            </button>
          )
          : <span className="cwc-author-name">{author}</span>
        }
        {levelNode}
      </div>
    )
    : null

  return (
    <article
      className={`cwc-card cwc-${type}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        // 内部按钮 / 输入控件的键盘操作不触发卡片打开。
        if (event.target instanceof HTMLElement && event.target.closest('button, a, textarea, select')) return
        event.preventDefault()
        onOpen()
      }}
    >
      <div className="cwc-cover">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <span className={`cwc-cover-fallback cwc-fallback-${type}`} aria-hidden="true" />}
        <span className={`cm-type cwc-cover-type ${type}`}>
          <Icon size={11} aria-hidden="true" />
          {typeLabel}
        </span>
      </div>

      <div className="cwc-main">
        <h3 className="cwc-title">{title}</h3>
        {authorNode}
        <p className="cwc-body">{body}</p>

        {(tags?.length || hashtags?.length) ? (
          <div className="cwc-tags">
            {tags?.map((tag) => <span key={tag} className="cwc-tag">{tag}</span>)}
            {hashtags?.map((tag) => (
              <button
                key={tag}
                type="button"
                className="cwc-hashtag"
                onClick={(event) => { event.stopPropagation(); onOpenTag?.(tag) }}
              >
                <Hash size={10} aria-hidden="true" />{tag}
              </button>
            ))}
          </div>
        ) : null}

        {updatedAt ? <div className="cwc-updated">{updatedAt}</div> : null}

        {stats ? (
          <section className="cwc-stats">
            {typeof stats.view === 'number' ? <Stat icon={Eye} label={copy.view} value={stats.view} /> : null}

            {typeof stats.like === 'number'
              ? (canInteract && onLike
                ? <StatButton icon={Heart} label={copy.like} value={stats.like} active={liked} tone="like" onClick={handleLike} />
                : <Stat icon={Heart} label={copy.like} value={stats.like} />)
              : null}

            {typeof stats.favorite === 'number'
              ? (canInteract && onFavorite
                ? <StatButton icon={Bookmark} label={copy.favorite} value={stats.favorite} active={favorited} onClick={handleFavorite} />
                : <Stat icon={Bookmark} label={copy.favorite} value={stats.favorite} />)
              : null}

            {typeof stats.recommend === 'number'
              ? (canInteract && onRecommend
                ? <StatButton icon={ThumbsUp} label={copy.recommend} value={stats.recommend} active={recommended} onClick={handleRecommend} />
                : <Stat icon={Share2} label={copy.recommend} value={stats.recommend} />)
              : null}

            {typeof stats.comment === 'number'
              ? (canInteract && onComment
                ? <StatButton icon={MessageCircle} label={copy.comment} value={stats.comment} busy={commentBusy} onClick={handleCommentToggle} />
                : <Stat icon={MessageCircle} label={copy.comment} value={stats.comment} />)
              : null}

            {typeof stats.freeTip === 'number' ? <Stat icon={Gift} label={copy.freeTip} value={stats.freeTip} /> : null}

            {typeof stats.tipFruit === 'number'
              ? (canInteract && onTip
                ? <StatButton icon={Gift} label={copy.tip} value={stats.tipFruit} active={tipped} tone="tip" busy={tipBusy} onClick={handleTipToggle} />
                : <Stat icon={Gift} label={copy.tipFruit} value={stats.tipFruit} />)
              : null}
          </section>
        ) : null}

        {(tipOpen || commentOpen || tipDone || commentDone) ? (
          <div className="cwc-panel" onClick={(event) => event.stopPropagation()}>
            {tipOpen ? (
              <div className="cwc-tip-panel">
                <span className="cwc-panel-title">{copy.tipChoose}</span>
                <div className="cwc-tip-amounts">
                  {TIP_PRESETS.map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      className="cwc-tip-amount"
                      disabled={tipBusy}
                      onClick={(event) => { event.stopPropagation(); void handleTip(amount) }}
                    >
                      {amount}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {commentOpen ? (
              <div className="cwc-comment-panel">
                <textarea
                  value={commentBody}
                  onChange={(event) => setCommentBody(event.target.value)}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault()
                      event.stopPropagation()
                      void handleCommentSend()
                    }
                  }}
                  placeholder={copy.commentPlaceholder}
                  rows={2}
                  aria-label={copy.commentPlaceholder}
                />
                <button
                  type="button"
                  className="cwc-comment-send"
                  disabled={commentBusy || !commentBody.trim()}
                  onClick={(event) => { event.stopPropagation(); void handleCommentSend() }}
                >
                  <Send size={11} aria-hidden="true" />{copy.commentSend}
                </button>
              </div>
            ) : null}
            {tipDone ? <div className="cwc-ack cwc-ack--tip">{tipDone}</div> : null}
            {commentDone ? <div className="cwc-ack">{commentDone}</div> : null}
          </div>
        ) : null}

        {meta ? <div className="cwc-meta-line">{meta}</div> : null}
      </div>

      <section className="cwc-cost">
        <span className="cwc-cost-value is-free">{copy.free}</span>
      </section>

      <footer className="cwc-foot">
        <button type="button" className="cwc-btn is-primary" onClick={(event) => {
          event.stopPropagation()
          if (onRead) onRead()
          else onOpen()
        }}>
          {entryLabel} <ArrowUpRight size={12} aria-hidden="true" />
        </button>
        {onQuad ? (
          <button type="button" className="cwc-btn" onClick={(event) => { event.stopPropagation(); onQuad() }}>
            <Send size={12} aria-hidden="true" />
            {copy.quad}
          </button>
        ) : null}
        {onShare ? (
          <button type="button" className="cwc-btn" onClick={(event) => {
            event.stopPropagation()
            Promise.resolve(onShare()).then((ok) => { if (ok) setShared(true) })
          }}>
            <Share2 size={12} aria-hidden="true" />
            {shared ? copy.shared : copy.share}
          </button>
        ) : null}
      </footer>
    </article>
  )
}
