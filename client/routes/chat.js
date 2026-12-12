import { Router } from 'express'
import Anthropic from '@anthropic-ai/sdk'

export function createChatRoutes() {
  const router = Router()

  // GET /api/chat — enabled when ANTHROPIC_API_KEY is set
  router.get('/chat', (_req, res) => {
    res.json({ enabled: !!process.env.ANTHROPIC_API_KEY })
  })

  // POST /api/chat — stream assistant reply via SSE
  router.post('/chat', async (req, res) => {
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(503).json({ error: 'ANTHROPIC_API_KEY is not configured' })
    }

    const { messages = [], context = '' } = req.body

    const system = [
      'You are a writing assistant embedded in My Editor, a focused markdown editor.',
      'Help the user with their document — suggest edits, improve clarity, answer questions about the content.',
      '',
      context ? `── Context ──\n${context}\n── End of context ──` : '(no document context provided)',
      '',
      'Keep replies concise and practical. Use markdown formatting where helpful.',
    ].join('\n')

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')

    try {
      const clientOpts = { apiKey: process.env.ANTHROPIC_API_KEY }
      if (process.env.ANTHROPIC_BASE_URL) clientOpts.baseURL = process.env.ANTHROPIC_BASE_URL
      const client = new Anthropic(clientOpts)

      const stream = client.messages.stream({
        model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001',
        max_tokens: 1024,
        system,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
      })

      stream.on('text', (token) => {
        res.write(`data: ${JSON.stringify({ token })}\n\n`)
      })

      await stream.finalMessage()
      res.write('data: [DONE]\n\n')
      res.end()
    } catch (err) {
      if (!res.headersSent) {
        return res.status(500).json({ error: err.message })
      }
      res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`)
      res.end()
    }
  })

  return router
}
