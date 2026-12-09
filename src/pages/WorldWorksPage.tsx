/**
 * 作品：一个世界的主作品与副作品、同人文、人物传记。
 *
 * 聚合引用了当前世界的创意作品（CreativeWork.world_ids），后端按创建顺序
 * 判定主作品，其余归为副作品；分类含「同人」归为同人文，传记/日记归为传记。
 *
 * 从世界库选择世界进入本页时，提供「新建作品」入口并预选当前世界，
 * 用户不必回到「我的作品」才能创建并关联本世界。
 *
 * 选择作品后进入「当前工作作品」状态：卡片高亮、按钮变为「进行中」，
 * 并就地展开作品详情与编辑 / 工作台入口；该状态按世界持久化到后端（M069）。
 */
import { useEffect, useState, type CSSProperties } from 'react'
import { ArrowRight, BookOpen, Pencil, Plus, X } from 'lucide-react'
import * as api from '../api/worldCreation'
import type { WorldWork, WorldWorkKind } from '../api/worldCreation'
import {
  clearCurrentWorkForWorld,
  getCurrentWorkForWorld,
  getWork,
  listWorkChapters,
  setCurrentWorkForWorld,
  workGroupsForWorldLevel,
  type CreativeWork,
  type WorkChapter,
} from '../api/creativeWorks'
import { resolveMediaUrl } from '../api/media'
import WorkFormModal from '../components/creation-center/WorkFormModal'
import { Card, Empty, Tag, WorldCreationPage, formatDate } from '../components/world-creation/WorldCreationShell'
import { CREATION_SCENES, isCreationScene } from '../product/creationScenes'
import '../styles/world-creation.css'

const GROUPS: Array<{ kind: WorldWorkKind; title: string }> = [
  { kind: 'main', title: '主作品' },
  { kind: 'side', title: '副作品' },
  { kind: 'fanfic', title: '同人文' },
  { kind: 'biography', title: '人物传记' },
]

const SCENE_LABELS: Record<string, string> = {
  game: '游戏',
  literature: '文学',
  companion: '虚拟角色',
  diary: '日记',
}

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  in_progress: '进行中',
  completed: '已完成',
  archived: '已归档',
}

const CHAPTER_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  in_progress: '进行中',
  completed: '已完成',
  archived: '已归档',
}

type Scene = 'literature' | 'companion' | 'diary'

/** 后端按世界返回的作品行；运行态携带 work_group 与 tags。 */
type WorldWorkRow = WorldWork & { work_group?: WorldWorkKind; tags?: string[] }

