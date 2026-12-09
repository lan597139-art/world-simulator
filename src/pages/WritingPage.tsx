import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Search } from 'lucide-react'
import type { CSSProperties, ReactNode, MouseEvent as ReactMouseEvent } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import type { Editor } from '@tiptap/core'
import type { DOMOutputSpec } from '@tiptap/pm/model'
import * as writingApi from '../api/writing'
import type { DraftItem, StoryItem, WritingToolPatch } from '../api/writing'
import { API_ORIGIN } from '../api/config'
import { recordMediaAsset, resolveMediaUrl, uploadMedia } from '../api/media'
import WritingToolbox from '../components/writing/WritingToolbox'
import type { ToolSelection } from '../components/writing/WritingToolbox'
import WritingSideAIChat from '../components/writing/WritingSideAIChat'
import WritingReview from '../components/writing/WritingReview'
import ForeshadowBoard from '../components/writing/ForeshadowBoard'
import WritingStats from '../components/writing/WritingStats'
import SensitiveWords from '../components/writing/SensitiveWords'
import VolumeTree from '../components/writing/VolumeTree'
import { TypewriterFocus } from '../editor/typewriter'
import { WRITING_FORMAT_EXTENSIONS } from '../components/writing/writingFormat'
import { saveLocalDraft } from '../services/localContent'
import { exportChaptersToDocx } from '../utils/docx'
import { addStoryToWork, listWorks, type CreativeWork } from '../api/creativeWorks'
import AddToWorkModal from '../components/creation-center/AddToWorkModal'
import { getWritingTree } from '../api/writingVolumes'
import type { WritingChapter, WritingVolume } from '../api/writingVolumes'
import '../styles/product-workspace.css'

const AlignedImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: 'center',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-align') || 'center',
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-align': attributes.align || 'center' }),
      },
    }
  },
  // 正文图片统一走 resolveMediaUrl：落库存相对路径，渲染时再拼当前后端域名，
  // 避免开发域名写进 HTML 后在线上无法加载。
  renderHTML(props: any): any {
    const attributes = props.HTMLAttributes
    const parent = (this as { parent?: { renderHTML?: (p: { node: Node; HTMLAttributes: Record<string, any> }) => unknown } }).parent
    if (parent?.renderHTML) {
      const rendered = parent.renderHTML(props)
      if (Array.isArray(rendered) && rendered.length >= 2) {
        const [tag, attrs, ...rest] = rendered as unknown as [string, Record<string, unknown>, ...unknown[]]
        return [tag, { ...attrs, src: resolveMediaUrl(String(attrs.src || '')) }, ...rest] as unknown as DOMOutputSpec
      }
      return rendered as unknown as DOMOutputSpec
    }
    return ['img', { ...attributes, src: resolveMediaUrl(String(attributes.src || '')) }] as unknown as DOMOutputSpec
  },
})

type Mode = 'architect' | 'explorer'
type ReviewTool = 'reader_sim' | 'release_check'
type SidebarTab = 'library' | 'extract' | 'toolbox' | 'ai'
type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

/** 章节状态：在手稿库中清晰展示，按章节持久化到本地。 */
type ChapterStatus = 'todo' | 'writing' | 'review' | 'done' | 'archived'

const API_BASE = `${API_ORIGIN}/api`

const card: CSSProperties = {
  boxSizing: 'border-box',
}

const inputStyle: CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '8px',
  border: '1px solid var(--card-border)',
  background: 'transparent',
  color: 'var(--text-main)',
  fontSize: '13px',
  outline: 'none',
}

