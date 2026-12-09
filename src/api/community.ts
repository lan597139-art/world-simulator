import { API_ORIGIN } from './config'
import { getAuthToken } from './authToken'
import type { SocialPost } from './socialCore'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken()
  const res = await fetch(`${API_ORIGIN}/api${path}`, {
    ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.headers || {}) },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(String(body?.detail || `请求失败（HTTP ${res.status}）`))
  }
  return res.json() as Promise<T>
}

export type GenreTagLite = {
  id: string
  name: string
  category_id: string
  category_name: string
  is_custom: boolean
}

export type PublicWork = {
  public_id: string
  work_type: string
  title: string
  summary: string
  author_display: string
  /** 作者创作等级（真实数据驱动）；为空时不展示等级。 */
  author_level?: {
    level: number
    label: string
    score: number
    next_threshold: number | null
    progress: number
  } | null
  anonymous: boolean
  cover: string
  published_at?: string | null
  updated_at?: string | null
  view_count: number
  click_count: number
  comment_count: number
  favorite_count: number
  like_count: number
  /** 推荐次数（一键四连/独立推荐）。 */
  recommend_count: number
  /** 免费打赏互动次数（一键四连的 5 灵果，不扣账户）。 */
  free_tip_count: number
  /** 实际打赏收到的灵果总数。 */
  tip_fruit_total: number
  /** 繁荣度：浏览 + 互动加权综合，用于热度排序与榜单。 */
  prosperity: number
  /** 作者用户 id，仅在已登录视图者时下发，用于作品打赏定向。 */
  author_user_id: string | null
  public_visible: boolean
  /** 可选世界关联：NULL 为全站公共作品，非 NULL 归入该世界。 */
  world_id?: string | null
  /** #keyword 标签：从正文自动提取，并可手动补充，最多 8 个。 */
  tags?: string[]
  /** 题材标签：引用题材标签库（genre_tags），与广场话题分离。 */
  genre_tags?: GenreTagLite[]
  content: {
    version_id?: string | null
    version_no?: number | null
    snapshot: { kind?: string; items?: Array<{ title?: string; content?: string; date?: string; order_index?: number }> }
    content_hash: string
  }
  liked_by_me: boolean
  favorited_by_me: boolean
  /** 是否已由当前视图者独立推荐（一键四连的推荐同样计入）。 */
  recommended_by_me: boolean
}

export type AuthorPublication = PublicWork & {
  id: string
  owner_user_id: string
  status: string
  current_version_id?: string | null
  /** 作者内容权限：作品公开范围。 */
  public_visible: boolean
}

export type GenreCategory = {
  id: string
  slug: string
  name: string
  name_en: string
  tags: Array<{ id: string; name: string; is_custom: boolean }>
}

export type Hashtag = {
  id: string
  name: string
  description: string
  owner_user_id: string
  post_count: number
  created_at?: string
}

export type HashtagDetail = Hashtag & { posts: SocialPost[] }

export type RankItem = {
  rank: number
  id: string
  public_id?: string
  title: string
  type: 'work' | 'world' | 'oc'
  metric: string
  score: number
  like_count: number
  view_count: number
  favorite_count?: number
  comment_count?: number
}

export const publicFeed = (params: {
  workType?: string
  limit?: number
  offset?: number
  worldId?: string
  sort?: string
  genreId?: string
} = {}) => {
  const q = new URLSearchParams()
  if (params.workType) q.set('work_type', params.workType)
  if (params.worldId) q.set('world_id', params.worldId)
  if (params.sort) q.set('sort', params.sort)
  if (params.genreId) q.set('genre_id', params.genreId)
  q.set('limit', String(params.limit ?? 30))
  if (params.offset) q.set('offset', String(params.offset))
  return request<PublicWork[]>(`/community/public?${q.toString()}`)
}
export const publicDetail = (publicId: string) =>
  request<PublicWork>(`/community/public/${encodeURIComponent(publicId)}`)
/** 记录作品点击量：入口/目录点击与阅读量分别计数。 */
export const clickPublicWork = (publicId: string) =>
  request<{ click_count: number }>(`/community/public/${encodeURIComponent(publicId)}/click`, { method: 'POST' })
export const listMyPublications = () => request<AuthorPublication[]>('/community/publications')
export const publishEntry = (entryIds: string[], payload: { title: string; summary?: string; anonymous?: boolean }) =>
  request<AuthorPublication>('/community/publications', {
    method: 'POST',
    body: JSON.stringify({ source_type: 'journal_entry', source_ids: entryIds, ...payload }),
  })
export const publishBiography = (biographyId: string, payload: { title: string; summary?: string; anonymous?: boolean }) =>
  request<AuthorPublication>('/community/publications', {
    method: 'POST',
    body: JSON.stringify({ source_type: 'biography', source_id: biographyId, ...payload }),
  })
export const withdrawPublication = (id: string) =>
  request<AuthorPublication>(`/community/publications/${id}/withdraw`, { method: 'POST' })
export const commentOnWork = (publicId: string, body: string) =>
  request<{ id: string; body: string }>(`/community/public/${encodeURIComponent(publicId)}/comments`, {
    method: 'POST', body: JSON.stringify({ body }),
  })
export const listComments = (publicId: string) =>
  request<Array<{ id: string; body: string; created_at?: string }>>(`/community/public/${encodeURIComponent(publicId)}/comments`)