export default function WorldWorksPage({
  worldId,
  onSelectWork,
  currentWorkId,
  onEnterWorkbench,
  onClearWork,
}: {
  worldId: string
  onSelectWork: (work: WorldWork) => void
  currentWorkId?: string | null
  onEnterWorkbench?: (work: WorldWork) => void
  onClearWork?: () => void
}) {
  const [works, setWorks] = useState<WorldWorkRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; work?: CreativeWork } | null>(null)
  const [initialScene, setInitialScene] = useState<Scene>(CREATION_SCENES[0].key as Scene)
  const [worldLevel, setWorldLevel] = useState<number | null>(null)
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(null)
  const [chapters, setChapters] = useState<WorkChapter[]>([])
  const [chaptersLoading, setChaptersLoading] = useState(false)

  // 新架构规则：作品类型由所属世界层级决定。主世界不含同人文，子世界不含主作品。
  const visibleGroups = GROUPS.filter((group) => workGroupsForWorldLevel(worldLevel).includes(group.kind))

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      setWorks((await api.listWorldWorks(worldId)) as WorldWorkRow[])
    } catch (err) {
      setError(String((err as Error).message || err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [worldId])

  // 进入作品页时读取世界信息，把创作场景默认对齐到当前世界，并记录世界层级。
  useEffect(() => {
    let cancelled = false
    void api.getWorld(worldId)
      .then((world) => {
        if (cancelled) return
        const scene = world?.product_scene
        // 仅对仍提供入口的创作场景预选；已移除的游戏创作、漫画创作回退到默认场景。
        if (scene && isCreationScene(scene)) setInitialScene(scene as Scene)
        setWorldLevel(typeof world?.level === 'number' ? world.level : null)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [worldId])

  // 载入该世界持久化的「当前工作作品」（M069）。切换世界时重新读取。
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const current = await getCurrentWorkForWorld(worldId)
        if (cancelled) return
        setSelectedWorkId(current.work_id ? current.work_id : null)
      } catch {
        // 后端未实现或离线时保持本地状态，不影响页面可用。
      }
    })()
    return () => { cancelled = true }
  }, [worldId])

  // App 传入的当前作品优先；仅在作品确实属于本世界时同步。
  useEffect(() => {
    if (currentWorkId && works.some((work) => work.id === currentWorkId)) {
      setSelectedWorkId(currentWorkId)
    }
  }, [currentWorkId, works])

  // 展开的作品区按需加载章节目录，只读展示，正文写作仍进入工作台。
  useEffect(() => {
    if (!selectedWorkId) {
      setChapters([])
      return
    }
    let cancelled = false
    setChaptersLoading(true)
    void listWorkChapters(selectedWorkId)
      .then((rows) => { if (!cancelled) setChapters(rows) })
      .catch(() => { if (!cancelled) setChapters([]) })
      .finally(() => { if (!cancelled) setChaptersLoading(false) })
    return () => { cancelled = true }
  }, [selectedWorkId])

  const openCreate = () => setEditor({ mode: 'create' })

  const selectWork = async (work: WorldWork) => {
    setSelectedWorkId(work.id)
    try {
      await setCurrentWorkForWorld(worldId, work.id)
    } catch {
      // 持久化失败不阻塞本地选择。
    }
    onSelectWork(work)
  }

  const clearSelection = async () => {
    setSelectedWorkId(null)
    setChapters([])
    try {
      await clearCurrentWorkForWorld(worldId)
    } catch {
      // 忽略后端清理失败，本地状态仍然生效。
    }
    onClearWork?.()
  }

  const enterWorkbench = (work: WorldWork) => {
    if (onEnterWorkbench) {
      onEnterWorkbench(work)
      return
    }
    // 兼容旧接线：未提供 onEnterWorkbench 时沿用 onSelectWork，解锁工作台导航。
    onSelectWork(work)
  }

  const openEdit = async (work: WorldWork) => {
    try {
      setEditor({ mode: 'edit', work: await getWork(work.id) })
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
    }
  }

  const handleSaved = async (work: CreativeWork) => {
    setEditor(null)
    const refreshed = (await api.listWorldWorks(worldId).catch(() => works)) as WorldWorkRow[]
    setWorks(refreshed)
    if (work.world_ids.includes(worldId)) {
      const match = refreshed.find((row) => row.id === work.id)
      if (match) {
        setSelectedWorkId(work.id)
        await setCurrentWorkForWorld(worldId, work.id).catch(() => undefined)
        onSelectWork(match)
      }
    }
  }

  return (
    <WorldCreationPage
      title="作品"
      subtitle={`这个世界下的${visibleGroups.map((group) => group.title).join('、')}`}
      icon={<BookOpen size={16} />}
      error={error}
      onRetry={load}
      toolbar={(
        <button type="button" className="wc-btn is-primary" onClick={openCreate}>
          <Plus size={14} strokeWidth={2} aria-hidden="true" /> 新建作品
        </button>
      )}
    >
      {loading ? (
        <Card><Empty text="加载中…" /></Card>
      ) : works.length === 0 ? (
        <Card>
          <Empty text="这个世界还没有关联作品。点击上方「新建作品」，可直接在这里创建并自动关联本世界。" />
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>
            <button type="button" className="wc-btn is-primary" onClick={openCreate}>
              <Plus size={14} strokeWidth={2} aria-hidden="true" /> 新建作品
            </button>
          </div>
        </Card>
      ) : (
        visibleGroups.map((group) => {
          const items = works.filter((work) => work.work_kind === group.kind)
          const groupSelected = items.find((work) => work.id === selectedWorkId) || null
          return (
            <Card key={group.kind} title={`${group.title}（${items.length}）`}>
              {items.length === 0 ? (
                <Empty text={`暂无${group.title}`} />
              ) : (
                <>
                  <div className="wc-work-grid">
                    {items.map((work) => (
                      <WorkCard
                        key={work.id}
                        work={work}
                        groupLabel={group.title}
                        isSelected={work.id === selectedWorkId}
                        onSelect={(row) => { void selectWork(row) }}
                        onEdit={(row) => { void openEdit(row) }}
                      />
                    ))}
                  </div>
                  {groupSelected && (
                    <WorkDetailPanel
                      work={groupSelected}
                      groupLabel={group.title}
                      sceneLabel={SCENE_LABELS[groupSelected.scene] || groupSelected.scene}
                      chapters={chapters}
                      chaptersLoading={chaptersLoading}
                      onEdit={(row) => { void openEdit(row) }}
                      onEnterWorkbench={enterWorkbench}
                      onClear={() => { void clearSelection() }}
                    />
                  )}
                </>
              )}
            </Card>
          )
        })
      )}

      {editor && (
        <WorkFormModal
          lang="zh"
          mode={editor.mode}
          work={editor.work}
          initialWorldId={worldId}
          initialScene={initialScene}
          worldLevel={worldLevel ?? undefined}
          onClose={() => setEditor(null)}
          onSaved={(work) => { void handleSaved(work) }}
        />
      )}
    </WorldCreationPage>
  )
}

