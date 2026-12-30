import type { ProductConfig, ProductKey, ProductMatrix } from './types'

export const PRODUCT_KEYS: ProductKey[] = ['game', 'literature', 'companion', 'diary']

export const PRODUCT_LABELS: Record<ProductKey, string> = {
  game: '游戏创作',
  literature: '文学创作',
  companion: '虚拟角色',
  diary: '日记与传记',
}

export const PRODUCT_SHORT: Record<ProductKey, string> = {
  game: '游戏',
  literature: '文学',
  companion: '角色',
  diary: '日记',
}

export const PRODUCT_ICONS: Record<ProductKey, string> = {
  game: '🎮',
  literature: '📖',
  companion: '💬',
  diary: '📔',
}

export const PRODUCT_DESCRIPTIONS: Record<ProductKey, string> = {
  game: '人物、NPC、世界规则、任务事件与多结局。',
  literature: '人物关系、事件、故事线、平行空间与写作。',
  companion: '私人角色、长期记忆、私聊与群聊。',
  diary: '独立日记、人生经历、来源标签与传记。',
}

const nav = (title: string, items: [string, string][]) => ({
  title,
  items: items.map(([module, label]) => ({ module, label, page: module })),
})

const MODULE_LABELS: Record<string, string> = {
  'world-management': '世界库',
  'world-building': '世界种子编辑',
  'character-management': '03 人物管理',
  chat: 'AI 角色聊天',
  'world-structure': '世界结构',
  'world-data': '世界设定',
  'world-background': '背景',
  'world-map': '地图',
  'world-works': '作品',
  'world-illustration': '插画集',
  'world-cocreation': '共创',
  'world-community': '社区',
  relationships: '04 关系与组织',
  events: '05 事件管理',
  timeline: '06 时间线',
  simulation: '07 模拟运行',
  storyline: '故事线',
  writing: '08 写作辅助',
  multipath: '多路径沙盒',
  'time-machine': '时光机',
  archive: '归档库',
  trash: '回收站',
  personas: '云宝 · 个人 AI 人格',
  'yunbao-seed': '云宝人物种子',
  memories: '记忆管理',
  'companion-runtime': '07 人格运行',
  'information-sources': '信息来源管理',
  diary: '日记与传记',
}

/**
 * 云宝人物种子等云宝专属页面保留在底层能力中，由悬浮球等入口直达，
 * 不再作为独立产品工作台的导航分组。
 */
const YUNBAO_GLOBAL_PAGES = new Set<string>(['personas', 'yunbao-seed', 'memories'])

function config(
  key: ProductKey,
  navGroups: ReturnType<typeof nav>[],
  modes: Record<string, string>,
  extraAllowed: string[] = [],
): ProductConfig {
  const navModules = navGroups.flatMap((group) => group.items.map((item) => item.module))
  const allowed = Array.from(new Set([...navModules, ...extraAllowed]))
  return {
    key,
    label: PRODUCT_LABELS[key],
    short: PRODUCT_SHORT[key],
    icon: PRODUCT_ICONS[key],
    description: PRODUCT_DESCRIPTIONS[key],
    home: key === 'game' || key === 'literature' ? 'world-management' : key === 'companion' ? 'character-management' : 'diary',
    auto_workspace: key === 'companion' || key === 'diary',
    workspace_name: key === 'companion' ? '虚拟角色空间' : key === 'diary' ? '人生记录空间' : null,
    allowed_modules: allowed,
    nav_groups: navGroups,
    modes,
    permissions: {
      world_management: allowed.includes('world-management'),
      world_structure: allowed.includes('world-structure'),
      world_data: allowed.includes('world-data'),
      storyline: allowed.includes('storyline'),
      simulation: allowed.includes('simulation'),
      writing: allowed.includes('writing'),
      personas: allowed.includes('personas'),
      memories: allowed.includes('memories'),
      information_sources: allowed.includes('information-sources'),
    },
  }
}

export { YUNBAO_GLOBAL_PAGES }

