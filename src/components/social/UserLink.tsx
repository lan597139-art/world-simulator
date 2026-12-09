import type { ReactNode } from 'react'
import { resolveMediaUrl } from '../../api/media'

/**
 * 统一社交关系跳转组件：头像 + 昵称可点击，统一跳转到 /users/:userId。
 * 所有社交列表（粉丝 / 关注 / 好友 / 评论 / 动态 / 私信 / 作品作者 / 推荐用户）共用。
 */
export default function UserLink({
  user, lang, onOpenProfile, className = 'sc-author', size = 'md', showHandle = true, suffix,
}: {
  user: { id: string; username?: string; display_name?: string; avatar?: string; is_owner?: boolean } | null
  lang: 'zh' | 'en'
  onOpenProfile: (userId: string) => void
  className?: string
  size?: 'sm' | 'md'
  showHandle?: boolean
  suffix?: ReactNode
}) {
  if (!user) return null
  const name = user.display_name || user.username || user.id
  const avatarClass = size === 'sm' ? 'sc-avatar sc-avatar-sm' : 'sc-avatar'
  return (
    <button
      type="button"
      className={className}
      onClick={(event) => { event.stopPropagation(); onOpenProfile(user.id) }}
      title={lang === 'zh' ? `查看 ${name} 的资料` : `View ${name}'s profile`}
    >
      <span className={`${avatarClass}${user.avatar ? ' has-image' : ''}`}>
        {user.avatar ? <img src={resolveMediaUrl(user.avatar)} alt="" /> : name.slice(0, 1)}
      </span>
      <span>
        <strong>{name}</strong>
        {showHandle && <small>@{user.username}</small>}
      </span>
      {suffix}
    </button>
  )
}
