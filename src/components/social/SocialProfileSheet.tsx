import { useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { getSocialProfile, type SocialProfile } from '../../api/socialCore'
import SocialProfileView from './SocialProfileView'

type Lang = 'zh' | 'en'

/**
 * 社交资料弹层：复用统一的六部分社交资料布局。
 * 头像 / 昵称 / 关系名单统一通过 onOpenProfile 跳转到 /users/:userId。
 */
export default function SocialProfileSheet({
  userId, lang, onClose, onMessage, onOpenProfile,
}: {
  userId: string
  lang: Lang
  onClose: () => void
  onMessage?: (userId: string) => void
  onOpenProfile?: (userId: string) => void
}) {
  const [profile, setProfile] = useState<SocialProfile | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const load = async () => {
    setBusy('load')
    try { setProfile(await getSocialProfile(userId)); setError('') }
    catch (reason) { setError(reason instanceof Error ? reason.message : '主页加载失败') }
    finally { setBusy('') }
  }
  useEffect(() => { void load() /* eslint-disable-line react-hooks/exhaustive-deps */ }, [userId])

  const act = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key); setError('')
    try { await action(); await load() }
    catch (reason) { setError(reason instanceof Error ? reason.message : '操作失败') }
    finally { setBusy('') }
  }

  return (
    <div className="sc-sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="sc-sheet" role="dialog" aria-modal="true" aria-label={lang === 'zh' ? '个人主页' : 'Profile'}>
        <button type="button" className="sc-sheet-close" onClick={onClose} aria-label={lang === 'zh' ? '关闭' : 'Close'}><X size={17} /></button>
        {busy === 'load' && !profile ? <div className="sc-sheet-loading"><Loader2 className="spin" size={20} /> {lang === 'zh' ? '加载主页…' : 'Loading…'}</div> : null}
        {error && <div className="sc-note is-error">{error}</div>}
        {profile && (
          <SocialProfileView
            profile={profile}
            lang={lang}
            currentUserId={profile.user.id}
            busy={busy}
            onOpenProfile={(id) => { onOpenProfile?.(id); onClose() }}
            onOpenMessages={(id) => { onMessage?.(id); onClose() }}
            onAction={act}
          />
        )}
      </aside>
    </div>
  )
}
