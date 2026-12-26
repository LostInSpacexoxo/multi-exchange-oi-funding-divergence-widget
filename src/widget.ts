import type { Snapshot } from './index.js'
import { css } from './styles.js'
export interface WidgetOptions {
  symbol?: string
  endpoint?: string
  theme?: 'dark' | 'light'
  compact?: boolean
  pollMs?: number
}
const script = (
  typeof document !== 'undefined' ? document.currentScript : null
) as HTMLScriptElement | null
const origin = script?.src ? new URL(script.src).origin : ''
const instances = new WeakMap<HTMLElement, () => void>()
const names: Record<string, string> = {
  gateio: 'Gate.io',
  kucoin: 'KuCoin',
  coinbase: 'Coinbase',
  hyperliquid: 'Hyperliquid',
  kraken: 'Kraken',
  htx: 'HTX',
  binance: 'Binance',
  bybit: 'Bybit',
  okx: 'OKX',
  bitget: 'Bitget',
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = text
  return e
}
function svg(width: number, height: number) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  node.setAttribute('viewBox', `0 0 ${width} ${height}`)
  node.setAttribute('width', String(width))
  return node
}
function stroke(node: SVGSVGElement, d: string, color: string, width: number) {
  const p = document.createElementNS(node.namespaceURI, 'path')
  p.setAttribute('d', d)
  p.setAttribute('stroke', color)
  p.setAttribute('stroke-width', String(width))
  p.setAttribute('fill', 'none')
  node.append(p)
}
function gauge(data: Snapshot) {
  const g = el('div', 'gauge'),
    arc = svg(180, 92)
  const label = data.weightedRate8h === null ? 'No coverage' : data.regime.replace('-', ' ')
  arc.setAttribute('role', 'img')
  arc.setAttribute('aria-label', 'Crowding: ' + label)
  const point = (i: number, r: number) =>
    `${90 - r * Math.cos((i * Math.PI) / 45)} ${90 - r * Math.sin((i * Math.PI) / 45)}`
  for (let i = 0; i < 45; i++) {
    const color = i < 16 ? 'var(--neg)' : i > 28 ? 'var(--pos)' : 'var(--muted)'
    stroke(
      arc,
      `M${point(i + 0.5, 65)} L${point(i + 0.5, 82)}`,
      data.weightedRate8h === null ? 'var(--line)' : color,
      3.3,
    )
  }
  if (data.weightedRate8h !== null) {
    const angle = 22.5 + Math.max(-22, Math.min(22, data.weightedRate8h * 45000))
    const marker = `M${point(angle, 59)} L${point(angle, 89)}`
    stroke(arc, marker, 'var(--bg)', 7)
    stroke(arc, marker, 'var(--ink)', 3)
  }
  const ends = el('div', 'ends')
  ends.append(el('span', '', 'Short'), el('span', '', 'Long'))
  g.append(arc, el('strong', '', label), ends)
  return g
}
const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 2,
})
const pct = (v: number | null, digits = 4) =>
  v === null ? '—' : (v > 0 ? '+' : '') + v.toFixed(digits) + '%'
const rate = (r: number | null) => pct(r === null ? null : r * 100)
const sign = (v: number | null) => (v === null || v === 0 ? '' : v > 0 ? 'up' : 'down')
function bar(value: number | null, share: boolean, scale: number) {
  const amount = value ?? 0
  const cell = el('div', 'value ' + (share ? 'share' : 'rate ' + sign(value)))
  const track = el('div', 'track'),
    fill = el('i')
  fill.style.width = Math.min(100, Math.abs(amount) * scale) + '%'
  fill.style.left = share ? '0' : Math.max(0, 50 + Math.min(0, amount) * scale) + '%'
  track.append(fill)
  const label = share ? (value === null ? '—' : value.toFixed(1) + '%') : rate(value)
  cell.append(track, el('span', '', label))
  return cell
}
function render(data: Snapshot) {
  const body = el('div'),
    summary = el('div', 'summary'),
    metrics = el('div', 'metrics')
  const rows = [...data.rows].sort((a, b) => (b.oiUsd ?? -1) - (a.oiUsd ?? -1))
  const covered = rows.filter((r) => r.market === 'perp' && r.rate8h !== null && r.oiUsd).length
  function metric(label: string, value: string, note: string, tone = '') {
    const item = el('div', 'metric')
    item.append(el('small', '', label), el('strong', tone, value), el('small', '', note))
    metrics.append(item)
  }
  metric('Funding / 8h', rate(data.weightedRate8h), 'OI weighted', sign(data.weightedRate8h))
  metric('Annualized', pct(data.annualizedPct, 2), 'Simple APR', sign(data.annualizedPct))
  metric(
    'Open interest',
    money.format(data.totalOiUsd),
    covered + ' of ' + rows.length + ' weighted',
  )
  summary.append(gauge(data), metrics)
  body.append(summary)
  const name = (key: string) => (Object.hasOwn(names, key) ? names[key]! : key)
  for (const r of rows.filter((r) => r.alerts.length)) {
    const alert = el('div', 'warning')
    alert.append(
      el('b', '', name(r.exchange)),
      ...r.alerts.map((a) => el('span', 'badge', a)),
      el('span', '', r.sharePct?.toFixed(1) + '% of OI at ' + rate(r.rate8h) + ' funding'),
    )
    body.append(alert)
  }
  const head = el('div', 'line head')
  head.append(
    el('span', '', 'Exchange'),
    el('span', 'value', 'Funding / 8h'),
    el('span', 'value', 'OI share'),
    el('span', '', 'OI (USD)'),
  )
  body.append(head)
  const max = Math.max(0.0001, ...rows.map((r) => Math.abs(r.rate8h ?? 0)))
  for (const r of rows) {
    const line = el('div', 'line')
    const company = el('div', 'name')
    const dot = el('i', 'dot')
    dot.style.backgroundColor = r.alerts.length
      ? 'var(--alert)'
      : r.market === 'perp'
        ? 'var(--pos)'
        : 'var(--muted)'
    company.append(dot, document.createTextNode(name(r.exchange)))
    line.title = [
      r.instrument ?? r.market,
      'Mark ' + (r.mark ?? '—'),
      'Index ' + (r.index ?? '—'),
      '24h ' + (r.volumeUsd ? money.format(r.volumeUsd) : '—'),
      'Z ' + (r.zScore?.toFixed(2) ?? '—'),
      'Spread ' + rate(r.spread8h),
    ].join(' · ')
    line.append(
      company,
      r.market === 'perp' ? bar(r.rate8h, false, 50 / max) : el('small', '', r.market),
      bar(r.sharePct, true, 1),
      el('span', '', r.oiUsd === null ? '—' : money.format(r.oiUsd)),
    )
    body.append(line)
  }
  const footer = el('footer')
  footer.append(
    el(
      'span',
      '',
      data.symbol +
        ' · ' +
        (data.fixture ? 'Fixture data' : 'Updated ' + new Date(data.asOf).toLocaleTimeString()),
    ),
    el('span', '', 'Median funding ' + rate(data.medianRate8h)),
  )
  body.append(footer)
  return body
}

