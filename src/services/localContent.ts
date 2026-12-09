import { db, type LocalBackup, type LocalDraft, type LocalMediaRecord } from '../db/database'
import { getStoredAuthUser } from '../api/authToken'

export type LocalConflict = {
  id: string
  kind: string
  title: string
  localChecksum: string
  incomingChecksum: string
}

export type LocalImportResult = {
  /** 新增的条目数。 */
  added: number
  /** 与本地一致、跳过的条目数。 */
  skipped: number
  /** 校验和不同、未覆盖的冲突条目。 */
  conflicts: LocalConflict[]
}

export function localUserId(): string {
  return getStoredAuthUser()?.id || 'local'
}

/** 对 payload 计算确定性校验和（FNV-1a 32 位十六进制）。 */
export function hashPayload(payload: unknown): string {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload ?? null)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

export async function saveLocalDraft(input: {
  kind: string
  title?: string
  worldId?: string
  payload: unknown
  id?: string
  revision?: number
}): Promise<LocalDraft> {
  const userId = localUserId()
  const now = new Date().toISOString()
  const existing = input.id ? await db.localDrafts.get(input.id) : undefined
  if (existing && existing.userId !== userId) throw new Error('不能修改其他用户的本地草稿')
  const checksum = hashPayload(input.payload)
  const draft: LocalDraft = {
    id: existing?.id || input.id || crypto.randomUUID(),
    userId,
    worldId: input.worldId || '',
    kind: input.kind,
    title: input.title || '未命名草稿',
    payload: input.payload,
    revision: (existing?.revision || 0) + 1,
    checksum,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  }
  await db.localDrafts.put(draft)
  return draft
}

