/**
 * 编辑页面共用的「自然语言 → AI 智能填表」面板。
 *
 * 这是所有编辑页面共用的**唯一**提取入口，只保留最简洁的交互：自然语言输入框、
 * 字数统计、AI 提取按钮、清空按钮。面板把**当前页面的字段结构**（字段名、说明、
 * 类型、下拉选项、多选标签范围）发给 AI，AI 针对这些字段给出取值后，直接回调
 * `onFill` 交给页面写入现有表单——不生成第二套表单，不做关键词逐个点击、实体
 * 确认等多余步骤。
 *
 * 提取只针对当前页面，不跨页面中转；最终保存仍使用各页面原有保存逻辑。
 */
import { useState } from 'react'
import { Eraser, Loader2, Sparkles } from 'lucide-react'
import {
  extractWorldDescription,
  type ExtractCatalogField,
  type ExtractFieldSpec,
  type ExtractResult,
} from '../../api/worldLibrary'
import { useExtractCatalog, selectCatalogFields, toFieldSpecs } from '../../worldExtract/catalog'
import type { ApplyOutcome } from '../../worldExtract/apply'
import '../../styles/description-fill.css'

export type Lang = 'zh' | 'en'

export const DESCRIPTION_MAX_CHARS = 10000

/**
 * 整页字段很多时（人物 8 个模块共 420 个字段）单个请求会超过模型/网关的响应时限。
 * 按字段数分块并行提取，再把结果合并成一次回调——用户仍然只点一次「AI 提取」。
 */
const EXTRACT_CHUNK_FIELDS = 70
const EXTRACT_CONCURRENCY = 2

type RawExtractResult = Omit<ExtractResult, 'version'>

function mergeChunkResults(results: RawExtractResult[], failures: string[]): RawExtractResult {
  const values: RawExtractResult['values'] = {}
  const unmatched: RawExtractResult['unmatched'] = {}
  const warnings: string[] = []
  const speculative: string[] = []
  let summary = ''
  let engine: ExtractResult['engine'] = 'heuristic'
  for (const result of results) {
    Object.assign(values, result.values)
    Object.assign(unmatched, result.unmatched)
    for (const key of result.speculative || []) {
      if (!speculative.includes(key)) speculative.push(key)
    }
    if (!summary && result.summary) summary = result.summary
    if (result.engine === 'ai') engine = 'ai'
    if (result.warning) warnings.push(result.warning)
  }
  if (failures.length > 0) {
    const first = failures[0]
    warnings.push(
      /timed out|timeout|超时/i.test(first)
        ? '部分字段提取超时，已填入其余字段'
        : `部分字段提取失败：${first}`,
    )
  }
  return {
    engine,
    summary,
    values,
    unmatched,
    speculative,
    warning: Array.from(new Set(warnings)).join('；'),
  }
}

/**
 * 先按模块（form）分组，再按字段数切块：
 * 每个模块尽量整块提取，某一模块超时只影响它自己，不会连带基础档案等其他模块。
 * 相邻的小模块合并到一块，减少请求数。
 */
function buildExtractChunks(fields: ExtractCatalogField[]): ExtractCatalogField[][] {
  const groups: ExtractCatalogField[][] = []
  let current: ExtractCatalogField[] = []
  let currentForm = ''
  const flush = () => {
    if (current.length > 0) groups.push(current)
    current = []
  }
  for (const field of fields) {
    const form = field.form || ''
    if (current.length > 0 && form !== currentForm) flush()
    currentForm = form
    current.push(field)
    if (current.length >= EXTRACT_CHUNK_FIELDS) flush()
  }
  flush()

  const chunks: ExtractCatalogField[][] = []
  for (const group of groups) {
    const last = chunks[chunks.length - 1]
    if (last && last.length + group.length <= 55) last.push(...group)
    else chunks.push([...group])
  }
  return chunks
}

/** 按模块分块、限并发提取；任一块失败不影响其余块。 */
async function extractInChunks(
  text: string,
  worldId: string | undefined,
  catalogFields: ExtractCatalogField[],
  onProgress?: (result: RawExtractResult, done: number, total: number) => void,
): Promise<RawExtractResult> {
  const chunks: ExtractFieldSpec[][] = buildExtractChunks(catalogFields).map(toFieldSpecs)
  const results: (RawExtractResult | null)[] = new Array(chunks.length).fill(null)
  const failures: string[] = []
  let cursor = 0
  let completed = 0
  const collect = () => results.filter((item): item is RawExtractResult => Boolean(item))
  // 哪一块先返回就先填哪一块：基础档案这类小模块先出结果，不会被大模块拖住。
  const worker = async () => {
    while (true) {
      const index = cursor
      cursor += 1
      if (index >= chunks.length) return
      try {
        results[index] = await extractWorldDescription({
          text,
          world_id: worldId,
          fields: chunks[index],
        })
      } catch (err) {
        failures.push(err instanceof Error ? err.message : String(err))
      }
      completed += 1
      const done = collect()
      if (done.length > 0) onProgress?.(mergeChunkResults(done, failures), completed, chunks.length)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(EXTRACT_CONCURRENCY, chunks.length) }, () => worker()),
  )
  const done = collect()
  if (done.length === 0) {
    throw new Error(failures[0] || 'AI 提取失败')
  }
  return mergeChunkResults(done, failures)
}

