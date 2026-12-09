import { API_ORIGIN } from './config'
import { getAuthToken } from './authToken'

export type WorldProgressMetric = {
  key: string
  label_zh: string
  label_en: string
  actual: number
  target: number
  status: 'done' | 'partial' | 'empty'
  weight: number
  percent: number
}

export type WorldProgress = {
  world_id: string
  world_name: string
  percent: number
  grade: 'rich' | 'developing' | 'starting' | 'empty'
  metrics: WorldProgressMetric[]
  next: string | null
  next_hint: string | null
  generated_at: string | null
}

export type WorldProgressSnapshot = {
  world_id: string
  world_name: string
  percent: number
  grade: 'rich' | 'developing' | 'starting' | 'empty'
  next_hint: string | null
  generated_at: string | null
}

async function request<T>(path: string): Promise<T> {
  const token = getAuthToken()
  const res = await fetch(`${API_ORIGIN}/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(String(body?.detail || `请求失败（HTTP ${res.status}）`))
  }
  return res.json() as Promise<T>
}

/** 世界完善进度完整明细（可展开）。 */
export const getWorldProgress = (worldId: string) =>
  request<WorldProgress>(`/worlds/${encodeURIComponent(worldId)}/progress`)

/** 世界完善进度精简快照（卡片展示）。 */
export const getWorldProgressSnapshot = (worldId: string) =>
  request<WorldProgressSnapshot>(`/worlds/${encodeURIComponent(worldId)}/progress/snapshot`)
