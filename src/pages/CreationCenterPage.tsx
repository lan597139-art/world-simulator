import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  FileText,
  FolderKanban,
  Globe2,
  Plus,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { API_ORIGIN } from '../api/config'
import { listWorks, type CreativeWork, type WorkScene } from '../api/creativeWorks'
import { resolveMediaUrl } from '../api/media'
import { getAllWorlds } from '../services/worldService'
import type { ProductKey } from '../product/types'
import { CREATION_SCENES, creationSceneMeta, isCreationScene } from '../product/creationScenes'
import { LiquidGlass } from '../components/LiquidGlass'
import './../styles/creation-center.css'

type Lang = 'zh' | 'en'

export type CreationToolKey =
  | 'world-management'
  | 'character-management'
  | 'relationships'
  | 'events'
  | 'timeline'
  | 'simulation'
  | 'storyline'
  | 'writing'

export type CreationAssetKey = 'worlds' | 'characters' | 'works'

export type CreationScene = ProductKey

type Scene = {
  product: CreationScene
  number: string
  title: string
  description: string
  action: string
  icon: LucideIcon
}

type Asset = {
  key: CreationAssetKey
  label: string
  unit: string
}

type WorldLite = {
  id: string
  name: string
  product_scene?: string | null
  updatedAt?: string | null
}

/** 创作场景图标：取自唯一真源，未收录的历史场景回退为通用图标。 */
function sceneIcon(scene: WorkScene): LucideIcon {
  return creationSceneMeta(scene)?.icon || FileText
}

function sceneCopy(lang: Lang): Scene[] {
  return CREATION_SCENES.map((scene, index) => {
    const copy = lang === 'zh' ? scene.zh : scene.en
    const action = scene.key === 'literature'
      ? (lang === 'zh' ? '进入创作' : 'Start creating')
      : (lang === 'zh' ? '进入空间' : 'Enter space')
    return {
      product: scene.key as CreationScene,
      number: pad(index + 1),
      title: copy.label,
      description: copy.description,
      action,
      icon: scene.icon,
    }
  })
}

function assetCopy(lang: Lang): Asset[] {
  return lang === 'zh'
    ? [
        { key: 'worlds', label: '世界', unit: '个' },
        { key: 'characters', label: '人物', unit: '位' },
        { key: 'works', label: '作品', unit: '部' },
      ]
    : [
        { key: 'worlds', label: 'Worlds', unit: '' },
        { key: 'characters', label: 'Characters', unit: '' },
        { key: 'works', label: 'Works', unit: '' },
      ]
}

type AssetCounts = Record<CreationAssetKey, number | null>

function pad(value: number) {
  return value < 10 ? `0${value}` : String(value)
}

