/**
 * API 地址与访客 Key 桥接：
 * - 本地开发默认 http://127.0.0.1:8000，保持现有调用不变。
 * - 线上通过 VITE_API_BASE_URL 指定公网后端地址。
 * - 访客在「AI 接入」填写的 Key 只保存在本浏览器，
 *   每次请求通过 X-AI-* 请求头携带，服务端不保存。
 */
import { loadAiSettings } from './aiSettings'
import { getAuthToken } from './authToken'
import { loadLanguage } from '../i18n'

export const LEGACY_API_ORIGIN = 'http://127.0.0.1:8000'

/**
 * 生产环境默认 API 域名。当 Vercel 未注入 VITE_API_BASE_URL 时，
 * 生产构建仍能指向公网后端；本地开发（import.meta.env.PROD 为 false）
 * 继续使用 LEGACY_API_ORIGIN。可通过 VITE_API_BASE_URL 覆盖。
 */
export const PRODUCTION_API_ORIGIN = 'https://api.psyengine.top'

const configured = (import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '')

/**
 * 解析运行时使用的 API 地址。
 * - 生产环境默认**同源**：前端与 /api 函数在同一个 Vercel 项目，同源请求不触发 CORS，
 *   也不受自定义域名（如 app.psyengine.top）与后端 CORS 白名单的限制。
 * - 仅当显式配置了独立后端（非 vercel.app 域名，例如 api.psyengine.top）时才跨域。
 * - 本地开发继续指向 127.0.0.1:8000（或 VITE_API_BASE_URL）。
 */
function resolveApiOrigin(): string {
  if (import.meta.env.PROD) {
    return configured && !/vercel\.app$/i.test(configured) ? configured : ''
  }
  return configured || LEGACY_API_ORIGIN
}

export const API_ORIGIN = resolveApiOrigin()

function needsAiKey(url: string) {
  try {
    const path = new URL(url, window.location.origin).pathname
    return (
      path === '/api/ai/status' ||
      path === '/api/simulate' ||
      path.startsWith('/api/writing/') ||
      path.startsWith('/api/branches/') ||
      /^\/api\/events\/[^/]+\/directions\/suggest$/.test(path) ||
      path === '/api/assistant/chat' ||
      path.startsWith('/api/chat/') ||
      /^\/api\/personas\/[^/]+\/chat$/.test(path) ||
      /^\/api\/writings\/[^/]+\/(analyze|extract)$/.test(path) ||
      path === '/api/world-library/extract' ||
      /^\/api\/characters\/[^/]+\/biography\/generate$/.test(path)
    )
  } catch {
    return false
  }
}

function withAiHeaders(url: string, init?: RequestInit): RequestInit | undefined {
  if (!needsAiKey(url)) return init
  const settings = loadAiSettings()
  if (!settings.apiKey) return init
  const headers = new Headers(init?.headers)
  headers.set('X-AI-API-Key', settings.apiKey)
  if (settings.baseUrl) headers.set('X-AI-Base-URL', settings.baseUrl)
  if (settings.model) headers.set('X-AI-Model', settings.model)
  return { ...init, headers }
}

function withAuthHeader(url: string, init?: RequestInit): RequestInit | undefined {
  try {
    const path = new URL(url, window.location.origin).pathname
    const token = getAuthToken()
    if (!token || !path.startsWith('/api/') || path === '/api/auth/status' || path === '/api/auth/login' || path === '/api/auth/setup') {
      return init
    }
    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${token}`)
    return { ...init, headers }
  } catch {
    return init
  }
}

function withYunbaoHeader(url: string, init?: RequestInit): RequestInit | undefined {
  try {
    if (sessionStorage.getItem('ws.yunbaoWorkspace') !== '1') return init
    const path = new URL(url, window.location.origin).pathname
    if (!path.startsWith('/api/')) return init
    const headers = new Headers(init?.headers)
    headers.set('X-Yunbao-Workspace', '1')
    return { ...init, headers }
  } catch {
    return init
  }
}

function withLanguageHeader(url: string, init?: RequestInit): RequestInit | undefined {
  try {
    const path = new URL(url, window.location.origin).pathname
    if (!path.startsWith('/api/')) return init
    const headers = new Headers(init?.headers)
    headers.set('Accept-Language', loadLanguage() === 'zh' ? 'zh-CN' : 'en')
    return { ...init, headers }
  } catch {
    return init
  }
}

function withRequestHeaders(url: string, init?: RequestInit): RequestInit | undefined {
  return withLanguageHeader(url, withAuthHeader(url, withYunbaoHeader(url, withAiHeaders(url, init))))
}

export function installApiOriginBridge() {
  const nativeFetch = window.fetch.bind(window)
  const target = resolveApiOrigin()
  const rewrite = (url: string) => url.replace(/^http:\/\/127\.0\.0\.1:8000/, target)
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') {
      const url = rewrite(input)
      return nativeFetch(url, withRequestHeaders(url, init)).then((response) => {
        if (response.status === 401 && getAuthToken() && !url.includes('/api/auth/')) {
          window.dispatchEvent(new Event('ws-auth-required'))
        }
        return response
      })
    }
    if (input instanceof URL) {
      const url = rewrite(input.toString())
      return nativeFetch(url, withRequestHeaders(url, init)).then((response) => {
        if (response.status === 401 && getAuthToken() && !url.includes('/api/auth/')) {
          window.dispatchEvent(new Event('ws-auth-required'))
        }
        return response
      })
    }
    if (input instanceof Request) {
      const nextUrl = rewrite(input.url)
      if (nextUrl === input.url) return nativeFetch(input, init)
      return nativeFetch(new Request(nextUrl, input), init)
    }
    return nativeFetch(input, init)
  }
}
