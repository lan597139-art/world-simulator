import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Globe2,
  Link2,
  Pencil,
  PenLine,
  Plus,
  Route,
  Search,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { listCharacters } from '../api/structure'
import { resolveMediaUrl } from '../api/media'
import { listStories } from '../api/writing'
import {
  addStoryToWork,
  createWorkChapter,
  deleteWork,
  deleteWorkChapter,
  listWorkChapters,
  listWorks,
  reorderWorkChapters,
  updateWorkChapter,
  type CreativeWork,
  type WorkChapter,
  type WorkScene,
  type WorkStatus,
} from '../api/creativeWorks'
import WorkFormModal from '../components/creation-center/WorkFormModal'
import ChapterPickerModal, { type WritingStoryLite } from '../components/creation-center/ChapterPickerModal'
import WorkChaptersSection from '../components/creation-center/WorkChaptersSection'
import { CREATION_SCENES, isCreationScene } from '../product/creationScenes'
import { getAllWorlds } from '../services/worldService'
import '../styles/works.css'

type Lang = 'zh' | 'en'
type WorldLite = { id: string; name: string; product_scene?: string | null; is_product_workspace?: boolean; is_official?: boolean }
type CharacterLite = { id: string; name: string; world_id?: string | null; basic_profile?: Record<string, unknown> }

type SceneMeta = { key: WorkScene; label: string; short: string; description: string; icon: LucideIcon; tone: string }
type StatusCopy = { label: string; short: string }

/** 我的作品的场景清单直接取自创作场景唯一真源，避免与创作中心漂移。 */
function localizedScenes(lang: Lang): SceneMeta[] {
  return CREATION_SCENES.map((scene) => {
    const copy = lang === 'zh' ? scene.zh : scene.en
    return {
      key: scene.key,
      label: copy.label,
      short: copy.short,
      description: copy.description,
      icon: scene.icon,
      tone: scene.tone,
    }
  })
}

const STATUSES: Array<{ key: WorkStatus; zh: string; en: string }> = [
  { key: 'draft', zh: '草稿', en: 'Draft' },
  { key: 'in_progress', zh: '创作中', en: 'In progress' },
  { key: 'completed', zh: '已完成', en: 'Completed' },
  { key: 'archived', zh: '已归档', en: 'Archived' },
]

const copy = {
  zh: {
    eyebrow: 'Creative Works', title: '我的作品', subtitle: '三个创作场景共享一套作品入口。先创建作品，再进入对应场景继续创作。',
    create: '新建作品', createCard: '创建新作品', search: '搜索作品名称、简介或分类…',
    all: '全部作品', total: '作品总数', inProgress: '创作中', completed: '已完成',
    emptyTitle: '还没有作品', emptyText: '从一个名称、封面或故事想法开始。作品创建后可继续关联世界与人物。',
    filterEmpty: '当前筛选下没有作品', filterEmptyText: '换个分类或状态，或立即创建一部新作品。',
    updated: '最近更新', worlds: '关联世界', characters: '引用人物', noWorlds: '尚未关联世界', noCharacters: '尚未引用人物',
    openSpace: '进入创作空间', edit: '编辑资料', delete: '删除作品', close: '关闭',
    deleteConfirm: '确定删除这部作品吗？作品中的世界与人物不会被删除。',
    author: '作者', category: '分类',
    sceneStats: '场景分布', manageHint: '作品元数据与世界、人物引用集中在这里管理，正文与具体内容留在对应创作空间。',
    chapterDeleteConfirm: '确定删除这一章吗？已关联的写作章节不会被删除。',
    clear: '清空', optional: '可选',
  },
  en: {
    eyebrow: 'Creative Works', title: 'My Works', subtitle: 'Three creation scenes share one work entry. Create a work, then continue in its scene.',
    create: 'New work', createCard: 'Create a new work', search: 'Search title, summary, or category…',
    all: 'All works', total: 'Total works', inProgress: 'In progress', completed: 'Completed',
    emptyTitle: 'No works yet', emptyText: 'Start with a title, a cover, or a story idea. Link worlds and characters after creating it.',
    filterEmpty: 'Nothing in this filter', filterEmptyText: 'Try another scene or status, or create a new work now.',
    updated: 'Updated', worlds: 'Worlds', characters: 'Characters', noWorlds: 'No worlds linked', noCharacters: 'No characters linked',
    openSpace: 'Open creation space', edit: 'Edit details', delete: 'Delete work', close: 'Close',
    deleteConfirm: 'Delete this work? Worlds and characters inside it will not be deleted.',
    author: 'Author', category: 'Category',
    sceneStats: 'Scene distribution', manageHint: 'Work metadata and world/character references live here; content stays in its creation space.',
    chapterDeleteConfirm: 'Delete this chapter? The linked writing chapter is kept.',
    clear: 'Clear', optional: 'Optional',
  },
}
function formatDate(value: string | null | undefined, lang: Lang) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}

