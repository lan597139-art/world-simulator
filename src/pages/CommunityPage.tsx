import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Compass,
  Globe2,
  PenLine,
  Search,
  Share2,
  Star,
  X,
} from 'lucide-react'
import type { AuthUser } from '../api/auth'
import { API_ORIGIN } from '../api/config'
import { createStory } from '../api/writing'
import {
  commentOnWork,
  communityRankings,
  createGenreTag,
  exploreStats,
  favoriteWork,
  likePublicWork,
  listGenreTags,
  publicFeed,
  publishDirect,
  recommendPublicWork,
  tipPublicWork,
  unfavoriteWork,
  unlikePublicWork,
  unrecommendPublicWork,
  type ExploreStats,
  type GenreCategory,
  type PublicWork,
  type RankItem,
} from '../api/community'
import { quadCheer } from '../api/socialCore'
import CommunityWorkCard from '../components/CommunityWorkCard'
import CommunityWorkDetail, { type CommunityDetailTarget } from '../components/CommunityWorkDetail'
import { TopicAggregationModal } from '../components/social/SocialDynamicsPanel'
import type { World } from '../types/world'
import './../styles/community.css'

type Lang = 'zh' | 'en'
type CommunityFilter = 'all' | 'works' | 'worlds' | 'characters'
type SortKey = 'updated' | 'hot' | 'like' | 'view'
type RankType = 'work' | 'world' | 'oc'
type RankMetric = 'prosperity' | 'like' | 'view'
type RankRange = 'all' | '7d' | '30d'

type CharacterCard = {
  id: string
  name: string
  worldId: string
  worldName: string
  role: string
  intro: string
}

const WORLD_TYPE_LABELS: Record<string, { zh: string; en: string }> = {
  reality: { zh: '现实', en: 'Reality' },
  fiction: { zh: '虚构', en: 'Fiction' },
  historical: { zh: '历史', en: 'Historical' },
  experimental: { zh: '实验', en: 'Experimental' },
}

function text(lang: Lang) {
  return lang === 'zh'
    ? {
        eyebrow: 'EXPLORE',
        title: '探索',
        subtitle: '发现值得探索的世界、作品与创作者。',
        searchPlaceholder: '搜索世界、作品、OC 或创作者…',
        all: '全部',
        works: '作品',
        worlds: '世界',
        characters: 'OC',
        sortLabel: '排序',
        sortUpdated: '最新更新',
        sortHot: '热度',
        sortLike: '点赞最多',
        sortView: '浏览最多',
        tagsLabel: '题材标签',
        tagsExpand: '展开更多',
        tagsCollapse: '收起',
        tagsSearch: '搜索或添加题材标签…',
        tagsAdd: '创建',
        tagsEmpty: '暂无题材标签',
        filtersClear: '清除筛选',
        resultUnit: '项内容',
        noResults: '没有找到匹配内容',
        noResultsHint: '换一个关键词，或切换分类继续发现。',
        loading: '正在读取社区内容…',
        publish: '发布作品',
        composeKicker: 'NEW WORK',
        composeTitle: '发布作品',
        composeHint: '发布后会创建独立公开快照；私人原稿与公开版本互不覆盖。',
        fieldTitle: '作品标题',
        titlePlaceholder: '给这篇作品一个标题',
        fieldWorld: '关联世界',
        noWorld: '不关联世界',
        fieldBody: '正文',
        bodyPlaceholder: '从一句开场、一个场景或一段对白开始…',
        saveDraft: '保存草稿',
        publishNow: '立即发布',
        cancel: '取消',
        charCount: '字符',
        titleRequired: '请填写作品标题。',
        bodyRequired: '发布需要正文；也可以先保存为草稿。',
        submitting: '正在保存…',
        publishCreated: '作品已发布为社区公开作品。',
        draftCreated: '草稿已保存，可在社区创作动态中继续编辑。',
        createFailed: '发布失败，请稍后重试。',
        share: '分享',
        shared: '社区链接已复制',
        shareManual: '自动复制未获授权，请手动复制以下链接。',
        rankingsLabel: '热门榜单',
        rankingsKicker: 'RANKINGS',
        rankWorks: '作品榜',
        rankWorlds: '世界榜',
        rankOcs: 'OC 榜',
        metricProsperity: '繁荣度',
        metricLike: '点赞',
        metricView: '浏览',
        rangeAll: '总榜',
        range7d: '7 天',
        range30d: '30 天',
        rankEmpty: '榜单暂时还没有数据',
        rankHint: '榜单独立统计，不受左侧筛选影响。',
        openTopic: '查看话题',
        close: '关闭',
        words: '字',
        draft: '草稿',
        published: '已发布',
        recommended: '推荐',
        freeRead: '阅读',
        enterWorld: '进入世界',
        openCharacters: '查看人物',
        notFound: '内容不存在或已撤回',
        emptySummary: '暂无简介',
        groupEmpty: '该分类暂无内容',
      }
    : {
        eyebrow: 'EXPLORE',
        title: 'Explore',
        subtitle: 'Discover worlds, works, and creators worth exploring.',
        searchPlaceholder: 'Search worlds, works, OCs or creators…',
        all: 'All',
        works: 'Works',
        worlds: 'Worlds',
        characters: 'OCs',
        sortLabel: 'Sort',
        sortUpdated: 'Recently updated',
        sortHot: 'Hot',
        sortLike: 'Most liked',
        sortView: 'Most viewed',
        tagsLabel: 'Genre tags',
        tagsExpand: 'Show more',
        tagsCollapse: 'Collapse',
        tagsSearch: 'Search or add a genre tag…',
        tagsAdd: 'Create',
        tagsEmpty: 'No genre tags yet',
        filtersClear: 'Clear filters',
        resultUnit: 'items',
        noResults: 'No matching content',
        noResultsHint: 'Try another keyword or switch category.',
        loading: 'Loading community content…',
        publish: 'Publish work',
        composeKicker: 'NEW WORK',
        composeTitle: 'Publish a work',
        composeHint: 'Publishing creates an immutable public snapshot; the private draft is never overwritten.',
        fieldTitle: 'Title',
        titlePlaceholder: 'Give this work a title',
        fieldWorld: 'World',
        noWorld: 'No world',
        fieldBody: 'Body',
        bodyPlaceholder: 'Start with a line, a scene, or a piece of dialogue…',
        saveDraft: 'Save draft',
        publishNow: 'Publish now',
        cancel: 'Cancel',
        charCount: 'characters',
        titleRequired: 'Please enter a title.',
        bodyRequired: 'Publishing needs a body. You can save a draft instead.',
        submitting: 'Saving…',
        publishCreated: 'Work published as a public community snapshot.',
        draftCreated: 'Draft saved. Continue from the creation feed.',
        createFailed: 'Publish failed. Please try again.',
        share: 'Share',
        shared: 'Community link copied',
        shareManual: 'Automatic copy was blocked. Copy the link below manually.',
        rankingsLabel: 'Rankings',
        rankingsKicker: 'RANKINGS',
        rankWorks: 'Works',
        rankWorlds: 'Worlds',
        rankOcs: 'OCs',
        metricProsperity: 'Prosperity',
        metricLike: 'Likes',
        metricView: 'Views',
        rangeAll: 'All time',
        range7d: '7d',
        range30d: '30d',
        rankEmpty: 'No ranking data yet',
        rankHint: 'Rankings are independent of the left-side filters.',
        openTopic: 'Open topic',
        close: 'Close',
        words: 'words',
        draft: 'Draft',
        published: 'Published',
        recommended: 'Recommended',
        freeRead: 'Read',
        enterWorld: 'Enter world',
        openCharacters: 'View characters',
        notFound: 'Content missing or withdrawn',
        emptySummary: 'No summary yet',
        groupEmpty: 'Nothing in this category yet',
      }
}

