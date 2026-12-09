/**
 * 人物管理「引用其他世界作品人物」API 客户端。
 *
 * 引用只保存来源引用 ID（来源作品人物 / 来源作品 / 来源世界）与展示用名称，
 * 不复制人物档案；候选列表按来源作品 / 来源世界分组。
 */

const BASE = 'http://127.0.0.1:8000/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`
    try {
      const body = await res.json()
      if (body?.detail) message = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* 非 JSON 错误体，保留状态码 */
    }
    throw new Error(message)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

const get = <T,>(path: string) => request<T>(path)
const post = <T,>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) })
const del = <T,>(path: string) => request<T>(path, { method: 'DELETE' })

/** 本世界在人物管理中引用的作品人物（只读引用记录）。 */
export interface CharacterReference {
  id: string
  world_id: string
  source_character_id: string
  source_work_id: string
  source_world_id: string
  source_character_name: string
  source_work_title: string
  created_at: string
}

export interface CharacterReferenceCandidate {
  character_id: string
  name: string
  world_id: string
}

export interface CharacterReferenceCandidateGroup {
  work_id: string
  work_title: string
  world_id: string
  world_name: string
  characters: CharacterReferenceCandidate[]
}

export const listCharacterReferences = (worldId: string) =>
  get<CharacterReference[]>(`/worlds/${worldId}/characters/references`)

export const listCharacterReferenceCandidates = (worldId: string) =>
  get<CharacterReferenceCandidateGroup[]>(`/worlds/${worldId}/characters/reference-candidates`)

export const createCharacterReference = (worldId: string, payload: {
  source_character_id: string
  source_work_id: string
  source_world_id?: string
  source_character_name?: string
  source_work_title?: string
}) => post<CharacterReference>(`/worlds/${worldId}/characters/references`, payload)

export const deleteCharacterReference = (worldId: string, referenceId: string) =>
  del<{ status: string }>(`/worlds/${worldId}/characters/references/${referenceId}`)