function WorkCard({
  work,
  groupLabel,
  isSelected,
  onSelect,
  onEdit,
}: {
  work: WorldWorkRow
  groupLabel: string
  isSelected: boolean
  onSelect: (work: WorldWork) => void
  onEdit: (work: WorldWork) => void
}) {
  const tags = work.tags ?? []
  return (
    <article className={`wc-work-card${isSelected ? ' is-selected' : ''}`}>
      <div className="wc-work-cover" style={{ '--cw-tone': 'var(--primary-color, #6366f1)' } as CSSProperties}>
        {work.cover_url ? (
          <img src={resolveMediaUrl(work.cover_url)} alt="" loading="lazy" />
        ) : (
          <div className="wc-work-cover-empty"><BookOpen size={24} strokeWidth={1.25} /></div>
        )}
        {isSelected && <span className="wc-work-current">当前作品</span>}
      </div>
      <div className="wc-work-body">
        <div className="wc-work-head">
          <h3 className="wc-work-title">{work.title}</h3>
          <span className={`wc-work-status is-${work.status}`}>{STATUS_LABELS[work.status] || work.status}</span>
        </div>
        <p className="wc-work-summary">{work.summary || '暂无简介'}</p>
        <div className="wc-work-tags">
          <span className="wc-work-group">{groupLabel}</span>
          {tags.slice(0, 3).map((tag) => <Tag key={tag} tone="accent">{tag}</Tag>)}
          {tags.length > 3 && <span className="wc-work-tag-more">+{tags.length - 3}</span>}
        </div>
        <div className="wc-work-foot">
          <span className="wc-work-updated">更新于 {formatDate(work.updated_at)}</span>
          <span className="wc-work-actions">
            <button
              type="button"
              className={`wc-work-select${isSelected ? ' is-active' : ''}`}
              onClick={() => onSelect(work)}
            >
              {isSelected ? '进行中' : '选择作品'}
            </button>
            <button type="button" className="wc-work-edit" onClick={() => onEdit(work)} title="编辑作品资料">
              <Pencil size={12} />
            </button>
          </span>
        </div>
      </div>
    </article>
  )
}

