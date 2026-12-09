import { API_ORIGIN } from './config'

const BASE = `${API_ORIGIN}/api`

export type WorkScene = 'game' | 'literature' | 'comic' | 'companion' | 'diary'
export type WorkStatus = 'draft' | 'in_progress' | 'completed' | 'archived'
/** 作品管理分组（M068），与按场景的 category 是两个维度。 */
export type WorkGroup = 'main' | 'side' | 'fanfic' | 'biography'
export const WORK_GROUPS: WorkGroup[] = ['main', 'side', 'fanfic', 'biography']

/**
 * 作品类型与世界层级的唯一映射（新架构规则）：
 * 主世界（level 0）只允许主作品 / 副作品 / 人物传记；
 * 子世界（level >= 1）只允许同人文 / 副作品 / 人物传记。
 */
export const MAIN_WORLD_WORK_GROUPS: WorkGroup[] = ['main', 'side', 'biography']
export const SUB_WORLD_WORK_GROUPS: WorkGroup[] = ['fanfic', 'side', 'biography']

/** 按世界层级返回该世界允许创建的作品类型。 */
export function workGroupsForWorldLevel(level?: number | null): WorkGroup[] {
  return level && level > 0 ? SUB_WORLD_WORK_GROUPS : MAIN_WORLD_WORK_GROUPS
}

/** 把与世界层级冲突的历史类型归入该世界允许的默认类型（优先副作品）。 */
export function resolveWorkGroup(group: WorkGroup | undefined, allowed: WorkGroup[]): WorkGroup {
  if (group && allowed.includes(group)) return group
  return allowed.includes('side') ? 'side' : (allowed[0] ?? 'main')
}

export interface CreativeWork {
  id: string
  owner_user_id: string
  scene: WorkScene
  title: string
  summary: string
  category: string
  work_group: WorkGroup
  tags: string[]
  status: WorkStatus
  cover_url: string
  world_ids: string[]
  character_ids: string[]
  settings: Record<string, unknown>
  created_at?: string | null
  updated_at?: string | null
}

/** 各创作场景的分类选项。漫画创作已移除，不再提供漫画分类。 */
export const SCENE_CATEGORIES: Partial<Record<WorkScene, string[]>> = {
  game: ['世界观', '角色扮演', '剧情互动', '模拟经营', '其他'],
  literature: ['长篇小说', '短篇小说', '系列作品', '同人创作', '其他'],
  companion: ['AI 角色', '陪伴角色', '群像角色', '其他'],
  diary: ['日记', '人物传记', '回忆录', '人生记录', '其他'],
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    try {
      const body = await response.json()
      if (body?.detail) message = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch { /* keep status */ }
    throw new Error(message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export function listWorks(params: { scene?: WorkScene; status?: WorkStatus; world_id?: string; q?: string; work_group?: WorkGroup } = {}) {
  const search = new URLSearchParams()
  if (params.scene) search.set('scene', params.scene)
  if (params.status) search.set('status', params.status)
  if (params.work_group) search.set('work_group', params.work_group)
  if (params.world_id) search.set('world_id', params.world_id)
  if (params.q) search.set('q', params.q)
  const qs = search.toString()
  return request<CreativeWork[]>(`/creative-works${qs ? `?${qs}` : ''}`)
}

export const getWork = (workId: string) => request<CreativeWork>(`/creative-works/${workId}`)

export const createWork = (payload: {
  scene: WorkScene
  title: string
  summary?: string
  category?: string
  work_group?: WorkGroup
  tags?: string[]
  status?: WorkStatus
  cover_url?: string
  world_ids?: string[]
  character_ids?: string[]
}) => request<CreativeWork>('/creative-works', { method: 'POST', body: JSON.stringify(payload) })

export const updateWork = (workId: string, payload: Partial<{
  scene: WorkScene
  title: string
  summary: string
  category: string
  work_group: WorkGroup
  tags: string[]
  status: WorkStatus
  cover_url: string
  world_ids: string[]
  character_ids: string[]
}>) => request<CreativeWork>(`/creative-works/${workId}`, { method: 'PATCH', body: JSON.stringify(payload) })

// ---------------------------------------------------------------------------
// 世界当前工作作品（M069）：与世界绑定的当前工作作品持久化
// ---------------------------------------------------------------------------

export const getCurrentWorkForWorld = (worldId: string) =>
  request<{ work_id: string | null; work: CreativeWork | null }>(`/creative-works/current/by-world/${worldId}`)

export const setCurrentWorkForWorld = (worldId: string, workId: string) =>
  request<{ status: string; work_id: string; work: CreativeWork }>(`/creative-works/current/by-world/${worldId}`, {
    method: 'POST', body: JSON.stringify({ work_id: workId }),
  })

export const clearCurrentWorkForWorld = (worldId: string) =>
  request<{ status: string }>(`/creative-works/current/by-world/${worldId}`, { method: 'DELETE' })

export const deleteWork = (workId: string) =>
  request<{ status: string }>(`/creative-works/${workId}`, { method: 'DELETE' })

// ---------------------------------------------------------------------------
// 作品（书）结构：章节目录，写作产出可关联进入作品
// ---------------------------------------------------------------------------

export type WorkChapterSource = 'manual' | 'writing'
export type WorkChapterStatus = 'draft' | 'in_progress' | 'completed' | 'archived'

export interface WorkChapter {
  id: string
  work_id: string
  title: string
  summary: string
  order_index: number
  story_id: string | null
  source: WorkChapterSource
  status: WorkChapterStatus
  word_count: number
  story_title: string | null
  story_world_id: string | null
  created_at?: string | null
  updated_at?: string | null
}

export const listWorkChapters = (workId: string) =>
  request<WorkChapter[]>(`/creative-works/${workId}/chapters`)

export const createWorkChapter = (workId: string, payload: {
  title?: string
  summary?: string
  story_id?: string | null
  source?: WorkChapterSource
  status?: WorkChapterStatus
  order_index?: number
}) => request<WorkChapter>(`/creative-works/${workId}/chapters`, { method: 'POST', body: JSON.stringify(payload) })

export const addStoryToWork = (workId: string, payload: {
  story_id: string
  title?: string
  summary?: string
  status?: WorkChapterStatus
}) => request<WorkChapter>(`/creative-works/${workId}/chapters/from-story`, { method: 'POST', body: JSON.stringify(payload) })

export const updateWorkChapter = (workId: string, chapterId: string, payload: Partial<{
  title: string
  summary: string
  status: WorkChapterStatus
  order_index: number
  story_id: string | null
}>) => request<WorkChapter>(`/creative-works/${workId}/chapters/${chapterId}`, { method: 'PATCH', body: JSON.stringify(payload) })

export const deleteWorkChapter = (workId: string, chapterId: string) =>
  request<{ status: string }>(`/creative-works/${workId}/chapters/${chapterId}`, { method: 'DELETE' })

export const reorderWorkChapters = (workId: string, chapterIds: string[]) =>
  request<{ status: string; count: number }>(`/creative-works/${workId}/chapters/reorder`, {
    method: 'POST',
    body: JSON.stringify({ chapter_ids: chapterIds }),
  })
