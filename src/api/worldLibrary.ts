/**
 * 世界库「自然语言 → AI 智能填表」接口。
 *
 * 设计原则：AI 是现有编辑系统的**填表助手**，不是独立的全局知识提取系统。
 * 每次提取都针对**当前编辑页面**：前端把该页面已有的字段结构（字段名、说明、
 * 数据类型、下拉选项、多选标签范围）随请求发给后端，AI 只针对这些字段生成
 * 取值，前端再把结果直接写回该页面的现有表单状态。
 *
 * 不建立跨页面的提取结果中转，也不存在第二套表单；最终保存仍走各页面原有逻辑。
 * 后端复用现有 AI 调用与 BYOK 配置，本接口只做「理解 → 取值」，不写库。
 */
import { API_ORIGIN } from './config'

const BASE = `${API_ORIGIN}/api`

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    try {
      const body = await response.json()
      if (body?.detail) message = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* 保留状态文本 */
    }
    throw new Error(message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** 提取字段值：文本 / 多值标签 / 数值。 */
export type ExtractFieldValue = string | string[] | number

/**
 * 当前编辑页面向 AI 提供的单个字段结构。
 * 这就是「现有表单字段」的最小描述，AI 据此生成对应取值。
 */
export interface ExtractFieldSpec {
  /** 字段键，与页面表单状态中的键一致。 */
  key: string
  /** 字段说明（中文名称 / 含义）。 */
  label: string
  type: 'text' | 'textarea' | 'select' | 'tags' | 'number'
  /** 选项类字段是否可多选。 */
  multi?: boolean
  /** 下拉选项 / 多选标签的可选范围。 */
  options?: Array<{ id: string; label: string }>
}

export interface ExtractResult {
  engine: 'ai' | 'heuristic'
  /** 本次提取的版本号，用于避免同一次结果被重复写入表单。 */
  version: number
  /** 对整段描述的一句话概括。 */
  summary: string
  /** AI 针对当前页面字段结构给出的取值，键为字段 spec 的 key。 */
  values: Record<string, ExtractFieldValue>
  /**
   * AI 返回但无法对应到当前页面字段的键值。保留但不写入任何表单，
   * 避免把内容写进错误的字段。
   */
  unmatched: Record<string, ExtractFieldValue>
  /**
   * AI 调用失败（如余额不足、Key 无效）时带回的原因；此时已改用关键词匹配，
   * 面板需要如实提示用户，而不是显示「未识别到内容」。
   */
  warning?: string
  /**
   * 只能推测、需用户确认的字段键：这些取值是 AI 基于原文的合理推断，
   * 而非原文直接给出。前端据此标记为「待确认」，不自动写入。
   */
  speculative?: string[]
}

/**
 * 针对当前编辑页面做一次自然语言智能填表提取。
 * `fields` 为该页面已有的字段结构；AI 只针对这些字段生成取值。
 */
export const extractWorldDescription = (payload: {
  text: string
  world_id?: string
  fields: ExtractFieldSpec[]
}) =>
  request<ExtractResult>('/world-library/extract', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

/**
 * 统一字段元数据：描述各编辑页面 / 子表单有哪些字段、字段说明、类型与选项。
 * 前端按 `page` / `form` 过滤出当前页面的字段结构，作为 AI 提取目标。
 */
export interface ExtractCatalogField {
  /** 全局唯一键，形如 `world_base.era`、`world_structure.geography.location.name`。 */
  key: string
  /** 所属大模块：world_base / world_background / world_structure / character。 */
  target: string
  /** 所属编辑页面标识，如 `world-building`、`world-structure`、`character-building`。 */
  page: string
  /** 页面内的子表单标识，如 `seed`、`location`、`organization`、`basic`。 */
  form: string
  /** 子表单内的字段键，如 `era`、`name`、`O.val`。 */
  formKey: string
  /** 页面内的话题分组（如世界基底的「时代与思想」），用于按当前标签页收窄字段范围。 */
  topic?: string
  label_zh: string
  label_en: string
  type: 'text' | 'textarea' | 'select' | 'tags' | 'number'
  multi: boolean
  options: Array<{ id: string; name_zh: string; name_en?: string }>
}

export interface ExtractCatalog {
  fields: ExtractCatalogField[]
}

/** 统一字段元数据：AI 提示词、后端校验与前端表单映射共用同一份来源。 */
export const fetchExtractCatalog = () => request<ExtractCatalog>('/world-library/extract-catalog')