/** 全局递增的提取版本号，保证不同页面 / 面板的提取结果不会互相误判为同一次。 */
let extractVersionSeq = 0

const COPY: Record<Lang, {
  descriptionLabel: string
  counter: (used: number, max: number) => string
  extract: string
  extracting: string
  clear: string
  tooShort: string
  done: string
  nothing: string
  filled: (applied: number, kept: number) => string
  conflict: (kept: number) => string
  referenced: (count: number) => string
  pendingConfirm: (count: number) => string
  progress: (done: number, total: number, recognized: number) => string
}> = {
  zh: {
    descriptionLabel: '自然语言描述',
    counter: (used, max) => `${used} / ${max}`,
    extract: 'AI 提取',
    extracting: '提取中…',
    clear: '清空',
    tooShort: '描述至少 10 个字再提取',
    done: '提取完成',
    nothing: '未识别到可填入当前页面的内容',
    filled: (applied, kept) =>
      `已填入 ${applied} 项` + (kept > 0 ? `，${kept} 项已有内容已保留` : ''),
    conflict: (kept) => `${kept} 项已有内容或未保存改动，已保留原值，请手动处理`,
    referenced: (count) => `引用 ${count} 项已有内容（未重复填写）`,
    pendingConfirm: (count) => `${count} 项仅能推测，未自动填入，请确认后再采用`,
    progress: (done, total, recognized) =>
      `已识别 ${recognized} 项，正在填入（已完成 ${done}/${total} 块）`,
  },
  en: {
    descriptionLabel: 'Natural-language description',
    counter: (used, max) => `${used} / ${max}`,
    extract: 'AI extract',
    extracting: 'Extracting…',
    clear: 'Clear',
    tooShort: 'Write at least 10 characters before extracting',
    done: 'Extracted',
    nothing: 'No fillable content recognized for this page',
    filled: (applied, kept) =>
      `Filled ${applied} field${applied === 1 ? '' : 's'}` +
      (kept > 0 ? `, ${kept} kept (already filled)` : ''),
    conflict: (kept) =>
      `${kept} field${kept === 1 ? '' : 's'} already filled or edited; original values kept`,
    referenced: (count) =>
      `referenced ${count} existing field${count === 1 ? '' : 's'} (not re-filled)`,
    pendingConfirm: (count) =>
      `${count} field${count === 1 ? '' : 's'} inferred only; not filled, confirm before use`,
    progress: (done, total, recognized) =>
      `Recognized ${recognized} values, filling (${done}/${total} chunks done)`,
  },
}