/** 相对“最近编辑”时间，避免直接暴露原始时间戳。 */
function relativeTime(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const diff = Date.now() - date.getTime()
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (lang === 'zh') {
    if (diff < minute) return '刚刚'
    if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
    if (diff < day) return `${Math.floor(diff / hour)} 小时前`
    if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`
  }
  if (diff < minute) return 'just now'
  if (diff < hour) return `${Math.floor(diff / minute)} min ago`
  if (diff < day) return `${Math.floor(diff / hour)} h ago`
  if (diff < 7 * day) return `${Math.floor(diff / day)} d ago`
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`
}

function absoluteTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 统一的作品缩略图：有封面用封面，否则用该创作场景的类型图标。 */
function WorkThumb({ work, small = false }: { work: CreativeWork; small?: boolean }) {
  const Icon = sceneIcon(work.scene)
  const src = work.cover_url ? resolveMediaUrl(work.cover_url) : ''
  return src ? (
    <img className={`cc-work-thumb-img${small ? ' is-small' : ''}`} src={src} alt="" loading="lazy" />
  ) : (
    <span className={`cc-work-thumb-fallback${small ? ' is-small' : ''}`}>
      <Icon size={small ? 14 : 22} strokeWidth={1.5} aria-hidden="true" />
    </span>
  )
}

function SceneCard({ scene, onClick }: { scene: Scene; onClick: () => void }) {
  const Icon = scene.icon
  return (
    <LiquidGlass
      className="cc-scene-card"
      onClick={onClick}
      aria-label={`${scene.number} ${scene.title} · ${scene.action}`}
    >
      <span className="cc-scene-top">
        <span className="cc-scene-number">{scene.number}</span>
        <span className="cc-scene-icon"><Icon aria-hidden="true" strokeWidth={1.6} /></span>
      </span>
      <span className="cc-scene-title">{scene.title}</span>
      <span className="cc-scene-desc">{scene.description}</span>
      <span className="cc-scene-action">
        <span>{scene.action}</span>
        <ArrowUpRight aria-hidden="true" strokeWidth={1.8} />
      </span>
    </LiquidGlass>
  )
}

export default function CreationCenterPage({
  lang,
  onOpenScene,
  onOpenTool,
  onOpenAsset,
  onOpenWorld,
  onOpenLibrary,
  onOpenWork,
}: {
  lang: Lang
  onOpenScene: (product: CreationScene) => void
  onOpenTool: (page: CreationToolKey) => void
  onOpenAsset: (asset: CreationAssetKey) => void
  /** 继续创作：直接进入某个世界（缺省时退回世界列表）。 */
  onOpenWorld?: (id: string) => void
  /** 打开创作者资产库（收纳入口）。 */
  onOpenLibrary?: () => void
  /** 继续创作 / 最近创作：进入某个作品自己的工作台。 */
  onOpenWork?: (work: CreativeWork) => void
}) {
  const [counts, setCounts] = useState<AssetCounts>({ worlds: null, characters: null, works: null })
  const [recentWorks, setRecentWorks] = useState<CreativeWork[]>([])
  const [worlds, setWorlds] = useState<WorldLite[]>([])
  const scenesRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    let cancelled = false
    void getAllWorlds(false)
      .then((list) => {
        if (cancelled) return
        setCounts((current) => ({ ...current, worlds: list.length }))
        setWorlds(list as WorldLite[])
      })
      .catch(() => undefined)
    void fetch(`${API_ORIGIN}/api/characters`)
      .then((response) => (response.ok ? response.json() : []))
      .then((characters) => {
        if (!cancelled && Array.isArray(characters)) {
          setCounts((current) => ({ ...current, characters: characters.length }))
        }
      })
      .catch(() => undefined)
    void listWorks()
      .then((works) => {
        if (!cancelled && Array.isArray(works)) {
          // 已移除游戏创作、漫画创作：只统计并展示仍提供入口的创作场景作品。
          const visible = works.filter((work) => isCreationScene(work.scene))
          setCounts((current) => ({ ...current, works: visible.length }))
          setRecentWorks(visible)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const scenes = useMemo(() => sceneCopy(lang), [lang])
  const assets = useMemo(() => assetCopy(lang), [lang])
  const worldById = useMemo(() => new Map(worlds.map((world) => [world.id, world])), [worlds])

  const number = (value: number | null) => (value === null ? '—' : String(value))
  const sceneLabel = (scene: WorkScene) => {
    const meta = creationSceneMeta(scene)
    return (lang === 'zh' ? meta?.zh.label : meta?.en.label) || scene
  }

  const mainWork = recentWorks[0] ?? null
  const otherWorks = recentWorks.slice(1, 4)
  const recentGrid = recentWorks.slice(0, 6)

  const linkedWorld = (work: CreativeWork): WorldLite | undefined => {
    const id = work.world_ids.find((item) => worldById.has(item))
    return id ? worldById.get(id) : undefined
  }

  const mainWorld = mainWork ? linkedWorld(mainWork) : undefined

  const openWork = (work: CreativeWork) => {
    if (onOpenWork) onOpenWork(work)
    else if (isCreationScene(work.scene)) onOpenScene(work.scene as CreationScene)
  }

  const openLinkedWorld = (id: string) => {
    if (onOpenWorld) onOpenWorld(id)
    else onOpenTool('world-management')
  }

  const scrollToScenes = () => {
    scenesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const quickActions = lang === 'zh'
    ? [
        { key: 'world', label: '新建世界', icon: Globe2, run: () => onOpenTool('world-management') },
        { key: 'character', label: '新建人物', icon: UserRound, run: () => onOpenTool('character-management') },
        { key: 'work', label: '新建作品', icon: Plus, run: () => onOpenAsset('works') },
        { key: 'library', label: '创作资产库', icon: FolderKanban, run: () => (onOpenLibrary ? onOpenLibrary() : onOpenAsset('worlds')) },
      ]
    : [
        { key: 'world', label: 'New world', icon: Globe2, run: () => onOpenTool('world-management') },
        { key: 'character', label: 'New character', icon: UserRound, run: () => onOpenTool('character-management') },
        { key: 'work', label: 'New work', icon: Plus, run: () => onOpenAsset('works') },
        { key: 'library', label: 'Creator library', icon: FolderKanban, run: () => (onOpenLibrary ? onOpenLibrary() : onOpenAsset('worlds')) },
      ]

  return (
    <div className="cc-content">
      <section className="cc-hero">
        <div className="cc-hero-copy">
          <div className="cc-eyebrow">CREATIVE STUDIO</div>
          <h1>{lang === 'zh' ? '创作中心' : 'Creation Center'}</h1>
          <p className="cc-hero-subtitle">
            {lang === 'zh'
              ? '构建世界、塑造角色、记录故事，让每一个创作持续生长。'
              : 'Build worlds, shape characters, and record stories — let every creation keep growing.'}
          </p>
        </div>
        <div className="cc-hero-meta" aria-hidden="true">
          <strong>{String(scenes.length).padStart(2, '0')}</strong>
          <span>{lang === 'zh' ? '创作场景' : 'Creation scenes'}</span>
        </div>
      </section>

      <section className="cc-section cc-continue-section" aria-label={lang === 'zh' ? '继续创作' : 'Continue creating'}>
        <div className="cc-section-head">
          <div>
            <h2>{lang === 'zh' ? '继续创作' : 'Continue creating'}</h2>
            <p>{lang === 'zh' ? '回到最近编辑的作品，直接进入对应工作台。' : 'Jump back into the work you edited most recently.'}</p>
          </div>
        </div>

        {mainWork ? (
          <>
            <LiquidGlass className="cc-continue-card" aria-label={lang === 'zh' ? `继续创作：${mainWork.title}` : `Continue: ${mainWork.title}`}>
              <div className="cc-continue-cover"><WorkThumb work={mainWork} /></div>
              <div className="cc-continue-body">
                <div className="cc-continue-head">
                  <span className="cc-chip cc-scene-chip">{sceneLabel(mainWork.scene)}</span>
                  <span className="cc-continue-time" title={absoluteTime(mainWork.updated_at)}>
                    <Clock size={11} strokeWidth={1.7} aria-hidden="true" />
                    {relativeTime(mainWork.updated_at, lang)}
                  </span>
                </div>
                <h3 className="cc-continue-title">{mainWork.title}</h3>
                {mainWork.summary ? <p className="cc-continue-summary">{mainWork.summary}</p> : null}
                <div className="cc-continue-meta">
                  {mainWorld ? (
                    <button
                      type="button"
                      className="cc-world-chip"
                      onClick={(event) => { event.stopPropagation(); openLinkedWorld(mainWorld.id) }}
                    >
                      <Globe2 size={11} strokeWidth={1.7} aria-hidden="true" />
                      {mainWorld.name}
                    </button>
                  ) : null}
                  <span className="cc-continue-time cc-continue-time--bare" title={absoluteTime(mainWork.updated_at)}>
                    <Clock size={11} strokeWidth={1.7} aria-hidden="true" />
                    {lang === 'zh' ? '最近编辑' : 'Last edited'} {relativeTime(mainWork.updated_at, lang)}
                  </span>
                </div>
              </div>
              <button type="button" className="cc-continue-cta" onClick={() => openWork(mainWork)}>
                <span>{lang === 'zh' ? '继续创作' : 'Continue'}</span>
                <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </LiquidGlass>

            {otherWorks.length > 0 ? (
              <div className="cc-continue-others">
                {otherWorks.map((work) => (
                  <button key={`other-${work.id}`} type="button" className="cc-continue-other" onClick={() => openWork(work)}>
                    <span className="cc-continue-other-thumb"><WorkThumb work={work} small /></span>
                    <span className="cc-continue-other-copy">
                      <strong>{work.title}</strong>
                      <small>
                        {sceneLabel(work.scene)}
                        {work.updated_at ? ` · ${relativeTime(work.updated_at, lang)}` : ''}
                      </small>
                    </span>
                    <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <div className="cc-continue-empty">
            <span className="cc-continue-empty-icon"><Sparkles size={20} strokeWidth={1.5} aria-hidden="true" /></span>
            <p>{lang === 'zh' ? '还没有开始创作，选择一个创作场景，建立你的第一个作品。' : "You haven't started creating yet — pick a scene to build your first work."}</p>
            <button type="button" className="cc-continue-empty-btn" onClick={scrollToScenes}>
              {lang === 'zh' ? '前往创作场景' : 'Browse scenes'}
              <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <section className="cc-section cc-scenes-section" ref={scenesRef} aria-label={lang === 'zh' ? '创作场景' : 'Creation scenes'}>
        <div className="cc-section-head">
          <div>
            <h2>{lang === 'zh' ? '三大创作场景' : 'Three creation scenes'}</h2>
            <p>{lang === 'zh' ? '每个场景都有独立工作台，从此处进入并持续创作。' : 'Each scene has its own workspace — enter and keep creating.'}</p>
          </div>
        </div>
        <div className="cc-scenes-grid">
          {scenes.map((scene) => (
            <SceneCard key={scene.product} scene={scene} onClick={() => onOpenScene(scene.product)} />
          ))}
        </div>
      </section>

      {recentGrid.length > 0 ? (
        <section className="cc-section" aria-label={lang === 'zh' ? '最近创作' : 'Recent creations'}>
          <div className="cc-section-head">
            <div>
              <h2>{lang === 'zh' ? '最近创作' : 'Recent creations'}</h2>
              <p>{lang === 'zh' ? '按最近编辑时间排列，点击进入作品工作台。' : 'Ordered by last edit — open any work directly.'}</p>
            </div>
            <button type="button" className="cc-section-link" onClick={() => onOpenAsset('works')}>
              {lang === 'zh' ? '查看全部' : 'View all'}
              <ArrowUpRight size={12} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <div className="cc-recent-grid">
            {recentGrid.map((work) => {
              const world = linkedWorld(work)
              return (
                <div
                  key={work.id}
                  className="cc-recent-card"
                  role="button"
                  tabIndex={0}
                  aria-label={`${work.title} · ${sceneLabel(work.scene)}`}
                  onClick={() => openWork(work)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      openWork(work)
                    }
                  }}
                >
                  <span className="cc-recent-cover"><WorkThumb work={work} small /></span>
                  <span className="cc-recent-body">
                    <strong className="cc-recent-title">{work.title}</strong>
                    <span className="cc-recent-scene">{sceneLabel(work.scene)}</span>
                    <span className="cc-recent-meta">
                      {world ? (
                        <button
                          type="button"
                          className="cc-world-chip"
                          onClick={(event) => { event.stopPropagation(); openLinkedWorld(world.id) }}
                        >
                          <Globe2 size={10} strokeWidth={1.7} aria-hidden="true" />
                          {world.name}
                        </button>
                      ) : null}
                      <span className="cc-recent-time" title={absoluteTime(work.updated_at)}>
                        <Clock size={10} strokeWidth={1.7} aria-hidden="true" />
                        {relativeTime(work.updated_at, lang)}
                      </span>
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      ) : null}

      <section className="cc-section">
        <div className="cc-section-head">
          <div>
            <h2>{lang === 'zh' ? '快捷操作' : 'Quick actions'}</h2>
            <p>{lang === 'zh' ? '常用起点 · 具体管理在各工作台内' : 'Common starting points · manage inside workspaces'}</p>
          </div>
        </div>
        <div className="cc-quick-row">
          {quickActions.map((action) => {
            const Icon = action.icon
            return (
              <button key={action.key} type="button" className="cc-quick" onClick={action.run}>
                <Icon aria-hidden="true" strokeWidth={1.6} />
                <span>{action.label}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="cc-asset-line" aria-label={lang === 'zh' ? '创作资产摘要' : 'Creative asset summary'}>
        <span className="cc-asset-line-label">{lang === 'zh' ? '创作资产' : 'Assets'}</span>
        {assets.map((asset) => (
          <button key={asset.key} type="button" className="cc-asset-chip" onClick={() => onOpenAsset(asset.key)}>
            {asset.label}
            <strong aria-live="polite">{number(counts[asset.key])}<small>{asset.unit}</small></strong>
          </button>
        ))}
        <span className="cc-asset-line-hint">
          {lang === 'zh' ? '计数来自服务端 · 作品与原子资产分开统计' : 'Counts from server · works and assets counted separately'}
        </span>
      </section>
    </div>
  )
}
