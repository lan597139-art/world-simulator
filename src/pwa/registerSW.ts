/**
 * PWA service worker 注册。
 *
 * 仅在生产构建中注册，避免开发环境缓存干扰。安装后应用壳可离线打开；
 * 检测到新版本 SW 时向页面派发 `pwa-update-available` 事件，并暴露
 * `applyPWAUpdate()` 供用户一键刷新到新版本。
 */

const SW_URL = '/sw.js'

let applying = false

export function isPWASupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && window.isSecureContext !== false
}

function applyPWAUpdate(): void {
  if (applying) return
  applying = true
  navigator.serviceWorker.getRegistration().then((registration) => {
    const waiting = registration?.waiting
    if (waiting) {
      waiting.postMessage('SKIP_WAITING')
      waiting.addEventListener('statechange', () => {
        if (waiting.state === 'activated') window.location.reload()
      })
    } else {
      window.location.reload()
    }
  }).catch(() => {
    window.location.reload()
  })
}

export function registerSW(): void {
  if (!isPWASupported() || !import.meta.env.PROD) return
  if (navigator.serviceWorker.getRegistration(SW_URL)) return

  window.addEventListener('pwa-reload', applyPWAUpdate)

  window.navigator.serviceWorker.register(SW_URL).then((registration) => {
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing
      if (!installing) return
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          window.dispatchEvent(new Event('pwa-update-available'))
        }
      })
    })
  }).catch((reason) => {
    // 注册失败不影响应用本身，仅记录。
    console.warn('[pwa] service worker 注册失败：', reason)
  })
}