export default function WorldExtractPanel({
  title,
  lang = 'zh',
  worldId,
  page,
  form,
  fields: explicitFields,
  description,
  onDescriptionChange,
  onFill,
  outcome,
}: {
  title: string
  lang?: Lang
  worldId?: string
  /** 当前编辑页面标识，用于取该页面的字段结构。 */
  page: string
  /** 页面内的子表单标识，可传单个或多个；不传表示该页面全部字段。 */
  form?: string | string[]
  /**
   * 显式指定字段结构，用于没有纳入统一目录的编辑页面（如事件管理）。
   * 传入后不再按 page / form 过滤目录。
   */
  fields?: ExtractCatalogField[]
  description: string
  onDescriptionChange: (value: string) => void
  /** 提取完成后回调，把结果交给页面直接填充现有表单。 */
  onFill: (result: ExtractResult) => void
  /** 最近一次填充结果，用于展示简要状态。 */
  outcome?: ApplyOutcome | null
}) {
  const t = COPY[lang]
  const catalog = useExtractCatalog()
  const [extracting, setExtracting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [warn, setWarn] = useState('')
  // 分块进度：先到的块先填，避免整页字段多时长时间没有任何反馈。
  const [progress, setProgress] = useState<{ done: number; total: number; recognized: number } | null>(null)

  // 未显式提供字段时，按 page / form 从统一目录取当前页面的字段结构。
  const activeFields = explicitFields ?? selectCatalogFields(catalog, page, form)

  const trimmed = description.trim()
  const canExtract = trimmed.length >= 10 && !extracting

  const handleExtract = async () => {
    if (!canExtract) return
    setExtracting(true)
    setError('')
    setDone(false)
    setWarn('')
    setProgress(null)
    try {
      const fields = toFieldSpecs(activeFields)
      if (fields.length === 0) {
        setError('当前页面没有可填充的字段')
        return
      }
      // 每批完成即写入表单：慢的块不会拖住已经识别出的字段。
      const publish = (partial: RawExtractResult, doneChunks: number, totalChunks: number) => {
        onFill({ ...partial, version: ++extractVersionSeq })
        setWarn(partial.warning || '')
        setDone(true)
        setProgress({
          done: doneChunks,
          total: totalChunks,
          recognized: Object.keys(partial.values).length,
        })
      }
      const result = await extractInChunks(trimmed, worldId, activeFields, publish)
      // 直接把结果交给当前页面，写入现有表单，不做跨页面中转。
      onFill({ ...result, version: ++extractVersionSeq })
      setWarn(result.warning || '')
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setExtracting(false)
      setProgress(null)
    }
  }

  const handleClear = () => {
    onDescriptionChange('')
    setError('')
    setDone(false)
    setWarn('')
    setProgress(null)
  }

  const kept = outcome ? outcome.skippedDirty.length + outcome.skippedExisting.length : 0
  // 冲突提示：列出被保留的字段名，便于用户知道去哪里手动处理。
  const keptKeys = outcome ? [...outcome.skippedExisting, ...outcome.skippedDirty] : []
  const labelOf = new Map(toFieldSpecs(activeFields).map((spec) => [spec.key, spec.label]))
  const keptLabels = keptKeys.map((key) => labelOf.get(key) || key)
  // 引用：字段已有内容且与提取值一致，直接引用、不重复填写。
  const referencedCount = outcome ? outcome.referenced.length : 0
  // 待确认：AI 只能推测的取值，未写入，列出字段名与推测值供用户判断。
  const pendingConfirm = outcome ? outcome.pendingConfirm : []
  const pendingLabels = pendingConfirm.map((item) => {
    const label = labelOf.get(item.key) || item.key
    const value = Array.isArray(item.value) ? item.value.join('、') : String(item.value)
    return `${label}=${value}`
  })
  const status = error
    ? ''
    : outcome
      ? outcome.applied.length > 0
        ? t.filled(outcome.applied.length, kept)
        : kept > 0
          ? t.conflict(kept)
          : pendingConfirm.length > 0
            ? t.pendingConfirm(pendingConfirm.length)
            : t.nothing
      : done
        ? t.nothing
        : ''

  return (
    <section className="wdf-panel glass-card" aria-label={title}>
      <label className="wdf-meta" htmlFor="wdf-description">
        <span className={`wdf-counter${description.length >= DESCRIPTION_MAX_CHARS ? ' is-limit' : ''}`}>
          {t.counter(description.length, DESCRIPTION_MAX_CHARS)}
        </span>
        <span>{t.descriptionLabel}</span>
      </label>
      <textarea
        id="wdf-description"
        className="wdf-textarea"
        value={description}
        maxLength={DESCRIPTION_MAX_CHARS}
        onChange={(event) => onDescriptionChange(event.target.value)}
        rows={6}
      />

      <div className="wdf-actions">
        <button type="button" className="wdf-primary" onClick={() => void handleExtract()} disabled={!canExtract}>
          {extracting ? <Loader2 size={13} className="wdf-spin" /> : <Sparkles size={13} />}
          <span>{extracting ? t.extracting : t.extract}</span>
        </button>
        <button type="button" className="wdf-ghost" onClick={handleClear} disabled={!description}>
          <Eraser size={13} />
          <span>{t.clear}</span>
        </button>
      </div>

      {extracting && progress && (
        <div className="wdf-empty" role="status">
          {t.progress(progress.done, progress.total, progress.recognized)}
        </div>
      )}
      {error && <div className="wdf-error" role="alert">{error}</div>}
      {!error && warn && <div className="wdf-empty wdf-kept wdf-warn" role="status">{warn}</div>}
      {!error && status && <div className="wdf-empty">{status}</div>}
      {!error && referencedCount > 0 && (
        <div className="wdf-empty wdf-kept">{t.referenced(referencedCount)}</div>
      )}
      {!error && pendingLabels.length > 0 && (
        <div
          className="wdf-empty wdf-kept wdf-warn"
          title={pendingLabels.join(lang === 'zh' ? '、' : ', ')}
        >
          {t.pendingConfirm(pendingConfirm.length)}：
          {pendingLabels.slice(0, 6).join(lang === 'zh' ? '、' : ', ')}
          {pendingLabels.length > 6
            ? (lang === 'zh' ? ` 等 ${pendingLabels.length} 项` : ` and ${pendingLabels.length - 6} more`)
            : ''}
        </div>
      )}
      {!error && keptLabels.length > 0 && (
        <div className="wdf-empty wdf-kept" title={keptLabels.join(lang === 'zh' ? '、' : ', ')}>
          {lang === 'zh' ? '已保留：' : 'Kept: '}
          {keptLabels.slice(0, 8).join(lang === 'zh' ? '、' : ', ')}
          {keptLabels.length > 8
            ? (lang === 'zh' ? ` 等 ${keptLabels.length} 项` : ` and ${keptLabels.length - 8} more`)
            : ''}
        </div>
      )}
    </section>
  )
}