export async function listLocalDrafts(kind?: string, worldId?: string): Promise<LocalDraft[]> {
  const userId = localUserId()
  let rows = await db.localDrafts.where('userId').equals(userId).toArray()
  if (kind) rows = rows.filter((row) => row.kind === kind)
  if (worldId) rows = rows.filter((row) => row.worldId === worldId)
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function deleteLocalDraft(id: string): Promise<void> {
  const userId = localUserId()
  const row = await db.localDrafts.get(id)
  if (!row || row.userId !== userId) return
  await db.localDrafts.delete(id)
}

export async function saveLocalBackup(label: string, payload: unknown): Promise<LocalBackup> {
  const userId = localUserId()
  const rows = await db.localBackups.where('userId').equals(userId).toArray()
  const version = rows.reduce((max, row) => Math.max(max, row.version || 0), 0) + 1
  const backup: LocalBackup = {
    id: crypto.randomUUID(),
    userId,
    label,
    payload,
    version,
    checksum: hashPayload(payload),
    createdAt: new Date().toISOString(),
  }
  await db.localBackups.put(backup)
  // 每个用户最多保留最近 20 份本地备份。
  const all = await db.localBackups.where('userId').equals(userId).toArray()
  const stale = all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(20)
  if (stale.length) await db.localBackups.bulkDelete(stale.map((row) => row.id))
  return backup
}

export async function listLocalBackups(): Promise<LocalBackup[]> {
  const userId = localUserId()
  const rows = await db.localBackups.where('userId').equals(userId).toArray()
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function saveLocalMedia(input: {
  file: Blob
  name: string
  mime?: string
  worldId?: string
}): Promise<LocalMediaRecord> {
  const userId = localUserId()
  const record: LocalMediaRecord = {
    id: crypto.randomUUID(),
    userId,
    worldId: input.worldId || '',
    name: input.name,
    mime: input.mime || input.file.type || 'application/octet-stream',
    size: input.file.size,
    checksum: hashPayload({ name: input.name, mime: input.mime || input.file.type, size: input.file.size }),
    blob: input.file,
    createdAt: new Date().toISOString(),
  }
  await db.localMedia.put(record)
  return record
}

export async function listLocalMedia(worldId?: string): Promise<LocalMediaRecord[]> {
  const userId = localUserId()
  let rows = await db.localMedia.where('userId').equals(userId).toArray()
  if (worldId) rows = rows.filter((row) => row.worldId === worldId)
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function exportLocalWorkspace(): Promise<Blob> {
  const userId = localUserId()
  const [drafts, backups, media] = await Promise.all([
    db.localDrafts.where('userId').equals(userId).toArray(),
    db.localBackups.where('userId').equals(userId).toArray(),
    db.localMedia.where('userId').equals(userId).toArray(),
  ])
  const payload = {
    format: 'world-simulator-local-workspace',
    version: 2,
    exportedAt: new Date().toISOString(),
    userId,
    checksum: hashPayload({ drafts, backups, media }),
    drafts,
    backups,
    media: media.map(({ blob, ...rest }) => ({ ...rest, hasBlob: Boolean(blob) })),
  }
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
}

/**
 * 冲突检测：逐条比对导入内容与本地记录的校验和。
 * 相同 id 且校验和不同即为冲突，交由调用方决定如何处理，不自动覆盖。
 */
export async function detectLocalConflicts(payload: {
  drafts?: unknown[]
  media?: unknown[]
}): Promise<LocalConflict[]> {
  const userId = localUserId()
  const conflicts: LocalConflict[] = []
  const [drafts, media] = await Promise.all([
    db.localDrafts.where('userId').equals(userId).toArray(),
    db.localMedia.where('userId').equals(userId).toArray(),
  ])
  const localDrafts = new Map(drafts.map((row) => [row.id, row]))
  const localMedia = new Map(media.map((row) => [row.id, row]))

  for (const raw of payload.drafts || []) {
    const row = raw as Partial<LocalDraft>
    if (!row?.id) continue
    const local = localDrafts.get(row.id)
    if (!local) continue
    if (hashPayload(row.payload) !== local.checksum) {
      conflicts.push({
        id: row.id,
        kind: 'draft',
        title: String(row.title || '未命名草稿'),
        localChecksum: local.checksum,
        incomingChecksum: hashPayload(row.payload),
      })
    }
  }
  for (const raw of payload.media || []) {
    const row = raw as { id?: string; name?: string }
    if (!row?.id) continue
    const local = localMedia.get(row.id)
    if (!local) continue
    // 媒体以元数据（名称 / 大小 / 时间）做冲突判定，blob 不参与导出。
    const incoming = hashPayload({ name: row.name, mime: (row as { mime?: string }).mime, size: (row as { size?: number }).size })
    if (incoming !== local.checksum) {
      conflicts.push({
        id: row.id,
        kind: 'media',
        title: String(row.name || '媒体'),
        localChecksum: local.checksum,
        incomingChecksum: incoming,
      })
    }
  }
  return conflicts
}

/**
 * 导入本地工作区 JSON。冲突条目不覆盖，其余按“新增或跳过”合并。
 * 返回新增 / 跳过与冲突明细，交由界面提示用户。
 */
export async function importLocalWorkspace(payload: {
  drafts?: unknown[]
  backups?: unknown[]
  media?: unknown[]
}): Promise<LocalImportResult> {
  const userId = localUserId()
  const [localDrafts, localMedia, localBackups] = await Promise.all([
    db.localDrafts.where('userId').equals(userId).toArray(),
    db.localMedia.where('userId').equals(userId).toArray(),
    db.localBackups.where('userId').equals(userId).toArray(),
  ])
  const draftMap = new Map(localDrafts.map((row) => [row.id, row]))
  const mediaMap = new Map(localMedia.map((row) => [row.id, row]))
  const backupMap = new Map(localBackups.map((row) => [row.id, row]))

  const result: LocalImportResult = { added: 0, skipped: 0, conflicts: [] }

  await db.transaction('rw', db.localDrafts, db.localBackups, db.localMedia, async () => {
    for (const raw of payload.drafts || []) {
      const row = raw as Partial<LocalDraft>
      if (!row?.id) continue
      const local = draftMap.get(row.id)
      if (!local) {
        const incomingChecksum = hashPayload(row.payload)
        await db.localDrafts.put({
          id: row.id,
          userId,
          worldId: row.worldId || '',
          kind: row.kind || 'unknown',
          title: row.title || '未命名草稿',
          payload: row.payload ?? null,
          revision: row.revision || 1,
          checksum: incomingChecksum,
          createdAt: row.createdAt || new Date().toISOString(),
          updatedAt: row.updatedAt || new Date().toISOString(),
        })
        draftMap.set(row.id, row as LocalDraft)
        result.added += 1
        continue
      }
      const incomingChecksum = hashPayload(row.payload)
      if (incomingChecksum !== local.checksum) {
        result.conflicts.push({
          id: row.id,
          kind: 'draft',
          title: String(row.title || '未命名草稿'),
          localChecksum: local.checksum,
          incomingChecksum,
        })
        continue
      }
      result.skipped += 1
    }

    for (const raw of payload.media || []) {
      const row = raw as Partial<LocalMediaRecord>
      if (!row?.id) continue
      const local = mediaMap.get(row.id)
      if (!local) {
        const checksum = hashPayload({ name: row.name, mime: row.mime, size: row.size })
        await db.localMedia.put({
          id: row.id,
          userId,
          worldId: row.worldId || '',
          name: row.name || '未命名媒体',
          mime: row.mime || 'application/octet-stream',
          size: row.size || 0,
          checksum,
          createdAt: row.createdAt || new Date().toISOString(),
        })
        mediaMap.set(row.id, row as LocalMediaRecord)
        result.added += 1
        continue
      }
      const checksum = hashPayload({ name: row.name, mime: row.mime, size: row.size })
      if (checksum !== local.checksum) {
        result.conflicts.push({
          id: row.id,
          kind: 'media',
          title: String(row.name || '媒体'),
          localChecksum: local.checksum,
          incomingChecksum: checksum,
        })
        continue
      }
      result.skipped += 1
    }

    for (const raw of payload.backups || []) {
      const row = raw as Partial<LocalBackup>
      if (!row?.id || backupMap.has(row.id)) continue
      const checksum = row.checksum || hashPayload(row.payload)
      await db.localBackups.put({
        id: row.id,
        userId,
        label: row.label || '导入备份',
        payload: row.payload ?? null,
        version: row.version || 1,
        checksum,
        createdAt: row.createdAt || new Date().toISOString(),
      })
      backupMap.set(row.id, row as LocalBackup)
      result.added += 1
    }
  })

  return result
}

export async function clearLocalWorkspace(): Promise<void> {
  const userId = localUserId()
  await db.transaction('rw', db.localDrafts, db.localBackups, db.localMedia, async () => {
    await db.localDrafts.where('userId').equals(userId).delete()
    await db.localBackups.where('userId').equals(userId).delete()
    await db.localMedia.where('userId').equals(userId).delete()
  })
}