function formatDate(value: string | null | undefined, lang: Lang) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' })
}

function relativeLabel(value: string | null | undefined, lang: Lang) {
  if (!value) return lang === 'zh' ? '—' : '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const diff = Date.now() - date.getTime()
  const day = 86400000
  if (diff < 3600000) {
    const minutes = Math.max(0, Math.floor(diff / 60000))
    return lang === 'zh' ? `${minutes} 分钟前` : `${minutes}m ago`
  }
  if (diff < day) {
    const hours = Math.floor(diff / 3600000)
    return lang === 'zh' ? `${hours} 小时前` : `${hours}h ago`
  }
  if (diff < day * 30) {
    const days = Math.floor(diff / day)
    return lang === 'zh' ? `${days} 天前` : `${days}d ago`
  }
  return formatDate(value, lang)
}

function excerpt(value: string, limit = 170) {
  return value.replace(/\s+/g, ' ').trim().slice(0, limit)
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    /* continue to legacy copy */
  }
  try {
    const area = document.createElement('textarea')
    area.value = value
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    area.style.pointerEvents = 'none'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  } catch {
    return false
  }
}

function parseProfile(row: any): Record<string, any> {
  if (row?.basic_profile && typeof row.basic_profile === 'object') return row.basic_profile
  if (typeof row?.basic_profile === 'string') {
    try { return JSON.parse(row.basic_profile) } catch { return {} }
  }
  return row || {}
}

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: 'updated', label: '最新更新' },
  { key: 'hot', label: '热度' },
  { key: 'like', label: '点赞最多' },
  { key: 'view', label: '浏览最多' },
]