function WorkDetailPanel({
  work,
  groupLabel,
  sceneLabel,
  chapters,
  chaptersLoading,
  onEdit,
  onEnterWorkbench,
  onClear,
}: {
  work: WorldWorkRow
  groupLabel: string
  sceneLabel: string
  chapters: WorkChapter[]
  chaptersLoading: boolean
  onEdit: (work: WorldWork) => void
  onEnterWorkbench: (work: WorldWork) => void
  onClear: () => void
}) {
  const tags = work.tags ?? []
  const chapterApplicable = work.scene === 'literature' || work.scene === 'game' || work.scene === 'diary'
  return (
    <section className="wc-work-panel">
      <header className="wc-work-panel-head">
        <div>
          <div className="wc-work-panel-kicker">
            <span className="wc-work-group">{groupLabel}</span>
            <span className="wc-work-scene">{sceneLabel}</span>
            <span className={`wc-work-status is-${work.status}`}>{STATUS_LABELS[work.status] || work.status}</span>
          </div>
          <h3>{work.title}</h3>
        </div>
        <button type="button" className="wc-work-panel-close" onClick={onClear} title="取消选择"><X size={15} /></button>
      </header>

      <div className="wc-work-panel-body">
        <p className="wc-work-panel-summary">{work.summary || '暂无简介'}</p>
        <div className="wc-work-panel-meta">
          <span><strong>场景分类</strong>{work.category || '—'}</span>
          <span><strong>作品分类</strong>{groupLabel}</span>
          <span><strong>状态</strong>{STATUS_LABELS[work.status] || work.status}</span>
          <span><strong>更新时间</strong>{formatDate(work.updated_at)}</span>
        </div>
        <div className="wc-work-panel-tags">
          <small>内容标签</small>
          {tags.length === 0 ? (
            <span className="wc-work-panel-tags-empty">暂无标签</span>
          ) : (
            tags.map((tag) => <Tag key={tag} tone="accent">{tag}</Tag>)
          )}
        </div>
        {chapterApplicable && (
          <div className="wc-work-panel-chapters">
            <div className="wc-work-panel-chapters-head">
              <small>章节</small>
              <span>{chapters.length} 章</span>
            </div>
            {chaptersLoading ? (
              <p className="wc-work-panel-chapters-empty">加载章节…</p>
            ) : chapters.length === 0 ? (
              <p className="wc-work-panel-chapters-empty">暂无章节，进入工作台后可组织章节目录。</p>
            ) : (
              <ul className="wc-work-panel-chapter-list">
                {chapters.slice(0, 5).map((chapter) => (
                  <li key={chapter.id}>
                    <span className="wc-work-panel-chapter-title">{chapter.title}</span>
                    <span className={`wc-work-chapter-status is-${chapter.status}`}>
                      {CHAPTER_STATUS_LABELS[chapter.status] || chapter.status}
                    </span>
                  </li>
                ))}
                {chapters.length > 5 && <li className="wc-work-panel-chapters-more">共 {chapters.length} 章</li>}
              </ul>
            )}
          </div>
        )}
      </div>

      <footer className="wc-work-panel-actions">
        <button type="button" className="wc-btn is-primary" onClick={() => onEnterWorkbench(work)}>
          <ArrowRight size={13} aria-hidden="true" /> 进入作品工作台
        </button>
        {chapterApplicable && (
          <button type="button" className="wc-btn" onClick={() => onEnterWorkbench(work)}>管理章节</button>
        )}
        <button type="button" className="wc-btn" onClick={() => onEdit(work)}>
          <Pencil size={12} /> 编辑作品资料
        </button>
        <button type="button" className="wc-btn" onClick={onClear}>取消选择</button>
      </footer>
    </section>
  )
}