export const FALLBACK_PRODUCTS: ProductConfig[] = [
  config('game', [
    nav('世界库', [
      ['world-management', MODULE_LABELS['world-management']],
    ]),
    nav('创作导航', [
      ['world-background', MODULE_LABELS['world-background']],
      ['world-works', MODULE_LABELS['world-works']],
      ['world-cocreation', MODULE_LABELS['world-cocreation']],
      ['world-community', MODULE_LABELS['world-community']],
    ]),
    nav('世界构建', [
      ['world-building', MODULE_LABELS['world-building']],
      ['world-structure', MODULE_LABELS['world-structure']],
      ['world-map', MODULE_LABELS['world-map']],
    ]),
    nav('人物创作', [
      ['character-management', MODULE_LABELS['character-management']],
      ['world-illustration', MODULE_LABELS['world-illustration']],
    ]),
    nav('叙事推演', [
      ['relationships', MODULE_LABELS.relationships],
      ['events', MODULE_LABELS.events],
      ['timeline', MODULE_LABELS.timeline],
      ['storyline', MODULE_LABELS.storyline],
      ['simulation', '模拟与写作'],
    ]),
    nav('数据安全', [
      ['time-machine', MODULE_LABELS['time-machine']],
      ['archive', MODULE_LABELS.archive],
      ['trash', MODULE_LABELS.trash],
    ]),
  ], {
    'character-management': 'full', events: 'narrative', timeline: 'world', simulation: 'full',
    writing: 'narrative', chat: 'npc', relationships: 'world', personas: 'hidden',
  }, ['world-building', 'multipath', 'writing', 'chat', 'world-data']),
  config('literature', [
    nav('世界库', [
      ['world-management', MODULE_LABELS['world-management']],
    ]),
    nav('创作导航', [
      ['world-background', MODULE_LABELS['world-background']],
      ['world-works', MODULE_LABELS['world-works']],
      ['world-cocreation', MODULE_LABELS['world-cocreation']],
      ['world-community', MODULE_LABELS['world-community']],
    ]),
    nav('世界构建', [
      ['world-building', MODULE_LABELS['world-building']],
      ['world-structure', MODULE_LABELS['world-structure']],
      ['world-map', MODULE_LABELS['world-map']],
    ]),
    nav('人物创作', [
      ['character-management', MODULE_LABELS['character-management']],
      ['world-illustration', MODULE_LABELS['world-illustration']],
    ]),
    nav('叙事推演', [
      ['relationships', MODULE_LABELS.relationships],
      ['events', MODULE_LABELS.events],
      ['timeline', MODULE_LABELS.timeline],
      ['storyline', MODULE_LABELS.storyline],
      ['simulation', '模拟与写作'],
    ]),
    nav('数据安全', [
      ['time-machine', MODULE_LABELS['time-machine']],
      ['archive', MODULE_LABELS.archive],
      ['trash', MODULE_LABELS.trash],
    ]),
  ], {
    'character-management': 'full', events: 'narrative', timeline: 'world', simulation: 'auxiliary',
    writing: 'narrative', chat: 'npc', relationships: 'world', personas: 'hidden',
  }, ['world-building', 'multipath', 'writing', 'chat', 'world-data']),
  config('companion', [
    nav('虚拟角色空间', [
      ['character-management', '03 人物管理 · 轻量'],
      ['chat', '虚拟角色'],
    ]),
    nav('长期互动', [
      ['relationships', '04 关系管理'],
      ['events', '05 互动事件'],
      ['timeline', '06 互动时间线'],
    ]),
    nav('数据安全', [
      ['time-machine', MODULE_LABELS['time-machine']],
      ['archive', MODULE_LABELS.archive],
      ['trash', MODULE_LABELS.trash],
    ]),
  ], {
    'character-management': 'light', events: 'interaction', timeline: 'interaction',
    simulation: 'persona', writing: 'hidden', chat: 'companion', relationships: 'relationship',
    personas: 'hidden',
  }, ['personas', 'memories', 'companion-runtime']),
  config('diary', [
    nav('人生记录', [
      ['diary', '日记与传记'],
      ['character-management', '03 人物档案 · 轻量'],
    ]),
    nav('经历与来源', [
      ['relationships', '04 人物关系'],
      ['events', '05 人生经历'],
      ['timeline', '06 人生时间线'],
      ['writing', '08 传记写作'],
      ['information-sources', MODULE_LABELS['information-sources']],
    ]),
    nav('数据安全', [
      ['time-machine', MODULE_LABELS['time-machine']],
      ['archive', MODULE_LABELS.archive],
      ['trash', MODULE_LABELS.trash],
    ]),
  ], {
    'character-management': 'light', events: 'life', timeline: 'life',
    simulation: 'hidden', writing: 'biography', chat: 'hidden', relationships: 'life',
    personas: 'hidden',
  })
]

export const FALLBACK_MATRIX: ProductMatrix = {
  version: 'L2.1-fallback',
  products: FALLBACK_PRODUCTS,
  modules: Object.fromEntries(
    Object.entries(MODULE_LABELS).map(([key, label]) => [key, { label, page: key }]),
  ),
}

export function normalizeProduct(value: string | null | undefined): ProductKey {
  return value === 'literature' || value === 'companion' || value === 'diary' ? value : 'game'
}

export function getStoredProduct(): ProductKey {
  if (typeof window === 'undefined') return 'game'
  const fromUrl = new URLSearchParams(window.location.search).get('product')
  if (fromUrl) return normalizeProduct(fromUrl)
  return normalizeProduct(localStorage.getItem('ws.product'))
}

export function storeProduct(product: ProductKey) {
  try { localStorage.setItem('ws.product', product) } catch { /* ignore */ }
  try { sessionStorage.setItem('ws.productScene', product) } catch { /* ignore */ }
  const url = new URL(window.location.href)
  url.searchParams.set('product', product)
  window.history.replaceState(null, '', url.toString())
}

export function productByKey(products: ProductConfig[], key: ProductKey): ProductConfig {
  return products.find((item) => item.key === key) || FALLBACK_PRODUCTS.find((item) => item.key === key)!
}

export function allowedPage(config: ProductConfig, page: string): boolean {
  return config.allowed_modules.includes(page)
}
