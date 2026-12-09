import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowUpRight, Ban, Check, Heart, Hash, HeartHandshake, MessageCircle, ShieldCheck,
  UserMinus, UserPlus, X,
} from 'lucide-react'
import {
  acceptFriendRequest, cancelFriendRequest, deleteFriend, followUser, getRelations,
  rejectFriendRequest, sendFriendRequest, unfollowUser,
  type Relations, type SocialUser,
} from '../../api/communitySocial'
import {
  blockSocialUser, unblockSocialUser, type SocialProfile,
} from '../../api/socialCore'
import { reportContent } from '../../api/moderation'
import { resolveMediaUrl } from '../../api/media'

type Lang = 'zh' | 'en'

export function fmt(value: string | null | undefined, lang: Lang): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: '2-digit', day: '2-digit' })
}

function countText(value: number | null): ReactNode {
  return value === null ? '—' : value
}

/** 计算当前查看者能否给对方发私信，与后端 _can_dm 保持一致。 */
export function canDirectMessage(profile: SocialProfile, viewerIsTarget: boolean): boolean {
  if (viewerIsTarget) return false
  if (profile.friend_status === 'friends') return true
  if (profile.is_blocked) return false
  if (profile.dm_permission === 'everyone') return true
  if (profile.dm_permission === 'followers' && profile.following) return true
  if (profile.allow_stranger_dm && profile.friend_status === 'none') return true
  return false
}

function Avatar({ user, size }: { user: { avatar?: string; display_name?: string; username?: string } | null; size?: number }) {
  if (user?.avatar) {
    return <span className={`sc-avatar${size === 30 ? ' sc-avatar-sm' : ''}`}><img src={resolveMediaUrl(user.avatar)} alt="" /></span>
  }
  return <span className={`sc-avatar${size === 30 ? ' sc-avatar-sm' : ''}`}>{(user?.display_name || user?.username || '?').slice(0, 1)}</span>
}

function RelationList({
  lang, kind, items, empty, onOpen,
}: {
  lang: Lang
  kind: 'followers' | 'following' | 'friends'
  items: SocialUser[]
  empty: string
  onOpen: (userId: string) => void
}) {
  if (items.length === 0) return <div className="sc-note">{empty}</div>
  return (
    <div className="sc-rel-list">
      {items.map((user) => (
        <button key={user.id} type="button" className="sc-rel-item" onClick={() => onOpen(user.id)}>
          <Avatar user={user} size={30} />
          <span>
            <strong>{user.display_name || user.username}</strong>
            <small>@{user.username}{user.is_owner ? (lang === 'zh' ? ' · 开发者' : ' · Owner') : ''}</small>
          </span>
          {kind === 'friends' ? <HeartHandshake size={14} /> : null}
        </button>
      ))}
    </div>
  )
}

const LEVEL_LABELS: Record<string, Record<Lang, string>> = {
  creator: { zh: '创作等级', en: 'Creator level' },
  follower: { zh: '粉丝等级', en: 'Follower level' },
  activity: { zh: '活跃等级', en: 'Activity level' },
  activity_reward: { zh: '活跃奖励等级', en: 'Activity reward level' },
  passive_reward: { zh: '被动奖励等级', en: 'Passive reward level' },
}

/**
 * 社交资料六部分布局（身份 / 社交数据 / 社交关系 / 等级身份 / 社交操作 / 公开内容）。
 * 不展示经验数值、升级距离与用户画像分析，仅展示用户允许公开的等级称号。
 */