function statusMeta(status: WorkStatus, lang: Lang): StatusCopy {
  const row = STATUSES.find((item) => item.key === status) || STATUSES[0]
  return { label: lang === 'zh' ? row.zh : row.en, short: lang === 'zh' ? row.zh : row.en }
}

export default function WorksPage({
  lang,
  userName,
  onOpenScene,
  onOpenNarrative,
}: {
  lang: Lang
  userName?: string
  onOpenScene: (scene: WorkScene, worldId?: string) => void
  onOpenNarrative?: (scene: WorkScene, worldId: string, page: 'storyline' | 'writing') => void
}) {
  const t = copy[lang]
  const [works, setWorks] = useState<CreativeWork[]>([])
  const [worlds, setWorlds] = useState<WorldLite[]>([])
  const [characters, setCharacters] = useState<CharacterLite[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sceneFilter, setSceneFilter] = useState<WorkScene | 'all'>('all')
  const [statusFilter, setStatusFilter] = useState<WorkStatus | 'all'>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<CreativeWork | null>(null)
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; work?: CreativeWork; scene?: WorkScene } | null>(null)
  const [chapters, setChapters] = useState<WorkChapter[]>([])
  const [chaptersLoading, setChaptersLoading] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerStories, setPickerStories] = useState<WritingStoryLite[]>([])
  const [pickerLoading, setPickerLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [rows, worldRows] = await Promise.all([
        listWorks(),
        getAllWorlds(false),
      ])
      // 已移除游戏创作、漫画创作：我的作品只保留仍提供入口的创作场景。
      setWorks(rows.filter((row) => isCreationScene(row.scene)))
      const visibleWorlds = (worldRows as WorldLite[]).filter((row) => !row.is_product_workspace)
      setWorlds(visibleWorlds)
      const characterRows = await Promise.all(visibleWorlds.map((world) => listCharacters(world.id).catch(() => [])))
      const merged = new Map<string, CharacterLite>()
      characterRows.flat().forEach((row) => merged.set(row.id, row as CharacterLite))
      setCharacters([...merged.values()])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  const worldById = useMemo(() => new Map(worlds.map((world) => [world.id, world])), [worlds])
  const characterById = useMemo(() => new Map(characters.map((character) => [character.id, character])), [characters])
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return works.filter((work) => {
      if (sceneFilter !== 'all' && work.scene !== sceneFilter) return false
      if (statusFilter !== 'all' && work.status !== statusFilter) return false
      if (!needle) return true
      return `${work.title} ${work.summary} ${work.category}`.toLowerCase().includes(needle)
    })
  }, [works, sceneFilter, statusFilter, query])

  const scenes = localizedScenes(lang)
  const activeScene = sceneFilter === 'all' ? null : scenes.find((scene) => scene.key === sceneFilter) || null
  const sceneCounts = useMemo(() => {
    const counts = {} as Record<WorkScene, number>
    for (const scene of scenes) counts[scene.key] = 0
    for (const work of works) {
      if (counts[work.scene] === undefined) continue
      counts[work.scene] += 1
    }
    return counts
  }, [scenes, works])

  const openCreate = (scene: WorkScene = activeScene?.key || scenes[0]?.key) => {
    setEditor({ mode: 'create', scene })
  }

  const openEdit = (work: CreativeWork) => {
    setEditor({ mode: 'edit', work })
  }

  const closeEditor = () => setEditor(null)

  const handleSaved = async (saved: CreativeWork) => {
    setEditor(null)
    const rows = (await listWorks()).filter((row) => isCreationScene(row.scene))
    setWorks(rows)
    selectWork(rows.find((row) => row.id === saved.id) || saved)
  }

  const remove = async (work: CreativeWork) => {
    if (!window.confirm(t.deleteConfirm)) return
    try {
      await deleteWork(work.id)
      setWorks((rows) => rows.filter((row) => row.id !== work.id))
      setSelected(null)
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    }
  }

  const openWorkScene = (work: CreativeWork) => {
    const preferredWorld = work.world_ids.find((id) => worldById.get(id)?.product_scene === work.scene) || work.world_ids[0]
    onOpenScene(work.scene, preferredWorld)
  }

  const loadChapters = async (workId: string) => {
    setChaptersLoading(true)
    try {
      setChapters(await listWorkChapters(workId))
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    } finally {
      setChaptersLoading(false)
    }
  }

  const selectWork = (work: CreativeWork) => {
    setSelected(work)
    void loadChapters(work.id)
  }

  const addChapterManual = async () => {
    if (!selected) return
    try {
      const created = await createWorkChapter(selected.id, { title: lang === 'zh' ? '未命名章节' : 'Untitled chapter' })
      setChapters((prev) => [...prev, created])
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    }
  }

  const openPicker = async () => {
    if (!selected) return
    setPickerOpen(true)
    setPickerLoading(true)
    try {
      const rows = await listStories()
      setPickerStories(rows.map((row) => ({
        id: row.id,
        title: row.title,
        word_count: row.word_count,
        world_id: row.world_id,
        updated_at: row.updated_at,
      })))
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    } finally {
      setPickerLoading(false)
    }
  }

  const addStoriesToWork = async (storyIds: string[]) => {
    if (!selected) return
    try {
      const created: WorkChapter[] = []
      for (const storyId of storyIds) {
        created.push(await addStoryToWork(selected.id, { story_id: storyId }))
      }
      setChapters((prev) => [...prev, ...created])
      setPickerOpen(false)
      void loadChapters(selected.id)
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    }
  }

  const handleChapterUpdate = async (
    chapter: WorkChapter,
    payload: { title?: string; summary?: string; status?: WorkChapter['status'] }
  ) => {
    if (!selected) return
    try {
      const updated = await updateWorkChapter(selected.id, chapter.id, payload)
      setChapters((prev) => prev.map((row) => (row.id === chapter.id ? updated : row)))
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    }
  }

  const handleChapterDelete = async (chapter: WorkChapter) => {
    if (!selected) return
    if (!window.confirm(t.chapterDeleteConfirm)) return
    try {
      await deleteWorkChapter(selected.id, chapter.id)
      setChapters((prev) => prev.filter((row) => row.id !== chapter.id))
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    }
  }

  const handleChapterReorder = async (chapterIds: string[]) => {
    if (!selected) return
    try {
      await reorderWorkChapters(selected.id, chapterIds)
      setChapters((prev) => {
        const map = new Map(prev.map((row) => [row.id, row]))
        return chapterIds.map((id) => map.get(id)).filter(Boolean) as WorkChapter[]
      })
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    }
  }

  const openChapterWriting = (chapter: WorkChapter) => {
    if (!selected) return
    const worldId = chapter.story_world_id || selected.world_ids.find((id) => worldById.get(id)?.product_scene === selected.scene) || selected.world_ids[0]
    if (onOpenNarrative && worldId) onOpenNarrative(selected.scene, worldId, 'writing')
  }

  return (
    <div className="cw-page">
      <header className="cw-hero">
        <div className="cw-hero-copy">
          <div className="cw-eyebrow">{t.eyebrow}</div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
          <button type="button" className="cw-primary-button" onClick={() => openCreate()}>
            <Plus size={14} strokeWidth={2} aria-hidden="true" /> {t.create}
          </button>
        </div>
        <div className="cw-hero-stats" aria-label={t.sceneStats}>
          <div><strong>{works.length}</strong><span>{t.total}</span></div>
          <div><strong>{works.filter((work) => work.status === 'in_progress').length}</strong><span>{t.inProgress}</span></div>
          <div><strong>{works.filter((work) => work.status === 'completed').length}</strong><span>{t.completed}</span></div>
        </div>
      </header>

      <div className="cw-scene-strip" role="tablist" aria-label={t.sceneStats}>
        <button type="button" className={`cw-scene-pill${sceneFilter === 'all' ? ' is-active' : ''}`} onClick={() => setSceneFilter('all')} role="tab" aria-selected={sceneFilter === 'all'}>
          <span className="cw-scene-pill-icon"><Link2 size={13} /></span>
          <span><strong>{t.all}</strong><small>{works.length}</small></span>
        </button>
        {scenes.map((scene) => {
          const Icon = scene.icon
          return (
            <button key={scene.key} type="button" className={`cw-scene-pill${sceneFilter === scene.key ? ' is-active' : ''}`} onClick={() => setSceneFilter(scene.key)} role="tab" aria-selected={sceneFilter === scene.key}>
              <span className="cw-scene-pill-icon" style={{ color: scene.tone, borderColor: `${scene.tone}55` }}><Icon size={13} /></span>
              <span><strong>{scene.short}</strong><small>{sceneCounts[scene.key] || 0}</small></span>
            </button>
          )
        })}
      </div>

      <div className="cw-toolbar">
        <div className="cw-search">
          <Search size={13} strokeWidth={1.8} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.search} aria-label={t.search} />
          {query && <button type="button" onClick={() => setQuery('')} title={t.clear}><X size={12} /></button>}
        </div>
        <div className="cw-status-filter">
          <button type="button" className={statusFilter === 'all' ? 'is-active' : ''} onClick={() => setStatusFilter('all')}>{t.all}</button>
          {STATUSES.filter((item) => item.key !== 'archived').map((item) => (
            <button key={item.key} type="button" className={statusFilter === item.key ? 'is-active' : ''} onClick={() => setStatusFilter(item.key)}>
              {lang === 'zh' ? item.zh : item.en}
            </button>
          ))}
        </div>
        <button type="button" className="cw-secondary-button" onClick={() => openCreate()}>
          <Plus size={13} /> {t.create}
        </button>
      </div>

      {error && <div className="cw-alert" role="alert">{error}<button type="button" onClick={() => void load()}>{lang === 'zh' ? '重试' : 'Retry'}</button></div>}

      {loading ? (
        <div className="cw-loading">{lang === 'zh' ? '正在加载作品…' : 'Loading works…'}</div>
      ) : visible.length === 0 && !query && sceneFilter === 'all' && statusFilter === 'all' ? (
        <div className="cw-empty">
          <div className="cw-empty-mark"><BookOpen size={26} strokeWidth={1.3} /></div>
          <h2>{t.emptyTitle}</h2>
          <p>{t.emptyText}</p>
          <button type="button" className="cw-primary-button" onClick={() => openCreate()}>{t.createCard}</button>
        </div>
      ) : visible.length === 0 ? (
        <div className="cw-empty is-filter">
          <h2>{t.filterEmpty}</h2>
          <p>{t.filterEmptyText}</p>
          <button type="button" className="cw-primary-button" onClick={() => openCreate()}>{t.createCard}</button>
        </div>
      ) : (
        <div className="cw-grid">
          <button type="button" className="cw-create-card" onClick={() => openCreate()}>
            <span className="cw-create-plus"><Plus size={22} strokeWidth={1.5} /></span>
            <strong>{t.createCard}</strong>
            <span>{activeScene?.description || t.manageHint}</span>
          </button>
          {visible.map((work) => {
            const scene = scenes.find((item) => item.key === work.scene) || scenes[0]
            const Icon = scene.icon
            const status = statusMeta(work.status, lang)
            const linkedWorlds = work.world_ids.map((id) => worldById.get(id)).filter(Boolean) as WorldLite[]
            const linkedPeople = work.character_ids.map((id) => characterById.get(id)).filter(Boolean) as CharacterLite[]
            return (
              <article key={work.id} className="cw-card" onClick={() => selectWork(work)} tabIndex={0} role="button" onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') selectWork(work) }}>
                <div className="cw-cover" style={{ '--cw-tone': scene.tone } as React.CSSProperties}>
                  {work.cover_url ? <img src={resolveMediaUrl(work.cover_url)} alt="" loading="lazy" /> : (
                    <div className="cw-cover-placeholder"><Icon size={30} strokeWidth={1.25} /><span>{scene.short}</span></div>
                  )}
                  <span className="cw-cover-scene">{scene.short}</span>
                  <span className={`cw-cover-status is-${work.status}`}>{status.label}</span>
                </div>
                <div className="cw-card-body">
                  <div className="cw-card-meta"><span>{work.category || scene.short}</span><span>{formatDate(work.updated_at, lang)}</span></div>
                  <h3>{work.title}</h3>
                  <p>{work.summary || t.optional}</p>
                  <div className="cw-card-foot">
                    <span><Globe2 size={11} /> {linkedWorlds.length}</span>
                    <span><Users size={11} /> {linkedPeople.length}</span>
                    <span className="cw-card-open"><ArrowUpRight size={13} /></span>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {editor && (
        <WorkFormModal
          lang={lang}
          mode={editor.mode}
          work={editor.work}
          initialScene={editor.scene}
          onClose={closeEditor}
          onSaved={(saved) => { void handleSaved(saved) }}
        />
      )}

      {selected && !editor && (
        <div className="cw-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}>
          <section className="cw-detail" role="dialog" aria-modal="true" aria-labelledby="cw-detail-title">
            <button type="button" className="cw-icon-button cw-detail-close" onClick={() => setSelected(null)} title={t.close}><X size={16} /></button>
            <div className="cw-detail-cover">
              {selected.cover_url ? <img src={resolveMediaUrl(selected.cover_url)} alt={selected.title} /> : <div><BookOpen size={30} strokeWidth={1.2} /></div>}
            </div>
            <div className="cw-detail-body">
              <div className="cw-detail-kicker">
                <span>{scenes.find((scene) => scene.key === selected.scene)?.label || selected.scene}</span>
                <span className={`cw-detail-status is-${selected.status}`}>{statusMeta(selected.status, lang).label}</span>
              </div>
              <h2 id="cw-detail-title">{selected.title}</h2>
              <p className="cw-detail-summary">{selected.summary || t.optional}</p>
              <div className="cw-detail-meta">
                <span><strong>{t.category}</strong>{selected.category || '—'}</span>
                <span><strong>{t.author}</strong>{userName || '—'}</span>
                <span><strong>{t.updated}</strong>{formatDate(selected.updated_at, lang)}</span>
              </div>

              <section className="cw-detail-section">
                <h3><Globe2 size={12} /> {t.worlds} <small>{selected.world_ids.length}</small></h3>
                {selected.world_ids.length === 0 ? <p className="cw-field-empty">{t.noWorlds}</p> : (
                  <div className="cw-detail-chips">
                    {selected.world_ids.map((id) => <span key={id}>{worldById.get(id)?.name || id.slice(0, 8)}</span>)}
                  </div>
                )}
              </section>
              <section className="cw-detail-section">
                <h3><Users size={12} /> {t.characters} <small>{selected.character_ids.length}</small></h3>
                {selected.character_ids.length === 0 ? <p className="cw-field-empty">{t.noCharacters}</p> : (
                  <div className="cw-detail-chips">
                    {selected.character_ids.map((id) => <span key={id}>{characterById.get(id)?.name || id.slice(0, 8)}</span>)}
                  </div>
                )}
              </section>

                <WorkChaptersSection
                  lang={lang}
                  chapters={chapters}
                  loading={chaptersLoading}
                  onAddManual={() => void addChapterManual()}
                  onOpenPicker={() => void openPicker()}
                  onReorder={handleChapterReorder}
                  onUpdate={handleChapterUpdate}
                  onDelete={handleChapterDelete}
                  onOpenWriting={openChapterWriting}
                />

              <div className="cw-detail-actions">
                <button type="button" className="cw-primary-button" onClick={() => openWorkScene(selected)}><ArrowUpRight size={13} /> {t.openSpace}</button>
                {onOpenNarrative && selected.world_ids.length > 0 && selected.scene === 'literature' && (
                  <div className="cw-narrative-actions">
                    <button type="button" className="cw-secondary-button" onClick={() => onOpenNarrative(selected.scene, selected.world_ids.find((id) => worldById.get(id)?.product_scene === selected.scene) || selected.world_ids[0], 'storyline')}>
                      <Route size={12} /> {lang === 'zh' ? '故事线' : 'Storyline'}
                    </button>
                    <button type="button" className="cw-secondary-button" onClick={() => onOpenNarrative(selected.scene, selected.world_ids.find((id) => worldById.get(id)?.product_scene === selected.scene) || selected.world_ids[0], 'writing')}>
                      <PenLine size={12} /> {lang === 'zh' ? '写作' : 'Writing'}
                    </button>
                  </div>
                )}
                <button type="button" className="cw-secondary-button" onClick={() => openEdit(selected)}><Pencil size={12} /> {t.edit}</button>
                <button type="button" className="cw-text-button is-danger" onClick={() => void remove(selected)}><Trash2 size={12} /> {t.delete}</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {pickerOpen && selected && (
        <ChapterPickerModal
          lang={lang}
          stories={pickerStories}
          loading={pickerLoading}
          linkedStoryIds={chapters.filter((chapter) => chapter.story_id).map((chapter) => chapter.story_id!)}
          onAdd={addStoriesToWork}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  )
}
