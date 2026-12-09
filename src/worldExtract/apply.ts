/**
 * 提取结果 → 现有编辑表单的受保护填充层。
 *
 * 本层只做一件事：把 AI 针对**当前页面字段结构**给出的取值，写入该页面已有的
 * 表单状态，并且遵守数据安全约束：
 *
 * - **只填充空字段**：字段当前已有内容时一律保留原值，AI 不会静默覆盖。
 * - **不覆盖用户未保存内容**：以「最近一次保存的基线状态」为基准，凡是与基线
 *   不一致的字段都视为用户已改动但尚未保存，提取结果不得覆盖，只跳过并记录。
 * - **冲突保留原值并记录**：已有内容且与提取值不同的字段，保留原值并记为冲突，
 *   由界面提示用户手动处理。
 * - **不强行写入错误字段**：字段在当前页面没有承载路径（resolvePath 返回 null）
 *   时跳过，避免把内容写进错误的表单；提取值为空也跳过。
 * - **不改变保存机制**：这里只产出状态补丁（patch），由页面原有 setState 写入，
 *   最终保存仍走页面原有保存逻辑。
 *
 * 与 AI 提取、字段元数据、页面组件完全解耦，任意编辑页面都可复用。
 */
import type { ExtractCatalogField, ExtractFieldValue } from '../api/worldLibrary'
import { getByPath, setByPath, isEmptyValue } from '../utils/deepObject'

/** 提取结果字段的写入结果。 */
export interface ApplyOutcome {
  /** 需要写入的状态补丁：路径 → 值。 */
  patch: Record<string, unknown>
  /** 成功写入空字段的 key。 */
  applied: string[]
  /** 因用户已改动但尚未保存而被保护跳过的字段 key。 */
  skippedDirty: string[]
  /** 因已有内容（已保存）与提取值冲突而保留原值的字段 key。 */
  skippedExisting: string[]
  /** 提取结果为空而跳过的字段 key。 */
  skippedEmpty: string[]
}

export interface ApplyOptions {
  /** 已按页面 / 子表单过滤后的字段（当前页面的字段结构）。 */
  fields: ExtractCatalogField[]
  /** AI 针对这些字段给出的取值，键为字段 key。 */
  values: Record<string, ExtractFieldValue>
  /** 当前表单状态快照（只读，用于判断空字段与未保存改动）。 */
  current: Record<string, unknown>
  /** 最近一次保存的基线状态；与基线不一致的字段视为未保存修改。 */
  baseline: Record<string, unknown>
  /**
   * 把字段映射到本页表单状态内的路径（点号路径，如 `selections.era`、
   * `O.val`）。返回 null 表示该字段本页不承载，直接跳过。
   */
  resolvePath: (field: ExtractCatalogField) => string | null
  /**
   * 把提取值转换为该页面状态实际使用的形态（不同页面存储方式不同，
   * 例如有的状态统一存数组、有的存字符串）。缺省原样使用。
   */
  toStateValue?: (field: ExtractCatalogField, value: ExtractFieldValue) => unknown
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null || a === undefined || b === undefined) return false
  if (typeof a !== typeof b) return false
  if (typeof a !== 'object') return a === b
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false
    if (a.length !== b.length) return false
    return a.every((item, index) => valuesEqual(item, b[index]))
  }
  const aKeys = Object.keys(a as Record<string, unknown>)
  const bKeys = Object.keys(b as Record<string, unknown>)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((key) =>
    valuesEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  )
}

/**
 * 计算受保护的填充补丁。
 *
 * 对当前页面每个字段：
 * 1. 提取结果为空 → 跳过；
 * 2. 本页无承载路径 → 跳过；
 * 3. 当前字段已有内容 → 保留原值（与提取值不同则记为冲突），绝不覆盖；
 * 4. 当前字段为空、但用户已改动尚未保存 → 尊重用户意图，不回填；
 * 5. 空字段且无未保存改动 → 写入补丁。
 */
export function applyExtractedFields(options: ApplyOptions): ApplyOutcome {
  const { fields, values, current, baseline, resolvePath } = options
  const toStateValue =
    options.toStateValue ?? ((_field: ExtractCatalogField, value: ExtractFieldValue) => value)

  const patch: Record<string, unknown> = {}
  const applied: string[] = []
  const skippedDirty: string[] = []
  const skippedExisting: string[] = []
  const skippedEmpty: string[] = []

  for (const field of fields) {
    const raw = values[field.key]
    if (isEmptyValue(raw)) {
      skippedEmpty.push(field.key)
      continue
    }
    const path = resolvePath(field)
    if (!path) continue
    const stateValue = toStateValue(field, raw)
    if (isEmptyValue(stateValue)) {
      skippedEmpty.push(field.key)
      continue
    }
    const currentValue = getByPath(current, path)
    const baselineValue = getByPath(baseline, path)

    // 已有内容：保留原值，绝不覆盖；与提取值不同则记为「冲突」提示用户处理。
    if (!isEmptyValue(currentValue)) {
      if (!valuesEqual(currentValue, stateValue)) skippedExisting.push(field.key)
      continue
    }

    // 用户清空但尚未保存：尊重用户意图，不回填。
    // 基线里没有该路径（如新建记录）说明字段本来就没有值，不算「用户改动」。
    if (!isEmptyValue(baselineValue) && !valuesEqual(currentValue, baselineValue)) {
      skippedDirty.push(field.key)
      continue
    }

    // 空字段：写入。
    setByPath(patch, path, stateValue)
    applied.push(field.key)
  }

  return { patch, applied, skippedDirty, skippedExisting, skippedEmpty }
}

/**
 * 合并多个填充结果，用于一个编辑区块同时对应多个子表单（例如人格动力结构
 * 同时写入主导关系与五引擎）时汇总状态。只汇总统计，不重复写补丁。
 */
export function combineOutcomes(outcomes: Array<ApplyOutcome | null>): ApplyOutcome | null {
  const valid = outcomes.filter((outcome): outcome is ApplyOutcome => Boolean(outcome))
  if (valid.length === 0) return null
  return {
    patch: {},
    applied: valid.flatMap((outcome) => outcome.applied),
    skippedDirty: valid.flatMap((outcome) => outcome.skippedDirty),
    skippedExisting: valid.flatMap((outcome) => outcome.skippedExisting),
    skippedEmpty: valid.flatMap((outcome) => outcome.skippedEmpty),
  }
}
