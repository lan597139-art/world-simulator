import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  Activity,
  AlertCircle,
  Bell,
  Check,
  Database,
  Download,
  Flag,
  Info,
  KeyRound,
  LockKeyhole,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type { AuthUser } from '../api/auth'
import {
  changePassword,
  exportSettingsData,
  getSettings,
  getSettingsAbout,
  listSettingsSessions,
  revokeSettingsSession,
  updateSettings,
  type AuthSessionRow,
  type SettingsData,
  type SettingsNotifications,
  type SettingsPrivacy,
} from '../api/settings'
import { resolveMediaUrl } from '../api/media'
import { listAdminReports, resolveReport, type ContentReport } from '../api/moderation'
import { sanctionReport, type SanctionAction } from '../api/sanctions'
import AdminMonitoringPanel from '../components/settings/AdminMonitoringPanel'
import AccountSanctionsPanel from '../components/settings/AccountSanctionsPanel'
import AdminSanctionsPanel from '../components/settings/AdminSanctionsPanel'
import InviteCodesPanel from '../components/settings/InviteCodesPanel'
import LocalWorkspacePanel from '../components/settings/LocalWorkspacePanel'
import '../styles/settings.css'
import '../styles/admin-monitoring.css'
import '../styles/admin-sanctions.css'
import '../styles/admin-backups.css'
import '../styles/account-sanctions.css'
import { applyExperience } from '../utils/experience'
import { tr } from '../i18n'

type Lang = 'zh' | 'en'
type Section = 'account' | 'privacy' | 'notifications' | 'data' | 'moderation' | 'monitoring' | 'about'

const SECTIONS: { key: Section; zh: string; en: string; descZh: string; descEn: string; icon: ReactNode }[] = [
  { key: 'account', zh: '账户与安全', en: 'Account & security', descZh: '密码、登录会话与开发者身份', descEn: 'Password, sessions and owner status', icon: <LockKeyhole size={17} strokeWidth={1.6} /> },
  { key: 'privacy', zh: '隐私与权限', en: 'Privacy & permissions', descZh: '谁可以关注、加好友与查看动态', descEn: 'Who can follow, add and see posts', icon: <ShieldCheck size={17} strokeWidth={1.6} /> },
  { key: 'notifications', zh: '通知与提醒', en: 'Notifications', descZh: '社区回复、好友与系统提醒', descEn: 'Replies, friends and system alerts', icon: <Bell size={17} strokeWidth={1.6} /> },
  { key: 'data', zh: '数据与存储', en: 'Data & storage', descZh: '统计、导出与本地缓存', descEn: 'Stats, export and local cache', icon: <Database size={17} strokeWidth={1.6} /> },
  { key: 'moderation', zh: '内容治理', en: 'Moderation', descZh: '举报审核队列与处理记录', descEn: 'Reports, review queue and decisions', icon: <Flag size={17} strokeWidth={1.6} /> },
  { key: 'monitoring', zh: '运行监控', en: 'Monitoring', descZh: '前端渲染错误与运行状态', descEn: 'Client render errors and runtime status', icon: <Activity size={17} strokeWidth={1.6} /> },
  { key: 'about', zh: '关于与帮助', en: 'About & help', descZh: '版本、后端状态与文档', descEn: 'Version, backend status and docs', icon: <Info size={17} strokeWidth={1.6} /> },
]

const card: CSSProperties = {
  border: '1px solid var(--card-border)', borderRadius: 14, background: 'var(--ws-surface-bg)',
  boxSizing: 'border-box',
}
const input: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8,
  border: '1px solid var(--card-border)', background: 'var(--bg-color)',
  color: 'var(--text-main)', fontSize: 12, lineHeight: 1.6,
}
const primary: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 13px', borderRadius: 8,
  border: '1px solid var(--primary-color)', background: 'var(--primary-color)',
  color: 'var(--primary-text)', fontSize: 11.5, fontWeight: 650, cursor: 'pointer',
}
const ghost: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 13px', borderRadius: 8,
  border: '1px solid var(--card-border)', background: 'transparent',
  color: 'var(--text-main)', fontSize: 11.5, cursor: 'pointer',
}
const dangerGhost: CSSProperties = { ...ghost, color: 'var(--danger-color)', borderColor: 'color-mix(in srgb, var(--danger-color) 40%, var(--card-border))' }

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label style={{ display: 'block', marginBottom: 13 }}>
      <span style={{ display: 'block', fontSize: 10.5, fontWeight: 650, color: 'var(--text-main)', marginBottom: 6 }}>{label}</span>
      {children}
      {hint && <span style={{ display: 'block', marginTop: 5, fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.6 }}>{hint}</span>}
    </label>
  )
}

function Toggle({ checked, onChange, title, desc }: { checked: boolean; onChange: (value: boolean) => void; title: string; desc: string }) {
  return (
    <div className="settings-toggle-row">
      <div style={{ minWidth: 0 }}>
        <strong style={{ display: 'block', fontSize: 11.5, color: 'var(--text-main)' }}>{title}</strong>
        <span style={{ display: 'block', marginTop: 3, fontSize: 10, lineHeight: 1.6, color: 'var(--text-muted)' }}>{desc}</span>
      </div>
      <button
        type="button"
        className={`settings-switch ${checked ? 'is-on' : ''}`}
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  )
}

