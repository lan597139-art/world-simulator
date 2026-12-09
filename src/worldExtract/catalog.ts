/**
 * 统一字段目录的加载与缓存。
 *
 * 目录来自后端 `/api/world-library/extract-catalog`，是 AI 提示词、后端校验
 * 与前端表单映射的**唯一事实来源**。所有编辑页面共用同一份目录，按
 * `page` / `form` 过滤出自己负责的字段。
 */
import { useEffect, useState } from 'react'
import {
  fetchExtractCatalog,
  type ExtractCatalog,
  type ExtractCatalogField,
  type ExtractFieldSpec,
} from '../api/worldLibrary'

let catalogPromise: Promise<ExtractCatalog> | null = null

/** 加载（并缓存）统一字段目录。 */
export function loadExtractCatalog(): Promise<ExtractCatalog> {
  if (!catalogPromise) {
    catalogPromise = fetchExtractCatalog().catch((error) => {
      catalogPromise = null
      throw error
    })
  }
  return catalogPromise
}

/** 订阅统一字段目录，目录加载完成前返回 null。 */
export function useExtractCatalog(): ExtractCatalog | null {
  const [catalog, setCatalog] = useState<ExtractCatalog | null>(null)
  useEffect(() => {
    let alive = true
    loadExtractCatalog()
      .then((next) => {
        if (alive) setCatalog(next)
      })
      .catch(() => {
        /* 目录加载失败时保持 null，页面不填充 */
      })
    return () => {
      alive = false
    }
  }, [])
  return catalog
}

/** 按页面（及可选子表单）过滤目录字段。子表单可传单个或多个。 */
export function selectCatalogFields(
  catalog: ExtractCatalog | null,
  page: string,
  form?: string | string[],
): ExtractCatalog['fields'] {
  if (!catalog) return []
  return catalog.fields.filter(
    (field) =>
      field.page === page &&
      (form === undefined ||
        (Array.isArray(form) ? form.includes(field.form) : field.form === form)),
  )
}

/**
 * 把目录字段映射为「当前页面字段结构」，供 AI 提取使用。
 *
 * 只保留 AI 填表真正需要的信息：字段键、说明、数据类型、是否多选、选项范围。
 * 键使用目录的全局 `key`，与后端返回的 `values` 键一一对应，前端再按
 * `resolvePath` 映射回页面表单状态。
 */
export function toFieldSpecs(fields: ExtractCatalogField[]): ExtractFieldSpec[] {
  return fields.map((field) => ({
    key: field.key,
    label: field.label_zh || field.label_en || field.formKey,
    type: field.type,
    multi: Boolean(field.multi),
    options: (field.options || []).map((option) => ({
      id: option.id,
      label: option.name_zh || option.name_en || option.id,
    })),
  }))
}

/** 取当前页面（及可选子表单）的字段结构，作为 AI 提取目标。 */
export function selectFieldSpecs(
  catalog: ExtractCatalog | null,
  page: string,
  form?: string | string[],
): ExtractFieldSpec[] {
  return toFieldSpecs(selectCatalogFields(catalog, page, form))
}