export default function CommunityPage({
  lang,
  user,
  onOpenWorkbench,
  onOpenWorld,
  onOpenCharacters,
  onOpenChat,
  onOpenRelationships,
  onOpenEvents,
  onOpenMemories,
  onOpenSimulation,
  onOpenProfile,
  onOpenReader,
}: {
  lang: Lang
  user: AuthUser | null
  onOpenWorkbench: () => void
  onOpenWorld: () => void
  onOpenCharacters: () => void
  onOpenChat?: (worldId: string, characterId?: string) => void
  onOpenRelationships?: () => void
  onOpenEvents?: () => void
  onOpenMemories?: () => void
  onOpenSimulation?: () => void
  /** 打开创作者社交资料页。 */
  onOpenProfile?: (userId: string) => void
  /** 打开作品沉浸式阅读器。 */
  onOpenReader?: (publicId: string) => void
}) {
  const copy = text(lang)
  const [quadNotice, setQuadNotice] = useState('')
  const [publishNotice, setPublishNotice] = useState('')
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'manual'>('idle')

  const [works, setWorks] = useState<PublicWork[] | null>(null)
  /** 当前视图者已打赏过的作品 public_id，用于点亮打赏按钮（接口不返回该布尔值）。 */
  const [tippedIds, setTippedIds] = useState<Set<string>>(new Set())
  const [worlds, setWorlds] = useState<World[]>([])
  const [characters, setCharacters] = useState<CharacterCard[]>([])
  const [worldStats, setWorldStats] = useState<Record<string, ExploreStats>>({})
  const [characterStats, setCharacterStats] = useState<Record<string, ExploreStats>>({})
  const [loading, setLoading] = useState(true)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CommunityFilter>('all')
  const [sort, setSort] = useState<SortKey>('updated')
  const [tagIds, setTagIds] = useState<string[]>([])
  const [genreCatalog, setGenreCatalog] = useState<GenreCategory[]>([])
  const [tagExpanded, setTagExpanded] = useState(false)
  const [tagQuery, setTagQuery] = useState('')
  const [tagCreating, setTagCreating] = useState(false)

  const [detailTarget, setDetailTarget] = useState<CommunityDetailTarget | null>(null)
  const [topicTag, setTopicTag] = useState<string | null>(null)
  const [rankings, setRankings] = useState<RankItem[]>([])
  const [rankType, setRankType] = useState<RankType>('work')
  const [rankMetric, setRankMetric] = useState<RankMetric>('prosperity')
  const [rankRange, setRankRange] = useState<RankRange>('all')

  const [composerOpen, setComposerOpen] = useState(false)
  const [composeTitle, setComposeTitle] = useState('')
  const [composeContent, setComposeContent] = useState('')
  const [composeWorldId, setComposeWorldId] = useState('')
  const [composeStatus, setComposeStatus] = useState<'draft' | 'published'>('published')
  const [composeSubmitting, setComposeSubmitting] = useState(false)
  const [composeError, setComposeError] = useState('')
  const [composePublicVisible, setComposePublicVisible] = useState(true)

  // ---- 内容加载：作品走公共流（含真实互动统计），世界与 OC 来自各自接口 ----
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      fetch(`${API_ORIGIN}/api/worlds?include_workspace=false`).then((r) => (r.ok ? r.json() : [])),
      fetch(`${API_ORIGIN}/api/characters`).then((r) => (r.ok ? r.json() : [])),
    ])
      .then(async ([worldRows, characterRows]) => {
        if (cancelled) return
        const visibleWorlds = (Array.isArray(worldRows) ? worldRows : []).filter((w: World) => !w.is_product_workspace)
        const worldNames = new Map(visibleWorlds.map((w: World) => [w.id, w.name]))
        setWorlds(visibleWorlds)
        const mappedCharacters = (Array.isArray(characterRows) ? characterRows : [])
          .map((row: any) => {
            const profile = parseProfile(row)
            return {
              id: String(row.id || profile.code || profile.name || ''),
              name: String(profile.name || row.name || '未命名角色'),
              worldId: String(row.world_id || ''),
              worldName: worldNames.get(row.world_id) || String(profile.world || ''),
              role: String(profile.role || profile.identity || '原创角色'),
              intro: String(profile.intro || profile.description || profile.background || ''),
            }
          })
          .filter((row: CharacterCard) => row.id)
        setCharacters(mappedCharacters)
        // 世界 / OC 列表不含互动数据：批量补齐浏览、点赞、收藏、推荐，让卡片统一展示。
        const [worldStatsResult, characterStatsResult] = await Promise.all([
          exploreStats('world', visibleWorlds.map((w: World) => w.id)),
          exploreStats('character', mappedCharacters.map((row: CharacterCard) => row.id)),
        ])
        if (cancelled) return
        setWorldStats(worldStatsResult.items || {})
        setCharacterStats(characterStatsResult.items || {})
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  const loadWorks = async (nextSort: SortKey) => {
    try {
      const rows = await publicFeed({ workType: 'all', limit: 200, sort: nextSort })
      if (!Array.isArray(rows)) return
      setWorks(rows as PublicWork[])
    } catch {
      setWorks([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void loadWorks(sort) }, [sort])

  useEffect(() => {
    let cancelled = false
    listGenreTags()
      .then((data) => { if (!cancelled) setGenreCatalog(data.categories) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    communityRankings({ type: rankType, metric: rankMetric, range: rankRange, limit: 30 })
      .then((data) => { if (!cancelled) setRankings(data.items) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [rankType, rankMetric, rankRange])

  useEffect(() => {
    if (!detailTarget) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDetailTarget(null)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [detailTarget])

  useEffect(() => {
    if (!composerOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !composeSubmitting) setComposerOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [composerOpen, composeSubmitting])

  useEffect(() => {
    if (shareState !== 'copied') return
    const timer = window.setTimeout(() => setShareState('idle'), 2600)
    return () => window.clearTimeout(timer)
  }, [shareState])

  useEffect(() => {
    if (!publishNotice) return
    const timer = window.setTimeout(() => setPublishNotice(''), 2800)
    return () => window.clearTimeout(timer)
  }, [publishNotice])

  // ---- 派生：统一可发现内容 ----
  const selectedTagNames = useMemo(() => {
    const map = new Map<string, string>()
    for (const category of genreCatalog) {
      for (const tag of category.tags) map.set(tag.id, tag.name)
    }
    return tagIds.map((id) => map.get(id) || id)
  }, [genreCatalog, tagIds])

  const filteredWorks = useMemo(() => {
    const rows = works || []
    const needle = query.trim().toLowerCase()
    const match = (value: string) => !needle || value.toLowerCase().includes(needle)
    return rows.filter((work) => {
      if (filter !== 'all' && filter !== 'works') return false
      const tags = work.genre_tags || []
      const tagMatch = tagIds.length === 0 || tagIds.every((id) => tags.some((tag) => tag.id === id))
      if (!tagMatch) return false
      const haystack = `${work.title} ${work.summary} ${work.author_display} ${(work.tags || []).join(' ')}`
      return match(haystack)
    })
  }, [filter, query, tagIds, works])

  const filteredWorlds = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const match = (value: string) => !needle || value.toLowerCase().includes(needle)
    return worlds.filter((world) => match(`${world.name} ${world.description || ''} ${world.background || ''}`))
  }, [query, worlds])

  const filteredCharacters = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const match = (value: string) => !needle || value.toLowerCase().includes(needle)
    return characters.filter((character) => match(`${character.name} ${character.role} ${character.intro} ${character.worldName}`))
  }, [characters, query])

  const visibleCount = useMemo(() => {
    let count = 0
    if (filter === 'all' || filter === 'works') count += filteredWorks.length
    if (filter === 'all' || filter === 'worlds') count += filteredWorlds.length
    if (filter === 'all' || filter === 'characters') count += filteredCharacters.length
    return count
  }, [filter, filteredCharacters, filteredWorks, filteredWorlds])

  const searchActive = query.trim().length > 0 || filter !== 'all' || tagIds.length > 0

  const filteredTagOptions = useMemo(() => {
    const query = tagQuery.trim().toLowerCase()
    return genreCatalog
      .filter((category) => tagExpanded || category.tags.some((tag) => tagIds.includes(tag.id)))
      .map((category) => ({
        category,
        tags: category.tags.filter((tag) => !query || tag.name.toLowerCase().includes(query)),
      }))
      .filter((group) => group.tags.length > 0)
  }, [genreCatalog, tagExpanded, tagIds, tagQuery])

  const toggleTag = (id: string) => {
    setTagIds((current) => (current.includes(id) ? current.filter((row) => row !== id) : [...current, id]))
  }

  const createTagFromInput = async () => {
    const name = tagQuery.trim().replace(/^#/, '')
    if (!name) return
    setTagCreating(true)
    try {
      let targetCategory = genreCatalog.find((category) => category.slug === 'other')
      if (!targetCategory) targetCategory = genreCatalog[0]
      if (!targetCategory) {
        // 没有可用分类时，先在数据库层补建「其他世界题材」分类再创建标签。
        targetCategory = await createCategoryFallback()
      }
      await createGenreTag({ category_id: targetCategory.id, name })
      setTagQuery('')
      const refreshed = await listGenreTags()
      setGenreCatalog(refreshed.categories)
    } catch {
      setTagQuery('')
    } finally {
      setTagCreating(false)
    }
  }

  // 极端情况下（标签库为空）创建兜底分类，保证自定义标签可用。
  const createCategoryFallback = async (): Promise<GenreCategory> => {
    const fallback: GenreCategory = {
      id: 'other-fallback', slug: 'other', name: '其他世界题材', name_en: 'Other',
      tags: [{ id: `other-${Date.now()}`, name: '其他', is_custom: true }],
    }
    setGenreCatalog((current) => (current.length ? current : [fallback]))
    return fallback
  }

  const openComposer = () => {
    setComposeTitle('')
    setComposeContent('')
    setComposeWorldId(worlds[0]?.id || '')
    setComposeStatus('published')
    setComposeError('')
    setComposePublicVisible(true)
    setComposerOpen(true)
  }

  const closeComposer = () => {
    if (composeSubmitting) return
    setComposerOpen(false)
    setComposeError('')
  }

  const submitWork = async (status: 'draft' | 'published') => {
    if (!composeTitle.trim()) {
      setComposeError(copy.titleRequired)
      return
    }
    if (status === 'published' && !composeContent.trim()) {
      setComposeError(copy.bodyRequired)
      return
    }
    setComposeSubmitting(true)
    setComposeError('')
    try {
      if (status === 'published') {
        await publishDirect({
          title: composeTitle.trim(),
          content: composeContent,
          work_type: 'diary_essay',
          anonymous: false,
          public_visible: composePublicVisible,
          world_id: composeWorldId || undefined,
        })
        setPublishNotice(copy.publishCreated)
        setComposerOpen(false)
        void loadWorks(sort)
      } else {
        await createStory({
          world_id: composeWorldId || undefined,
          title: composeTitle.trim(),
          content: composeContent,
          plain_text: composeContent,
          mode: 'explorer',
          status: 'draft',
        })
        setPublishNotice(copy.draftCreated)
        setComposerOpen(false)
      }
    } catch (error) {
      setComposeError(error instanceof Error ? error.message : copy.createFailed)
    } finally {
      setComposeSubmitting(false)
    }
  }

  const communityUrl = `${window.location.origin}${window.location.pathname}?page=community`
  const shareCommunity = async () => {
    setShareState(await copyText(communityUrl) ? 'copied' : 'manual')
  }

  /** 卡片链接分享：直接定位到某一篇作品的卡片详情。 */
  const shareWork = async (publicId: string) => {
    const url = `${window.location.origin}${window.location.pathname}?page=community-reader&work=${encodeURIComponent(publicId)}`
    return copyText(url)
  }

  /** 局部更新某篇作品的互动字段（布尔值与计数）。 */
  const updateWork = (publicId: string, patch: Partial<PublicWork>) => {
    setWorks((current) => (current || []).map((work) =>
      work.public_id === publicId ? { ...work, ...patch } : work,
    ))
  }

  /** 计算点赞 / 收藏 / 推荐切换后的布尔值与计数，用于乐观更新与回滚。 */
  const interactionPatch = (
    kind: 'like' | 'favorite' | 'recommend',
    active: boolean,
    work: PublicWork,
  ): Partial<PublicWork> => {
    if (kind === 'like') {
      return { liked_by_me: active, like_count: Math.max(0, (work.like_count || 0) + (active ? 1 : -1)) }
    }
    if (kind === 'favorite') {
      return { favorited_by_me: active, favorite_count: Math.max(0, (work.favorite_count || 0) + (active ? 1 : -1)) }
    }
    return { recommended_by_me: active, recommend_count: Math.max(0, (work.recommend_count || 0) + (active ? 1 : -1)) }
  }

  /** 点赞 / 收藏 / 推荐切换：乐观更新布尔值与计数，失败时回滚并提示。 */
  const toggleInteraction = async (kind: 'like' | 'favorite' | 'recommend', publicId: string) => {
    const work = (works || []).find((row) => row.public_id === publicId)
    if (!work) return
    const current = kind === 'like' ? work.liked_by_me : kind === 'favorite' ? work.favorited_by_me : work.recommended_by_me
    const next = !current
    updateWork(publicId, interactionPatch(kind, next, work))
    try {
      const response = next
        ? await (kind === 'like' ? likePublicWork(publicId) : kind === 'favorite' ? favoriteWork(publicId) : recommendPublicWork(publicId))
        : await (kind === 'like' ? unlikePublicWork(publicId) : kind === 'favorite' ? unfavoriteWork(publicId) : unrecommendPublicWork(publicId))
      const responseFlag = response as { liked?: boolean; favorited?: boolean; recommended?: boolean }
      const flag = kind === 'like' ? Boolean(responseFlag.liked) : kind === 'favorite' ? Boolean(responseFlag.favorited) : Boolean(responseFlag.recommended)
      updateWork(publicId, interactionPatch(kind, flag, work))
    } catch (reason) {
      updateWork(publicId, interactionPatch(kind, current, work))
      setQuadNotice(reason instanceof Error ? reason.message : (lang === 'zh' ? '互动操作失败' : 'Action failed'))
    }
  }

  /** 独立打赏：成功后记录已打赏并累计灵果总数，失败时提示。 */
  const tipWork = async (publicId: string, amount: number): Promise<boolean> => {
    const work = (works || []).find((row) => row.public_id === publicId)
    try {
      const response = await tipPublicWork(publicId, amount)
      setTippedIds((current) => {
        const next = new Set(current)
        next.add(publicId)
        return next
      })
      updateWork(publicId, { tip_fruit_total: Math.max(response.tip_fruit_total, work?.tip_fruit_total || 0) })
      return true
    } catch (reason) {
      setQuadNotice(reason instanceof Error ? reason.message : (lang === 'zh' ? '打赏失败' : 'Tip failed'))
      return false
    }
  }

  /** 发表评论：成功后评论数 +1，失败时提示。 */
  const commentWork = async (publicId: string, body: string): Promise<boolean> => {
    const work = (works || []).find((row) => row.public_id === publicId)
    try {
      await commentOnWork(publicId, body)
      updateWork(publicId, { comment_count: (work?.comment_count || 0) + 1 })
      return true
    } catch (reason) {
      setQuadNotice(reason instanceof Error ? reason.message : (lang === 'zh' ? '评论失败' : 'Comment failed'))
      return false
    }
  }

  const runQuad = async (publicId: string) => {
    setQuadNotice('')
    try {
      const response = await quadCheer('work', publicId)
      const actions = response?.actions || {}
      setWorks((current) => (current || []).map((work) =>
        work.public_id === publicId
          ? {
              ...work,
              liked_by_me: actions.like ?? true,
              favorited_by_me: actions.favorite ?? true,
              recommended_by_me: actions.recommend ?? true,
            }
          : work,
      ))
      setTippedIds((current) => {
        const next = new Set(current)
        if (actions.tip) next.add(publicId)
        return next
      })
      setQuadNotice(lang === 'zh' ? '已点赞、收藏、推荐并送上打赏鼓励（不消耗灵果）' : 'Liked, saved, recommended and cheered (no fruit spent)')
      void loadWorks(sort)
    } catch (reason) {
      setQuadNotice(reason instanceof Error ? reason.message : (lang === 'zh' ? '一键四连失败' : 'Quad failed'))
    }
  }

  const openWork = (work: PublicWork) => setDetailTarget({ kind: 'public', work })

  // 通过卡片链接进入时，作品加载完成后自动打开对应详情。
  const sharedWorkId = useMemo(
    () => new URLSearchParams(window.location.search).get('work') || '',
    [],
  )
  useEffect(() => {
    if (!sharedWorkId || !works) return
    const match = works.find((work) => work.public_id === sharedWorkId)
    if (match) openWork(match)
  }, [sharedWorkId, works, openWork])

  const detailFor = (row: RankItem): CommunityDetailTarget | null => {
    if (row.type !== 'work' || !row.public_id) return null
    const match = (works || []).find((work) => work.public_id === row.public_id)
    return match ? { kind: 'public', work: match } : null
  }

  const filterItems: Array<{ key: CommunityFilter; label: string; count: number }> = [
    { key: 'all', label: copy.all, count: (works?.length || 0) + worlds.length + characters.length },
    { key: 'works', label: copy.works, count: works?.length || 0 },
    { key: 'worlds', label: copy.worlds, count: worlds.length },
    { key: 'characters', label: copy.characters, count: characters.length },
  ]

  const rankTypes: Array<{ key: RankType; label: string }> = [
    { key: 'work', label: copy.rankWorks },
    { key: 'world', label: copy.rankWorlds },
    { key: 'oc', label: copy.rankOcs },
  ]
  const rankMetrics: Array<{ key: RankMetric; label: string }> = [
    { key: 'prosperity', label: copy.metricProsperity },
    { key: 'like', label: copy.metricLike },
    { key: 'view', label: copy.metricView },
  ]
  const rankRanges: Array<{ key: RankRange; label: string }> = [
    { key: 'all', label: copy.rangeAll },
    { key: '7d', label: copy.range7d },
    { key: '30d', label: copy.range30d },
  ]

  return (
    <div className="cm-content cm-explore">
      {quadNotice ? <div className="cm-notice cm-notice--ok">{quadNotice}</div> : null}
      <section className="cm-hero">
        <div className="cm-hero-copy">
          <div className="cm-eyebrow">{copy.eyebrow}</div>
          <h1>{copy.title}</h1>
          <p>{copy.subtitle}</p>
        </div>
        <div className="cm-hero-actions">
          <button type="button" className="cm-ghost" onClick={() => void shareCommunity()}>
            <Share2 aria-hidden="true" strokeWidth={1.7} />
            {copy.share}
          </button>
          <button type="button" className="cm-primary" onClick={openComposer}>
            <PenLine aria-hidden="true" strokeWidth={1.7} />
            {copy.publish}
          </button>
        </div>
      </section>

      <section className="cm-toolbar" aria-label={copy.all}>
        <div className="cm-search">
          <Search aria-hidden="true" strokeWidth={1.7} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={copy.searchPlaceholder}
            aria-label={copy.searchPlaceholder}
          />
          {query && (
            <button type="button" className="cm-search-clear" onClick={() => setQuery('')} aria-label={copy.cancel}>
              <X aria-hidden="true" strokeWidth={1.8} />
            </button>
          )}
        </div>
        <div className="cm-filters">
          {filterItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`cm-filter${filter === item.key ? ' active' : ''}`}
              onClick={() => setFilter(item.key)}
            >
              {item.label}
              <span>{item.count}</span>
            </button>
          ))}
        </div>
        <label className="cm-sort">
          <span>{copy.sortLabel}</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
            {SORTS.map((option) => (
              <option key={option.key} value={option.key}>
                {lang === 'zh' ? option.label : option.key === 'updated' ? copy.sortUpdated : option.key === 'hot' ? copy.sortHot : option.key === 'like' ? copy.sortLike : copy.sortView}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="cm-genre-filter" aria-label={copy.tagsLabel}>
        <div className="cm-genre-filter-head">
          <span className="cm-kicker">{copy.tagsLabel}</span>
          {tagIds.length > 0 && (
            <button type="button" onClick={() => setTagIds([])}>{copy.filtersClear}</button>
          )}
          <button type="button" onClick={() => setTagExpanded((v) => !v)}>
            {tagExpanded ? copy.tagsCollapse : copy.tagsExpand}
          </button>
        </div>
        <div className="cm-genre-filter-tags">
          {selectedTagNames.map((name) => (
            <button
              key={name}
              type="button"
              className="cm-genre-chip active"
              onClick={() => {
                const id = genreCatalog.flatMap((category) => category.tags)
                  .find((tag) => tag.name === name)?.id
                if (id) toggleTag(id)
              }}
            >
              {name} <X size={11} aria-hidden="true" />
            </button>
          ))}
          <div className="cm-genre-add">
            <input
              value={tagQuery}
              onChange={(event) => setTagQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void createTagFromInput()
                }
              }}
              placeholder={copy.tagsSearch}
              aria-label={copy.tagsSearch}
            />
            <button type="button" className="cm-genre-add-btn" onClick={() => void createTagFromInput()} disabled={tagCreating}>
              {tagCreating ? copy.submitting : copy.tagsAdd}
            </button>
          </div>
        </div>
        {tagExpanded && filteredTagOptions.length > 0 ? (
          <div className="cm-genre-options">
            {filteredTagOptions.map((group) => (
              <div className="cm-genre-group" key={group.category.id}>
                <span className="cm-genre-group-name">{group.category.name}</span>
                <div className="cm-genre-group-tags">
                  {group.tags.map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      className={`cm-genre-chip${tagIds.includes(tag.id) ? ' active' : ''}`}
                      onClick={() => toggleTag(tag.id)}
                    >
                      {tag.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <div className="cm-explore-layout">
        <div className="cm-explore-main">
          {loading ? (
            <div className="cm-loading">{copy.loading}</div>
          ) : visibleCount === 0 ? (
            <div className="cm-empty large">
              <Compass aria-hidden="true" strokeWidth={1.4} />
              <strong>{copy.noResults}</strong>
              <p>{copy.noResultsHint}</p>
            </div>
          ) : (
            <div className="cm-discovery-grid">
              {(filter === 'all' || filter === 'works') ? (
                <div className="cm-group">
                  <div className="cm-group-title"><span>{copy.works}</span><em>{filteredWorks.length}</em></div>
                  {filteredWorks.length > 0 ? (
                  <div className="cm-card-grid">
                    {filteredWorks.map((work) => (
                      <CommunityWorkCard
                        key={work.public_id}
                        lang={lang}
                        type="works"
                        typeLabel={copy.works}
                        title={work.title}
                        summary={excerpt(work.summary, 140) || copy.emptySummary}
                        cover={work.cover || undefined}
                        author={work.anonymous ? undefined : work.author_display}
                        authorLevel={work.author_level}
                        authorUserId={work.author_user_id}
                        tags={(work.genre_tags || []).map((tag) => tag.name)}
                        hashtags={work.tags}
                        updatedAt={relativeLabel(work.updated_at, lang)}
                        stats={{
                          view: work.view_count,
                          like: work.like_count,
                          favorite: work.favorite_count,
                          recommend: work.recommend_count,
                          comment: work.comment_count,
                          freeTip: work.free_tip_count,
                          tipFruit: work.tip_fruit_total,
                        }}
                        interactionId={work.public_id}
                        liked={work.liked_by_me}
                        favorited={work.favorited_by_me}
                        recommended={work.recommended_by_me}
                        tipped={tippedIds.has(work.public_id)}
                        entryLabel={copy.freeRead}
                        onRead={() => onOpenReader?.(work.public_id)}
                        onOpen={() => openWork(work)}
                        onOpenAuthor={() => onOpenProfile?.(work.author_user_id || '')}
                        onOpenTag={(tag) => setTopicTag(tag)}
                        onQuad={() => void runQuad(work.public_id)}
                        onShare={() => shareWork(work.public_id)}
                        onLike={(id) => void toggleInteraction('like', id)}
                        onFavorite={(id) => void toggleInteraction('favorite', id)}
                        onRecommend={(id) => void toggleInteraction('recommend', id)}
                        onTip={tipWork}
                        onComment={commentWork}
                        onNotice={setQuadNotice}
                      />
                    ))}
                  </div>
                  ) : (
                    <div className="cm-empty small"><span>{copy.groupEmpty}</span></div>
                  )}
                </div>
              ) : null}

              {(filter === 'all' || filter === 'worlds') ? (
                <div className="cm-group">
                  <div className="cm-group-title"><span>{copy.worlds}</span><em>{filteredWorlds.length}</em></div>
                  {filteredWorlds.length > 0 ? (
                  <div className="cm-card-grid">
                    {filteredWorlds.map((world) => {
                      const worldType = (WORLD_TYPE_LABELS[world.type] || { zh: world.type, en: world.type })[lang]
                      const summary = excerpt([String(world.description || ''), String(world.background || '')].filter(Boolean).join(' '), 140)
                      const worldStatsItem = worldStats[world.id]
                      return (
                        <CommunityWorkCard
                          key={world.id}
                          lang={lang}
                          type="worlds"
                          typeLabel={copy.worlds}
                          title={world.name}
                          summary={summary || copy.emptySummary}
                          author={user?.display_name}
                          meta={worldType}
                          stats={{
                            view: worldStatsItem?.view_count,
                            like: worldStatsItem?.like_count,
                            favorite: worldStatsItem?.favorite_count,
                            recommend: worldStatsItem?.recommend_count,
                          }}
                          entryLabel={copy.enterWorld}
                          onOpen={() => setDetailTarget({ kind: 'world', id: world.id, title: world.name, summary, meta: worldType })}
                        />
                      )
                    })}
                  </div>
                  ) : (
                    <div className="cm-empty small"><span>{copy.groupEmpty}</span></div>
                  )}
                </div>
              ) : null}

              {(filter === 'all' || filter === 'characters') ? (
                <div className="cm-group">
                  <div className="cm-group-title"><span>{copy.characters}</span><em>{filteredCharacters.length}</em></div>
                  {filteredCharacters.length > 0 ? (
                  <div className="cm-card-grid">
                    {filteredCharacters.map((character) => {
                      const characterStatsItem = characterStats[character.id]
                      const characterSummary = excerpt(character.intro, 140)
                      return (
                      <CommunityWorkCard
                        key={character.id}
                        lang={lang}
                        type="characters"
                        typeLabel={copy.characters}
                        title={character.name}
                        summary={characterSummary || copy.emptySummary}
                        author={user?.display_name}
                        meta={`${character.role}${character.worldName ? ` · ${character.worldName}` : ''}`}
                        stats={{
                          view: characterStatsItem?.view_count,
                          like: characterStatsItem?.like_count,
                          favorite: characterStatsItem?.favorite_count,
                          recommend: characterStatsItem?.recommend_count,
                        }}
                        entryLabel={copy.openCharacters}
                        onOpen={() => setDetailTarget({ kind: 'character', id: character.id, title: character.name, summary: characterSummary, meta: character.role, characterId: character.id, worldId: character.worldId })}
                        onOpenTag={(tag) => setTopicTag(tag)}
                      />
                      )
                    })}
                  </div>
                  ) : (
                    <div className="cm-empty small"><span>{copy.groupEmpty}</span></div>
                  )}
                </div>
              ) : null}
            </div>
          )}
          {searchActive && (
            <div className="cm-toolbar-meta">{visibleCount} {copy.resultUnit}</div>
          )}
        </div>

        <aside className="cm-rankings" aria-label={copy.rankingsLabel}>
          <div className="cm-rankings-head">
            <div>
              <span className="cm-kicker">{copy.rankingsKicker}</span>
              <h2>{copy.rankingsLabel}</h2>
            </div>
          </div>
          <div className="cm-rankings-tabs">
            {rankTypes.map((option) => (
              <button
                key={option.key}
                type="button"
                className={`cm-rank-tab${rankType === option.key ? ' active' : ''}`}
                onClick={() => setRankType(option.key)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="cm-rankings-controls">
            <select value={rankMetric} onChange={(event) => setRankMetric(event.target.value as RankMetric)} aria-label={copy.metricProsperity}>
              {rankMetrics.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
            </select>
            <div className="cm-rankings-ranges">
              {rankRanges.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={`cm-rank-range${rankRange === option.key ? ' active' : ''}`}
                  onClick={() => setRankRange(option.key)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <p className="cm-rankings-hint">{copy.rankHint}</p>
          {rankings.length === 0 ? (
            <div className="cm-empty small">
              <Star aria-hidden="true" strokeWidth={1.4} />
              <span>{copy.rankEmpty}</span>
            </div>
          ) : (
            <ol className="cm-rank-list">
              {rankings.map((item) => (
                <li key={`${item.type}-${item.id}`}>
                  <span className={`cm-rank-no cm-rank-no-${item.rank <= 3 ? item.rank : 'rest'}`}>{item.rank}</span>
                  <button
                    type="button"
                    className="cm-rank-body"
                    onClick={() => {
                      const target = detailFor(item)
                      if (target) setDetailTarget(target)
                    }}
                  >
                    <strong>{item.title}</strong>
                    <small>
                      {copy.metricProsperity} · {item.score}
                      {typeof item.like_count === 'number' ? ` · ${copy.metricLike} ${item.like_count}` : ''}
                      {typeof item.view_count === 'number' ? ` · ${copy.metricView} ${item.view_count}` : ''}
                    </small>
                  </button>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>

      {detailTarget && (
        <CommunityWorkDetail
          lang={lang}
          user={user}
          target={detailTarget}
          onClose={() => setDetailTarget(null)}
          onOpenProfile={onOpenProfile}
          onOpenWorkbench={onOpenWorkbench}
          onOpenWorld={onOpenWorld}
          onOpenCharacters={onOpenCharacters}
          onOpenChat={onOpenChat}
          onOpenRelationships={onOpenRelationships}
          onOpenEvents={onOpenEvents}
          onOpenMemories={onOpenMemories}
          onOpenSimulation={onOpenSimulation}
          onRead={() => detailTarget.kind === 'public' && onOpenReader?.(detailTarget.work.public_id)}
        />
      )}

      {topicTag && (
        <TopicAggregationModal
          lang={lang}
          name={topicTag}
          onClose={() => setTopicTag(null)}
          onOpenProfile={(userId) => onOpenProfile?.(userId)}
          onOpenTag={(tag) => setTopicTag(tag)}
        />
      )}

      {composerOpen && (
        <div className="cm-modal-backdrop" onClick={closeComposer}>
          <form
            className="cm-composer"
            role="dialog"
            aria-modal="true"
            aria-label={copy.composeTitle}
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => { event.preventDefault(); void submitWork(composeStatus) }}
          >
            <header className="cm-composer-head">
              <div>
                <span className="cm-kicker">{copy.composeKicker}</span>
                <h2>{copy.composeTitle}</h2>
                <p>{copy.composeHint}</p>
              </div>
              <button type="button" className="cm-modal-close" onClick={closeComposer} aria-label={copy.cancel}>
                <X aria-hidden="true" strokeWidth={1.8} />
              </button>
            </header>
            <div className="cm-composer-body">
              <label className="cm-field">
                <span>{copy.fieldTitle}</span>
                <input
                  value={composeTitle}
                  onChange={(event) => setComposeTitle(event.target.value)}
                  placeholder={copy.titlePlaceholder}
                  maxLength={80}
                  autoFocus
                />
              </label>
              <label className="cm-field">
                <span>{copy.fieldWorld}</span>
                <select value={composeWorldId} onChange={(event) => setComposeWorldId(event.target.value)}>
                  <option value="">{copy.noWorld}</option>
                  {worlds.map((world) => <option key={world.id} value={world.id}>{world.name}</option>)}
                </select>
              </label>
              <label className="cm-field cm-field-body">
                <span>{copy.fieldBody}</span>
                <textarea
                  value={composeContent}
                  onChange={(event) => setComposeContent(event.target.value)}
                  placeholder={copy.bodyPlaceholder}
                  rows={9}
                />
                <small>{composeContent.length} {copy.charCount}</small>
              </label>
              <div className="cm-field cm-field-body">
                <span className="cm-kicker"><Globe2 size={11} aria-hidden="true" /> {copy.fieldWorld}</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 10 }}>
                  <input type="checkbox" checked={composePublicVisible} onChange={(event) => setComposePublicVisible(event.target.checked)} />
                  <span>{copy.publish}</span>
                </label>
              </div>
              {composeError && <p className="cm-form-error" role="alert">{composeError}</p>}
            </div>
            <footer className="cm-composer-foot">
              <div className="cm-compose-status">
                {(['published', 'draft'] as const).map((status) => (
                  <button
                    type="button"
                    key={status}
                    className={composeStatus === status ? 'active' : ''}
                    onClick={() => setComposeStatus(status)}
                  >
                    {status === 'published' ? copy.publishNow : copy.saveDraft}
                  </button>
                ))}
              </div>
              <div className="cm-compose-actions">
                <button type="button" className="cm-ghost" onClick={closeComposer} disabled={composeSubmitting}>{copy.cancel}</button>
                <button type="submit" className="cm-primary" disabled={composeSubmitting}>
                  <PenLine aria-hidden="true" strokeWidth={1.7} />
                  {composeSubmitting ? copy.submitting : composeStatus === 'published' ? copy.publishNow : copy.saveDraft}
                </button>
              </div>
            </footer>
          </form>
        </div>
      )}

      {publishNotice && <div className="cm-toast" role="status">{publishNotice}</div>}
      {shareState === 'copied' && <div className="cm-toast" role="status">{copy.shared}</div>}
      {shareState === 'manual' && (
        <div className="cm-share-panel" role="dialog" aria-label={copy.share}>
          <div>
            <strong>{copy.share}</strong>
            <span>{copy.shareManual}</span>
          </div>
          <input readOnly autoFocus value={communityUrl} onClick={(event) => event.currentTarget.select()} aria-label={copy.share} />
          <button type="button" onClick={() => setShareState('idle')} aria-label={copy.close}>
            <X aria-hidden="true" strokeWidth={1.8} />
          </button>
        </div>
      )}
    </div>
  )
}
