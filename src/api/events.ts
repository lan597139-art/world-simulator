/**
 * 事件 API 客户端：事件库。
 */

import { API_ORIGIN } from './config'

const API_BASE = `${API_ORIGIN}/api`

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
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

export interface EventItem {
  id: string
  world_id: string
  name: string
  description: string
  [key: string]: unknown
}

export const listEvents = (worldId: string) =>
  get<EventItem[]>(`/events?world_id=${worldId}`)
