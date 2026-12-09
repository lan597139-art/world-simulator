import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import type { ProductConfig, ProductKey } from '../../product/types'
import { PAGE_LABELS_EN } from '../../product/labels'

type Lang = 'zh' | 'en'

type NavItem = { page: string; label: string }

/**
 * 数据安全页（时光机 / 归档库 / 回收站）保留能力但不再占用顶部标签，
 * 用户明确要求删除「更多」溢出按钮，因此这些入口不进入主标签栏。
 */
const HIDDEN_PAGES = new Set(['time-machine', 'archive', 'trash'])

function cleanLabel(label: string) {
  return label.replace(/^\d+\s*/, '')
}

/** 需要先选中具体作品才开放的模块：共创入口已移除，保留社区与后续工作工具。 */
const WORK_GATED_MODULES = new Set(['world-community'])

function collectTabs(product: ProductKey, productConfig: ProductConfig, lang: Lang, worldSelected: boolean, workSelected: boolean): NavItem[] {
  const primaryNav: NavItem[] = []
  // 仅「创作中心」类产品（游戏 / 文学）存在作品 → 共创的工作链，需要按作品选中状态收口。
  const creationProduct = product === 'game' || product === 'literature'
  for (const [groupIndex, group] of productConfig.nav_groups.entries()) {
    // 未选中具体世界时，只保留「世界库」入口；选中世界后才出现人物管理 / 背景等下游工具。
    if (!worldSelected && groupIndex > 0) continue
    // 未选中具体作品时，隐藏「共创」及后续工作工具导航，仅保留背景与作品入口。
    if (creationProduct && !workSelected && (groupIndex > 1 || WORK_GATED_MODULES.has(group.items[0]?.module))) {
      if (groupIndex > 1) continue
    }
    for (const item of group.items) {
      if (creationProduct && !workSelected && WORK_GATED_MODULES.has(item.module)) continue
      // 世界种子编辑是世界层操作；作品内不重复出现该入口，避免与世界库入口叠加。
      if (workSelected && item.page === 'world-building') continue
      const page = item.page === 'overview' || (product === 'yunbao' && item.page === 'yunbao') ? 'workspace-home' : item.page
      if (page === 'workspace-home' || HIDDEN_PAGES.has(page)) continue
      if (primaryNav.some((row) => row.page === page)) continue
      const fallback = cleanLabel(item.label)
      primaryNav.push({ page, label: lang === 'zh' ? fallback : (PAGE_LABELS_EN[page as keyof typeof PAGE_LABELS_EN] || fallback) })
    }
  }
  return primaryNav
}

/** 「模拟与写作」合并为一个下拉：01 模拟运行 / 02 写作输出，避免重复占位。 */
const SIMULATION_OPTIONS: { page: string; zh: string; en: string }[] = [
  { page: 'simulation', zh: '模拟运行', en: 'Simulation' },
  { page: 'writing', zh: '写作输出', en: 'Writing' },
]

/** 下拉菜单宽度，用于靠右时回退定位。 */
const SIM_MENU_WIDTH = 138

/**
 * 「模拟与写作」下拉。
 *
 * 菜单通过 portal 挂到 body 并以 fixed 定位：内嵌标签栏（`.pw-tabs--inline`）
 * 是横向滚动容器，其 `overflow: auto` 会裁掉内部绝对定位的下拉，fixed +
 * portal 让菜单脱离该裁剪容器，点开后始终完整可见。
 */
function SimulationDropdown({ lang, activePage, onNavigate }: { lang: Lang; activePage: string; onNavigate: (page: string) => void }) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const measure = () => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    let left = rect.left
    if (left + SIM_MENU_WIDTH > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - SIM_MENU_WIDTH - 8)
    }
    setCoords({ left: Math.round(left), top: Math.round(rect.bottom + 5) })
  }

  useEffect(() => {
    if (!open) return
    measure()
    const onDocPointer = (event: MouseEvent) => {
      const target = event.target as Node
      if ((wrapRef.current && wrapRef.current.contains(target)) || (menuRef.current && menuRef.current.contains(target))) return
      setOpen(false)
    }
    const onResize = () => measure()
    document.addEventListener('mousedown', onDocPointer)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onResize, true)
    return () => {
      document.removeEventListener('mousedown', onDocPointer)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onResize, true)
    }
  }, [open])

  const active = activePage === 'simulation' || activePage === 'writing'

  return (
    <div className="pw-sim" ref={wrapRef}>
      <button
        type="button"
        ref={triggerRef}
        className={`pw-tab pw-sim-trigger${active ? ' active' : ''}${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        {lang === 'zh' ? '模拟与写作' : 'Simulation & Writing'}
        <ChevronDown size={12} />
      </button>
      {open && coords && createPortal(
        <div
          ref={menuRef}
          className="pw-sim-menu"
          role="listbox"
          aria-label={lang === 'zh' ? '模拟与写作' : 'Simulation & Writing'}
          style={{ position: 'fixed', left: coords.left, top: coords.top }}
        >
          {SIMULATION_OPTIONS.map((option) => (
            <button
              key={option.page}
              type="button"
              role="option"
              aria-selected={activePage === option.page}
              className={`pw-sim-item${activePage === option.page ? ' active' : ''}`}
              onClick={() => {
                onNavigate(option.page)
                setOpen(false)
              }}
            >
              <span>{lang === 'zh' ? option.zh : option.en}</span>
              {activePage === option.page && <Check size={12} />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  )
}

export default function ProductWorkspaceNav({
  lang,
  product,
  productConfig,
  activePage,
  error,
  onNavigate,
  inline = false,
  worldSelected = true,
  workSelected = true,
}: {
  lang: Lang
  product: ProductKey
  productConfig: ProductConfig
  activePage: string
  error?: string
  onNavigate: (page: string) => void
  /** 内联模式：嵌入顶栏，与面包屑合并为同一个顶部导航，不使用 sticky 包裹层。 */
  inline?: boolean
  /** 是否已选中具体世界；未选中时仅展示「世界库」入口。 */
  worldSelected?: boolean
  /** 是否已选中具体作品；创作中心未选中作品时仅展示背景与作品入口。 */
  workSelected?: boolean
}) {
  const primaryNav = collectTabs(product, productConfig, lang, worldSelected, workSelected)
  const isActive = (item: NavItem) =>
    activePage === item.page || (item.page === 'simulation' && activePage === 'writing')

  const tabs = (
    <nav className={`pw-tabs${inline ? ' pw-tabs--inline' : ''}`} aria-label={lang === 'zh' ? '产品模块' : 'Product modules'}>
      {primaryNav.map((item) =>
        item.page === 'simulation' ? (
          <SimulationDropdown key={item.page} lang={lang} activePage={activePage} onNavigate={onNavigate} />
        ) : (
          <button
            key={item.page}
            type="button"
            className={`pw-tab${isActive(item) ? ' active' : ''}`}
            onClick={() => onNavigate(item.page)}
            aria-current={isActive(item) ? 'page' : undefined}
          >
            {item.label}
          </button>
        ),
      )}
    </nav>
  )

  if (inline) {
    return tabs
  }

  return (
    <>
      <div className="pw-tabs-wrap">
        {tabs}
      </div>
      {error && <div className="pw-error" role="alert">{error}</div>}
    </>
  )
}
