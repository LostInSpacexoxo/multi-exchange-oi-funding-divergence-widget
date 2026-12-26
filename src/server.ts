import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { snapshot, type Snapshot } from './snapshot.js'
import { normalize } from './engine.js'

export function createWidgetServer(options: { symbol?: string; fixture?: boolean } = {}) {
  const symbol = normalize(options.symbol ?? 'BTC/USDT')
  const fixture = options.fixture === true
  const html = readFileSync(new URL('../demo/index.html', import.meta.url), 'utf8').replace(
    'data-symbol="BTC/USDT"',
    'data-symbol="' + symbol + '"',
  )
  const script = readFileSync(new URL('./widget.js', import.meta.url))
  const cache = new Map<string, { time: number; result: Promise<Snapshot> }>()
  return createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    function send(status: number, body: string | Buffer, type = 'text/plain') {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' })
      res.end(body)
    }
    if (req.method === 'OPTIONS') return send(204, '')
    if (req.method !== 'GET') return send(405, 'GET only')
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      switch (url.pathname) {
        case '/health':
          return send(200, JSON.stringify({ ok: true, fixture }), 'application/json')
        case '/widget.js':
          return send(200, script, 'text/javascript')
        case '/':
        case '/embed.html':
          return send(200, html, 'text/html')
        case '/api/divergence': {
          const pair = normalize(url.searchParams.get('symbol') ?? symbol)
          const now = Date.now()
          for (const [key, entry] of cache) if (now - entry.time > 20000) cache.delete(key)
          let entry = cache.get(pair)
          if (!entry || now - entry.time >= 10000) {
            if (!entry && cache.size >= 12) return send(429, 'Too many pairs')
            const result = snapshot(pair, { fixture })
            entry = { time: now, result }
            cache.set(pair, entry)
          }
          return send(200, JSON.stringify(await entry.result), 'application/json')
        }
        default:
          return send(404, 'Not found')
      }
    } catch {
      return send(400, 'Invalid request')
    }
  })
}
