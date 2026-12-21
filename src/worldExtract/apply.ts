/**
 * 提取结果 → 现有编辑表单的受保护填充层。
 *
 * 本层只做一件事：把 AI 针对**当前页面字段结构**给出的取值，写入该页面已有的
 * 表单状态，并按四类语义归类（对应用户要求的字段映射）：
 *
 * - **无 → 新增**（applied）：字段当前为空、AI 给出的是原文可直接得到的事实时，
 *   写入补丁。
 * - **已有 → 引用**（referenced）：字段已有内容，且与提取值一致，直接引用现有
 *   内容，不重复填写。
 * - **已有但不同 → 冲突**（skippedExisting）：字段已有内容，与提取值不同，保留
 *   原值并记录冲突，由界面提示用户手动处理。
 * - **只能推测 → 待确认**（pendingConfirm）：AI 只能合理推断、原文未直接给出时，
 *   不自动写入，标记为待确认项，交用户判断后再决定是否采用。
 *
 * 另有两类保护性跳过，不改变上述语义：
 * - **用户未保存改动**（skippedDirty）：以「最近一次保存的基线状态」为基准，凡是
 *   与基线不一致的字段都视为用户已改动但尚未保存，提取结果不得覆盖，只跳过并记录。
 * - **提取值为空**（skippedEmpty）：提取结果为空或转换后为空时跳过。
 *
 * 安全约束：
 * - 绝不静默覆盖已有内容；本页没有承载路径（resolvePath 返回 null）的字段直接跳过。
 * - 不改变保存机制：这里只产出状态补丁（patch），由页面原有 setState 写入，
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
  /** **无 → 新增**：成功写入空字段的 key。 */
  applied: string[]
  /** **已有 → 引用**：字段已有内容且与提取值一致，直接引用、不重复填写的 key。 */
  referenced: string[]
  /** 因用户已改动但尚未保存而被保护跳过的字段 key。 */
  skippedDirty: string[]
  /** **已有但不同 → 冲突**：已有内容（已保存）与提取值冲突而保留原值的字段 key。 */
  skippedExisting: string[]
  /** **只能推测 → 待确认**：AI 只能推测、未写入，需用户确认的字段（含推测值）。 */
  pendingConfirm: Array<{ key: string; value: ExtractFieldValue }>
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
   * 只能推测、需用户确认的字段键（来自 AI 提取结果的 speculative 列表）。
   * 这些字段即使当前为空也不自动写入，只标记为待确认。
   */
  speculative?: string[]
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
 * 对当前页面每个字段，按四类语义归类：
 * 1. 提取结果为空 → 跳过（skippedEmpty）；
 * 2. 本页无承载路径 → 跳过；
 * 3. 当前字段已有内容 → **引用**（与提取值一致）或**冲突**（不一致），绝不覆盖；
 * 4. 用户已清空但尚未保存 → 尊重用户意图，不回填（skippedDirty）；
 * 5. 只能推测 → **待确认**，不自动写入（pendingConfirm）；
 * 6. 空字段且无未保存改动 → **新增**，写入补丁（applied）。
 */
export function applyExtractedFields(options: ApplyOptions): ApplyOutcome {
  const { fields, values, current, baseline, resolvePath } = options
  const speculative = options.speculative ?? []
  const toStateValue =
    options.toStateValue ?? ((_field: ExtractCatalogField, value: ExtractFieldValue) => value)

  const patch: Record<string, unknown> = {}
  const applied: string[] = []
  const referenced: string[] = []
  const skippedDirty: string[] = []
  const skippedExisting: string[] = []
  const pendingConfirm: Array<{ key: string; value: ExtractFieldValue }> = []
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

    // 已有内容：**引用**（与提取值一致）或**冲突**（不一致），绝不覆盖。
    if (!isEmptyValue(currentValue)) {
      if (valuesEqual(currentValue, stateValue)) referenced.push(field.key)
      else skippedExisting.push(field.key)
      continue
    }

    // 用户清空但尚未保存：尊重用户意图，不回填。
    // 基线里没有该路径（如新建记录）说明字段本来就没有值，不算「用户改动」。
    if (!isEmptyValue(baselineValue) && !valuesEqual(currentValue, baselineValue)) {
      skippedDirty.push(field.key)
      continue
    }

    // 只能推测：不自动写入，标记为待确认，交用户判断。
    if (speculative.includes(field.key)) {
      pendingConfirm.push({ key: field.key, value: raw })
      continue
    }

    // 空字段且原文可直接得到：新增，写入补丁。
    setByPath(patch, path, stateValue)
    applied.push(field.key)
  }

  return { patch, applied, referenced, skippedDirty, skippedExisting, pendingConfirm, skippedEmpty }
}

/**
 * 合并多个填充结果，用于一个编辑区块同时对应多个子表单（例如人格动力结构
 * 同时写入主导关系与五引擎）时汇总状态。只汇总统计，不重复写补丁。
 */
export function combineOutcomes(outcomes: Array<ApplyOutcome | null>): ApplyOutcome | null {
  const valid = outcomes.filter((outcome): outcome is ApplyOutcome => Boolean(outcome))
  if (valid.length === 0) return null
  const mergeKeys = (all: string[][]) => Array.from(new Set(all.flat()))
  const mergeConfirm = (all: Array<Array<{ key: string; value: ExtractFieldValue }>>) => {
    const seen = new Set<string>()
    const out: Array<{ key: string; value: ExtractFieldValue }> = []
    for (const list of all) {
      for (const item of list) {
        if (seen.has(item.key)) continue
        seen.add(item.key)
        out.push(item)
      }
    }
    return out
  }
  return {
    patch: {},
    applied: mergeKeys(valid.map((outcome) => outcome.applied)),
    referenced: mergeKeys(valid.map((outcome) => outcome.referenced)),
    skippedDirty: mergeKeys(valid.map((outcome) => outcome.skippedDirty)),
    skippedExisting: mergeKeys(valid.map((outcome) => outcome.skippedExisting)),
    pendingConfirm: mergeConfirm(valid.map((outcome) => outcome.pendingConfirm)),
    skippedEmpty: mergeKeys(valid.map((outcome) => outcome.skippedEmpty)),
  }
}
