import { useCallback, useEffect, useRef, useState } from 'react'
import { API_ORIGIN } from '../../api/config'

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  error?: boolean
}

const STORAGE_KEY = 'ws.write.ai.messages'

function loadMessages(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as ChatMessage[]) : []
  } catch {
    return []
  }
}

let seq = 0

/** 写作工作台侧栏内的 AI 对话框：直接复用全局 AI 助手接口，对话记录保存在本机。 */
export default function WritingSideAIChat({
  worldId,
  worldName,
  storyTitle,
  onToast,
}: {
  worldId: string
  worldName?: string
  storyTitle?: string
  onToast?: (message: string) => void
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(loadMessages)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages))
    } catch {
      /* 忽略本地存储失败 */
    }
  }, [messages])

  useEffect(() => {
    const node = listRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [messages, sending])

  const send = useCallback(
    async (preset?: string) => {
      const text = (preset ?? input).trim()
      if (!text || sending) return
      const userMessage: ChatMessage = { id: `u${Date.now()}_${seq += 1}`, role: 'user', content: text }
      const nextMessages = [...messages, userMessage]
      setMessages(nextMessages)
      setInput('')
      setSending(true)
      try {
        // AI 鉴权头（X-AI-API-Key / X-AI-Base-URL / X-AI-Model）由全局 fetch 桥接注入。
        const response = await fetch(`${API_ORIGIN}/api/assistant/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: nextMessages
              .slice(-18)
              .map((message) => ({ role: message.role, content: message.content })),
            context: {
              page: 'writing_workspace',
              page_label: '写作工作台',
              world_id: worldId || null,
              world_name: worldName || '',
              story_title: storyTitle || '',
            },
          }),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(String(data?.detail || `请求失败（HTTP ${response.status}）`))
        }
        const reply = String(data.reply || '').trim()
        setMessages((prev) => [
          ...prev,
          { id: `a${Date.now()}_${seq += 1}`, role: 'assistant', content: reply || 'AI 没有返回内容，请换个问法或稍后重试。' },
        ])
      } catch (error: any) {
        const message = String(error?.message || error)
        setMessages((prev) => [
          ...prev,
          { id: `e${Date.now()}_${seq += 1}`, role: 'assistant', content: message, error: true },
        ])
        onToast?.(message)
      } finally {
        setSending(false)
      }
    },
    [input, messages, sending, worldId, worldName, storyTitle, onToast]
  )

  const quickPrompts = [
    '帮我梳理本章的情节推进与下一步',
    '检查这一章的设定与既有世界设定是否冲突',
    '给我一段可替换的开头，保持当前文风',
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minHeight: '300px' }}>
      <div
        ref={listRef}
        style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', minHeight: '200px' }}
      >
        {messages.length === 0 && (
          <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', fontSize: '11px', lineHeight: 1.9, padding: '18px 8px' }}>
            向 AI 描述你的需求，它会结合当前世界与章节给出建议。
            <br />
            对话记录保存在本机。
          </div>
        )}
        {messages.map((message) => (
          <div key={message.id} style={{ display: 'flex', justifyContent: message.role === 'user' ? 'flex-end' : 'flex-start' }}>
            <div
              style={{
                maxWidth: '86%',
                padding: '8px 11px',
                borderRadius: '12px',
                fontSize: '11px',
                lineHeight: 1.75,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                background: message.role === 'user' ? 'var(--primary-color)' : 'transparent',
                color: message.role === 'user' ? 'var(--primary-text)' : 'var(--text-main)',
                border: message.role === 'user' ? 'none' : '1px solid var(--card-border)',
              }}
            >
              {message.content}
            </div>
          </div>
        ))}
        {sending && (
          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <div style={{ padding: '8px 11px', borderRadius: '12px', border: '1px solid var(--card-border)', fontSize: '11px', color: 'var(--text-muted)' }}>
              AI 正在思考…
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => void send(prompt)}
            disabled={sending}
            style={{
              padding: '4px 8px',
              fontSize: '10px',
              borderRadius: '999px',
              border: '1px solid var(--card-border)',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: sending ? 'wait' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {prompt}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
          rows={2}
          placeholder="输入问题或指令…（Enter 发送，Shift+Enter 换行）"
          style={{
            flex: 1,
            resize: 'none',
            padding: '7px 9px',
            fontSize: '11px',
            lineHeight: 1.6,
            borderRadius: '10px',
            border: '1px solid var(--card-border)',
            background: 'transparent',
            color: 'var(--text-main)',
            outline: 'none',
          }}
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || !input.trim()}
          style={{
            padding: '7px 12px',
            fontSize: '11px',
            borderRadius: '10px',
            border: 'none',
            background: 'var(--primary-color)',
            color: 'var(--primary-text)',
            cursor: sending || !input.trim() ? 'not-allowed' : 'pointer',
            flex: '0 0 auto',
            fontWeight: 600,
          }}
        >
          {sending ? '…' : '发送'}
        </button>
      </div>
    </div>
  )
}