export function mount(target: string | HTMLElement, options: WidgetOptions = {}) {
  const host = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
  if (!host) throw Error('Missing widget container')
  instances.get(host)?.()
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  const data = host.dataset
  let symbol = options.symbol ?? data.symbol ?? 'BTC/USDT'
  const endpoint = options.endpoint ?? data.endpoint ?? origin + '/api/divergence'
  const panel = el('section', (options.theme ?? data.theme) === 'light' ? '' : 'dark')
  panel.classList.toggle(
    'compact',
    options.compact ?? (data.compact !== undefined && data.compact !== 'false'),
  )
  const header = el('header'),
    controls = el('div', 'controls'),
    select = el('select')
  select.setAttribute('aria-label', 'Trading pair')
  for (const s of new Set([symbol, 'BTC/USDT', 'ETH/USDT', 'SOL/USDT']))
    select.add(new Option(s, s))
  const toggle = el('button')
  toggle.type = 'button'
  toggle.title = 'Toggle light and dark theme'
  toggle.setAttribute('aria-label', toggle.title)
  const icon = svg(18, 18)
  stroke(
    icon,
    'M9 5a4 4 0 1 0 .01 0M9 0v3M9 15v3M0 9h3M15 9h3M2.6 2.6l2 2M13.4 13.4l2 2M2.6 15.4l2-2M13.4 4.6l2-2',
    'currentColor',
    1.5,
  )
  toggle.append(icon)
  toggle.onclick = () => {
    panel.classList.toggle('dark')
  }
  controls.append(select, toggle)
  header.append(el('h2', '', 'Perpetual crowding'), controls)
  const status = el('div', 'warning', 'Loading market data…'),
    content = el('div')
  status.setAttribute('role', 'status')
  panel.append(header, status, content)
  root.replaceChildren(el('style', '', css), panel)
  let timer: number | undefined,
    controller: AbortController | undefined,
    disposed = false
  async function refresh() {
    if (disposed) return
    window.clearTimeout(timer)
    controller?.abort()
    const active = (controller = new AbortController())
    const timeout = window.setTimeout(() => active.abort(), 22000)
    try {
      const url = new URL(endpoint, document.baseURI)
      url.searchParams.set('symbol', symbol)
      const response = await fetch(url, { signal: active.signal, credentials: 'omit' })
      if (!response.ok) throw Error()
      const result: Snapshot = await response.json()
      if (controller !== active || disposed) return
      content.replaceChildren(render(result))
      status.style.display = 'none'
    } catch {
      if (controller !== active || disposed) return
      status.style.display = 'flex'
      status.textContent = content.firstChild
        ? 'Update failed · showing previous data'
        : 'Market feed unavailable'
    } finally {
      window.clearTimeout(timeout)
      if (!disposed && controller === active && options.pollMs !== 0)
        timer = window.setTimeout(refresh, Math.max(5000, options.pollMs ?? 15000))
    }
  }
  select.onchange = () => {
    symbol = select.value
    content.replaceChildren()
    status.textContent = 'Loading market data…'
    status.style.display = 'flex'
    void refresh()
  }
  function destroy() {
    if (disposed) return
    disposed = true
    controller?.abort()
    window.clearTimeout(timer)
    root.replaceChildren()
    instances.delete(host!)
  }
  instances.set(host, destroy)
  void refresh()
  return { refresh, destroy }
}
if (typeof document !== 'undefined') {
  const start = () =>
    document.querySelectorAll<HTMLElement>('[data-siebly-oi-funding-widget]').forEach((node) => {
      if (!instances.has(node)) mount(node)
    })
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}
