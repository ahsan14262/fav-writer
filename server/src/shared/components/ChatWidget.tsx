import { useEffect, useRef, useState } from 'react'

interface ChatWidgetProps {
  title?: string
  getContext: () => string
}

interface Message {
  role: 'user' | 'assistant'
  content: string
}

export default function ChatWidget({ title = 'Writing assistant', getContext }: ChatWidgetProps) {
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const getContextRef = useRef(getContext)
  getContextRef.current = getContext

  useEffect(() => {
    fetch('/api/chat')
      .then(r => r.json())
      .then(data => setEnabled(!!data.enabled))
      .catch(() => setEnabled(false))
  }, [])

  useEffect(() => {
    if (!open || !listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, open])

  if (!enabled) return null

  async function send() {
    const text = input.trim()
    if (!text || streaming) return
    const nextMessages: Message[] = [...messages, { role: 'user', content: text }]
    setMessages(nextMessages)
    setInput('')
    setStreaming(true)

    const assistant: Message = { role: 'assistant', content: '' }
    setMessages([...nextMessages, assistant])

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages,
          context: getContextRef.current(),
        }),
      })

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: 'Server error' }))
        setMessages([...nextMessages, { role: 'assistant', content: `⚠ ${err.error}` }])
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let content = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n')
        buffer = parts.pop() ?? ''
        for (const line of parts) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6).trim()
          if (data === '[DONE]') continue
          try {
            const parsed = JSON.parse(data)
            if (parsed.token) {
              content += parsed.token
              setMessages([...nextMessages, { role: 'assistant', content }])
            } else if (parsed.error) {
              content = `⚠ ${parsed.error}`
              setMessages([...nextMessages, { role: 'assistant', content }])
            }
          } catch { /* ignore partial JSON */ }
        }
      }
    } catch (err) {
      setMessages([
        ...nextMessages,
        { role: 'assistant', content: `⚠ ${err instanceof Error ? err.message : 'Failed'}` },
      ])
    } finally {
      setStreaming(false)
    }
  }

  return (
    <>
      <button
        type="button"
        title={title}
        aria-label={title}
        onClick={() => setOpen(o => !o)}
        className="fixed bottom-8 right-6 z-50 w-11 h-11 rounded-full bg-text-primary text-white text-lg shadow-medium hover:bg-text-secondary transition-colors"
      >
        ✦
      </button>

      {open && (
        <div className="fixed bottom-24 right-6 z-50 w-80 max-h-[70vh] flex flex-col bg-white border border-border rounded-lg shadow-elevated overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <span className="text-label font-semibold text-text-primary">{title}</span>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(false)}
              className="text-text-tertiary hover:text-text-primary px-1"
            >
              ×
            </button>
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[200px]">
            {messages.length === 0 && (
              <p className="text-caption text-text-tertiary text-center py-6">
                Ask anything about this document…
              </p>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={[
                  'text-body whitespace-pre-wrap rounded-md px-2.5 py-2',
                  m.role === 'user'
                    ? 'bg-text-primary text-white ml-6'
                    : 'bg-surface-subtle text-text-primary mr-6',
                ].join(' ')}
              >
                {m.content || (streaming && i === messages.length - 1 ? '…' : '')}
              </div>
            ))}
          </div>

          <div className="flex gap-2 p-3 border-t border-border">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              rows={1}
              placeholder="Ask anything…"
              className="flex-1 text-body border border-border rounded-md px-2 py-1.5 resize-none focus:outline-none focus:border-accent"
            />
            <button
              type="button"
              disabled={streaming || !input.trim()}
              onClick={() => void send()}
              className="w-8 h-8 rounded-md bg-accent text-white disabled:opacity-40"
            >
              ↑
            </button>
          </div>
        </div>
      )}
    </>
  )
}