const tinyBtn: CSSProperties = {
  padding: '5px 9px',
  borderRadius: '7px',
  border: '1px solid var(--card-border)',
  background: 'transparent',
  color: 'var(--text-main)',
  fontSize: '11px',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function textToHtml(text: string): string {
  const blocks = (text || '').replace(/\r\n/g, '\n').split(/\n{2,}/)
  return blocks
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('') || '<p></p>'
}

function contentToHtml(content: string): string {
  if (!content) return '<p></p>'
  if (/<(p|div|h[1-6]|ul|ol|li|blockquote|strong|em)[\s>]/i.test(content)) return content
  return textToHtml(content)
}

function stripHtml(value: string): string {
  const div = document.createElement('div')
  div.innerHTML = value || ''
  return (div.textContent || '').replace(/\u00a0/g, ' ').trim()
}

type DiffChunk = { type: 'same' | 'del' | 'add'; text: string }

function buildSimpleDiff(before: string, after: string): DiffChunk[] {
  const oldText = before || ''
  const newText = after || ''
  let prefix = 0
  const maxPrefix = Math.min(oldText.length, newText.length)
  while (prefix < maxPrefix && oldText[prefix] === newText[prefix]) prefix += 1
  let suffix = 0
  const maxSuffix = Math.min(oldText.length - prefix, newText.length - prefix)
  while (
    suffix < maxSuffix &&
    oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
  ) {
    suffix += 1
  }
  const chunks: DiffChunk[] = []
  if (prefix > 0) chunks.push({ type: 'same', text: oldText.slice(0, prefix) })
  const removed = oldText.slice(prefix, oldText.length - suffix)
  const added = newText.slice(prefix, newText.length - suffix)
  if (removed) chunks.push({ type: 'del', text: removed })
  if (added) chunks.push({ type: 'add', text: added })
  if (suffix > 0) chunks.push({ type: 'same', text: oldText.slice(oldText.length - suffix) })
  return chunks
}

function plainToInlineHtml(value: string): string {
  return escapeHtml(value || '').replace(/\r?\n/g, '<br>')
}

function fmtTime(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function Btn({
  children,
  onClick,
  kind = 'ghost',
  disabled,
  title,
  style,
}: {
  children: ReactNode
  onClick?: () => void
  kind?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  title?: string
  style?: CSSProperties
}) {
  const palette: CSSProperties =
    kind === 'primary'
      ? { background: 'var(--primary-color)', color: 'var(--primary-text)', border: '1px solid var(--primary-color)' }
      : kind === 'danger'
        ? { background: 'transparent', color: 'var(--danger-color)', border: '1px solid var(--danger-color)' }
        : { background: 'transparent', color: 'var(--text-main)', border: '1px solid var(--card-border)' }
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      style={{
        ...palette,
        padding: '7px 12px',
        borderRadius: '8px',
        fontSize: '12px',
        fontWeight: 600,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.45 : 1,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {children}
    </button>
  )
}

const DRAFT_LABELS: Record<DraftItem['entity_type'], string> = {
  character: '人物',
  location: '地点',
  event: '事件',
  organization: '组织',
  relationship: '关系',
}

/**
 * 正文版心宽度倍率：把正文容器横向加宽到原来的 1.3–1.6 倍区间，
 * 配合更少的左右留白，让每行文字更长，从而减少纵向滚动。
 */
const TYPE_AREA_WIDTH_FACTOR = 1.4

const EDITOR_CSS = `
.ws-editor {
  --wp-font-size: 17px;
  --wp-line-height: 1.95;
}
.ws-editor .ProseMirror {
  min-height: 420px;
  max-width: ${Math.round(980 * TYPE_AREA_WIDTH_FACTOR)}px;
  margin: 0 auto;
  outline: none;
  font-family: "Songti SC", "Noto Serif SC", Georgia, serif;
  font-size: var(--wp-font-size);
  line-height: var(--wp-line-height);
  color: var(--text-main);
  caret-color: var(--primary-color);
}
.wp-shell.is-wide .ws-editor .ProseMirror { max-width: none; }
.wp-shell.is-reading .ws-editor .ProseMirror { max-width: 760px; }
.ws-editor .ProseMirror p { margin: 0 0 1.05em; }
.ws-editor .ProseMirror h1, .ws-editor .ProseMirror h2, .ws-editor .ProseMirror h3 {
  font-family: "Songti SC", Georgia, serif;
  letter-spacing: 0.04em;
  margin: 1.4em 0 0.7em;
  line-height: 1.4;
}
.ws-editor .ProseMirror h1 { font-size: 26px; }
.ws-editor .ProseMirror h2 { font-size: 22px; }
.ws-editor .ProseMirror h3 { font-size: 18px; }
.ws-editor .ProseMirror blockquote {
  margin: 1.2em 0;
  padding: 0.2em 0 0.2em 1em;
  border-left: 3px solid var(--primary-color);
  color: var(--text-muted);
  font-style: italic;
}
.ws-editor .ProseMirror ul, .ws-editor .ProseMirror ol { padding-left: 1.5em; margin: 0 0 1em; }
.ws-editor .ProseMirror code {
  background: rgba(128,128,128,0.14);
  border-radius: 4px;
  padding: 0.1em 0.35em;
  font-size: 0.9em;
}
.ws-editor .ProseMirror p.is-editor-empty:first-child::before {
  content: attr(data-placeholder);
  float: left;
  color: var(--text-muted);
  opacity: 0.6;
  pointer-events: none;
  height: 0;
}
.ws-editor .ProseMirror ::selection { background: rgba(128,128,128,0.25); }

/* 非活动页面以静态版式呈现，与编辑器正文保持一致的排版。 */
.ws-page-static {
  width: 100%;
  min-height: 100%;
  font-family: "Songti SC", "Noto Serif SC", Georgia, serif;
  font-size: var(--wp-font-size);
  line-height: var(--wp-line-height);
  color: var(--text-main);
  outline: none;
}
.ws-page-static p { margin: 0 0 1.05em; }
.ws-page-static h1, .ws-page-static h2, .ws-page-static h3 {
  font-family: "Songti SC", Georgia, serif;
  letter-spacing: 0.04em;
  margin: 1.4em 0 0.7em;
  line-height: 1.4;
}
.ws-page-static h1 { font-size: 26px; }
.ws-page-static h2 { font-size: 22px; }
.ws-page-static h3 { font-size: 18px; }
.ws-page-static blockquote {
  margin: 1.2em 0;
  padding: 0.2em 0 0.2em 1em;
  border-left: 3px solid var(--primary-color);
  color: var(--text-muted);
  font-style: italic;
}
.ws-page-static ul, .ws-page-static ol { padding-left: 1.5em; margin: 0 0 1em; }
.ws-page-static code {
  background: rgba(128,128,128,0.14);
  border-radius: 4px;
  padding: 0.1em 0.35em;
  font-size: 0.9em;
}
.ws-page-static ::selection { background: rgba(128,128,128,0.25); }
`

const TOOLBAR_SELECT_STYLE: CSSProperties = {
  height: '18px',
  maxWidth: 96,
  padding: '0 5px',
  borderRadius: '6px',
  border: '1px solid var(--card-border)',
  background: 'transparent',
  color: 'var(--text-main)',
  fontSize: '10.5px',
  cursor: 'pointer',
}

const TOOLBAR_SEP: CSSProperties = { width: '1px', height: '16px', background: 'var(--card-border)', margin: '0 4px' }

/** 正文页面尺寸：以 mm 为单位，交由浏览器按纸张物理尺寸渲染（参考 WPS 页面设置）。 */
const PAGE_SIZES: { key: string; label: string; width: string; height: string; widthMm: number; heightMm: number }[] = [
  { key: 'a4', label: 'A4', width: '210mm', height: '297mm', widthMm: 210, heightMm: 297 },
  { key: 'a3', label: 'A3', width: '297mm', height: '420mm', widthMm: 297, heightMm: 420 },
  { key: 'a5', label: 'A5', width: '148mm', height: '210mm', widthMm: 148, heightMm: 210 },
  { key: 'b5', label: 'B5', width: '176mm', height: '250mm', widthMm: 176, heightMm: 250 },
  { key: '16k', label: '16 开', width: '185mm', height: '260mm', widthMm: 185, heightMm: 260 },
]

/** 96 DPI 下 1mm 对应的像素，用于把纸张毫米尺寸换算成可参与布局的像素。 */
const PX_PER_MM = 96 / 25.4

/** 多页视图中相邻纸张之间的间距（px）。 */
const PAGE_GAP_PX = 18

/** 多页视图模式：自适应 / 单页 / 双页 / 多页。 */
type PageLayout = 'auto' | 'single' | 'double' | 'multi'

const PAGE_LAYOUT_LABELS: Record<PageLayout, string> = {
  auto: '自适应',
  single: '单页',
  double: '双页',
  multi: '多页',
}

/** 页边距预设（单位 mm）。 */
const MARGIN_PRESETS: { key: string; label: string; top: number; right: number; bottom: number; left: number }[] = [
  { key: 'narrow', label: '窄', top: 12, right: 12, bottom: 12, left: 12 },
  { key: 'moderate', label: '适中', top: 20, right: 20, bottom: 20, left: 20 },
  { key: 'normal', label: '常规', top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  { key: 'wide', label: '宽', top: 31.8, right: 31.8, bottom: 31.8, left: 31.8 },
]

type PageMargin = { top: number; right: number; bottom: number; left: number }

const resolveMargin = (presetKey: string, custom: PageMargin | null): PageMargin =>
  custom || (MARGIN_PRESETS.find((item) => item.key === presetKey) || MARGIN_PRESETS[1])

const clampZoom = (value: number) => Math.min(200, Math.max(50, Math.round(value / 10) * 10))

/** 离散页面模型：写作正文按页面组织，数组顺序即页面顺序。 */
type WritingPage = { id: string; html: string }

/** 各视图模式允许的最大缩放（%），避免双页/多页放大后横向溢出裁切。 */
const LAYOUT_MAX_ZOOM: Record<PageLayout, number> = {
  auto: 200,
  single: 200,
  double: 150,
  multi: 110,
}

/** 生成页面唯一标识。 */
const newPageId = () => `wp-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`

/** 页面正文预览：取纯文本前若干字，用于页面列表。 */
const pagePreviewText = (html: string, limit = 18) => {
  const text = stripHtml(html).replace(/\s+/g, ' ').trim()
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

const MARGIN_SIDE_LABELS: Record<'top' | 'right' | 'bottom' | 'left', string> = {
  top: '上', right: '右', bottom: '下', left: '左',
}

/** 「更多格式」菜单内的候选小按钮样式。 */
const TOOL_CHIP: CSSProperties = {
  padding: '4px 7px', borderRadius: '6px', border: '1px solid var(--card-border)',
  background: 'transparent', color: 'var(--text-main)', fontSize: '11px', cursor: 'pointer',
}
const TOOL_CHIP_ON: CSSProperties = {
  ...TOOL_CHIP, border: '1px solid var(--primary-color)',
  background: 'rgba(124,109,237,0.14)', color: 'var(--primary-color)',
}

/** 自定义排版命令未被 useEditor 的泛型推断出来，统一走 any 链式调用。 */
const editorChain = (editor: Editor | null | undefined) => (editor as any)?.chain().focus()


export default function WritingPage({
  worldId,
  seedEventIds,
  productMode = 'narrative',
}: {
  worldId?: string
  seedEventIds?: string[]
  productMode?: string
}) {
  const [stories, setStories] = useState<StoryItem[]>([])
  const [current, setCurrent] = useState<StoryItem | null>(null)
  const [volumes, setVolumes] = useState<WritingVolume[]>([])
  const [treeChapters, setTreeChapters] = useState<WritingChapter[]>([])
  const [treeLoading, setTreeLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [imageBusy, setImageBusy] = useState(false)
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle')
  const [speechRate, setSpeechRate] = useState(() => Number(localStorage.getItem('ws.write.speechRate') || '1'))
  const [speechVoice, setSpeechVoice] = useState(() => localStorage.getItem('ws.write.speechVoice') || '')
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [words, setWords] = useState(0)
  const [events, setEvents] = useState<any[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [addToWorkOpen, setAddToWorkOpen] = useState(false)
  const [addToWorkWorks, setAddToWorkWorks] = useState<CreativeWork[]>([])
  const [addToWorkLoading, setAddToWorkLoading] = useState(false)
  const [selectedEventIds, setSelectedEventIds] = useState<string[]>([])
  const [direction, setDirection] = useState<string>(() => localStorage.getItem('ws.write.direction') || '')

  // 视角设置（模式 + 角色）
  const [perspectiveMode, setPerspectiveMode] = useState<string>(() => localStorage.getItem('ws.write.perspectiveMode') || 'third_limited');
  const [perspectiveChar, setPerspectiveChar] = useState<string>(() => localStorage.getItem('ws.write.perspectiveChar') || '');
  const [characters, setCharacters] = useState<any[]>([]);

  useEffect(() => { localStorage.setItem('ws.write.perspectiveMode', perspectiveMode); }, [perspectiveMode]);
  useEffect(() => { localStorage.setItem('ws.write.perspectiveChar', perspectiveChar); }, [perspectiveChar]);

  useEffect(() => {
    if (!worldId) return;
    fetch(`${API_BASE}/characters?world_id=${worldId}`)
      .then(res => res.json())
      .then(data => setCharacters(Array.isArray(data) ? data : []))
      .catch(console.error);
  }, [worldId]);

  const buildPerspectiveString = () => {
    if (perspectiveMode === 'third_omniscient') return '第三人称全知（上帝视角）';
    if (perspectiveMode === 'ensemble') return '群像多视角（多角色切换）';
    const charName = perspectiveChar || '主导人物';
    if (perspectiveMode === 'first_person') return `第一人称（代入 ${charName}）`;
    return `第三人称限知（跟随 ${charName}）`;
  };

  const [generating, setGenerating] = useState(false)
  const [generatingText, setGeneratingText] = useState('')
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('library')
  const [drafts, setDrafts] = useState<DraftItem[]>([])
  const [analyzing, setAnalyzing] = useState(false)
  const [approvingId, setApprovingId] = useState('')
  const [bulkApproving, setBulkApproving] = useState(false)
  const [runsByEvent, setRunsByEvent] = useState<Record<string, any[]>>({})
  useEffect(() => { localStorage.setItem('ws.write.direction', direction) }, [direction])
  
  const [assist, setAssist] = useState<{ label: string; preview: string } | null>(null)
  const [assistDiff, setAssistDiff] = useState<{ label: string; from: number; to: number; before: string; after: string } | null>(null)
  const [toast, setToast] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [modeBusy, setModeBusy] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(true)
  const [assistantOpen, setAssistantOpen] = useState(true)
  const [focusMode, setFocusMode] = useState(false)
  const [typewriterMode, setTypewriterMode] = useState(() => localStorage.getItem('ws.write.typewriter') === '1')
  const [immersiveMode, setImmersiveMode] = useState(false)
  const [wideEdit, setWideEdit] = useState(false)
  const [readingMode, setReadingMode] = useState(false)
  // 正文页面：纸张尺寸、页边距与缩放（参考 WPS 页面设置）。
  const [pageSizeKey, setPageSizeKey] = useState<string>(() => localStorage.getItem('ws.write.pageSize') || 'a4')
  const [marginPreset, setMarginPreset] = useState<string>(() => localStorage.getItem('ws.write.marginPreset') || 'moderate')
  const [customMargin, setCustomMargin] = useState<PageMargin | null>(null)
  const [zoom, setZoom] = useState<number>(() => {
    const raw = Number(localStorage.getItem('ws.write.zoom'))
    return Number.isFinite(raw) && raw > 0 ? clampZoom(raw) : 100
  })
  const [pageLayout, setPageLayout] = useState<PageLayout>(() => {
    const raw = localStorage.getItem('ws.write.pageLayout') as PageLayout | null
    return raw === 'single' || raw === 'double' || raw === 'multi' ? raw : 'auto'
  })
  // 离散页面：章节内所有页面及当前编辑页面。
  const [pages, setPages] = useState<WritingPage[]>([])
  const [activePageId, setActivePageId] = useState('')
  const [scrollWidth, setScrollWidth] = useState(0)
  const [toolbarFont, setToolbarFont] = useState('')
  const [toolbarSize, setToolbarSize] = useState('')
  const [toolbarLineHeight, setToolbarLineHeight] = useState('')
  const [toolbarBefore, setToolbarBefore] = useState('')
  const [toolbarAfter, setToolbarAfter] = useState('')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [chapterStatuses, setChapterStatuses] = useState<Record<string, ChapterStatus>>(() => {
    try {
      const raw = localStorage.getItem('ws.write.chapterStatus')
      return raw ? (JSON.parse(raw) as Record<string, ChapterStatus>) : {}
    } catch {
      return {}
    }
  })
  const [paletteQuery, setPaletteQuery] = useState('')
  const [statsOpen, setStatsOpen] = useState(false)
  const [sensitiveOpen, setSensitiveOpen] = useState(false)
  const [hoverCard, setHoverCard] = useState<{ x: number; y: number; name: string; kind: string; summary: string } | null>(null)
  const [locations, setLocations] = useState<any[]>([])
  const [reviewTool, setReviewTool] = useState<ReviewTool | null>(null)
  const [foreshadowOpen, setForeshadowOpen] = useState(false)
  const [foreshadowSeed, setForeshadowSeed] = useState('')
  const [contextOptions, setContextOptions] = useState(() => {
    try {
      const raw = localStorage.getItem('ws.write.context')
      if (!raw) return { characters: true, events: true, previous: true, world: true }
      const parsed = JSON.parse(raw)
      return {
        characters: parsed.characters !== false,
        events: parsed.events !== false,
        previous: parsed.previous !== false,
        world: parsed.world !== false,
      }
    } catch {
      return { characters: true, events: true, previous: true, world: true }
    }
  })
  useEffect(() => { localStorage.setItem('ws.write.context', JSON.stringify(contextOptions)) }, [contextOptions])
  useEffect(() => { localStorage.setItem('ws.write.typewriter', typewriterMode ? '1' : '0') }, [typewriterMode])
  useEffect(() => { localStorage.setItem('ws.write.chapterStatus', JSON.stringify(chapterStatuses)) }, [chapterStatuses])
  useEffect(() => { localStorage.setItem('ws.write.pageSize', pageSizeKey) }, [pageSizeKey])
  useEffect(() => { localStorage.setItem('ws.write.marginPreset', marginPreset) }, [marginPreset])
  useEffect(() => { localStorage.setItem('ws.write.zoom', String(zoom)) }, [zoom])
  useEffect(() => { localStorage.setItem('ws.write.pageLayout', pageLayout) }, [pageLayout])

  // 正文页面：当前纸张、边距、缩放与多页布局（参考 WPS 页面设置）。
  const activePageSize = PAGE_SIZES.find((item) => item.key === pageSizeKey) || PAGE_SIZES[0]
  const activeMargin = resolveMargin(marginPreset, customMargin)
  // 纸张在屏幕上的像素宽度 / 高度（未乘缩放，缩放统一作用在多页容器 .ws-pages 上）。
  // 宽度再乘版心倍率，把正文容器横向加宽；高度保持纸张原比例，避免页面被拉得过高。
  const pageWidthPx = activePageSize.widthMm * PX_PER_MM * TYPE_AREA_WIDTH_FACTOR
  const pageHeightPx = activePageSize.heightMm * PX_PER_MM
  // 页边距按纸张毫米换算成像素（随容器缩放一起放大，保证文字与页边比例一致）。
  const pageMarginPx = (mm: number) => mm * PX_PER_MM
  const pagePadding = `${pageMarginPx(activeMargin.top)}px ${pageMarginPx(activeMargin.right)}px ${pageMarginPx(activeMargin.bottom)}px ${pageMarginPx(activeMargin.left)}px`

  // 多页视图：自适应按可用宽度自动排布；手动模式固定每行页数（单 / 双 / 多）。
  const manualColumns = pageLayout === 'single' ? 1 : pageLayout === 'double' ? 2 : pageLayout === 'multi' ? 3 : 0

  // 自适应宽度：测量正文滚动区可用宽度，算出当前每行页数下恰好放下的缩放，
  // 与布局上限共同约束生效缩放；双页总宽超过窗口时自动降低缩放，避免横向裁切。
  const layoutRowWidth = manualColumns > 0
    ? manualColumns * pageWidthPx + (manualColumns - 1) * PAGE_GAP_PX
    : 0
  const availableWidth = scrollWidth > 0 ? scrollWidth - 28 : 0
  // 自适应宽度只约束多列布局（双页/多页）：总宽超过窗口时自动降低缩放；
  // 单页与自适应布局不缩小，超出部分由横向滚动条承载，避免正文被裁切。
  const fitZoom = manualColumns > 1 && availableWidth > 0
    ? clampZoom(Math.floor((availableWidth / layoutRowWidth) * 100))
    : 200
  const effectiveZoom = Math.min(zoom, fitZoom, LAYOUT_MAX_ZOOM[pageLayout])
  const effectiveZoomRatio = effectiveZoom / 100

  // 多页容器用 flex 排布离散页面，缩放统一作用在容器上；自适应时把布局宽度设为
  // 100% / 缩放，使渲染宽度恰好填满可用区域，浏览器据此按缩放后的纸张宽度自动排布。
  const pagesStyle: CSSProperties = {
    zoom: effectiveZoomRatio,
    display: 'flex',
    flexWrap: 'wrap',
    gap: `${PAGE_GAP_PX}px`,
    justifyContent: 'safe center',
    alignItems: 'flex-start',
    ...(manualColumns > 0
      ? { width: `${manualColumns * pageWidthPx + (manualColumns - 1) * PAGE_GAP_PX}px` }
      : { width: `calc(100% / ${effectiveZoomRatio})` }),
  }

  // 缩放：受布局上限与自适应宽度约束；放大到当前多页布局放不下时自动切到单页。
  const zoomIn = useCallback(() => {
    const next = clampZoom(zoom + 10)
    if (pageLayout !== 'single' && (next > LAYOUT_MAX_ZOOM[pageLayout] || next > fitZoom)) {
      setPageLayout('single')
      setToast('当前多页空间不足，已切换为单页显示')
    }
    setZoom(next)
  }, [zoom, pageLayout, fitZoom])
  const zoomOut = useCallback(() => setZoom((value) => clampZoom(value - 10)), [])
  const chooseLayout = (key: PageLayout) => {
    setPageLayout(key)
    if (key !== 'single' && zoom > LAYOUT_MAX_ZOOM[key]) {
      setZoom(LAYOUT_MAX_ZOOM[key])
    }
  }

  // ---- 页面管理：新建、前后插入、排序、删除、切换 ----
  const activePageIndex = pages.findIndex((page) => page.id === activePageId)

  const addBlankPage = () => {
    const id = newPageId()
    setPages((prev) => [...prev, { id, html: '<p></p>' }])
    setActivePageId(id)
  }

  const insertPageBefore = () => {
    const id = newPageId()
    setPages((prev) => {
      const index = prev.findIndex((page) => page.id === activePageId)
      const next = [...prev]
      next.splice(index < 0 ? prev.length : index, 0, { id, html: '<p></p>' })
      return next
    })
    setActivePageId(id)
  }

  const insertPageAfter = () => {
    const id = newPageId()
    setPages((prev) => {
      const index = prev.findIndex((page) => page.id === activePageId)
      const next = [...prev]
      next.splice(index < 0 ? prev.length : index + 1, 0, { id, html: '<p></p>' })
      return next
    })
    setActivePageId(id)
  }

  const moveActivePage = (direction: -1 | 1) => {
    setPages((prev) => {
      const index = prev.findIndex((page) => page.id === activePageId)
      const target = index + direction
      if (index < 0 || target < 0 || target >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      return next
    })
  }

  const deletePage = (id?: string) => {
    const target = id || activePageId
    const index = pages.findIndex((page) => page.id === target)
    if (index < 0 || pages.length <= 1) return
    const next = pages.filter((page) => page.id !== target)
    setPages(next)
    if (target === activePageId) {
      const nextActive = next[Math.min(index, next.length - 1)]
      if (nextActive) setActivePageId(nextActive.id)
    }
  }

  // 侧栏统一入口：展开面板并切换到指定标签。
  const openSidebar = (tab?: SidebarTab) => {
    if (tab) setSidebarTab(tab)
    setAssistantOpen(true)
  }

  useEffect(() => {
    if (!worldId) {
      setLocations([])
      return
    }
    let cancelled = false
    fetch(`${API_BASE}/locations?world_id=${encodeURIComponent(worldId)}`)
      .then((res) => res.json())
      .then((rows) => {
        if (!cancelled) setLocations(Array.isArray(rows) ? rows : [])
      })
      .catch(() => {
        if (!cancelled) setLocations([])
      })
    return () => { cancelled = true }
  }, [worldId])

  useEffect(() => {
    setAssistDiff(null)
    setHoverCard(null)
  }, [current?.id])

  useEffect(() => {
    if (words <= 0) return
    try {
      const key = new Date().toISOString().slice(0, 10)
      const raw = localStorage.getItem('ws.write.daily')
      const parsed = raw ? JSON.parse(raw) : {}
      const daily = parsed && typeof parsed === 'object' ? parsed : {}
      daily[key] = Math.max(Number(daily[key] || 0), words)
      localStorage.setItem('ws.write.daily', JSON.stringify(daily))
    } catch {
      /* stats is a local nicety; ignore quota/private mode */
    }
  }, [words])

  const currentRef = useRef<StoryItem | null>(null)
  const editorRef = useRef<Editor | null>(null)
  const latestHtml = useRef('')
  const latestText = useRef('')
  const dirtyRef = useRef(false)
  const suppressRef = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectionRange = useRef<{ from: number; to: number } | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  // 离散页面：pagesRef 保存最新页面内容，切换页面时同步编辑器；activePageIdRef 供编辑器回写。
  const pagesRef = useRef<WritingPage[]>([])
  const activePageIdRef = useRef('')
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    currentRef.current = current
  }, [current])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 3200)
    return () => clearTimeout(timer)
  }, [toast])

  const saveCurrent = useCallback(async () => {
    const story = currentRef.current
    if (!story) return
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    setSaveState('saving')
    // 页面是正文的权威结构：按页面顺序拼接 content，并逐页生成纯文本。
    const pageList = pagesRef.current.map((page) => ({ id: page.id, html: page.html }))
    const content = pageList.map((page) => page.html).join('')
    const plainText = pageList.map((page) => stripHtml(page.html)).filter(Boolean).join('\n\n')
    // 先落本地 IndexedDB（按当前账号隔离），后端失败时草稿仍然存在。
    void saveLocalDraft({
      id: `story:${story.id}`,
      kind: 'story',
      worldId: story.world_id || '',
      title: story.title || '未命名章节',
      payload: {
        storyId: story.id,
        title: story.title,
        content,
        plainText,
        savedAt: new Date().toISOString(),
      },
    }).catch(() => { /* 本地空间不足时不影响在线保存 */ })
    try {
      const updated = await writingApi.updateStory(story.id, {
        title: story.title,
        content,
        pages: pageList,
        plain_text: plainText,
      })
      setCurrent((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev))
      setStories((prev) => prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)))
      dirtyRef.current = false
      setSaveState('saved')
      setWords(updated.word_count || 0)
    } catch (error: any) {
      setSaveState('error')
      setToast(String(error.message || error))
    }
  }, [])

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      void saveCurrent()
    }, 800)
  }, [saveCurrent])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      ...WRITING_FORMAT_EXTENSIONS,
      Placeholder.configure({
        placeholder: '从这里开始写。可以是一句对白、一个场景，或一段还没想好去哪里的开头……',
      }),
      AlignedImage.configure({ inline: false, allowBase64: false, HTMLAttributes: { class: 'ws-inline-image' } }),
      TypewriterFocus,
    ],
    content: '<p></p>',
    editorProps: {
      attributes: { class: 'ws-prose' },
    },
    onUpdate: ({ editor: instance }) => {
      if (suppressRef.current) return
      const html = instance.getHTML()
      const text = instance.getText({ blockSeparator: '\n' })
      latestHtml.current = html
      latestText.current = text
      setWords((text.match(/[\u4e00-\u9fff]|[A-Za-z0-9]+/g) || []).length)
      dirtyRef.current = true
      setSaveState('dirty')
      const pageId = activePageIdRef.current
      if (pageId) {
        setPages((prev) => prev.map((page) => (page.id === pageId ? { ...page, html } : page)))
      }
      scheduleSave()
    },
  })

  useEffect(() => {
    editorRef.current = editor || null
  }, [editor])

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const loadVoices = () => setVoices(window.speechSynthesis.getVoices().filter((voice) => /^zh|cmn|Chinese/i.test(`${voice.lang} ${voice.name}`)))
    loadVoices()
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices)
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices)
      window.speechSynthesis.cancel()
    }
  }, [])

  useEffect(() => { localStorage.setItem('ws.write.speechRate', String(speechRate)) }, [speechRate])
  useEffect(() => { localStorage.setItem('ws.write.speechVoice', speechVoice) }, [speechVoice])

  const stopReading = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    setSpeechState('idle')
  }

  const readAloud = () => {
    if (!('speechSynthesis' in window) || !editor) return
    if (speechState === 'playing') {
      window.speechSynthesis.pause()
      setSpeechState('paused')
      return
    }
    if (speechState === 'paused') {
      window.speechSynthesis.resume()
      setSpeechState('playing')
      return
    }
    const { from, to } = editor.state.selection
    const selected = from !== to ? editor.state.doc.textBetween(from, to, '\n') : ''
    const text = (selected || editor.getText()).trim()
    if (!text) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 30000))
    utterance.lang = 'zh-CN'
    utterance.rate = speechRate
    const voice = voices.find((item) => item.name === speechVoice)
    if (voice) utterance.voice = voice
    utterance.onend = () => setSpeechState('idle')
    utterance.onerror = () => setSpeechState('idle')
    window.speechSynthesis.speak(utterance)
    setSpeechState('playing')
  }

  /**
   * BUG-6：编号列表支持多级编号样式与起始数字。
   * TipTap 的 orderedList 节点带 start / type 属性，这里在切换或更新时写回。
   */
  const applyOrderedList = (type: string | null, start: number) => {
    const chain = editorChain(editor)
    if (!chain) return
    const attrs = { type, start }
    if (editor?.isActive('orderedList')) {
      chain.updateAttributes('orderedList', attrs).run()
    } else {
      chain.toggleOrderedList().updateAttributes('orderedList', attrs).run()
    }
  }

  const orderedListAttrs = ((editor?.getAttributes('orderedList') || {}) as { start?: number; type?: string | null })
  const orderedListStart = Number(orderedListAttrs.start) > 0 ? Number(orderedListAttrs.start) : 1
  const orderedListType = orderedListAttrs.type ?? null

  const insertImages = useCallback(async (files: File[]) => {
    if (!editor) return
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (!images.length) return
    setImageBusy(true)
    try {
      for (const file of images) {
        const uploaded = await uploadMedia(file)
        editor.chain().focus().setImage({ src: resolveMediaUrl(uploaded.file_url), alt: file.name.replace(/\.[^.]+$/, '') }).run()
        await recordMediaAsset({
          title: `正文插图 · ${file.name.replace(/\.[^.]+$/, '')}`,
          fileUrl: uploaded.file_url,
          mimeType: uploaded.mime_type,
          fileSize: uploaded.file_size,
          description: '写作正文插图',
        }).catch(() => undefined)
      }
      setToast(images.length > 1 ? `已插入 ${images.length} 张图片` : '图片已插入正文')
    } catch (error: any) {
      setToast(String(error?.message || error))
    } finally {
      setImageBusy(false)
    }
  }, [editor])

  const setImageAlign = (align: 'left' | 'center' | 'right') => {
    if (!editor?.isActive('image')) { setToast('先点选正文里的图片'); return }
    editor.chain().focus().updateAttributes('image', { align }).run()
  }

  const editImageCaption = () => {
    if (!editor?.isActive('image')) { setToast('先点选正文里的图片'); return }
    const currentAlt = String(editor.getAttributes('image').alt || '')
    const next = window.prompt('图片说明（图注）', currentAlt)
    if (next === null) return
    editor.chain().focus().updateAttributes('image', { alt: next.trim() }).run()
  }

  const loadDrafts = useCallback(async (storyId: string) => {
    try {
      setDrafts(await writingApi.listStoryDrafts(storyId, 'all'))
    } catch (error) {
      console.warn('草稿加载失败', error)
    }
  }, [])

  const loadTree = useCallback(async () => {
    if (!worldId) {
      setVolumes([])
      setTreeChapters([])
      return
    }
    setTreeLoading(true)
    try {
      const tree = await getWritingTree(worldId)
      setVolumes(Array.isArray(tree.volumes) ? tree.volumes : [])
      setTreeChapters(Array.isArray(tree.chapters) ? tree.chapters : [])
    } catch {
      // 卷章目录是增强能力；旧后端未迁移时不影响正文编辑。
      setVolumes([])
      setTreeChapters([])
    } finally {
      setTreeLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  const loadStories = useCallback(async () => {
    setLoading(true)
    try {
      const [rows, eventRows] = await Promise.all([
        writingApi.listStories(worldId),
        fetch(`${API_BASE}/events${worldId ? `?world_id=${worldId}` : ''}`).then((res) => res.json()),
      ])
      setStories(Array.isArray(rows) ? rows : [])
      setEvents(Array.isArray(eventRows) ? eventRows : [])
      const first = Array.isArray(rows) && rows.length > 0 ? rows[0] : null
      setCurrent(first)
      if (first) {
        setWords(first.word_count || 0)
        void loadDrafts(first.id)
      } else {
        setDrafts([])
      }
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setLoading(false)
    }
  }, [worldId, loadDrafts])

  useEffect(() => {
    setCurrent(null)
    setDrafts([])
    void loadStories()
  }, [loadStories])

  useEffect(() => {
    if (!seedEventIds || seedEventIds.length === 0) return
    setSelectedEventIds(seedEventIds)
    setModalOpen(true)
  }, [seedEventIds?.join(',')])

  // 章节切换：把章节内容装配为离散页面（优先使用后端 pages，缺失时回退为单页正文）。
  useEffect(() => {
    const story = currentRef.current
    if (!story) {
      setPages([])
      setActivePageId('')
      return
    }
    const raw = story.pages
    let next: WritingPage[]
    if (Array.isArray(raw) && raw.length > 0) {
      next = raw.map((page) => ({ id: page.id || newPageId(), html: page.html || '' }))
    } else {
      next = [{ id: newPageId(), html: contentToHtml(story.content) }]
    }
    setPages(next)
    setActivePageId(next[0].id)
    setWords(story.word_count || 0)
  }, [current?.id])

  // 页面内容镜像：布局阶段同步，保证切换页面时编辑器读到的是最新页面内容。
  useLayoutEffect(() => {
    pagesRef.current = pages
  }, [pages])

  // 切换页面时把当前页面内容装入编辑器（布局阶段同步，避免闪现上一页内容）。
  useLayoutEffect(() => {
    activePageIdRef.current = activePageId
    if (!editor || !activePageId) return
    const page = pagesRef.current.find((item) => item.id === activePageId)
    suppressRef.current = true
    editor.commands.setContent(page?.html || '<p></p>', { emitUpdate: false })
    suppressRef.current = false
    latestHtml.current = editor.getHTML()
    latestText.current = editor.getText({ blockSeparator: '\n' })
    setWords((latestText.current.match(/[\u4e00-\u9fff]|[A-Za-z0-9]+/g) || []).length)
    dirtyRef.current = false
    setSaveState('saved')
  }, [editor, activePageId])

  // 测量正文滚动区可用宽度，用于自适应宽度下计算可放下当前每行页数的最大缩放。
  // 依赖 current?.id：正文区在章节加载后才挂载，挂载时重新测量并建立观察。
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const update = () => setScrollWidth(el.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [current?.id])

  useEffect(() => {
    if (!current) {
      setRunsByEvent({})
      return
    }
    const ids = current.source_event_ids || []
    if (ids.length === 0) {
      setRunsByEvent({})
      return
    }
    let cancelled = false
    Promise.all(
      ids.map((id) =>
        fetch(`${API_BASE}/simulations/${id}`)
          .then((res) => (res.ok ? res.json() : []))
          .catch(() => [])
      )
    ).then((groups) => {
      if (cancelled) return
      const map: Record<string, any[]> = {}
      ids.forEach((id, index) => {
        map[id] = Array.isArray(groups[index]) ? groups[index] : []
      })
      setRunsByEvent(map)
    })
    return () => {
      cancelled = true
    }
  }, [current?.id, current?.source_event_ids?.join(',')])

  useEffect(() => {
    if (!current) return
    void loadDrafts(current.id)
  }, [current?.id, loadDrafts])

  const selectStory = async (story: StoryItem) => {
    if (currentRef.current?.id === story.id) return
    if (currentRef.current && dirtyRef.current) await saveCurrent()
    setCurrent(story)
    setWords(story.word_count || 0)
  }

  const handleEditorHover = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!editor || event.buttons !== 0) {
      setHoverCard(null)
      return
    }
    let caret = (document as any).caretRangeFromPoint?.(event.clientX, event.clientY) as Range | null
    if (!caret) {
      const position = (document as any).caretPositionFromPoint?.(event.clientX, event.clientY)
      if (position?.offsetNode) {
        caret = document.createRange()
        caret.setStart(position.offsetNode, position.offset)
        caret.collapse(true)
      }
    }
    if (!caret || caret.startContainer.nodeType !== Node.TEXT_NODE) {
      setHoverCard(null)
      return
    }
    const node = caret.startContainer
    const full = node.textContent || ''
    const offset = caret.startOffset
    const windowText = full.slice(Math.max(0, offset - 24), Math.min(full.length, offset + 24))
    if (!windowText.trim()) {
      setHoverCard(null)
      return
    }
    const entities: Array<{ name: string; kind: string; summary: string }> = [
      ...characters.map((character: any) => ({
        name: String(character.name || ''),
        kind: '人物',
        summary: String(character.basic_profile?.identity || character.basic_profile?.appearance || character.description || '人物设定'),
      })),
      ...events.map((item: any) => ({
        name: String(item.name || ''),
        kind: '事件',
        summary: String(item.description || item.summary || '事件'),
      })),
      ...locations.map((item: any) => ({
        name: String(item.name || ''),
        kind: '地点',
        summary: String(item.description || item.summary || '地点'),
      })),
    ].filter((item) => item.name.length >= 2)
    const found = entities
      .filter((item) => windowText.includes(item.name))
      .sort((a, b) => b.name.length - a.name.length)[0]
    if (!found) {
      setHoverCard(null)
      return
    }
    setHoverCard({
      x: Math.min(event.clientX + 14, window.innerWidth - 260),
      y: Math.min(event.clientY + 18, window.innerHeight - 180),
      name: found.name,
      kind: found.kind,
      summary: found.summary.slice(0, 220),
    })
  }

  const createBlank = async (volumeId?: string) => {
    if (!worldId) {
      setToast('请先进入一个世界')
      return
    }
    try {
      if (currentRef.current && dirtyRef.current) await saveCurrent()
      const story = await writingApi.createStory({
        world_id: worldId,
        title: `第 ${(volumeId ? treeChapters.filter((chapter) => chapter.volume_id === volumeId).length : treeChapters.length) + 1} 章`,
        mode: 'explorer',
        content: '<p></p>',
        plain_text: '',
        ...(volumeId ? { volume_id: volumeId } : {}),
      })
      setStories((prev) => [story, ...prev])
      setCurrent(story)
      void loadTree()
      setToast(volumeId ? '章节已加入本卷，直接开始写' : '空白章节已创建，直接开始写')
    } catch (error: any) {
      setToast(String(error.message || error))
    }
  }

  const generateStory = async () => {
    if (!worldId) {
      setToast('请先进入一个世界')
      return
    }
    setModalOpen(false)
    setGenerating(true)
    setGeneratingText('')
    const effectiveEventIds = selectedEventIds.length > 0 ? selectedEventIds : events.slice(0, 5).map((event) => event.id)
    try {
      if (currentRef.current && dirtyRef.current) await saveCurrent()
      const full = await writingApi.streamGenerate(
        {
          world_id: worldId,
          event_ids: effectiveEventIds,
          user_direction: direction,
          perspective: buildPerspectiveString(),
          story_id: currentRef.current?.id,
          context_options: contextOptions,
        },
        (chunk) => setGeneratingText((prev) => prev + chunk)
      )
      if (!full.trim() || full.trim().length < 80 || full.includes('[生成中断')) {
        throw new Error(full.replace('[生成中断', '').trim() || 'AI 没有返回正文，请检查模型额度后重试')
      }
      const chosen = events.filter((event) => effectiveEventIds.includes(event.id))
      const title = chosen[0]?.name ? `推演 · ${chosen[0].name}` : `推演章节 ${stories.length + 1}`
      const story = await writingApi.createStory({
        world_id: worldId,
        title,
        content: textToHtml(full),
        plain_text: full,
        mode: 'architect',
        source_event_ids: effectiveEventIds,
      })
      setStories((prev) => [story, ...prev])
      setCurrent(story)
      setWords(story.word_count || 0)
      void loadTree()
      setToast('推演正文已生成，已自动存入手稿库')
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setGenerating(false)
      setGeneratingText('')
    }
  }

  const changeMode = async (mode: Mode) => {
    if (!current || mode === current.mode) return
    setModeBusy(true)
    try {
      const updated = await writingApi.updateStory(current.id, { mode })
      setCurrent(updated)
      setStories((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      setToast(mode === 'architect' ? '已切换到架构师模式' : '已切换到探险家模式')
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setModeBusy(false)
    }
  }

  const openReview = async (tool: ReviewTool) => {
    if (!current) {
      setToast('先打开一章再检查')
      return
    }
    if (dirtyRef.current) await saveCurrent()
    setReviewTool(tool)
  }

  const analyzeCurrent = async (targetTypes?: string[]) => {
    if (!current) return
    if (dirtyRef.current) await saveCurrent()
    setAnalyzing(true)
    try {
      if (targetTypes && selectionRange.current) {
        const { from, to } = selectionRange.current
        const text = editorRef.current?.state.doc.textBetween(from, to, '\n').trim() || ''
        if (!text) throw new Error('选区为空')
        const result = await writingApi.analyzeStory(current.id, { text, target_types: targetTypes })
        const suffix = result.engine === 'heuristic' ? '（AI 不可用，已改用规则抽取）' : ''
        setToast(result.count > 0 ? `已提取 ${result.count} 条草稿${suffix}，等待你入库细化` : '没有发现新的素材（可能已存在同名实体）')
      } else {
        const result = await writingApi.analyzeStory(current.id, {})
        const suffix = result.engine === 'heuristic' ? '（AI 不可用，已改用规则抽取）' : ''
        setToast(result.count > 0 ? `已解析本章，提取 ${result.count} 条草稿${suffix}` : '本章没有发现新的素材')
      }
      await loadDrafts(current.id)
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setAnalyzing(false)
      selectionRange.current = null
    }
  }

  const runAssist = useCallback(async (action: 'polish' | 'expand' | 'dialogue') => {
    const instance = editorRef.current
    if (!instance) return
    const { from, to } = instance.state.selection
    if (from === to) {
      setToast('请先选中一段文字')
      return
    }
    const raw = instance.state.doc.textBetween(from, to, '\n')
    const text = raw.trim()
    if (!text) {
      setToast('请先选中一段文字')
      return
    }
    const label = action === 'polish' ? 'AI 润色' : action === 'expand' ? 'AI 扩写' : '生成对白'
    setAssistDiff(null)
    setAssist({ label, preview: '' })
    try {
      const full = await writingApi.streamAssist(
        {
          action,
          text,
          context: instance.getText({ blockSeparator: '\n' }).slice(0, 2400),
        },
        (chunk) => setAssist((prev) => (prev ? { ...prev, preview: prev.preview + chunk } : prev))
      )
      if (full.startsWith('\n[AI')) {
        setToast(full.trim())
      } else {
        setAssistDiff({ label, from, to, before: raw, after: full.trim() })
        setToast(`${label}已生成，先在下方对比再决定是否替换`)
      }
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setAssist(null)
    }
  }, [])

  const applyAssistDiff = () => {
    const instance = editorRef.current
    if (!instance || !assistDiff) return
    const selected = instance.state.doc.textBetween(assistDiff.from, assistDiff.to, '\n')
    if (selected !== assistDiff.before) {
      setToast('选区已变化，请重新生成，避免覆盖你刚写的内容')
      setAssistDiff(null)
      return
    }
    instance.chain().focus().insertContentAt(
      { from: assistDiff.from, to: assistDiff.to },
      plainToInlineHtml(assistDiff.after),
    ).run()
    setAssistDiff(null)
    setToast(`${assistDiff.label}已应用，可继续修改`)
  }

  const getToolSelection = useCallback((): ToolSelection | null => {
    const instance = editorRef.current
    if (!instance) return null
    const { from, to, empty } = instance.state.selection
    if (empty || from === to) return null
    const text = instance.state.doc.textBetween(from, to, '\n').trim()
    if (!text) return null
    return { from, to, text }
  }, [])

  const applyToolPatch = useCallback((patch: WritingToolPatch, range: ToolSelection): ToolSelection | null => {
    const instance = editorRef.current
    if (!instance) return null
    const docSize = instance.state.doc.content.size
    if (range.to > docSize) {
      setToast('正文已经变化，请重新选中文字后再诊断')
      return null
    }
    const selected = instance.state.doc.textBetween(range.from, range.to, '\n')
    const index = selected.indexOf(patch.before)
    if (index < 0) {
      setToast('原文已变化，找不到要替换的句子，请重新分析')
      return null
    }

    const start = range.from + index
    const end = start + patch.before.length
    const beforeLength = patch.before.length
    const afterLength = patch.after.length

    if (patch.operation === '删除') {
      instance.chain().focus().deleteRange({ from: start, to: end }).run()
      const newTo = Math.max(range.from, Math.min(range.to - beforeLength, instance.state.doc.content.size))
      return { ...range, to: newTo, text: instance.state.doc.textBetween(range.from, newTo, '\n').trim() }
    }

    if (patch.operation === '增加') {
      instance.chain().focus().insertContentAt(end, patch.after).run()
      const newTo = Math.min(range.to + afterLength, instance.state.doc.content.size)
      return { ...range, to: newTo, text: instance.state.doc.textBetween(range.from, newTo, '\n').trim() }
    }

    instance.chain().focus().insertContentAt({ from: start, to: end }, patch.after).run()
    const newTo = Math.min(range.to + (afterLength - beforeLength), instance.state.doc.content.size)
    return { ...range, to: newTo, text: instance.state.doc.textBetween(range.from, newTo, '\n').trim() }
  }, [])

  const approveDraft = async (draft: DraftItem) => {
    const target = draft.target_label || DRAFT_LABELS[draft.entity_type]
    if (!window.confirm(`将「${draft.name}」入库到【${target}】？\n\n${draft.target_detail || ''}`)) return
    setApprovingId(draft.id)
    try {
      const result = await writingApi.approveDraft(draft.id)
      setToast(result.message || `${draft.name} 已入库`)
      if (current) await loadDrafts(current.id)
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setApprovingId('')
    }
  }

  const approveAllDrafts = async () => {
    if (!current || pendingDrafts.length === 0) return
    const byTarget = pendingDrafts.reduce<Record<string, number>>((acc, draft) => {
      const target = draft.target_label || DRAFT_LABELS[draft.entity_type]
      acc[target] = (acc[target] || 0) + 1
      return acc
    }, {})
    const summary = Object.entries(byTarget).map(([target, count]) => `${target} ${count} 条`).join('；')
    if (!window.confirm(`将 ${pendingDrafts.length} 条草稿入库：\n${summary}\n\n入库后可随时撤销。`)) return
    setBulkApproving(true)
    let done = 0
    let failure = ''
    for (const draft of pendingDrafts) {
      try {
        await writingApi.approveDraft(draft.id)
        done += 1
      } catch (error: any) {
        failure = `${draft.name}：${String(error.message || error)}`
      }
    }
    setToast(`已入库 ${done} 条${failure ? `；${failure}` : ''}`)
    setBulkApproving(false)
    await loadDrafts(current.id)
  }

  const undoDraft = async (draft: DraftItem) => {
    const target = draft.target_label || DRAFT_LABELS[draft.entity_type]
    if (!window.confirm(`撤销「${draft.name}」的入库？\n\n这会删除刚创建的${target}实体，草稿退回待入库。`)) return
    setApprovingId(draft.id)
    try {
      const result = await writingApi.undoDraftApproval(draft.id)
      setToast(result.message)
      if (current) await loadDrafts(current.id)
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setApprovingId('')
    }
  }

  const ignoreDraft = async (draft: DraftItem) => {
    setApprovingId(draft.id)
    try {
      await writingApi.ignoreDraft(draft.id)
      if (current) await loadDrafts(current.id)
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setApprovingId('')
    }
  }

  const archiveStory = async () => {
    if (!current) return
    if (!window.confirm(`把《${current.title}》封存到归档库？\n\n归档后不会出现在章节列表，也不参与后续生成，可随时恢复。`)) return
    try {
      const res = await fetch(`${API_BASE}/archive/story/${current.id}`, { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.detail || `HTTP ${res.status}`)
      const next = stories.filter((item) => item.id !== current.id)
      setStories(next)
      setCurrent(next[0] || null)
      void loadTree()
      setToast('章节已封存到归档库')
    } catch (error: any) {
      setToast(String(error.message || error))
    }
  }

  const removeStory = async () => {
    if (!current) return
    try {
      await writingApi.deleteStory(current.id)
      const next = stories.filter((item) => item.id !== current.id)
      setStories(next)
      setCurrent(next[0] || null)
      setDeleteOpen(false)
      void loadTree()
      setToast('章节已移入回收站')
    } catch (error: any) {
      setToast(String(error.message || error))
    }
  }

  // 删除手稿库中的任意章节（列表内直接删除，带确认）
  const deleteStoryById = async (story: { id: string; title: string }) => {
    if (!window.confirm(`确定删除《${story.title}》吗？\n\n删除后章节会移入回收站，正文内容仍可恢复。此操作不可撤销。`)) return
    try {
      await writingApi.deleteStory(story.id)
      setStories((prev) => prev.filter((item) => item.id !== story.id))
      setCurrent((prev) => (prev && prev.id === story.id ? null : prev))
      void loadTree()
      setToast('章节已移入回收站')
    } catch (error: any) {
      setToast(String(error.message || error))
    }
  }

  const openAddToWork = async () => {
    if (!current) return
    setAddToWorkOpen(true)
    setAddToWorkLoading(true)
    try {
      setAddToWorkWorks(await listWorks())
    } catch (error: any) {
      setToast(String(error.message || error))
    } finally {
      setAddToWorkLoading(false)
    }
  }

  const confirmAddToWork = async (workIds: string[]) => {
    if (!current) return
    try {
      for (const workId of workIds) {
        await addStoryToWork(workId, { story_id: current.id })
      }
      setAddToWorkOpen(false)
      setToast(`已把《${current.title}》加入 ${workIds.length} 部作品`)
    } catch (error: any) {
      setToast(String(error.message || error))
    }
  }

  const exportTxt = () => {
    if (stories.length === 0) {
      setToast('暂无内容可导出')
      return
    }
    const sorted = [...stories].sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime())
    const text = sorted
      .map((story, index) => `第 ${index + 1} 章  ${story.title}\n\n${story.plain_text || stripHtml(story.content)}\n`)
      .join('\n=========================================\n\n')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `小说导出_${new Date().toLocaleDateString()}.txt`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const exportDocx = () => {
    if (stories.length === 0) {
      setToast('暂无内容可导出')
      return
    }
    const sorted = [...stories].sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime())
    exportChaptersToDocx(
      sorted[0].title || '未命名作品',
      sorted.map((story) => ({ title: story.title, text: story.plain_text || stripHtml(story.content) })),
    )
  }

  /** 另存为：复制当前章节内容，新建一章并切换过去。 */
  const saveAs = async () => {
    const story = currentRef.current
    if (!story) return
    const title = window.prompt('另存为：请输入新章节标题', story.title)
    if (title === null) return
    const trimmed = title.trim()
    if (!trimmed) return
    try {
      const created = await writingApi.createStory({
        world_id: story.world_id || worldId,
        title: trimmed,
        content: latestHtml.current || story.content,
        plain_text: latestText.current || story.plain_text || stripHtml(story.content),
        mode: story.mode,
      })
      setStories((prev) => [...prev, created])
      await selectStory(created)
      latestHtml.current = created.content
      latestText.current = created.plain_text || stripHtml(created.content)
      dirtyRef.current = false
      setSaveState('saved')
      setToast(`已另存为《${trimmed}》`)
    } catch (error: any) {
      setToast(String(error.message || error))
    }
  }

  const paletteCommands = [
    { label: '素材库', hint: '面板', run: () => openSidebar('library') },
    { label: '解析本章', hint: '面板', run: () => openSidebar('extract') },
    { label: '写作工具箱', hint: '面板', run: () => openSidebar('toolbox') },
    { label: 'AI 对话框', hint: '面板', run: () => openSidebar('ai') },
    { label: '统计字数', hint: '⌘⇧U', run: () => setStatsOpen(true) },
    { label: '扫描敏感词', hint: '本章', run: () => setSensitiveOpen(true) },
    { label: '提取本章素材', hint: 'AI', run: () => void analyzeCurrent() },
    { label: '查看伏笔', hint: '⌘⇧K', run: () => { setForeshadowSeed(''); setForeshadowOpen(true) } },
    { label: '切换沉浸式写作', hint: '⌘⇧M', run: () => setImmersiveMode((prev) => !prev) },
    { label: '归档本章', hint: '本章', run: () => void archiveStory() },
  ]

  const CHAPTER_STATUS_ORDER: ChapterStatus[] = ['todo', 'writing', 'review', 'done', 'archived']
  const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
    todo: '未开始',
    writing: '写作中',
    review: '待检查',
    done: '已完成',
    archived: '已归档',
  }
  const chapterStatusOf = (story: StoryItem): ChapterStatus => {
    const explicit = chapterStatuses[story.id]
    if (explicit) return explicit
    if (story.status === 'published') return 'done'
    if (story.plain_text || story.content) return 'writing'
    return 'todo'
  }
  const cycleChapterStatus = (id: string) => {
    setChapterStatuses((prev) => {
      const story = stories.find((item) => item.id === id)
      const current = prev[id] ?? (story
        ? story.status === 'published' ? 'done' : (story.plain_text || story.content) ? 'writing' : 'todo'
        : 'todo')
      const next = CHAPTER_STATUS_ORDER[(CHAPTER_STATUS_ORDER.indexOf(current) + 1) % CHAPTER_STATUS_ORDER.length]
      return { ...prev, [id]: next }
    })
  }

  const sourceEvents = current
    ? events.filter((event) => (current.source_event_ids || []).includes(event.id))
    : []
  const pendingDrafts = drafts.filter((draft) => draft.status === 'pending')
  const acceptedDrafts = drafts.filter((draft) => draft.status !== 'pending')
  const saveLabel =
    saveState === 'saving'
      ? '保存中…'
      : saveState === 'dirty'
        ? '未保存'
        : saveState === 'error'
          ? '保存失败'
          : '已自动保存'

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      const target = event.target as HTMLElement | null
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable

      if (event.key === 'Escape') {
        if (assistDiff) {
          setAssistDiff(null)
        } else if (deleteOpen) {
          setDeleteOpen(false)
        } else if (reviewTool) {
          setReviewTool(null)
        } else if (foreshadowOpen) {
          setForeshadowOpen(false)
        } else if (statsOpen) {
          setStatsOpen(false)
        } else if (sensitiveOpen) {
          setSensitiveOpen(false)
        } else if (paletteOpen) {
          setPaletteOpen(false)
        } else if (immersiveMode) {
          setImmersiveMode(false)
        }
        return
      }

      if (mod && key === 's') {
        event.preventDefault()
        if (currentRef.current) void saveCurrent()
        return
      }

      if (mod && !typing && (key === '=' || key === '+' || key === '-')) {
        event.preventDefault()
        if (key === '-') zoomOut()
        else zoomIn()
        return
      }

      if (mod && !event.shiftKey && key === 'k' && !typing) {
        event.preventDefault()
        setPaletteOpen((prev) => !prev)
        return
      }

      if (!mod || !event.shiftKey || typing) return
      if (key === 'i') {
        event.preventDefault()
        void runAssist('polish')
      } else if (key === 'f') {
        event.preventDefault()
        setFocusMode((prev) => !prev)
      } else if (key === 'm') {
        event.preventDefault()
        setImmersiveMode((prev) => !prev)
      } else if (key === 'k') {
        event.preventDefault()
        setForeshadowSeed('')
        setForeshadowOpen(true)
      } else if (key === 'u') {
        event.preventDefault()
        setStatsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [assistDiff, deleteOpen, reviewTool, foreshadowOpen, statsOpen, sensitiveOpen, immersiveMode, paletteOpen, saveCurrent, runAssist, zoomIn, zoomOut])

  return (
    <div className={`wp-shell${focusMode ? ' is-focus' : ''}${typewriterMode ? ' is-typewriter' : ''}${immersiveMode ? ' is-immersive' : ''}${wideEdit ? ' is-wide' : ''}${readingMode ? ' is-reading' : ''}`}>
      <style>{EDITOR_CSS}</style>

      {/* 手稿库 */}
      <aside className={`wp-library${libraryOpen ? '' : ' is-hidden'}`}>
        <div style={{ padding: '16px 14px 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)', letterSpacing: '0.12em' }}>MANUSCRIPTS</div>
              <h2 style={{ margin: '4px 0 0', fontSize: '17px', color: 'var(--text-main)' }}>手稿库</h2>
            </div>
            <Btn kind="primary" onClick={() => void createBlank()} disabled={!worldId} title="新建空白章节">
              ＋ 新章
            </Btn>
          </div>
          <div style={{ marginTop: '9px', fontSize: '10px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
            {stories.length} 章 · 共用同一份世界设定
          </div>
          <div style={{ display: 'flex', gap: '6px', marginTop: '9px' }}>
            <button style={tinyBtn} onClick={exportTxt}>导出 TXT</button>
            <button style={tinyBtn} onClick={exportDocx}>导出 DOCX</button>
          </div>
        </div>

        {current && (
          <div className="wp-chapter-card" style={{ padding: '10px 14px', borderBottom: '1px solid var(--card-border)' }}>
            <input
              value={current.title}
              onChange={(event) => {
                const title = event.target.value
                setCurrent((prev) => (prev ? { ...prev, title } : prev))
                setStories((prev) => prev.map((item) => (item.id === current.id ? { ...item, title } : item)))
                dirtyRef.current = true
                setSaveState('dirty')
                scheduleSave()
              }}
              className="wp-title-input"
              style={{ ...inputStyle, padding: '2px 0', border: 'none', background: 'transparent' }}
            />
            <button
              type="button"
              className={`wp-status-chip is-${chapterStatusOf(current)}`}
              onClick={() => cycleChapterStatus(current.id)}
              title="点击切换章节状态"
            >
              {CHAPTER_STATUS_LABELS[chapterStatusOf(current)]}
            </button>
            <div className="wp-chapter-meta">
              <span>{`${current.word_count || words} 字 · ${saveLabel} · 最后修改 ${fmtTime(current.updated_at)}`}</span>
              {productMode === 'biography' && (
                <span className="wp-chapter-badge">传记模式：事实须有来源，AI 推断不能自动写成事实</span>
              )}
            </div>
          </div>
        )}

        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 10px 16px' }}>
          {loading && <div style={{ padding: '20px', fontSize: '12px', color: 'var(--text-muted)' }}>加载手稿…</div>}
          {!loading && stories.length === 0 && (
            <div style={{ padding: '20px 10px', fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.8 }}>
              还没有章节。可以新建一张白纸，也可以从 07 推演生成第一章。
            </div>
          )}
          {volumes.length === 0 && treeChapters.length === 0 ? (
            stories.map((story) => {
              const active = current?.id === story.id
              return (
                <div
                  key={story.id}
                  className={`vt-chapter-row${active ? ' is-active' : ''}`}
                  style={{ width: '100%', display: 'flex', alignItems: 'stretch', gap: '6px', marginBottom: '6px' }}
                >
                  <button
                    onClick={() => void selectStory(story)}
                    className={`vt-chapter${active ? ' is-active' : ''}`}
                    style={{ flex: 1, padding: '11px 12px', margin: 0 }}
                  >
                  <span className="vt-chapter-main" style={{ padding: 0 }}>
                    <span className="vt-chapter-title">{story.title}</span>
                    <span className="vt-chapter-meta">
                        <span className={`wp-status-chip is-${chapterStatusOf(story)}`}>{CHAPTER_STATUS_LABELS[chapterStatusOf(story)]}</span>
                        {story.word_count || 0} 字 · {fmtTime(story.updated_at)}
                    </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="vt-chapter-delete"
                    title="删除章节"
                    onClick={() => void deleteStoryById(story)}
                    style={{
                      flex: '0 0 auto', padding: '0 8px', border: '1px solid var(--card-border)',
                      borderRadius: 8, background: 'transparent', color: 'var(--text-muted)',
                      cursor: 'pointer', fontSize: 14, lineHeight: 1,
                    }}
                  >
                    ✕
                  </button>
                </div>
              )
            })
          ) : (
            <VolumeTree
              worldId={worldId || ''}
              volumes={volumes}
              chapters={treeChapters}
              currentId={current?.id}
              busy={treeLoading}
              onSelectChapter={(id) => {
                const story = stories.find((item) => item.id === id)
                if (story) void selectStory(story)
              }}
              onCreateChapter={(volumeId) => void createBlank(volumeId)}
              onRefresh={() => void loadTree()}
              onToast={setToast}
              onDeleteChapter={(chapter) => void deleteStoryById(chapter)}
            />
          )}
        </div>

        <div style={{ padding: '12px 16px', borderTop: '1px solid var(--card-border)', fontSize: '10px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
          <strong style={{ color: 'var(--text-main)' }}>增量入库</strong><br />
          提取结果先进入草稿箱，不会直接塞进正式设定。
        </div>
      </aside>

      {/* 工作台 */}
      <main className="wp-main">
        {!current && (
          <header className="wp-head">
            <div className="wp-head-title">
              <h1 style={{ margin: '5px 0 0', fontSize: '24px', color: 'var(--text-main)' }}>写作工作台</h1>
            </div>
          </header>
        )}

        {!current ? (
          <div className="glass-card" style={{ ...card, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '22px', padding: '40px' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '11px', letterSpacing: '0.16em', color: 'var(--text-muted)' }}>CHOOSE YOUR FLOW</div>
              <h2 style={{ margin: '8px 0 6px', fontSize: '30px', color: 'var(--text-main)' }}>先写，还是先建世界？</h2>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>不用被迫填表。两条路最终汇入同一份世界设定。</p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(220px, 300px))', gap: '16px', width: '100%', maxWidth: '680px' }}>
              <button
                className="glass-card"
                onClick={() => setModalOpen(true)}
                style={{ ...card, padding: '22px', textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)' }}
              >
                <div style={{ fontSize: '22px', marginBottom: '10px' }}>◈</div>
                <h3 style={{ margin: '0 0 6px', fontSize: '17px' }}>架构师模式</h3>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.8 }}>
                  选择已推演的事件，让 AI 在既定世界规则下生成章节。适合先掌控全局，再落笔。
                </p>
                <div style={{ marginTop: '14px', fontSize: '11px', color: 'var(--primary-color)' }}>从推演生成 →</div>
              </button>
              <button
                className="glass-card"
                onClick={() => void createBlank()}
                style={{ ...card, padding: '22px', textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)' }}
              >
                <div style={{ fontSize: '22px', marginBottom: '10px' }}>✎</div>
                <h3 style={{ margin: '0 0 6px', fontSize: '17px' }}>探险家模式</h3>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.8 }}>
                  不填任何前置表格，新建空白章节直接写。写完后一键解析，把人物、地点、事件收回世界树。
                </p>
                <div style={{ marginTop: '14px', fontSize: '11px', color: 'var(--primary-color)' }}>新建空白章节 →</div>
              </button>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>已有手稿：从左侧手稿库选择一章继续。</div>
          </div>
        ) : (
          <div className="wp-editor-surface" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* 统一导航：视图切换、写作动作组与格式工具合并为一行。 */}
            <div className="wp-format-toolbar">
              <div className="wp-view-toggle">
                <button
                  type="button"
                  className={`wp-view-btn${libraryOpen && !focusMode ? ' is-on' : ''}`}
                  onClick={() => setLibraryOpen((prev) => !prev)}
                  title="显示 / 隐藏手稿库"
                >手稿</button>
                <button
                  type="button"
                  className={`wp-view-btn${assistantOpen && !focusMode ? ' is-on' : ''}`}
                  onClick={() => setAssistantOpen((prev) => !prev)}
                  title="显示 / 隐藏 AI 辅助面板"
                >AI 面板</button>
                <button
                  type="button"
                  className={`wp-view-btn${focusMode ? ' is-on' : ''}`}
                  onClick={() => setFocusMode((prev) => !prev)}
                  title="隐藏两侧面板，只保留正文"
                >{focusMode ? '退出专注' : '专注写作'}</button>
              </div>

              <div className="wp-action-groups">
                <div className="wp-action-group" data-group="writing">
                  <span className="wp-action-label">正文写作</span>
                  {/* BUG-4：打字机 / 沉浸 / 宽屏编辑 / 舒适阅读折叠进「写作模式」菜单，避免在主栏铺满 */}
                  <details className="wp-more">
                    <summary>写作模式</summary>
                    <div className="wp-more-menu" style={{ flexDirection: 'column', gap: '7px', minWidth: '190px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-main)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={typewriterMode} onChange={(event) => setTypewriterMode(event.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                        打字机（⌘/Ctrl+Shift+F）
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-main)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={immersiveMode} onChange={(event) => setImmersiveMode(event.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                        沉浸（⌘/Ctrl+Shift+M，Esc 退出）
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-main)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={wideEdit} onChange={(event) => setWideEdit(event.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                        宽屏编辑
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-main)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={readingMode} onChange={(event) => setReadingMode(event.target.checked)} style={{ accentColor: 'var(--primary-color)' }} />
                        舒适阅读
                      </label>
                    </div>
                  </details>
                  <Btn onClick={() => { setForeshadowSeed(''); setForeshadowOpen(true) }} disabled={!worldId}>伏笔 · ⌘⇧K</Btn>
                </div>

                {current && (
                  <div className="wp-action-group" data-group="writing">
                    <span className="wp-action-label">模式</span>
                    <div className="wp-mode-switch">
                      {(['architect', 'explorer'] as Mode[]).map((mode) => (
                        <button
                          key={mode}
                          disabled={modeBusy}
                          onClick={() => void changeMode(mode)}
                          style={{
                            padding: '4px 8px',
                            border: 'none',
                            cursor: modeBusy ? 'wait' : 'pointer',
                            background: current.mode === mode ? 'var(--primary-color)' : 'transparent',
                            color: current.mode === mode ? 'var(--primary-text)' : 'var(--text-muted)',
                            fontSize: '11px',
                            fontWeight: 600,
                          }}
                        >
                          {mode === 'architect' ? '架构师' : '探险家'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {current && (
                  <div className="wp-action-group" data-group="chapter">
                    <span className="wp-action-label">章节操作</span>
                    <details className="wp-more">
                      <summary>更多</summary>
                      <div className="wp-more-menu">
                        {/* BUG-4：加入作品 / 读者模拟 / 发布检查收进「更多」菜单 */}
                        <button type="button" onClick={() => void openAddToWork()} disabled={!current}>加入作品</button>
                        <button type="button" onClick={() => void openReview('reader_sim')} disabled={!current || generating}>读者模拟</button>
                        <button type="button" onClick={() => void openReview('release_check')} disabled={!current || generating}>发布检查</button>
                        <button type="button" onClick={() => setStatsOpen(true)}>码字统计 · ⌘⇧U</button>
                        <button type="button" onClick={() => setSensitiveOpen(true)}>敏感词扫描</button>
                        <button type="button" onClick={() => void archiveStory()}>归档本章</button>
                        <button type="button" className="is-danger" onClick={() => setDeleteOpen(true)}>删除本章</button>
                      </div>
                    </details>
                  </div>
                )}
              </div>

              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="↶" title="撤销（Ctrl+Z）" onClick={() => editorChain(editor)?.undo().run()} />
              <ToolbarBtn label="↷" title="重做（Ctrl+Y）" onClick={() => editorChain(editor)?.redo().run()} />
              <span style={TOOLBAR_SEP} />

              <select
                aria-label="字体"
                title="字体"
                value={toolbarFont}
                onChange={(event) => {
                  setToolbarFont(event.target.value)
                  if (event.target.value) editorChain(editor)?.setFontFamily(event.target.value).run()
                }}
                style={TOOLBAR_SELECT_STYLE}
              >
                <option value="">字体</option>
                <option value={'"Songti SC", "Noto Serif SC", Georgia, serif'}>宋体</option>
                <option value={'"PingFang SC", "Microsoft YaHei", sans-serif'}>黑体</option>
                <option value={'"Kaiti SC", "STKaiti", serif'}>楷体</option>
                <option value={'"FangSong", "STFangsong", serif'}>仿宋</option>
                <option value={'"PingFang SC", "Helvetica Neue", sans-serif'}>苹方</option>
              </select>

              <select
                aria-label="字号"
                title="字号"
                value={toolbarSize}
                onChange={(event) => {
                  setToolbarSize(event.target.value)
                  if (event.target.value) editorChain(editor)?.setFontSize(event.target.value).run()
                }}
                style={TOOLBAR_SELECT_STYLE}
              >
                <option value="">字号</option>
                <option value="14px">14</option>
                <option value="16px">16</option>
                <option value="17px">17</option>
                <option value="18px">18</option>
                <option value="20px">20</option>
                <option value="24px">24</option>
                <option value="28px">28</option>
                <option value="32px">32</option>
              </select>
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="B" title="加粗" active={!!editor?.isActive('bold')} onClick={() => editorChain(editor)?.toggleBold().run()} />
              <ToolbarBtn label="I" title="斜体" active={!!editor?.isActive('italic')} onClick={() => editorChain(editor)?.toggleItalic().run()} />
              <ToolbarBtn label="U" title="下划线" active={!!editor?.isActive('underline')} onClick={() => editorChain(editor)?.toggleUnderline().run()} />
              <ToolbarBtn label="S" title="删除线" active={!!editor?.isActive('strike')} onClick={() => editorChain(editor)?.toggleStrike().run()} />
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn title="左对齐" active={!!editor?.isActive({ textAlign: 'left' })} onClick={() => editorChain(editor)?.setTextAlign('left').run()}>
                <AlignLeft size={14} />
              </ToolbarBtn>
              <ToolbarBtn title="居中对齐" active={!!editor?.isActive({ textAlign: 'center' })} onClick={() => editorChain(editor)?.setTextAlign('center').run()}>
                <AlignCenter size={14} />
              </ToolbarBtn>
              <ToolbarBtn title="右对齐" active={!!editor?.isActive({ textAlign: 'right' })} onClick={() => editorChain(editor)?.setTextAlign('right').run()}>
                <AlignRight size={14} />
              </ToolbarBtn>
              <ToolbarBtn title="两端对齐" active={!!editor?.isActive({ textAlign: 'justify' })} onClick={() => editorChain(editor)?.setTextAlign('justify').run()}>
                <AlignJustify size={14} />
              </ToolbarBtn>
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="首行缩进" title="首行缩进 2 字符（段落格式，不用空格）" onClick={() => editorChain(editor)?.setFirstLineIndent(2).run()} />
              <ToolbarBtn label="取消缩进" title="取消首行缩进" onClick={() => editorChain(editor)?.setFirstLineIndent(0).run()} />
              <ToolbarBtn label="＋缩进" title="增加缩进" onClick={() => editorChain(editor)?.increaseIndentLevel(1).run()} />
              <ToolbarBtn label="－缩进" title="减少缩进" onClick={() => editorChain(editor)?.decreaseIndentLevel(1).run()} />
              <span style={TOOLBAR_SEP} />

              <select
                aria-label="行距"
                title="行距"
                value={toolbarLineHeight}
                onChange={(event) => {
                  setToolbarLineHeight(event.target.value)
                  if (event.target.value) editorChain(editor)?.setLineHeight(event.target.value).run()
                }}
                style={TOOLBAR_SELECT_STYLE}
              >
                <option value="">行距</option>
                <option value="1.5">1.5 倍</option>
                <option value="1.75">1.75 倍</option>
                <option value="1.95">1.95 倍</option>
                <option value="2">2 倍</option>
                <option value="2.25">2.25 倍</option>
                <option value="2.5">2.5 倍</option>
              </select>
              <select
                aria-label="段前距"
                title="段前距"
                value={toolbarBefore}
                onChange={(event) => {
                  const before = event.target.value
                  setToolbarBefore(before)
                  editorChain(editor)?.setParagraphSpacing(before ? Number(before) : null, toolbarAfter || null).run()
                }}
                style={TOOLBAR_SELECT_STYLE}
              >
                <option value="">段前</option>
                <option value="6">6</option>
                <option value="12">12</option>
                <option value="18">18</option>
                <option value="24">24</option>
                <option value="36">36</option>
              </select>
              <select
                aria-label="段后距"
                title="段后距"
                value={toolbarAfter}
                onChange={(event) => {
                  const after = event.target.value
                  setToolbarAfter(after)
                  editorChain(editor)?.setParagraphSpacing(toolbarBefore || null, after ? Number(after) : null).run()
                }}
                style={TOOLBAR_SELECT_STYLE}
              >
                <option value="">段后</option>
                <option value="6">6</option>
                <option value="12">12</option>
                <option value="18">18</option>
                <option value="24">24</option>
                <option value="36">36</option>
              </select>
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="标题1" title="标题 1" active={!!editor?.isActive('heading', { level: 1 })} onClick={() => editorChain(editor)?.toggleHeading({ level: 1 }).run()} />
              <ToolbarBtn label="标题2" title="标题 2" active={!!editor?.isActive('heading', { level: 2 })} onClick={() => editorChain(editor)?.toggleHeading({ level: 2 }).run()} />
              <ToolbarBtn label="正文" title="正文" active={!!editor?.isActive('paragraph')} onClick={() => editorChain(editor)?.setParagraph().run()} />
              <ToolbarBtn label="“”" title="引用" active={!!editor?.isActive('blockquote')} onClick={() => editorChain(editor)?.toggleBlockquote().run()} />
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="•" title="项目符号" active={!!editor?.isActive('bulletList')} onClick={() => editorChain(editor)?.toggleBulletList().run()} />
              <ToolbarBtn label="1." title="编号列表（编号样式与起始数字见「更多格式」）" active={!!editor?.isActive('orderedList')} onClick={() => editorChain(editor)?.toggleOrderedList().run()} />
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="清除格式" title="清除格式（标记与段落属性）" onClick={() => editorChain(editor)?.clearFormatting().run()} />
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="＋图片" title="插入图片（也可粘贴或拖入）" onClick={() => imageInputRef.current?.click()} />
              <ToolbarBtn label="―" title="插入分隔线" onClick={() => editorChain(editor)?.setHorizontalRule().run()} />
              <ToolbarBtn label="章节" title="插入章节标题（H1）" onClick={() => editorChain(editor)?.insertChapter('新章节').run()} />
              <span style={TOOLBAR_SEP} />

              <ToolbarBtn label="保存" title="保存当前章节" onClick={() => void saveCurrent()} />
              <ToolbarBtn label="另存为" title="另存为新章节" onClick={() => void saveAs()} />

              <details className="wp-more">
                <summary>更多格式</summary>
                <div className="wp-more-menu" style={{ flexDirection: 'column', gap: '9px', minWidth: '260px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <button type="button" title="插入图片（也可粘贴或拖入）" disabled={imageBusy} onClick={() => imageInputRef.current?.click()} style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '11px', cursor: imageBusy ? 'wait' : 'pointer' }}>{imageBusy ? '上传中…' : '＋ 图片'}</button>
                    <ToolbarBtn label="左" title="图片左对齐" onClick={() => setImageAlign('left')} />
                    <ToolbarBtn label="中" title="图片居中" onClick={() => setImageAlign('center')} />
                    <ToolbarBtn label="右" title="图片右对齐" onClick={() => setImageAlign('right')} />
                    <ToolbarBtn label="图注" title="编辑图片说明" onClick={editImageCaption} />
                  </div>
                  {/* BUG-6：编号列表多级样式与起始数字 */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>编号</span>
                    <button type="button" title="数字编号 1,2,3" onClick={() => applyOrderedList(null, orderedListStart)} style={orderedListType === null ? TOOL_CHIP_ON : TOOL_CHIP}>1,2,3</button>
                    <button type="button" title="小写字母 a,b,c" onClick={() => applyOrderedList('a', orderedListStart)} style={orderedListType === 'a' ? TOOL_CHIP_ON : TOOL_CHIP}>a,b,c</button>
                    <button type="button" title="大写字母 A,B,C" onClick={() => applyOrderedList('A', orderedListStart)} style={orderedListType === 'A' ? TOOL_CHIP_ON : TOOL_CHIP}>A,B,C</button>
                    <button type="button" title="小写罗马 i,ii,iii" onClick={() => applyOrderedList('i', orderedListStart)} style={orderedListType === 'i' ? TOOL_CHIP_ON : TOOL_CHIP}>i,ii,iii</button>
                    <button type="button" title="大写罗马 I,II,III" onClick={() => applyOrderedList('I', orderedListStart)} style={orderedListType === 'I' ? TOOL_CHIP_ON : TOOL_CHIP}>I,II,III</button>
                    <select
                      aria-label="起始数字"
                      title="起始数字"
                      value={orderedListStart}
                      onChange={(event) => applyOrderedList(orderedListType, Number(event.target.value))}
                      style={{ padding: '4px 6px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '10px' }}
                    >
                      {Array.from({ length: 9 }, (_, index) => index + 1).map((number) => (
                        <option key={number} value={number}>从 {number} 开始</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <button type="button" title="朗读正文或选中文字" onClick={readAloud} style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--card-border)', background: speechState === 'idle' ? 'transparent' : 'var(--text-main)', color: speechState === 'idle' ? 'var(--text-main)' : 'var(--bg-color)', fontSize: '11px', cursor: 'pointer' }}>
                      {speechState === 'playing' ? '⏸ 暂停' : speechState === 'paused' ? '▶ 继续' : '▶ 朗读'}
                    </button>
                    {speechState !== 'idle' && <button type="button" title="停止朗读" onClick={stopReading} style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '11px', cursor: 'pointer' }}>■ 停止</button>}
                    <select aria-label="朗读语速" value={speechRate} onChange={(event) => setSpeechRate(Number(event.target.value))} style={{ padding: '4px 6px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '10px' }}>
                      <option value={0.8}>0.8×</option>
                      <option value={1}>1.0×</option>
                      <option value={1.2}>1.2×</option>
                      <option value={1.5}>1.5×</option>
                    </select>
                    {voices.length > 0 && (
                      <select aria-label="朗读音色" value={speechVoice} onChange={(event) => setSpeechVoice(event.target.value)} style={{ maxWidth: 130, padding: '4px 6px', borderRadius: '6px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '10px' }}>
                        <option value="">默认音色</option>
                        {voices.map((voice) => <option key={voice.name} value={voice.name}>{voice.name}</option>)}
                      </select>
                    )}
                  </div>
                  <input ref={imageInputRef} type="file" accept="image/*" multiple hidden onChange={(event) => { const files = event.target.files ? [...event.target.files] : []; if (files.length) void insertImages(files); event.target.value = '' }} />
                </div>
              </details>
              <div style={{ flex: 1 }} />
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                {current.mode === 'architect' ? '推演正文可直接精修' : '选中文字可提取或 AI 辅助'}
              </span>
            </div>

            {/* 正文区域：工具栏固定在顶部，正文在此容器内独立纵向滚动，内部按纸张多页排布。 */}
            <div ref={scrollRef} className="ws-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'auto', position: 'relative', overscrollBehavior: 'contain' }}>
              {generating && (
                <div style={{ position: 'absolute', inset: 0, zIndex: 10, background: 'var(--bg-color)', padding: '34px 44px', overflowY: 'auto' }}>
                  <div style={{ fontSize: '11px', letterSpacing: '0.12em', color: 'var(--primary-color)', marginBottom: '12px' }}>
                    AI 正在依据推演写正文…
                  </div>
                  <div style={{ fontFamily: '"Songti SC", Georgia, serif', fontSize: '17px', lineHeight: 1.95, whiteSpace: 'pre-wrap', color: 'var(--text-main)' }}>
                    {generatingText}
                    <span style={{ opacity: 0.5 }}>▌</span>
                  </div>
                </div>
              )}
              {editor && (
                <BubbleMenu
                  editor={editor}
                  shouldShow={({ from, to }) => from !== to}
                  options={{ placement: 'top' }}
                  style={{
                    display: 'flex',
                    gap: '2px',
                    flexWrap: 'wrap',
                    maxWidth: '420px',
                    padding: '5px',
                    borderRadius: '10px',
                    border: '1px solid var(--card-border)',
                    background: 'var(--bg-color)',
                    boxShadow: '0 12px 30px rgba(0,0,0,0.22)',
                  }}
                >
                  <BubbleBtn
                    label="提取人物"
                    onClick={() => {
                      const { from, to } = editor.state.selection
                      selectionRange.current = { from, to }
                      void analyzeCurrent(['character'])
                    }}
                  />
                  <BubbleBtn
                    label="提取地点"
                    onClick={() => {
                      const { from, to } = editor.state.selection
                      selectionRange.current = { from, to }
                      void analyzeCurrent(['location'])
                    }}
                  />
                  <BubbleBtn
                    label="提取事件"
                    onClick={() => {
                      const { from, to } = editor.state.selection
                      selectionRange.current = { from, to }
                      void analyzeCurrent(['event'])
                    }}
                  />
                  <span style={{ width: '1px', background: 'var(--card-border)', margin: '2px 3px' }} />
                  <BubbleBtn
                    label="埋伏笔"
                    onClick={() => {
                      const { from, to } = editor.state.selection
                      const text = editor.state.doc.textBetween(from, to, '\n').trim()
                      setForeshadowSeed(text)
                      setForeshadowOpen(true)
                    }}
                  />
                  <BubbleBtn label="AI 润色" onClick={() => void runAssist('polish')} />
                  <BubbleBtn label="AI 扩写" onClick={() => void runAssist('expand')} />
                  <BubbleBtn label="生成对白" onClick={() => void runAssist('dialogue')} />
                </BubbleMenu>
              )}
              <div className="ws-pages-wrap">
                <div className="ws-pages" style={pagesStyle}>
                  {pages.map((page, index) => {
                    const isActive = page.id === activePageId
                    return (
                      <div
                        key={page.id}
                        className={`ws-page${isActive ? ' is-active' : ''}`}
                        style={{ width: `${pageWidthPx}px`, minHeight: `${pageHeightPx}px`, padding: pagePadding }}
                        onClick={() => setActivePageId(page.id)}
                      >
                        <div className="ws-page-body">
                          {isActive ? (
                            <div
                              className="ws-editor"
                              onMouseMove={handleEditorHover}
                              onMouseLeave={() => setHoverCard(null)}
                              onPaste={(event) => {
                                const files = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
                                if (files.length) { event.preventDefault(); void insertImages(files) }
                              }}
                              onDrop={(event) => {
                                const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith('image/'))
                                if (files.length) { event.preventDefault(); void insertImages(files) }
                              }}
                            >
                              <EditorContent editor={editor} />
                            </div>
                          ) : (
                            <div className="ws-page-static" dangerouslySetInnerHTML={{ __html: page.html || '<p></p>' }} />
                          )}
                        </div>
                        <div className="ws-page-no">第 {index + 1} 页 / 共 {pages.length} 页</div>
                      </div>
                    )
                  })}
                </div>
              </div>
              {assist && (
                <div
                  style={{
                    position: 'sticky',
                    bottom: 0,
                    margin: '0 20px 16px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--primary-color)',
                    background: 'var(--bg-color)',
                    boxShadow: '0 10px 24px rgba(0,0,0,0.18)',
                    maxHeight: '180px',
                    overflowY: 'auto',
                  }}
                >
                  <div style={{ fontSize: '10px', color: 'var(--primary-color)', marginBottom: '5px' }}>{assist.label} · 生成中</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-main)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                    {assist.preview || '正在连接 AI…'}
                  </div>
                </div>
              )}
              {assistDiff && (
                <div className="ad-panel">
                  <header>
                    <div>
                      <span className="ad-kicker">{assistDiff.label} · 待确认</span>
                      <strong>只改这一个选区，不会动其他段落</strong>
                    </div>
                    <span className="ad-count">{assistDiff.before.length} → {assistDiff.after.length} 字</span>
                  </header>
                  <div className="ad-diff">
                    {buildSimpleDiff(assistDiff.before.trim(), assistDiff.after).map((chunk, index) => (
                      <span key={`${chunk.type}-${index}`} className={`ad-${chunk.type}`}>{chunk.text}</span>
                    ))}
                  </div>
                  <footer>
                    <span>红色为删去，绿色为新增。</span>
                    <div>
                      <button type="button" onClick={() => setAssistDiff(null)}>保留原文</button>
                      <button type="button" className="is-primary" onClick={applyAssistDiff}>应用修改</button>
                    </div>
                  </footer>
                </div>
              )}
            </div>

            {/* 页面底部吸底：纸张尺寸、页边距与缩放（参考 WPS）。 */}
            <div className="ws-pagebar">
              <div className="ws-pagebar-group">
                <span className="ws-pagebar-label">页面</span>
                <select
                  aria-label="纸张尺寸"
                  title="纸张尺寸"
                  value={pageSizeKey}
                  onChange={(event) => setPageSizeKey(event.target.value)}
                  style={TOOLBAR_SELECT_STYLE}
                >
                  {PAGE_SIZES.map((item) => (
                    <option key={item.key} value={item.key}>{item.label}</option>
                  ))}
                </select>
              </div>

              <div className="ws-pagebar-group">
                <span className="ws-pagebar-label">页序</span>
                <button
                  type="button"
                  className="ws-zoom-btn"
                  title="在末尾新建空白页"
                  onClick={addBlankPage}
                >＋页</button>
                <details className="ws-pages-list">
                  <summary className="ws-pagebar-field">
                    第 {activePageIndex + 1} 页 / 共 {pages.length} 页
                  </summary>
                  <div className="ws-pages-menu">
                    <div className="ws-pages-actions">
                      <button type="button" className="ws-mrg-chip" onClick={insertPageBefore}>当前页前插入</button>
                      <button type="button" className="ws-mrg-chip" onClick={insertPageAfter}>当前页后插入</button>
                    </div>
                    <div className="ws-pages-rows">
                      {pages.map((page, index) => (
                        <div
                          key={page.id}
                          className={`ws-pages-row${page.id === activePageId ? ' is-active' : ''}`}
                        >
                          <button
                            type="button"
                            className="ws-pages-row-main"
                            onClick={() => setActivePageId(page.id)}
                          >
                            <span className="ws-pages-row-no">第 {index + 1} 页</span>
                            <span className="ws-pages-row-text">{pagePreviewText(page.html) || '（空白页）'}</span>
                          </button>
                          <span className="ws-pages-row-ops">
                            <button
                              type="button"
                              title="上移"
                              disabled={index === 0}
                              onClick={() => moveActivePage(-1)}
                            >↑</button>
                            <button
                              type="button"
                              title="下移"
                              disabled={index === pages.length - 1}
                              onClick={() => moveActivePage(1)}
                            >↓</button>
                            <button
                              type="button"
                              title="删除本页"
                              disabled={pages.length <= 1}
                              onClick={() => deletePage(page.id)}
                            >✕</button>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              </div>

              <div className="ws-pagebar-group">
                <span className="ws-pagebar-label">视图</span>
                <div className="ws-view-switch">
                  {(Object.keys(PAGE_LAYOUT_LABELS) as PageLayout[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      title={PAGE_LAYOUT_LABELS[key]}
                      className={`ws-view-btn${pageLayout === key ? ' is-active' : ''}`}
                      onClick={() => chooseLayout(key)}
                    >
                      {PAGE_LAYOUT_LABELS[key]}
                    </button>
                  ))}
                </div>
              </div>

              <span style={TOOLBAR_SEP} />

              <details className="ws-mrg">
                <summary className="ws-pagebar-field">
                  页边距 · {customMargin ? '自定义' : `${activeMargin.top}mm`}
                </summary>
                <div className="ws-mrg-menu">
                  <div className="ws-mrg-presets">
                    {MARGIN_PRESETS.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className={`ws-mrg-chip${marginPreset === item.key && !customMargin ? ' is-active' : ''}`}
                        onClick={() => {
                          setMarginPreset(item.key)
                          setCustomMargin(null)
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="ws-mrg-grid">
                    {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                      <label key={side} className="ws-mrg-input">
                        <span>{MARGIN_SIDE_LABELS[side]}</span>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={activeMargin[side]}
                          onChange={(event) => {
                            const value = Number(event.target.value)
                            if (!Number.isFinite(value) || value < 0) return
                            setCustomMargin((prev) => ({ ...(prev || activeMargin), [side]: value }))
                          }}
                        />
                        <em>mm</em>
                      </label>
                    ))}
                  </div>
                </div>
              </details>

              <span style={TOOLBAR_SEP} />

              <div className="ws-pagebar-group ws-pagebar-right">
                <span className="ws-pagebar-label">缩放</span>
                <button
                  type="button"
                  className="ws-zoom-btn"
                  title="缩小（Ctrl + -）"
                  onClick={zoomOut}
                >－</button>
                <button
                  type="button"
                  className="ws-zoom-value"
                  title="重置为 100%"
                  onClick={() => setZoom(100)}
                >{effectiveZoom}%</button>
                <button
                  type="button"
                  className="ws-zoom-btn"
                  title="放大（Ctrl + =）"
                  onClick={zoomIn}
                >＋</button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* 侧边栏 */}
      <aside className={`wp-side${assistantOpen ? '' : ' is-hidden'}`}>
        <div style={{ display: 'flex', borderBottom: '1px solid var(--card-border)' }}>
          {([
            ['library', '素材库'],
            ['extract', `解析本章${pendingDrafts.length ? ` ${pendingDrafts.length}` : ''}`],
            ['toolbox', '写作工具箱'],
            ['ai', 'AI 对话框'],
          ] as [SidebarTab, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSidebarTab(key)}
              style={{
                flex: 1,
                padding: '13px 5px',
                border: 'none',
                borderBottom: sidebarTab === key ? '2px solid var(--primary-color)' : '2px solid transparent',
                background: 'transparent',
                color: 'var(--text-muted)',
                fontSize: '11px',
                fontWeight: sidebarTab === key ? 700 : 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '14px' }}>
          {/* 素材库 */}
          {sidebarTab === 'library' && (
          <div style={{ marginBottom: '18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: '10px' }}>素材库</div>
            {!current ? (
              <SidebarEmpty text="选择一章后查看推演参照" />
            ) : sourceEvents.length === 0 ? (
              <div>
                <SidebarEmpty text="这一章还没有绑定推演事件" />
                <Btn onClick={() => setModalOpen(true)} style={{ width: '100%' }}>
                  去选推演素材
                </Btn>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.8, marginTop: '12px' }}>
                  探险家模式不需要推演参照。写完后用「解析本章」，把本章内容解析回世界树。
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {sourceEvents.map((event) => {
                  const runs = runsByEvent[event.id] || []
                  return (
                    <div key={event.id} style={{ padding: '13px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--card-border)' }}>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>{event.name}</div>
                      <div style={{ marginTop: '4px', fontSize: '10px', color: 'var(--text-muted)' }}>
                        {event.story_time || '时间未定'} · {event.polarity || '—'} / {event.intensity || '—'}
                      </div>
                      {event.description && (
                        <p style={{ margin: '8px 0 0', fontSize: '11px', color: 'var(--text-main)', lineHeight: 1.7, opacity: 0.9 }}>
                          {event.description}
                        </p>
                      )}
                      {runs.length === 0 ? (
                        <div style={{ marginTop: '9px', fontSize: '10px', color: 'var(--text-muted)' }}>尚未推演。可先到 07 模拟运行。</div>
                      ) : (
                        <div style={{ marginTop: '10px', borderTop: '1px dashed var(--card-border)', paddingTop: '9px' }}>
                          <div style={{ fontSize: '10px', color: 'var(--primary-color)', marginBottom: '4px' }}>最近一次推演</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-main)', lineHeight: 1.7 }}>{runs[0].world_changes}</div>
                          {(runs[0].character_actions || []).map((action: any, index: number) => (
                            <div key={index} style={{ marginTop: '7px', padding: '7px 8px', borderRadius: '6px', background: 'rgba(128,128,128,0.07)' }}>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{action.name} · {action.engine}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '2px', lineHeight: 1.6 }}>{action.action}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          )}

          {/* 解析本章 */}
          {sidebarTab === 'extract' && (
          <div style={{ marginBottom: '18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: '10px' }}>
              解析本章{pendingDrafts.length ? ` ${pendingDrafts.length}` : ''}
            </div>
            {!current ? (
              <SidebarEmpty text="选择一章后开始提取" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ padding: '14px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--card-border)' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>解析本章</div>
                  <p style={{ margin: '6px 0 10px', fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
                    AI 会从正文中抽取人物、地点、事件与关系，先存为草稿，不会直接改动正式设定。
                  </p>
                  <Btn kind="primary" onClick={() => void analyzeCurrent()} disabled={analyzing} style={{ width: '100%' }}>
                    {analyzing ? '正在解析…' : '一键提取设定'}
                  </Btn>
                  <p style={{ margin: '8px 0 0', fontSize: '10px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                    也可以在正文里选中文字，用悬浮菜单只提取人物、地点或事件。AI 额度不可用时，解析会自动降级为规则抽取；润色/扩写/对白仍需可用额度。
                  </p>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', letterSpacing: '0.08em' }}>本章草稿</div>
                    <div style={{ marginTop: '2px', fontSize: '10px', color: 'var(--text-muted)' }}>{pendingDrafts.length} 待入库 · {acceptedDrafts.length} 已处理</div>
                  </div>
                  {pendingDrafts.length > 0 && (
                    <Btn onClick={() => void approveAllDrafts()} disabled={bulkApproving} style={{ padding: '5px 8px', fontSize: '10px' }}>
                      {bulkApproving ? '入库中…' : '全部入库'}
                    </Btn>
                  )}
                </div>

                {drafts.length === 0 && <SidebarEmpty text="还没有提取记录" />}
                {[...pendingDrafts, ...acceptedDrafts].map((draft) => (
                  <div
                    key={draft.id}
                    style={{
                      padding: '12px',
                      borderRadius: '10px',
                      background: 'transparent',
                      border: '1px solid var(--card-border)',
                      opacity: draft.status === 'pending' ? 1 : 0.55,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', alignItems: 'center' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>{draft.name}</span>
                      <span style={{ fontSize: '9px', padding: '1px 6px', borderRadius: '999px', border: '1px solid var(--card-border)', color: 'var(--text-muted)' }}>
                        {DRAFT_LABELS[draft.entity_type]} · {Math.round((draft.confidence || 0) * 100)}%
                      </span>
                    </div>
                    {draft.summary && (
                      <p style={{ margin: '6px 0 0', fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.65 }}>{draft.summary}</p>
                    )}
                    <div style={{ marginTop: '7px', fontSize: '9px', color: 'var(--text-muted)' }}>
                      入库去向：{draft.target_label || DRAFT_LABELS[draft.entity_type]}
                      {draft.target_branch ? ` · ${draft.target_branch}` : ''}
                    </div>
                    {draft.status === 'pending' ? (
                      <div style={{ display: 'flex', gap: '6px', marginTop: '9px' }}>
                        <Btn kind="primary" onClick={() => void approveDraft(draft)} disabled={approvingId === draft.id} style={{ flex: 1 }}>
                          {approvingId === draft.id ? '入库中…' : `入库到${draft.target_label || DRAFT_LABELS[draft.entity_type]}`}
                        </Btn>
                        <Btn onClick={() => void ignoreDraft(draft)} disabled={approvingId === draft.id}>忽略</Btn>
                      </div>
                    ) : draft.status === 'accepted' ? (
                      <div style={{ display: 'flex', gap: '6px', marginTop: '9px' }}>
                        <Btn kind="danger" onClick={() => void undoDraft(draft)} disabled={approvingId === draft.id} style={{ flex: 1 }}>
                          {approvingId === draft.id ? '撤销中…' : '撤销入库'}
                        </Btn>
                      </div>
                    ) : (
                      <div style={{ marginTop: '8px', fontSize: '10px', color: 'var(--text-muted)' }}>已忽略</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          {/* 写作工具箱 */}
          {sidebarTab === 'toolbox' && (
          <WritingToolbox
            worldId={worldId || ''}
            storyId={current?.id || ''}
            getSelection={getToolSelection}
            applyPatch={applyToolPatch}
            onToast={setToast}
          />
          )}

          {/* AI 对话框 */}
          {sidebarTab === 'ai' && (
          <WritingSideAIChat
            worldId={worldId || ''}
            storyTitle={current?.title || ''}
            onToast={setToast}
          />
          )}
        </div>
      </aside>

      {/* 素材选择 / 生成弹窗 */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{ ...card, width: '640px', maxWidth: '92vw', maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'transparent' }}
          >
            <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--card-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--text-main)' }}>架构师模式 · 选素材</h2>
                <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>不选事件时，默认取最近 5 个事件生成。</p>
              </div>
              <button onClick={() => setModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {events.length === 0 ? (
                <SidebarEmpty text="当前世界还没有事件" />
              ) : (
                events.map((event) => {
                  const checked = selectedEventIds.includes(event.id)
                  return (
                    <label
                      key={event.id}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '10px 12px',
                        border: `1px solid ${checked ? 'var(--primary-color)' : 'var(--card-border)'}`,
                        borderRadius: '9px',
                        cursor: 'pointer',
                        background: checked ? 'rgba(128,128,128,0.08)' : 'transparent',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedEventIds((prev) => (prev.includes(event.id) ? prev.filter((id) => id !== event.id) : [...prev, event.id]))
                        }
                        style={{ marginTop: '3px', accentColor: 'var(--primary-color)' }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>{event.name}</div>
                        <div style={{ marginTop: '3px', fontSize: '10px', color: 'var(--text-muted)' }}>
                          {event.story_time || '时间未定'} · {event.event_status || 'occurred'}
                        </div>
                        {event.description && (
                          <div style={{ marginTop: '4px', fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.6 }}>{event.description}</div>
                        )}
                      </div>
                    </label>
                  )
                })
              )}
            </div>
            <div className="ctx-inject">
              <div className="ctx-head">
                <span>上下文注入</span>
                <small>只发送勾选内容，避免一次塞满设定</small>
              </div>
              <div className="ctx-grid">
                {([
                  ['characters', '人物设定', '当前出场人物'],
                  ['events', '事件因果', '当前事件与因果链'],
                  ['previous', '前置章节', '防断片'],
                  ['world', '世界观限制', '硬规则与边界'],
                ] as const).map(([key, label, hint]) => {
                  const checked = contextOptions[key]
                  return (
                    <label key={key} className={`ctx-check${checked ? ' is-on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setContextOptions((prev) => ({ ...prev, [key]: !prev[key] }))}
                        style={{ accentColor: 'var(--primary-color)' }}
                      />
                      <span>
                        <strong>{label}</strong>
                        <small>{hint}</small>
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
            <div style={{ padding: '14px 20px', borderTop: '1px dashed var(--card-border)', display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: '12px' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '11px', color: 'var(--primary-color)', fontWeight: 700 }}>
                作者预设推演方向（可选）
                <textarea
                  value={direction}
                  onChange={(event) => setDirection(event.target.value)}
                  rows={3}
                  placeholder="例如：这场戏不要让韩立当场摊牌，先隐忍观察。留空则由 AI 推演。"
                  style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.7, fontWeight: 400 }}
                />
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 400, lineHeight: 1.6 }}>方向约束剧情走向，不直接改写人物底色。</span>
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '11px', color: 'var(--primary-color)', fontWeight: 700 }}>
                  推演视角
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <select
                    value={perspectiveMode}
                    onChange={(event) => setPerspectiveMode(event.target.value)}
                    style={{ flex: 1, padding: '8px 10px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '12px', outline: 'none' }}
                  >
                    <option value="third_limited">第三人称限知（跟随角色）</option>
                    <option value="first_person">第一人称（代入角色）</option>
                    <option value="third_omniscient">第三人称全知（上帝视角）</option>
                    <option value="ensemble">群像多视角</option>
                  </select>

                  {(perspectiveMode === 'third_limited' || perspectiveMode === 'first_person') && (
                    <select
                      value={perspectiveChar}
                      onChange={(event) => setPerspectiveChar(event.target.value)}
                      style={{ flex: 1, padding: '8px 10px', borderRadius: '7px', border: '1px solid var(--card-border)', background: 'transparent', color: 'var(--text-main)', fontSize: '12px', outline: 'none' }}
                    >
                      <option value="">自动跟随主导人物</option>
                      {characters.map((c: any) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', lineHeight: 1.6 }}>视角决定读者跟随谁，不改变事件事实。设置会自动记住。</span>
              </div>
            </div>
            <div style={{ padding: '14px 20px', borderTop: '1px solid var(--card-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button onClick={() => setSelectedEventIds([])} style={tinyBtn}>清空选择</button>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Btn onClick={() => setModalOpen(false)}>取消</Btn>
                <Btn kind="primary" onClick={() => void generateStory()} disabled={generating || !worldId}>
                  {generating ? '生成中…' : '生成并打开章节'}
                </Btn>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteOpen && current && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div style={{ ...card, width: '380px', maxWidth: '92vw', padding: '22px', background: 'transparent' }}>
            <h3 style={{ margin: 0, fontSize: '16px', color: 'var(--text-main)' }}>删除《{current.title}》？</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
              章节与本章草稿会一起移入全局回收站，可随时恢复；已入库的实体不受影响。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
              <Btn onClick={() => setDeleteOpen(false)}>取消</Btn>
              <Btn kind="danger" onClick={() => void removeStory()}>删除章节</Btn>
            </div>
          </div>
        </div>
      )}

      {addToWorkOpen && current && (
        <AddToWorkModal
          lang="zh"
          works={addToWorkWorks}
          loading={addToWorkLoading}
          storyTitle={current.title}
          onAdd={confirmAddToWork}
          onClose={() => setAddToWorkOpen(false)}
        />
      )}

      {reviewTool && current && (
        <WritingReview
          key={reviewTool}
          toolId={reviewTool}
          storyId={current.id}
          worldId={worldId || ''}
          onClose={() => setReviewTool(null)}
          onToast={setToast}
        />
      )}

      {paletteOpen && (
        <div
          role="presentation"
          onClick={() => setPaletteOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '9vh 16px 16px', zIndex: 1100 }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="快捷命令"
            onClick={(event) => event.stopPropagation()}
            style={{ width: '100%', maxWidth: 560, background: 'var(--bg-color)', border: '1px solid var(--card-border)', borderRadius: 14, boxShadow: '0 30px 90px rgba(0,0,0,0.4)', overflow: 'hidden' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--card-border)' }}>
              <Search size={15} aria-hidden="true" />
              <input
                value={paletteQuery}
                onChange={(event) => setPaletteQuery(event.target.value)}
                placeholder="输入命令…（⌘/Ctrl + K）"
                autoFocus
                style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', color: 'var(--text-main)', fontSize: 14 }}
              />
              <button type="button" onClick={() => setPaletteOpen(false)} style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}>Esc</button>
            </div>
            <div style={{ maxHeight: 340, overflowY: 'auto', padding: 8 }}>
              {paletteCommands
                .filter((command) => !paletteQuery.trim() || command.label.includes(paletteQuery.trim()) || command.hint.includes(paletteQuery.trim()))
                .map((command) => (
                  <button
                    key={command.label}
                    type="button"
                    onClick={() => { setPaletteOpen(false); setPaletteQuery(''); command.run() }}
                    style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 12px', border: 'none', borderRadius: 8, background: 'transparent', color: 'var(--text-main)', fontSize: 13, cursor: 'pointer', textAlign: 'left' }}
                  >
                    <span>{command.label}</span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{command.hint}</span>
                  </button>
                ))}
              {paletteCommands.filter((command) => !paletteQuery.trim() || command.label.includes(paletteQuery.trim()) || command.hint.includes(paletteQuery.trim())).length === 0 && (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>没有匹配的命令</div>
              )}
            </div>
          </div>
        </div>
      )}

      {foreshadowOpen && worldId && (
        <ForeshadowBoard
          worldId={worldId}
          stories={stories}
          currentStoryId={current?.id}
          volumes={volumes}
          chapters={treeChapters}
          events={events.map((event) => ({ id: event.id, name: event.name }))}
          initialText={foreshadowSeed}
          onClose={() => setForeshadowOpen(false)}
          onToast={setToast}
          onSelectChapter={(id) => {
            const story = stories.find((item) => item.id === id)
            setForeshadowOpen(false)
            if (story) void selectStory(story)
          }}
        />
      )}

      {hoverCard && (
        <div className="ws-hover-card" style={{ left: hoverCard.x, top: hoverCard.y }}>
          <span>{hoverCard.kind}</span>
          <strong>{hoverCard.name}</strong>
          <p>{hoverCard.summary || '暂无补充设定'}</p>
          <small>来自当前世界设定</small>
        </div>
      )}

      {immersiveMode && (
        <button type="button" className="wp-immersive-exit" onClick={() => setImmersiveMode(false)}>
          退出沉浸 · Esc
        </button>
      )}

      {statsOpen && (
        <WritingStats
          stories={stories}
          volumes={volumes}
          chapters={treeChapters}
          current={current}
          onClose={() => setStatsOpen(false)}
        />
      )}

      {sensitiveOpen && (
        <SensitiveWords
          text={latestText.current || current?.plain_text || (current ? stripHtml(current.content) : '')}
          onClose={() => setSensitiveOpen(false)}
          onToast={setToast}
        />
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            bottom: '26px',
            transform: 'translateX(-50%)',
            zIndex: 1200,
            padding: '10px 16px',
            borderRadius: '10px',
            background: 'var(--text-main)',
            color: 'var(--bg-color)',
            fontSize: '12px',
            maxWidth: '520px',
            boxShadow: '0 12px 30px rgba(0,0,0,0.25)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}

function ToolbarBtn({
  label,
  title,
  onClick,
  active,
  children,
}: {
  label?: string
  title: string
  onClick: () => void
  active?: boolean
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      style={{
        minWidth: '22px',
        height: '20px',
        padding: '0 5px',
        borderRadius: '6px',
        border: `1px solid ${active ? 'var(--primary-color)' : 'transparent'}`,
        background: active ? 'rgba(124,109,237,0.14)' : 'transparent',
        color: 'var(--text-main)',
        fontSize: '11px',
        fontWeight: active ? 700 : 600,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {children ?? label}
    </button>
  )
}

function BubbleBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      style={{
        padding: '5px 8px',
        borderRadius: '6px',
        border: 'none',
        background: 'transparent',
        color: 'var(--text-main)',
        fontSize: '11px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  )
}

function SidebarEmpty({ text }: { text: string }) {
  return (
    <div style={{ padding: '24px 10px', textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
      {text}
    </div>
  )
}