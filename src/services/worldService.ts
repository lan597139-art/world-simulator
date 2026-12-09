import type { World, WorldType, WorldRelationType, WorldInheritanceSummary, WorldTree } from '../types/world'
import { API_ORIGIN } from '../api/config'

const API_BASE_URL = `${API_ORIGIN}/api`;

export async function getAllWorlds(includeWorkspace = false): Promise<World[]> {
  const res = await fetch(`${API_BASE_URL}/worlds?include_workspace=${includeWorkspace ? 'true' : 'false'}`);
  if (!res.ok) throw new Error("获取世界失败");
  return await res.json();
}

export async function getWorldTree(): Promise<WorldTree> {
  const res = await fetch(`${API_BASE_URL}/worlds/tree`);
  if (!res.ok) throw new Error("获取世界树失败");
  return await res.json();
}

export async function getWorldInheritance(id: string): Promise<WorldInheritanceSummary> {
  const res = await fetch(`${API_BASE_URL}/worlds/${id}/inheritance`);
  if (!res.ok) throw new Error("获取世界继承概览失败");
  return await res.json();
}

export async function getWorldById(id: string): Promise<World | undefined> {
  const res = await fetch(`${API_BASE_URL}/worlds/${id}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error("获取世界失败");
  return await res.json();
}

export async function createWorld(data: {
  name: string
  description: string
  type: WorldType
  background: string
  product_scene?: string
  // 平行世界关系（M072）
  parent_world_id?: string | null
  relation_type?: WorldRelationType
  // 多级继承（M076）：按模块继承范围，缺省为全量继承
  inherit_scope?: Record<string, boolean>
}, idempotencyKey?: string): Promise<World> {
  const res = await fetch(`${API_BASE_URL}/worlds`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify(data)
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload.detail || `创建世界失败 (${res.status})`);
  }
  return await res.json();
}

export async function updateWorld(
  id: string,
  data: Partial<Pick<World, 'name' | 'description' | 'type' | 'background' | 'parent_world_id' | 'relation_type' | 'inherit_scope'>>
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/worlds/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload.detail || `更新世界失败 (${res.status})`);
  }
}

export async function deleteWorld(id: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/worlds/${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error("删除世界失败");
}