import { useEffect, useState } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { getSocialProfile, type SocialProfile } from '../api/socialCore'
import SocialProfileView from '../components/social/SocialProfileView'
import '../styles/social-core.css'

type Lang = 'zh' | 'en'

/**
 * 用户社交资料页（/users/:userId）。
 * 与个人中心的数据管理分离，只展示允许公开的社交身份与关系内容。
 */
export default function UserProfilePage({
  userId, lang, currentUserId, onOpenProfile, onClose, onOpenMessages, onOpenTopicTag,
}: {
  userId: string
  lang: Lang
  currentUserId: string
  onOpenProfile: (userId: string) => void
  onClose: () => void
  onOpenMessages: (userId: string) => void
  onOpenTopicTag?: (tag: string) => void
}) {
  const [profile, setProfile] = useState<SocialProfile | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')

  const load = async () => {
    if (!userId) return
    setBusy('load')
    try {
      setProfile(await getSocialProfile(userId))
      setError('')
    } catch (reason) {
      setProfile(null)
      setError(reason instanceof Error ? reason.message : '主页加载失败')
    } finally {
      setBusy('')
    }
  }
  useEffect(() => { void load() /* eslint-disable-line react-hooks/exhaustive-deps */ }, [userId])

  const act = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key); setError('')
    try { await action(); await load() }
    catch (reason) { setError(reason instanceof Error ? reason.message : '操作失败') }
    finally { setBusy('') }
  }

  return (
    <div className="sc-page-body">
      <div className="sc-page-head">
        <button type="button" className="sc-page-back" onClick={onClose}><ArrowLeft size={15} />{lang === 'zh' ? '返回' : 'Back'}</button>
        <div className="sc-page-title">
          <h2>{profile?.user?.display_name || (lang === 'zh' ? '用户资料' : 'User profile')}</h2>
          <small>{profile?.user ? `@${profile.user.username}` : (lang === 'zh' ? '社交身份与关系' : 'Social identity')}</small>
        </div>
      </div>

      <div className="sc-page-card">
        {busy === 'load' && !profile ? (
          <div className="sc-sheet-loading"><Loader2 className="spin" size={20} /> {lang === 'zh' ? '加载主页…' : 'Loading…'}</div>
        ) : null}
        {error && <div className="sc-note is-error">{error}<button type="button" onClick={() => setError('')}>×</button></div>}
        {notice && <div className="sc-note">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
        {profile && (
          <SocialProfileView
            profile={profile}
            lang={lang}
            currentUserId={currentUserId}
            busy={busy}
            onOpenProfile={onOpenProfile}
            onOpenMessages={onOpenMessages}
            onAction={act}
            onOpenTopicTag={onOpenTopicTag}
            onNotify={setNotice}
          />
        )}
        {!userId && !busy && !error && <div className="sc-locked">{lang === 'zh' ? '缺少用户信息。' : 'Missing user.'}</div>}
      </div>
    </div>
  )
}
