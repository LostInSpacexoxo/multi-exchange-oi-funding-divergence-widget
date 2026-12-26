import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { createWidgetServer, snapshot } from '../dist/index.js'

test('loopback proxy serves CORS fixture endpoints and embeds the configured symbol', async (t) => {
  const server = createWidgetServer({ fixture: true, symbol: 'SOL/USDT' })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const get = (path) => fetch(url + path)
  const health = await get('/health')
  assert.equal(health.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(await health.json(), { ok: true, fixture: true })
  const html = await (await get('/embed.html')).text()
  assert.match(html, /data-symbol="SOL\/USDT"/)
  assert.match(html, /SieblyOiFundingWidget.mount/)
  const script = await get('/widget.js')
  assert.match(script.headers.get('content-type'), /javascript/)
  assert.match(await script.text(), /SieblyOiFundingWidget/)
  const api = '/api/divergence'
  assert.equal((await (await get(api)).json()).symbol, 'SOL/USDT')
  const expected = await snapshot('BTC/USDT', { fixture: true })
  assert.deepEqual(await (await get(api + '?symbol=BTC%2FUSDT')).json(), expected)
  assert.equal((await get(api + '?symbol=bad')).status, 400)
  assert.equal((await get('/api/order')).status, 404)
  assert.equal((await fetch(url + api, { method: 'POST' })).status, 405)
  assert.equal((await fetch(url + api, { method: 'OPTIONS' })).status, 204)
})

test('IIFE automatic and explicit mounts, safe text, theme, pair change, stale data and cleanup', async (t) => {
  const dom = new JSDOM(
    '<div id="auto" data-siebly-oi-funding-widget data-theme="light" data-compact></div><div id="manual"></div>',
    { runScripts: 'dangerously', url: 'https://demo.invalid/' },
  )
  const { window: w } = dom
  t.after(() => w.close())
  const data = await snapshot('BTC/USDT', { fixture: true })
  const payload = '<img src=x onerror=alert(1)>'
  data.symbol = payload
  data.rows[0].exchange = payload
  data.rows[0].alerts = [payload]
  const urls = []
  w.fetch = async (url) => {
    urls.push(url.href)
    return { ok: true, json: async () => data }
  }
  const script = w.document.createElement('script')
  script.textContent = await readFile('dist/widget.js', 'utf8')
  w.document.head.append(script)
  const tick = () => new Promise((resolve) => setImmediate(resolve))
  await tick()
  const auto = w.document.querySelector('#auto').shadowRoot
  assert.ok(auto.querySelector('section.compact:not(.dark)'))
  assert.equal(auto.querySelectorAll('.line:not(.head)').length, 10)
  assert.equal(auto.querySelectorAll('.track').length, 20)
  assert.equal(auto.querySelectorAll('img').length, 0)
  assert.ok(auto.textContent.includes(payload))
  assert.ok(auto.querySelector('.badge'))
  assert.ok(auto.querySelector('svg[role=img]'))
  auto.querySelector('button').click()
  assert.ok(auto.querySelector('section.dark'))
  const select = auto.querySelector('select')
  select.value = 'ETH/USDT'
  select.dispatchEvent(new w.Event('change'))
  await tick()
  assert.ok(urls.at(-1).includes('ETH%2FUSDT'))
  const mount = w.SieblyOiFundingWidget.mount('#manual', {
    endpoint: 'https://demo.invalid/feed',
    pollMs: 0,
  })
  await tick()
  assert.ok(urls.at(-1).includes('/feed?'))
  w.fetch = async () => ({ ok: false })
  await mount.refresh()
  const manual = w.document.querySelector('#manual').shadowRoot
  assert.ok(manual.querySelector('footer'))
  assert.match(manual.querySelector('[role=status]').textContent, /previous/)
  mount.destroy()
  assert.equal(manual.childNodes.length, 0)
  assert.equal(typeof (await import('../dist/widget.mjs')).mount, 'function')
})