function SelectRow({
  value, onChange, title, desc, options,
}: {
  value: string
  onChange: (value: string) => void
  title: string
  desc: string
  options: Array<{ value: string; label: string }>
}) {
  return (
    <div className="settings-toggle-row">
      <div style={{ minWidth: 0 }}>
        <strong style={{ display: 'block', fontSize: 11.5, color: 'var(--text-main)' }}>{title}</strong>
        <span style={{ display: 'block', marginTop: 3, fontSize: 10, lineHeight: 1.6, color: 'var(--text-muted)' }}>{desc}</span>
      </div>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        style={{
          appearance: 'none', padding: '6px 26px 6px 10px', borderRadius: 8, maxWidth: 140,
          border: '1px solid var(--card-border)', background: 'var(--ws-surface-bg)',
          color: 'var(--text-main)', fontSize: 11,
          backgroundImage: 'linear-gradient(45deg, transparent 50%, var(--text-muted) 50%), linear-gradient(135deg, var(--text-muted) 50%, transparent 50%)',
          backgroundPosition: 'calc(100% - 14px) center, calc(100% - 9px) center',
          backgroundSize: '5px 5px, 5px 5px', backgroundRepeat: 'no-repeat',
        }}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

function Panel({ title, subtitle, children, aside }: { title: string; subtitle: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section style={{ ...card, padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, letterSpacing: '-0.01em' }}>{title}</h2>
          <p style={{ margin: '5px 0 0', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.7 }}>{subtitle}</p>
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}

function formatDate(value?: string | null) {
  if (!value) return '—'
  try { return new Date(value).toLocaleString() } catch { return value }
}

function formatBytes(bytes: number) {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export default function SettingsPage({
  lang,
  user,
  onOpenAiSettings,
  onLogout,
}: {
  lang: Lang
  user: AuthUser | null
  onOpenAiSettings: () => void
  onLogout: () => void
}) {
  const [section, setSection] = useState<Section>('account')
  const [data, setData] = useState<SettingsData | null>(null)
  const [sessions, setSessions] = useState<AuthSessionRow[]>([])
  const [about, setAbout] = useState<Awaited<ReturnType<typeof getSettingsAbout>> | null>(null)
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '', confirm: '' })
  
  // 密码可见性状态
  const [showCurrentPwd, setShowCurrentPwd] = useState(false)
  const [showNewPwd, setShowNewPwd] = useState(false)
  const [showConfirmPwd, setShowConfirmPwd] = useState(false)

  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [reports, setReports] = useState<ContentReport[]>([])
  const [reportBusy, setReportBusy] = useState('')
  const [sanctionVersion, setSanctionVersion] = useState(0)

  useEffect(() => {
    if (section !== 'moderation' || !user?.is_owner) return
    let live = true
    void listAdminReports('pending')
      .then((data) => { if (live) setReports(data.items) })
      .catch(() => { if (live) setReports([]) })
    return () => { live = false }
  }, [section, user?.is_owner])

  const load = async () => {
    setError('')
    try {
      const [next, nextSessions, nextAbout] = await Promise.all([
        getSettings(), listSettingsSessions(), getSettingsAbout(),
      ])
      setData(next)
      setSessions(nextSessions)
      setAbout(nextAbout)
      applyExperience(next.preferences)
    } catch (err: any) {
      setError(String(err?.message || err))
    }
  }

  useEffect(() => { void load() }, [])

  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(''), 2800)
    return () => window.clearTimeout(timer)
  }, [flash])

  const privacy = <K extends keyof SettingsPrivacy>(key: K, value: SettingsPrivacy[K]) => {
    setData((current) => current ? { ...current, privacy: { ...current.privacy, [key]: value } } : current)
  }
  const notification = <K extends keyof SettingsNotifications>(key: K, value: SettingsNotifications[K]) => {
    setData((current) => current ? { ...current, notifications: { ...current.notifications, [key]: value } } : current)
  }

  const saveSettings = async () => {
    if (!data) return
    setBusy('settings'); setError(''); setFlash('')
    try {
      const next = await updateSettings({
        preferences: data.preferences,
        privacy: data.privacy,
        notifications: data.notifications,
      })
      setData(next)
      applyExperience(next.preferences)
      setFlash(tr(lang, '设置已保存', 'Settings saved'))
    } catch (err: any) { setError(String(err?.message || err)) }
    finally { setBusy('') }
  }

  const submitPassword = async () => {
    if (passwords.new_password !== passwords.confirm) { setError(tr(lang, '两次输入的新密码不一致', 'New passwords do not match')); return }
    setBusy('password'); setError(''); setFlash('')
    try {
      const result = await changePassword({
        current_password: passwords.current_password,
        new_password: passwords.new_password,
      })
      setPasswords({ current_password: '', new_password: '', confirm: '' })
      setFlash(result.message || tr(lang, '密码已更新', 'Password updated'))
      setSessions(await listSettingsSessions())
    } catch (err: any) { setError(String(err?.message || err)) }
    finally { setBusy('') }
  }

  const revoke = async (id: string) => {
    setBusy(`session:${id}`); setError('')
    try {
      await revokeSettingsSession(id)
      setSessions(await listSettingsSessions())
      setFlash(tr(lang, '该设备已退出登录', 'Device signed out'))
    } catch (err: any) { setError(String(err?.message || err)) }
    finally { setBusy('') }
  }

  const download = async () => {
    setBusy('export'); setError('')
    try {
      const result = await exportSettingsData()
      const blob = new Blob([result.content], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = result.filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      setFlash(tr(lang, '数据导出已开始下载', 'Data export started'))
    } catch (err: any) { setError(String(err?.message || err)) }
    finally { setBusy('') }
  }

  const clearCache = () => {
    if (!window.confirm(tr(lang, '只清除浏览器中的页面选择、上次世界与面板状态，不会删除账户、世界、作品或聊天数据。继续吗？', 'Clear only local UI state (page selection, last world, panels)? Account, worlds, works and messages are kept.'))) return
    const keep = new Set(['ws.authToken', 'ws.authUser'])
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key && key.startsWith('ws.') && !keep.has(key)) keys.push(key)
    }
    keys.forEach((key) => localStorage.removeItem(key))
    setFlash(tr(lang, `已清除 ${keys.length} 项本地界面缓存`, `Cleared ${keys.length} local UI cache entries`))
  }

  const stats = useMemo(() => data ? [
    [tr(lang, '世界', 'Worlds'), data.stats.worlds], [tr(lang, '人物', 'Characters'), data.stats.characters], [tr(lang, '事件', 'Events'), data.stats.events],
    [tr(lang, '作品', 'Works'), data.stats.stories], [tr(lang, '日记', 'Journal'), data.stats.journal_entries], [tr(lang, '公开作品', 'Publications'), data.stats.publications],
  ] : [], [data])

  if (error && !data) {
    return (
      <div className="settings-page">
        <div style={{ ...card, padding: 24, borderColor: 'var(--danger-color)' }}>
          <strong style={{ fontSize: 13 }}>{tr(lang, '无法读取设置中心', 'Cannot load settings')}</strong>
          <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{error}</p>
          <button type="button" style={primary} onClick={() => void load()}><RefreshCw size={14} /> {tr(lang, '重试', 'Retry')}</button>
        </div>
      </div>
    )
  }

  if (!data) return <div className="settings-page"><div className="settings-loading">{tr(lang, '正在读取设置…', 'Loading settings…')}</div></div>

  const zh = lang === 'zh'
  return (
    <div className="settings-page">
      <header className="settings-hero">
        <div>
          <span className="settings-kicker">SETTINGS CENTER</span>
          <h1>{tr(lang, '设置中心', 'Settings Center')}</h1>
          <p>{tr(lang, '管理你的公开身份、账户安全、隐私边界与社区体验。设置只影响当前账号。', 'Manage your public identity, account security, privacy boundaries and community experience. Settings apply to this account only.')}</p>
        </div>
        <div className="settings-hero-user">
          <span className="settings-hero-avatar">
            {data.profile.avatar_url
              ? <img src={resolveMediaUrl(data.profile.avatar_url)} alt="" />
              : data.profile.avatar || (data.profile.display_name || data.profile.username).slice(0, 1)}
          </span>
          <div>
            <strong>{data.profile.display_name || data.profile.username}</strong>
            <span>@{data.profile.username}{data.profile.is_owner ? tr(lang, ' · 开发者', ' · Owner') : ''}</span>
          </div>
        </div>
      </header>

      {error && <div className="settings-message is-error"><AlertCircle size={14} /> {error}</div>}
      {flash && <div className="settings-message is-ok"><Check size={14} /> {flash}</div>}

      <div className="settings-layout">
        <nav className="settings-nav" aria-label={tr(lang, "设置分类", "Settings sections")}>
          {SECTIONS.filter((item) => (item.key !== 'moderation' && item.key !== 'monitoring') || user?.is_owner).map((item) => (
            <button
              key={item.key}
              type="button"
              className={`settings-nav-item ${section === item.key ? 'is-active' : ''}`}
              onClick={() => { setSection(item.key); setError(''); setFlash('') }}
            >
              <span className="settings-nav-icon">{item.icon}</span>
              <span>
                <strong>{lang === 'zh' ? item.zh : item.en}</strong>
                <small>{zh ? item.descZh : item.descEn}</small>
              </span>
            </button>
          ))}
        </nav>

        <div className="settings-content">
          {section === 'account' && (
            <>
              <AccountSanctionsPanel lang={lang} />
              <Panel title={tr(lang, '账户与安全', 'Account & security')} subtitle={tr(lang, '查看账号身份、管理登录会话，并修改本地密码。', 'Review your identity, manage sessions and change your local password.')} aside={<span className={`settings-badge ${data.profile.is_owner ? 'is-owner' : ''}`}>{data.profile.is_owner ? tr(lang, '开发者账号', 'Owner account') : tr(lang, '普通账号', 'Member account')}</span>}>
                <div className="settings-kv-grid">
                  <div><span>{tr(lang, '用户名', 'Username')}</span><strong>@{data.profile.username}</strong></div>
                  <div><span>{tr(lang, '创建时间', 'Created')}</span><strong>{formatDate(data.account.created_at)}</strong></div>
                  <div><span>{tr(lang, '当前会话', 'Active sessions')}</span><strong>{data.account.sessions} {tr(lang, '个', 'active')}</strong></div>
                  <div><span>{tr(lang, 'AI 接入', 'AI access')}</span><strong><button type="button" style={ghost} onClick={onOpenAiSettings}>{tr(lang, '打开 AI 接入设置', 'Open AI access settings')}</button></strong></div>
                </div>
              </Panel>

              <Panel title={tr(lang, '修改密码', 'Change password')} subtitle={tr(lang, '修改后其他设备会被退出登录，当前浏览器保持登录。', 'Other devices will be signed out; this browser stays signed in.')}>
                <div className="settings-three-col">
                  <Field label={tr(lang, '当前密码', 'Current password')}>
                    <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
                      <input style={{ ...input, paddingRight: 36 }} type={showCurrentPwd ? 'text' : 'password'} value={passwords.current_password} onChange={(e) => setPasswords((p) => ({ ...p, current_password: e.target.value }))} />
                      <button 
                        type="button" 
                        onClick={(e) => { e.preventDefault(); setShowCurrentPwd(!showCurrentPwd); }} 
                        style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, zIndex: 10 }} 
                        title={showCurrentPwd ? tr(lang, "隐藏密码", "Hide password") : tr(lang, "显示密码", "Show password")}
                      >
                        {showCurrentPwd ? (
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                        )}
                      </button>
                    </div>
                  </Field>
                  <Field label={tr(lang, '新密码', 'New password')}>
                    <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
                      <input style={{ ...input, paddingRight: 36 }} type={showNewPwd ? 'text' : 'password'} value={passwords.new_password} onChange={(e) => setPasswords((p) => ({ ...p, new_password: e.target.value }))} />
                      <button 
                        type="button" 
                        onClick={(e) => { e.preventDefault(); setShowNewPwd(!showNewPwd); }} 
                        style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, zIndex: 10 }} 
                        title={showNewPwd ? tr(lang, "隐藏密码", "Hide password") : tr(lang, "显示密码", "Show password")}
                      >
                        {showNewPwd ? (
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                        )}
                      </button>
                    </div>
                  </Field>
                  <Field label={tr(lang, '确认新密码', 'Confirm new password')}>
                    <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
                      <input style={{ ...input, paddingRight: 36 }} type={showConfirmPwd ? 'text' : 'password'} value={passwords.confirm} onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))} />
                      <button 
                        type="button" 
                        onClick={(e) => { e.preventDefault(); setShowConfirmPwd(!showConfirmPwd); }} 
                        style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, zIndex: 10 }} 
                        title={showConfirmPwd ? tr(lang, "隐藏密码", "Hide password") : tr(lang, "显示密码", "Show password")}
                      >
                        {showConfirmPwd ? (
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                        )}
                      </button>
                    </div>
                  </Field>
                </div>
                <button type="button" style={primary} disabled={busy === 'password'} onClick={() => void submitPassword()}><KeyRound size={14} /> {busy === 'password' ? tr(lang, '更新中…', 'Updating…') : tr(lang, '更新密码', 'Update password')}</button>
              </Panel>

              <LocalWorkspacePanel lang={lang} />

              {data.profile.is_owner && <InviteCodesPanel lang={lang} />}

              <Panel title={tr(lang, '登录会话', 'Sign-in sessions')} subtitle={tr(lang, '只显示当前账号的会话；撤销后该设备需要重新登录。', 'Only this account\'s sessions are listed; revoked devices must sign in again.')} aside={<button type="button" style={ghost} onClick={() => void load()}><RefreshCw size={13} /> {tr(lang, '刷新', 'Refresh')}</button>}>
                <div className="settings-session-list">
                  {sessions.map((session) => (
                    <div className="settings-session-row" key={session.id}>
                      <MonitorSmartphone size={17} />
                      <div style={{ flex: 1 }}>
                        <strong>{tr(lang, '浏览器会话', 'Browser session')} {session.current ? tr(lang, '· 当前设备', '· This device') : ''}</strong>
                        <span>{tr(lang, '建立于', 'Created')} {formatDate(session.created_at)} · {tr(lang, '到期', 'Expires')} {formatDate(session.expires_at)}</span>
                      </div>
                      {!session.current && (
                        <button type="button" style={dangerGhost} disabled={busy === `session:${session.id}`} onClick={() => void revoke(session.id)}>
                          {busy === `session:${session.id}` ? tr(lang, '撤销中…', 'Revoking…') : tr(lang, '退出此设备', 'Sign out this device')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 14 }}>
                  <button type="button" style={dangerGhost} onClick={onLogout}><LogOut size={14} /> {tr(lang, '退出当前账号', 'Sign out')}</button>
                </div>
              </Panel>
            </>
          )}

          {section === 'privacy' && (
            <Panel title={tr(lang, '隐私与权限', 'Privacy & permissions')} subtitle={tr(lang, '控制其他用户能如何发现你、关注你并向你发起互动。', 'Control how others discover, follow and interact with you.')} aside={<button type="button" style={primary} disabled={busy === 'settings'} onClick={() => void saveSettings()}><Save size={14} /> {tr(lang, '保存隐私设置', 'Save privacy')}</button>}>
              <div className="settings-toggle-list">
                <Toggle checked={data.privacy.public_profile} onChange={(v) => privacy('public_profile', v)} title={tr(lang, '公开个人资料', 'Public profile')} desc={tr(lang, '允许其他用户在社区用户目录中看到昵称、头像与简介。', 'Let others see your name, avatar and bio in the community directory.')} />
                <Toggle checked={data.privacy.show_activity} onChange={(v) => privacy('show_activity', v)} title={tr(lang, '展示社区动态', 'Show community activity')} desc={tr(lang, '允许你的讨论、组内帖子与公开作品出现在他人动态中。', 'Allow your discussions, group posts and public works to appear in feeds.')} />
                <Toggle checked={data.privacy.show_stats} onChange={(v) => privacy('show_stats', v)} title={tr(lang, '展示用户画像统计', 'Show profile stats')} desc={tr(lang, '本人始终可见自己的统计；开启后，其他用户查看你的主页时也会看到已发布作品、阅读与互动等画像分析。', 'You always see your own stats. When on, others can also see your profile analytics such as published works, reads and interactions.')} />
                <Toggle checked={data.privacy.allow_follow} onChange={(v) => privacy('allow_follow', v)} title={tr(lang, '允许被关注', 'Allow follows')} desc={tr(lang, '关闭后，其他用户不能关注你；已有粉丝关系不受影响。', 'When off, new users cannot follow you; existing follows remain.')} />
                <Toggle checked={data.privacy.allow_friend_requests} onChange={(v) => privacy('allow_friend_requests', v)} title={tr(lang, '允许好友申请', 'Allow friend requests')} desc={tr(lang, '关闭后，新的好友申请会被后端拒绝。', 'When off, new friend requests are rejected by the server.')} />
                <SelectRow
                  value={data.privacy.dm_permission}
                  onChange={(v) => privacy('dm_permission', v as SettingsPrivacy['dm_permission'])}
                  title={tr(lang, '私信权限', 'Direct message permission')}
                  desc={tr(lang, '控制谁可以给你发私信：仅好友、好友与粉丝，或任何人。', 'Control who can message you: friends only, friends and followers, or anyone.')}
                  options={[
                    { value: 'friends', label: tr(lang, '仅好友', 'Friends only') },
                    { value: 'followers', label: tr(lang, '好友与粉丝', 'Friends & followers') },
                    { value: 'everyone', label: tr(lang, '任何人', 'Anyone') },
                  ]}
                />
                <Toggle checked={data.privacy.allow_stranger_dm} onChange={(v) => privacy('allow_stranger_dm', v)} title={tr(lang, '陌生人首次私信', 'Stranger first message')} desc={tr(lang, '开启后，陌生用户可以给你发送第一条私信；发送之后需先成为好友才能继续。', 'When on, strangers may send you one first message; afterwards they must become friends first.')} />
                <Toggle checked={data.privacy.allow_group_invites} onChange={(v) => privacy('allow_group_invites', v)} title={tr(lang, '允许小组邀请', 'Allow group invites')} desc={tr(lang, '为后续邀请入组功能保留的权限开关。', 'Permission reserved for group invitations.')} />
                <Toggle checked={data.privacy.allow_ai_private_context} onChange={(v) => privacy('allow_ai_private_context', v)} title={tr(lang, '允许 AI 使用私人背景', 'Allow AI private context')} desc={tr(lang, '默认关闭。开启后仍需在具体授权中确认，不会自动共享日记或记忆。', 'Off by default. Specific grants are still required; journals and memories are not shared automatically.')} />

                <div className="settings-section-title">{tr(lang, '社交资料可见性', 'Social profile visibility')}</div>
                <div className="settings-inline-note" style={{ marginBottom: 10 }}>{tr(lang, '每个范围可独立设置为「公开（数量+名单）」「仅数量」或「完全隐藏」，数量可见与名单可见彼此分离，服务端强制校验。', 'Set each range independently to Public (count + list), Count only, or Fully hidden. Count and list visibility are separate and enforced server-side.')}</div>
                <SelectRow
                  value={data.privacy.follower_visibility}
                  onChange={(v) => privacy('follower_visibility', v as SettingsPrivacy['follower_visibility'])}
                  title={tr(lang, '粉丝名单可见性', 'Follower list visibility')}
                  desc={tr(lang, '其他用户能否看到你的粉丝数量与粉丝名单。', 'Whether others can see your follower count and follower list.')}
                  options={[
                    { value: 'public', label: tr(lang, '公开（数量+名单）', 'Public (count + list)') },
                    { value: 'count_only', label: tr(lang, '仅数量', 'Count only') },
                    { value: 'hidden', label: tr(lang, '完全隐藏', 'Hidden') },
                  ]}
                />
                <SelectRow
                  value={data.privacy.following_visibility}
                  onChange={(v) => privacy('following_visibility', v as SettingsPrivacy['following_visibility'])}
                  title={tr(lang, '关注名单可见性', 'Following list visibility')}
                  desc={tr(lang, '其他用户能否看到你的关注数量与关注名单。', 'Whether others can see your following count and following list.')}
                  options={[
                    { value: 'public', label: tr(lang, '公开（数量+名单）', 'Public (count + list)') },
                    { value: 'count_only', label: tr(lang, '仅数量', 'Count only') },
                    { value: 'hidden', label: tr(lang, '完全隐藏', 'Hidden') },
                  ]}
                />
                <SelectRow
                  value={data.privacy.friend_visibility}
                  onChange={(v) => privacy('friend_visibility', v as SettingsPrivacy['friend_visibility'])}
                  title={tr(lang, '好友名单可见性', 'Friend list visibility')}
                  desc={tr(lang, '其他用户能否看到你的好友数量与好友名单。', 'Whether others can see your friend count and friend list.')}
                  options={[
                    { value: 'public', label: tr(lang, '公开（数量+名单）', 'Public (count + list)') },
                    { value: 'count_only', label: tr(lang, '仅数量', 'Count only') },
                    { value: 'hidden', label: tr(lang, '完全隐藏', 'Hidden') },
                  ]}
                />
                <SelectRow
                  value={data.privacy.post_visibility}
                  onChange={(v) => privacy('post_visibility', v as SettingsPrivacy['post_visibility'])}
                  title={tr(lang, '动态可见性', 'Post visibility')}
                  desc={tr(lang, '其他用户能否看到你的动态数量与动态内容。', 'Whether others can see your post count and post content.')}
                  options={[
                    { value: 'public', label: tr(lang, '公开（数量+名单）', 'Public (count + list)') },
                    { value: 'count_only', label: tr(lang, '仅数量', 'Count only') },
                    { value: 'hidden', label: tr(lang, '完全隐藏', 'Hidden') },
                  ]}
                />
                <SelectRow
                  value={data.privacy.background_visibility}
                  onChange={(v) => privacy('background_visibility', v as SettingsPrivacy['background_visibility'])}
                  title={tr(lang, '个人背景可见性', 'Background visibility')}
                  desc={tr(lang, '其他用户能否看到你的个人简介与背景。', 'Whether others can see your profile bio and background.')}
                  options={[
                    { value: 'public', label: tr(lang, '公开', 'Public') },
                    { value: 'hidden', label: tr(lang, '隐藏', 'Hidden') },
                  ]}
                />
                <SelectRow
                  value={data.privacy.level_visibility}
                  onChange={(v) => privacy('level_visibility', v as SettingsPrivacy['level_visibility'])}
                  title={tr(lang, '等级信息可见性', 'Level info visibility')}
                  desc={tr(lang, '其他用户能否看到你的等级称号。社交资料页不展示经验数值与升级距离。', 'Whether others can see your level titles. The social profile never shows experience values or upgrade distance.')}
                  options={[
                    { value: 'public', label: tr(lang, '公开称号', 'Public titles') },
                    { value: 'hidden', label: tr(lang, '隐藏', 'Hidden') },
                  ]}
                />
              </div>
              <div className="settings-inline-note"><ShieldCheck size={14} /> {tr(lang, '隐私设置在服务端校验，不只依赖前端隐藏按钮。', 'Privacy is enforced server-side, not just by hiding buttons.')}</div>
            </Panel>
          )}

          {section === 'notifications' && (
            <Panel title={tr(lang, '通知与提醒', 'Notifications')} subtitle={tr(lang, '选择希望接收的社区互动与系统提醒。', 'Choose which community and system notifications you receive.')} aside={<button type="button" style={primary} disabled={busy === 'settings'} onClick={() => void saveSettings()}><Save size={14} /> {tr(lang, '保存通知设置', 'Save notifications')}</button>}>
              <div className="settings-toggle-list">
                <Toggle checked={data.notifications.community_reply} onChange={(v) => notification('community_reply', v)} title={tr(lang, '讨论回复', 'Discussion replies')} desc={tr(lang, '有人回复你的社区讨论时提醒。', 'Notify when someone replies to your discussion.')} />
                <Toggle checked={data.notifications.friend_request} onChange={(v) => notification('friend_request', v)} title={tr(lang, '好友申请', 'Friend requests')} desc={tr(lang, '有人申请添加你为好友时提醒。', 'Notify when someone sends a friend request.')} />
                <Toggle checked={data.notifications.follow} onChange={(v) => notification('follow', v)} title={tr(lang, '新增粉丝', 'New followers')} desc={tr(lang, '有人关注你时提醒。', 'Notify when someone follows you.')} />
                <Toggle checked={data.notifications.group_activity} onChange={(v) => notification('group_activity', v)} title={tr(lang, '小组动态', 'Group activity')} desc={tr(lang, '小组新帖、成员申请与审批结果提醒。', 'Group posts, join requests and approval results.')} />
                <Toggle checked={data.notifications.system} onChange={(v) => notification('system', v)} title={tr(lang, '系统通知', 'System notices')} desc={tr(lang, '版本更新、权限变化与重要系统消息。', 'Version updates, permission changes and important notices.')} />
                <Toggle checked={data.notifications.weekly_digest} onChange={(v) => notification('weekly_digest', v)} title={tr(lang, '每周摘要', 'Weekly digest')} desc={tr(lang, '汇总本周的社区动态与创作更新。', 'A weekly summary of community and creation updates.')} />
              </div>
              <div className="settings-inline-note"><Bell size={14} /> {tr(lang, '通知会保存在站内通知中心；当前版本不发送邮件或短信。', 'Notifications are stored in the in-app center; this version does not send email or SMS.')}</div>
            </Panel>
          )}

          {section === 'moderation' && user?.is_owner && (
            <Panel
              title={tr(lang, '举报审核队列', 'Report review queue')}
              subtitle={tr(lang, '处理社区动态、评论、讨论与作品的举报；处理结果会记录操作人和说明。', 'Review reports on posts, comments, discussions and works. Decisions record the reviewer and note.')}
              aside={<button type="button" style={primary} onClick={() => void listAdminReports('pending').then((data) => setReports(data.items)).catch(() => setReports([]))}><RefreshCw size={14} /> {tr(lang, '刷新', 'Refresh')}</button>}
            >
              {reports.length === 0 ? (
                <div style={{ padding: '28px 8px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  {tr(lang, '当前没有待处理举报。', 'No pending reports.')}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {reports.map((item) => (
                    <div key={item.id} className="ws-glass-surface" style={{ ...card, padding: 13 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ display: 'block', color: 'var(--text-main)', fontSize: 12 }}>
                            {item.target_type} · {item.reason}
                          </strong>
                          <span style={{ display: 'block', marginTop: 3, color: 'var(--text-muted)', fontSize: 10, wordBreak: 'break-all' }}>
                            {item.target_id}
                          </span>
                          {item.target_author && <span style={{ display: 'block', marginTop: 3, color: 'var(--text-muted)', fontSize: 10 }}>{tr(lang, '作者：', 'Author: ')}{item.target_author.name}</span>}
                          {item.detail && <p style={{ margin: '6px 0 0', color: 'var(--text-main)', fontSize: 11, lineHeight: 1.6 }}>{item.detail}</p>}
                          <small style={{ display: 'block', marginTop: 5, color: 'var(--text-muted)', fontSize: 'var(--text-2xs)' }}>
                            {item.reporter?.name || '匿名'} · {item.created_at ? new Date(item.created_at).toLocaleString() : ''}
                          </small>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            style={primary}
                            disabled={reportBusy === item.id}
                            onClick={() => {
                              const note = window.prompt(tr(lang, '处理说明（可选）', 'Resolution note (optional)'), '') || ''
                              setReportBusy(item.id)
                              void resolveReport(item.id, 'resolved', note)
                                .then(() => setReports((prev) => prev.filter((row) => row.id !== item.id)))
                                .finally(() => setReportBusy(''))
                            }}
                          >
                            <Check size={13} /> {tr(lang, '已处理', 'Resolve')}
                          </button>
                          <button
                            type="button"
                            style={{ ...primary, background: 'transparent', color: 'var(--text-main)' }}
                            disabled={reportBusy === item.id}
                            onClick={() => {
                              setReportBusy(item.id)
                              void resolveReport(item.id, 'dismissed')
                                .then(() => setReports((prev) => prev.filter((row) => row.id !== item.id)))
                                .finally(() => setReportBusy(''))
                            }}
                          >
                            {tr(lang, '驳回', 'Dismiss')}
                          </button>
                        </div>
                      </div>
                      {item.target_author && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 10, paddingTop: 9, borderTop: '1px solid var(--card-border)', flexWrap: 'wrap' }}>
                          {([
                            ['warning', tr(lang, '警告', 'Warn'), 0],
                            ['mute', tr(lang, '禁言 24h', 'Mute 24h'), 24],
                            ['ban', tr(lang, '封禁 72h', 'Ban 72h'), 72],
                          ] as [SanctionAction, string, number][]).map(([action, label, hours]) => (
                            <button
                              key={action}
                              type="button"
                              disabled={reportBusy === item.id}
                              style={{ ...primary, background: 'transparent', color: action === 'ban' ? 'var(--danger-color)' : 'var(--text-main)', padding: '5px 9px', fontSize: 10 }}
                              onClick={() => {
                                const reason = window.prompt(tr(lang, '处置原因（会通知对方）', 'Reason (the user is notified)'), item.detail || '')
                                if (reason === null) return
                                setReportBusy(item.id)
                                void sanctionReport(item.id, { action, reason: reason || item.detail || item.reason, ...(hours ? { hours } : {}) })
                                  .then(() => {
                                    setReports((prev) => prev.filter((row) => row.id !== item.id))
                                    setSanctionVersion((value) => value + 1)
                                  })
                                  .catch((err) => window.alert(String(err?.message || err)))
                                  .finally(() => setReportBusy(''))
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <AdminSanctionsPanel lang={lang} refreshKey={sanctionVersion} />
            </Panel>
          )}

          {section === 'data' && (
            <>
              <Panel title={tr(lang, '数据与存储', 'Data & storage')} subtitle={tr(lang, '查看当前账号的数据规模。导出为 JSON 元数据，不包含密码或完整私人正文。', 'Review your data footprint. Export is JSON metadata without passwords or full private text.')} aside={<button type="button" style={primary} disabled={busy === 'export'} onClick={() => void download()}><Download size={14} /> {busy === 'export' ? tr(lang, '准备中…', 'Preparing…') : tr(lang, '导出数据', 'Export data')}</button>}>
                <div className="settings-stat-grid">
                  {stats.map(([label, value]) => (
                    <div key={String(label)}><strong>{String(value ?? 0)}</strong><span>{label}</span></div>
                  ))}
                </div>
                <div className="settings-kv-grid" style={{ marginTop: 16 }}>
                  <div><span>{tr(lang, '数据库大小', 'Database size')}</span><strong>{formatBytes(data.storage.database_bytes)}</strong></div>
                  <div><span>{tr(lang, '登录会话', 'Sessions')}</span><strong>{data.stats.sessions || 0}</strong></div>
                  <div><span>{tr(lang, '人格记忆', 'Persona memories')}</span><strong>{data.stats.memories || 0}</strong></div>
                  <div><span>{tr(lang, '公开作品', 'Publications')}</span><strong>{data.stats.publications || 0}</strong></div>
                </div>
              </Panel>
              <Panel title={tr(lang, '本地缓存', 'Local cache')} subtitle={tr(lang, '页面选择、上次世界与面板状态保存在浏览器本地；清理不会删除后端数据。', 'Page selection, last world and panel state are stored locally; clearing them does not delete backend data.')}>
                <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
                  <button type="button" style={dangerGhost} onClick={clearCache}><Trash2 size={14} /> {tr(lang, '清除本地界面缓存', 'Clear local UI cache')}</button>
                  <button type="button" style={ghost} onClick={() => window.location.reload()}><RefreshCw size={14} /> {tr(lang, '重新载入工作区', 'Reload workspace')}</button>
                </div>
              </Panel>
            </>
          )}

          {section === 'monitoring' && user?.is_owner && (
            <AdminMonitoringPanel lang={lang} />
          )}

          {section === 'about' && (
            <>
              <Panel title={tr(lang, '关于世界模拟器', 'About World Simulator')} subtitle={tr(lang, '一个把世界、人物、叙事与云宝 AI 放在同一处的本地创作系统。', 'A local creation system bringing worlds, characters, narrative and Yunbao AI together.')}>
                <div className="settings-about-mark">W</div>
                <div className="settings-kv-grid">
                  <div><span>{tr(lang, '产品版本', 'Product version')}</span><strong>{about?.version || '1.0.0'}</strong></div>
                  <div><span>{tr(lang, 'API 版本', 'API version')}</span><strong>{about?.api_version || '1.1.0'}</strong></div>
                  <div><span>{tr(lang, '当前账号', 'Current account')}</span><strong>{data.profile.display_name} · {data.profile.is_owner ? tr(lang, '开发者', 'Owner') : tr(lang, '普通用户', 'Member')}</strong></div>
                  <div><span>{tr(lang, '数据位置', 'Data location')}</span><strong>{tr(lang, '本机 SQLite', 'Local SQLite')}</strong></div>
                </div>
                <p style={{ fontSize: 11, lineHeight: 1.9, color: 'var(--text-muted)', marginBottom: 0 }}>{lang === 'zh' ? (about?.description || '游戏、文学、日记与云宝 AI 一体化的世界创作系统。') : 'A world creation system integrating games, literature, journals and Yunbao.'}</p>
              </Panel>
              <Panel title={tr(lang, '帮助与文档', 'Help & docs')} subtitle={tr(lang, '遇到权限、数据或 AI 接入问题时，先查看这些说明。', 'Start here for permission, data or AI access questions.')}>
                <div className="settings-link-list">
                  {(about?.docs || []).map((doc) => (
                    <button key={doc.href} type="button" style={ghost} onClick={() => window.open(doc.href, '_blank', 'noopener,noreferrer')}>{doc.title}<span style={{ color: 'var(--text-muted)' }}>↗</span></button>
                  ))}
                  <button type="button" style={ghost} onClick={onOpenAiSettings}>{tr(lang, 'AI 接入与模型设置', 'AI access & model settings')}</button>
                </div>
                <div className="settings-inline-note"><Info size={14} /> {lang === 'zh' ? (about?.support || '本地工作区由开发者维护；数据保存在本机 SQLite。') : 'The local workspace is maintained by the owner; data lives in local SQLite.'}</div>
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  )
}