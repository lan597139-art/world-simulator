/**
 * 深层对象读写工具：用于把 AI 提取结果按字段目录中的 `statePath`
 * 写入编辑页面已有的嵌套表单状态（如人物引擎 `O.val`、机制 `L0.physEnv`）。
 */

/**
 * 解析点号路径，支持 `a.b` 与 `["含点的键"].c` 两种写法。
 * 机制层存在 `L2.5` 这类本身含点的键，需要用方括号字面量表示。
 */
export function parsePath(path: string): string[] {
  const keys: string[] = []
  let current = ''
  let index = 0
  while (index < path.length) {
    const char = path[index]
    if (char === '[') {
      const end = path.indexOf(']', index)
      if (end === -1) {
        current += char
        index += 1
        continue
      }
      const inner = path.slice(index + 1, end).trim()
      const quote = inner[0]
      const key = quote === '"' || quote === "'" ? inner.slice(1, -1) : inner
      if (current) {
        keys.push(current)
        current = ''
      }
      keys.push(key)
      index = end + 1
      continue
    }
    if (char === '.') {
      if (current) {
        keys.push(current)
        current = ''
      }
      index += 1
      continue
    }
    current += char
    index += 1
  }
  if (current) keys.push(current)
  return keys
}

export function getByPath(obj: unknown, path: string): unknown {
  if (!path) return obj
  return parsePath(path).reduce<unknown>((acc, key) => {
    if (acc === null || acc === undefined) return undefined
    if (typeof acc !== 'object') return undefined
    return (acc as Record<string, unknown>)[key]
  }, obj)
}

export function setByPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = parsePath(path)
  if (keys.length === 0) return
  let cursor = target
  for (let i = 0; i < keys.length - 1; i += 1) {
    const key = keys[i]
    const next = cursor[key]
    if (next === null || next === undefined || typeof next !== 'object') {
      cursor[key] = {}
    }
    cursor = cursor[key] as Record<string, unknown>
  }
  cursor[keys[keys.length - 1]] = value
}

/** 深合并：把 patch 合并进 base，返回新对象（不修改入参）。 */
export function mergeDeep<T extends Record<string, unknown>>(base: T, patch: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    const current = out[key]
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      current !== null &&
      typeof current === 'object' &&
      !Array.isArray(current)
    ) {
      out[key] = mergeDeep(current as Record<string, unknown>, value as Record<string, unknown>)
    } else {
      out[key] = value
    }
  }
  return out as T
}

export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') return value.trim().length === 0
  if (Array.isArray(value)) return value.length === 0
  return false
}

/** 深拷贝（用于在不修改原状态的情况下写入嵌套字段）。 */
export function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((item) => deepClone(item)) as unknown as T
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = deepClone(item)
  }
  return out as T
}