export const favoriteWork = (publicId: string) =>
  request<{ favorited: boolean }>(`/community/public/${encodeURIComponent(publicId)}/favorite`, { method: 'POST' })
export const unfavoriteWork = (publicId: string) =>
  request<{ favorited: boolean }>(`/community/public/${encodeURIComponent(publicId)}/favorite`, { method: 'DELETE' })
export const likePublicWork = (publicId: string) =>
  request<{ liked: boolean }>(`/community/public/${encodeURIComponent(publicId)}/like`, { method: 'POST' })
export const unlikePublicWork = (publicId: string) =>
  request<{ liked: boolean }>(`/community/public/${encodeURIComponent(publicId)}/like`, { method: 'DELETE' })
export const recommendPublicWork = (publicId: string) =>
  request<{ recommended: boolean }>(`/community/public/${encodeURIComponent(publicId)}/recommend`, { method: 'POST' })
export const unrecommendPublicWork = (publicId: string) =>
  request<{ recommended: boolean }>(`/community/public/${encodeURIComponent(publicId)}/recommend`, { method: 'DELETE' })
export const updatePublicationPermissions = (id: string, payload: {
  public_visible?: boolean
  world_id?: string | null
}) =>
  request<AuthorPublication>(`/community/publications/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })

/** 设置作品的题材标签（作者本人）。 */
export const setPublicationGenreTags = (publicId: string, genreTagIds: string[]) =>
  request<{ status: string; genre_tags: GenreTagLite[] }>(
    `/community/public/${encodeURIComponent(publicId)}/genre-tags`,
    { method: 'PATCH', body: JSON.stringify({ genre_tag_ids: genreTagIds }) },
  )

/** 作品独立打赏（付费灵果，与一键四连的免费打赏分离）。 */
export const tipPublicWork = (publicId: string, amount: number) =>
  request<{ status: string; amount: number; balance: number; tip_fruit_total: number }>(
    `/community/public/${encodeURIComponent(publicId)}/tip`,
    { method: 'POST', body: JSON.stringify({ amount }) },
  )

/** 题材标签库。 */
export const listGenreTags = (params: { q?: string; categoryId?: string } = {}) => {
  const q = new URLSearchParams()
  if (params.q) q.set('q', params.q)
  if (params.categoryId) q.set('category_id', params.categoryId)
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return request<{ categories: GenreCategory[] }>(`/community/genre-tags${suffix}`)
}
export const createGenreTag = (payload: { category_id: string; name: string }) =>
  request<{ id: string; name: string; is_custom: boolean; created: boolean }>('/community/genre-tags', {
    method: 'POST', body: JSON.stringify(payload),
  })

/** 排行榜：世界榜 / 作品榜 / OC 榜 × 繁荣度 / 点赞 / 浏览 × 总榜与时间维度。 */
export const communityRankings = (params: {
  type?: 'work' | 'world' | 'oc'
  metric?: 'prosperity' | 'like' | 'view'
  range?: 'all' | '7d' | '30d'
  limit?: number
} = {}) => {
  const q = new URLSearchParams()
  if (params.type) q.set('type', params.type)
  if (params.metric) q.set('metric', params.metric)
  if (params.range) q.set('range', params.range)
  q.set('limit', String(params.limit ?? 10))
  return request<{ type: string; metric: string; range: string; items: RankItem[] }>(`/community/rankings?${q.toString()}`)
}

/** 探索卡片互动统计：世界 / OC 列表接口不含互动数据，用本接口补齐。 */
export interface ExploreStats {
  view_count: number
  like_count: number
  favorite_count: number
  recommend_count: number
}
export const exploreStats = (kind: 'world' | 'character', ids: string[]) => {
  if (!ids.length) return Promise.resolve({ items: {} as Record<string, ExploreStats> })
  const q = new URLSearchParams()
  q.set('kind', kind)
  q.set('ids', ids.join(','))
  return request<{ items: Record<string, ExploreStats> }>(`/community/explore-stats?${q.toString()}`)
}

/** 广场 #话题。 */
export const listHashtags = (params: { q?: string; limit?: number } = {}) => {
  const q = new URLSearchParams()
  if (params.q) q.set('q', params.q)
  q.set('limit', String(params.limit ?? 50))
  return request<Hashtag[]>(`/community/hashtags?${q.toString()}`)
}
export const createHashtag = (payload: { name: string; description?: string }) =>
  request<{ id: string; name: string; created: boolean }>('/community/hashtags', {
    method: 'POST', body: JSON.stringify(payload),
  })
export const hashtagDetail = (name: string) =>
  request<HashtagDetail>(`/community/hashtags/${encodeURIComponent(name)}`)

export const publishDirect = (payload: {
  title: string
  content: string
  summary?: string
  anonymous?: boolean
  work_type?: string
  public_visible?: boolean
  world_id?: string | null
}) => request<AuthorPublication>('/community/publications', {
  method: 'POST', body: JSON.stringify({ source_type: 'direct', ...payload }),
})

/** 一键四连：对作品同时点赞、收藏、推荐、免费打赏（打赏不消耗灵果）。 */
export const cheerQuad = (publicId: string) =>
  request<{ status: string; actions: Record<string, boolean> }>('/social/cheers/quad', {
    method: 'POST', body: JSON.stringify({ target_type: 'work', target_id: publicId }),
  })
export const cheerStatus = (publicId: string) =>
  request<{ actions: Record<string, boolean> }>(
    `/social/cheers/status?target_type=work&target_id=${encodeURIComponent(publicId)}`,
  )