export default function SocialProfileView({
  profile, lang, currentUserId, busy, onOpenProfile, onOpenMessages, onAction, onOpenTopicTag, onNotify,
}: {
  profile: SocialProfile
  lang: Lang
  currentUserId: string
  busy: string
  onOpenProfile: (userId: string) => void
  onOpenMessages: (userId: string) => void
  onAction: (key: string, action: () => Promise<unknown>) => Promise<void>
  onOpenTopicTag?: (tag: string) => void
  onNotify?: (message: string) => void
}) {
  const [relations, setRelations] = useState<Relations | null>(null)
  const [relTab, setRelTab] = useState<'followers' | 'following' | 'friends'>('followers')

  const user = profile.user
  const isSelf = currentUserId === user.id
  const vis = profile.visibility
  const loadRelations = async () => {
    try { setRelations(await getRelations(user.id)) } catch { setRelations(null) }
  }
  const scrollToContent = () => {
    if (profile.can_view && vis.posts) {
      document.getElementById('sc-public-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }
  useEffect(() => { void loadRelations() /* eslint-disable-line react-hooks/exhaustive-deps */ }, [profile.user.id, profile.can_view, vis.followers, vis.following, vis.friends])

  const dmAllowed = canDirectMessage(profile, isSelf)
  const relationTabs: { key: 'followers' | 'following' | 'friends'; label: string }[] = [
    { key: 'followers', label: lang === 'zh' ? '粉丝' : 'Followers' },
    { key: 'following', label: lang === 'zh' ? '关注' : 'Following' },
    { key: 'friends', label: lang === 'zh' ? '好友' : 'Friends' },
  ]

  const dataCards = [
    { key: 'posts', label: lang === 'zh' ? '动态' : 'Posts', value: profile.stats.posts, onClick: () => scrollToContent(), disabled: !profile.can_view || !vis.posts },
    { key: 'works', label: lang === 'zh' ? '公开作品' : 'Works', value: profile.stats.works, onClick: () => scrollToContent(), disabled: !profile.can_view || !vis.posts },
    { key: 'followers', label: lang === 'zh' ? '粉丝' : 'Followers', value: profile.stats.followers, onClick: () => { setRelTab('followers') }, disabled: !vis.followers },
    { key: 'following', label: lang === 'zh' ? '关注' : 'Following', value: profile.stats.following, onClick: () => { setRelTab('following') }, disabled: !vis.following },
    { key: 'friends', label: lang === 'zh' ? '好友' : 'Friends', value: profile.stats.friends, onClick: () => { setRelTab('friends') }, disabled: !vis.friends },
  ]

  return (
    <>
      <section className="sc-profile-identity">
        <Avatar user={user} />
        <div className="sc-identity-main">
          <div className="sc-identity-top">
            <h2>{user.display_name || user.username}</h2>
            {user.is_owner && <span className="sc-identity-badge is-owner">{lang === 'zh' ? '开发者' : 'Owner'}</span>}
            {profile.friend_status === 'friends' && !isSelf && <span className="sc-identity-badge"><HeartHandshake size={11} />{lang === 'zh' ? '好友' : 'Friend'}</span>}
          </div>
          <div className="sc-identity-sub">
            <code>@{user.username}</code>
            <span style={{ margin: '0 6px' }}>·</span>
            <span>{lang === 'zh' ? '用户 ID' : 'User ID'}: {user.id}</span>
          </div>
          {vis.background && user.bio && <p className="sc-identity-bio">{user.bio}</p>}
          {!vis.background && !isSelf && <p className="sc-identity-bio" style={{ color: 'var(--text-muted)' }}>{lang === 'zh' ? '该用户未公开个人背景。' : 'This user has not shared their background.'}</p>}
        </div>
      </section>

      <section className="sc-profile-section">
        <div className="sc-section-head">
          <span className="sc-kicker">SOCIAL DATA</span>
          <h3>{lang === 'zh' ? '社交数据' : 'Social data'}</h3>
        </div>
        <div className="sc-data-grid">
          {dataCards.map((card) => (
            <button
              key={card.key}
              type="button"
              className={`sc-data-card${card.disabled ? ' is-disabled' : ''}`}
              disabled={card.disabled}
              onClick={card.onClick}
            >
              <strong>{countText(card.value)}</strong>
              <span>{card.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="sc-profile-section">
        <div className="sc-section-head">
          <span className="sc-kicker">SOCIAL RELATIONS</span>
          <h3>{lang === 'zh' ? '社交关系' : 'Social relations'}</h3>
        </div>
        <div className="sc-rel-tabs">
          {relationTabs.map((tab) => (
            <button key={tab.key} type="button" className={`sc-rel-tab${relTab === tab.key ? ' is-on' : ''}`} onClick={() => setRelTab(tab.key)}>
              {tab.label}
              {relations ? <span>{relations[tab.key].length}</span> : null}
            </button>
          ))}
        </div>
        {relations && relations.can_view ? (
          <RelationList
            lang={lang}
            kind={relTab}
            items={relations[relTab]}
            empty={relTab === 'followers' ? (lang === 'zh' ? '暂无粉丝' : 'No followers yet')
              : relTab === 'following' ? (lang === 'zh' ? '暂无关注' : 'Not following anyone')
              : (lang === 'zh' ? '暂无好友' : 'No friends yet')}
            onOpen={onOpenProfile}
          />
        ) : (
          <div className="sc-locked"><ShieldCheck size={22} /><strong>{lang === 'zh' ? '名单已隐藏' : 'List hidden'}</strong><span>{lang === 'zh' ? '该用户未公开此关系名单。' : 'This user has hidden this relation list.'}</span></div>
        )}
      </section>

      {vis.levels && (
        <section className="sc-profile-section">
          <div className="sc-section-head">
            <span className="sc-kicker">LEVEL TITLES</span>
            <h3>{lang === 'zh' ? '等级身份' : 'Level titles'}</h3>
          </div>
          <div className="sc-level-title-grid">
            {profile.levels.length > 0 ? profile.levels.map((level) => (
              <div className="sc-level-title-card" key={level.key}>
                <span>{LEVEL_LABELS[level.key]?.[lang] ?? level.key}</span>
                <strong>{level.label}</strong>
              </div>
            )) : <div className="sc-note">{lang === 'zh' ? '暂无公开等级。' : 'No public levels.'}</div>}
          </div>
        </section>
      )}

      {!isSelf && (
        <section className="sc-profile-section">
          <div className="sc-section-head">
            <span className="sc-kicker">SOCIAL ACTIONS</span>
            <h3>{lang === 'zh' ? '社交操作' : 'Social actions'}</h3>
          </div>
          <div className="sc-profile-actions">
            {profile.blocked_by_me ? (
              <button type="button" className="sc-btn" disabled={!!busy} onClick={() => void onAction('unblock', () => unblockSocialUser(user.id))}><Ban size={14} />{lang === 'zh' ? '解除拉黑' : 'Unblock'}</button>
            ) : profile.is_blocked ? (
              <div className="sc-locked" style={{ width: '100%' }}><ShieldCheck size={22} /><strong>{lang === 'zh' ? '对方已将你拉黑' : 'You are blocked by this user'}</strong><span>{lang === 'zh' ? '对方已将你拉黑，无法关注、申请好友或发起私信。' : 'This user has blocked you. You cannot follow, request or message them.'}</span></div>
            ) : (
              <>
                {profile.friend_status === 'none' && profile.allow_friend_requests && (
                  <button type="button" className="sc-btn is-primary" disabled={!!busy} onClick={() => void onAction('friend', () => sendFriendRequest(user.id))}><UserPlus size={14} />{lang === 'zh' ? '加好友' : 'Add friend'}</button>
                )}
                {profile.friend_status === 'incoming' && profile.friend_request_id && (
                  <>
                    <button type="button" className="sc-btn is-primary" disabled={!!busy} onClick={() => void onAction('friend', () => acceptFriendRequest(profile.friend_request_id!))}><Check size={14} />{lang === 'zh' ? '接受申请' : 'Accept'}</button>
                    <button type="button" className="sc-btn" disabled={!!busy} onClick={() => void onAction('friend', () => rejectFriendRequest(profile.friend_request_id!))}><X size={14} />{lang === 'zh' ? '拒绝申请' : 'Reject'}</button>
                  </>
                )}
                {profile.friend_status === 'outgoing' && profile.friend_request_id && (
                  <button type="button" className="sc-btn" disabled={!!busy} onClick={() => void onAction('friend', () => cancelFriendRequest(profile.friend_request_id!))}><X size={14} />{lang === 'zh' ? '撤回申请' : 'Cancel request'}</button>
                )}
                {profile.friend_status === 'friends' && (
                  <>
                    <button type="button" className="sc-btn is-primary" disabled={!!busy} onClick={() => onOpenMessages(user.id)}><MessageCircle size={14} />{lang === 'zh' ? '发私信' : 'Message'}</button>
                    <button type="button" className="sc-btn" disabled={!!busy} onClick={() => void onAction('friend', () => deleteFriend(user.id))}><UserMinus size={14} />{lang === 'zh' ? '删除好友' : 'Remove friend'}</button>
                  </>
                )}
                {dmAllowed && profile.friend_status !== 'friends' && (
                  <button type="button" className="sc-btn is-primary" disabled={!!busy} onClick={() => onOpenMessages(user.id)}><MessageCircle size={14} />{lang === 'zh' ? '发私信' : 'Message'}</button>
                )}
                {profile.allow_follow && (
                  <button type="button" className={`sc-btn${profile.following ? ' is-active' : ''}`} disabled={!!busy} onClick={() => void onAction('follow', () => profile.following ? unfollowUser(user.id) : followUser(user.id))}><Heart size={14} />{profile.following ? (lang === 'zh' ? '已关注' : 'Following') : (lang === 'zh' ? '关注' : 'Follow')}</button>
                )}
                <ReportFooter user={user} lang={lang} onSubmit={onNotify} />
                <button type="button" className="sc-btn is-danger" disabled={!!busy} onClick={() => void onAction('block', () => blockSocialUser(user.id))}><Ban size={14} />{lang === 'zh' ? '拉黑' : 'Block'}</button>
              </>
            )}
          </div>
        </section>
      )}

      {!profile.can_view ? (
        <div className="sc-locked"><ShieldCheck size={22} /><strong>{lang === 'zh' ? '主页仅好友可见' : 'Friends only'}</strong><span>{lang === 'zh' ? '添加好友后可以查看动态与作品。' : 'Add this creator as a friend to see posts.'}</span></div>
      ) : (
        <section className="sc-profile-section" id="sc-public-content">
          <div className="sc-section-head">
            <span className="sc-kicker">PUBLIC CONTENT</span>
            <h3>{lang === 'zh' ? '公开内容' : 'Public content'}</h3>
          </div>
          {vis.posts && profile.posts.length > 0 && (
            <div className="sc-profile-block">
              <div className="sc-profile-block-head"><h3>{lang === 'zh' ? '最新动态' : 'Recent posts'}</h3><span>{profile.posts.length}</span></div>
              {profile.posts.map((post) => (
                <article className="sc-profile-post" key={post.id}>
                  <p>{post.body}</p>
                  {post.tags.length > 0 && (
                    <div style={{ marginTop: 6 }}>
                      {post.tags.map((tag) => (
                        <button key={tag} type="button" className="sc-hashtag" onClick={() => onOpenTopicTag?.(tag)}>
                          <Hash size={10} />{tag}
                        </button>
                      ))}
                    </div>
                  )}
                  {post.media_urls.length > 0 && <div className="sc-profile-media">{post.media_urls.slice(0, 3).map((url) => <img key={url} src={resolveMediaUrl(url)} alt="" />)}</div>}
                  <time>{fmt(post.created_at, lang)}</time>
                </article>
              ))}
            </div>
          )}
          {vis.posts && profile.works.length > 0 && (
            <div className="sc-profile-block">
              <div className="sc-profile-block-head"><h3>{lang === 'zh' ? '公开作品' : 'Works'}</h3><span>{profile.works.length}</span></div>
              <div className="sc-rel-list">
                {profile.works.map((work) => (
                  <div key={work.id} className="sc-profile-work-row" style={{ cursor: 'default' }}>
                    <span className="sc-profile-work-cover">{work.cover_url ? <img src={resolveMediaUrl(work.cover_url)} alt="" /> : <ArrowUpRight size={18} />}</span>
                    <span><strong>{work.title}</strong><small>{work.category || work.scene}</small></span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {vis.posts && profile.posts.length === 0 && profile.works.length === 0 && (
            <div className="sc-locked"><Heart size={22} /><strong>{lang === 'zh' ? '还没有公开内容' : 'Nothing public yet'}</strong></div>
          )}
        </section>
      )}
    </>
  )
}

/** 举报入口：展开后选择理由，调用平台举报接口。 */
function ReportFooter({
  user, lang, onSubmit,
}: {
  user: { id: string }
  lang: Lang
  onSubmit?: (message: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  if (!open && !submitted) {
    return (
      <button type="button" className="sc-btn is-danger" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>
        <Ban size={14} />{lang === 'zh' ? '举报该用户' : 'Report this user'}
      </button>
    )
  }
  if (submitted) {
    return <div className="sc-note" style={{ marginTop: 8 }}>{lang === 'zh' ? '举报已提交，平台会尽快处理。' : 'Report submitted. The platform will review it.'}</div>
  }
  const reasons: { key: 'spam' | 'harassment' | 'illegal' | 'other'; label: string }[] = [
    { key: 'spam', label: lang === 'zh' ? '垃圾信息' : 'Spam' },
    { key: 'harassment', label: lang === 'zh' ? '骚扰' : 'Harassment' },
    { key: 'illegal', label: lang === 'zh' ? '违规内容' : 'Illegal content' },
    { key: 'other', label: lang === 'zh' ? '其他' : 'Other' },
  ]
  return (
    <div className="sc-rel-list" style={{ marginTop: 8, width: '100%' }}>
      <button type="button" className="sc-rel-item" onClick={() => setOpen(false)}><span><strong>{lang === 'zh' ? '取消' : 'Cancel'}</strong></span></button>
      {reasons.map((reason) => (
        <button
          key={reason.key}
          type="button"
          className="sc-rel-item"
          onClick={() => {
            void reportContent({ target_type: 'user', target_id: user.id, reason: reason.key })
              .then(() => { setSubmitted(true); onSubmit?.(lang === 'zh' ? '举报已提交，平台会尽快处理。' : 'Report submitted.') })
              .catch(() => onSubmit?.(lang === 'zh' ? '举报提交失败。' : 'Report failed.'))
          }}
        >
          <span><strong>{reason.label}</strong></span>
        </button>
      ))}
    </div>
  )
}
