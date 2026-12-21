/**
 * 编辑页面接入「AI 提取结果 → 本页表单」的通用 hook。
 *
 * 把「按当前页面字段结构过滤 + 受保护填充 + 写回表单 + 更新基线」这套固定流程
 * 收敛到一处。页面只需声明自己的页面 / 子表单、当前状态、基线、路径解析与写回
 * 方式，并把面板提取到的结果（`result`）传进来即可，无需重复实现填充逻辑。
 *
 * 提取是**当前页面独立**的：结果由本页面板产生，直接填入本页表单，不经过任何
 * 跨页面的中转，切换页面不会互相影响。
 */
import { useEffect, useState } from 'react'
import type { ExtractCatalogField, ExtractFieldValue, ExtractResult } from '../api/worldLibrary'
import { useExtractCatalog, selectCatalogFields } from './catalog'
import { applyExtractedFields, type ApplyOutcome } from './apply'
import { deepClone, getByPath, setByPath } from '../utils/deepObject'

export interface ExtractFillOptions {
  /** 目录中的编辑页面标识，如 `world-structure`。 */
  page: string
  /** 页面内的子表单标识，如 `location`。不传表示该页面全部字段。 */
  form?: string
  /**
   * 显式指定字段结构，用于没有纳入统一目录的编辑页面（如事件管理）。
   * 传入后不再按 page / form 过滤目录。
   */
  fields?: ExtractCatalogField[]
  /** 本页面板本次提取到的结果；为空或未变化时不填充。 */
  result: ExtractResult | null
  /** 当前表单状态快照。 */
  current: Record<string, unknown>
  /** 最近一次保存（或 AI 已应用）的基线状态。 */
  baseline: Record<string, unknown> | null
  /**
   * 新建记录时可被 AI 覆盖的默认值（路径 → 默认值）。
   * 仅在页面处于「新建」状态时传入；等于默认值的字段会被当作空字段。
   * 已保存的记录不要传，否则可能覆盖已有内容。
   */
  defaults?: Record<string, unknown>
  /** 把字段映射到本页状态内的路径；返回 null 表示本页不承载。 */
  resolvePath: (field: ExtractCatalogField) => string | null
  /** 提取值到本页状态值的转换（可选）。 */
  toStateValue?: (field: ExtractCatalogField, value: ExtractFieldValue) => unknown
  /** 写入补丁（通常为 `setState(prev => mergeDeep(prev, patch))`）。 */
  onPatch: (patch: Record<string, unknown>) => void
  /** 记录本次已应用的版本，避免同一次提取因状态变化重复写入。 */
  appliedVersion: { current: number }
  /** AI 写入后回调，用于把已应用字段并入基线。 */
  onApplied?: (patch: Record<string, unknown>) => void
}

/**
 * 订阅当前页面的提取结果并受保护地填充本页表单。
 *
 * 返回最近一次填充结果 `outcome`，供面板展示「填入多少项 / 多少项因已有内容
 * 被保留」等简要状态。
 */
export function useExtractFill(options: ExtractFillOptions): { outcome: ApplyOutcome | null } {
  const catalog = useExtractCatalog()
  const { page, form, result, current, baseline, appliedVersion } = options
  const [outcome, setOutcome] = useState<ApplyOutcome | null>(null)

  useEffect(() => {
    if (!result) return
    // 显式字段不依赖目录；否则等待目录加载完成。
    if (!catalog && !options.fields) return
    // 同一次提取结果只处理一次，避免 onPatch 引发的状态变化导致重复写入。
    if (result.version === appliedVersion.current) return
    const fields = options.fields ?? (catalog ? selectCatalogFields(catalog, page, form) : [])
    if (fields.length === 0) return
    appliedVersion.current = result.version
    // 本次结果不含本子表单的字段时，不更新本面板状态，避免同一页面多个子表单互相串状态。
    if (!fields.some((field) => result.values[field.key] !== undefined)) return
    // 新建记录时，页面预填的默认值视为空字段，允许 AI 覆盖；已保存记录不传 defaults。
    const maskDefaults = (source: Record<string, unknown>) => {
      if (!options.defaults) return source
      const out = deepClone(source)
      for (const [path, defaultValue] of Object.entries(options.defaults)) {
        if (getByPath(source, path) === defaultValue) setByPath(out, path, '')
      }
      return out
    }
    const next = applyExtractedFields({
      fields,
      values: result.values,
      current: maskDefaults(current),
      baseline: maskDefaults(baseline || {}),
      speculative: result.speculative,
      resolvePath: options.resolvePath,
      ...(options.toStateValue ? { toStateValue: options.toStateValue } : {}),
    })
    // 分块提取时结果会分多次到达：累计已应用 / 已保留的字段，面板才不会被
    // 最后一块的数量覆盖，看起来像「只填了几项」。
    const mergeKeys = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]))
    const mergeConfirm = (
      a: Array<{ key: string; value: ExtractFieldValue }>,
      b: Array<{ key: string; value: ExtractFieldValue }>,
    ) => {
      const seen = new Set(a.map((item) => item.key))
      return [...a, ...b.filter((item) => !seen.has(item.key))]
    }
    setOutcome((prev) => {
      if (!prev) return next
      return {
        patch: {},
        applied: mergeKeys(prev.applied, next.applied),
        referenced: mergeKeys(prev.referenced, next.referenced),
        skippedDirty: mergeKeys(prev.skippedDirty, next.skippedDirty),
        skippedExisting: mergeKeys(prev.skippedExisting, next.skippedExisting),
        pendingConfirm: mergeConfirm(prev.pendingConfirm, next.pendingConfirm),
        skippedEmpty: next.skippedEmpty,
      }
    })
    if (next.applied.length > 0) {
      options.onPatch(next.patch)
      options.onApplied?.(next.patch)
    }
    // 仅依赖状态与提取版本；回调与路径函数在渲染时读取最新值，无需进入依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, result, current, page, form, appliedVersion, options.fields])

  return { outcome }
}
