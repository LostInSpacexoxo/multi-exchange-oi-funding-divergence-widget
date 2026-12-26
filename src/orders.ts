import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rmdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Decimal } from 'decimal.js'
import { fixtureMarket, normalize, validateExchanges, type Exchange } from './engine.js'
import {
  cancel,
  credentials,
  instrumentRules,
  required,
  submit,
  type Target,
  type Template,
} from './routing.js'

export const notice =
  'Hyperliquid SDK attempts SIEBLY referral and applies a 0.1% builder fee when approved. A main wallet may automatically approve it.'
const session = randomUUID()
const maximum = { order: 100, session: 250, daily: 500, open: 5 }
function limits() {
  function cap(name: keyof typeof maximum) {
    const value = Number(
      required('OI_MAX_' + name.toUpperCase() + (name === 'open' ? '_ORDERS' : '_USD')),
    )
    if (
      !Number.isFinite(value) ||
      value <= 0 ||
      value > maximum[name] ||
      (name === 'open' && !Number.isInteger(value))
    )
      throw Error('Invalid ' + name + ' cap')
    return value
  }
  return { order: cap('order'), session: cap('session'), daily: cap('daily'), open: cap('open') }
}

interface Entry extends Target {
  account: string
  session: string
  time: number
  usd: number
  state: 'pending' | 'open' | 'cancelled'
  id?: string
}
const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)
const accountId = (key: string) => createHash('sha256').update(key).digest('hex')

async function journal<T>(fn: (records: Entry[], save: () => Promise<void>) => Promise<T>) {
  const dir = join(homedir(), '.siebly-oi'),
    file = join(dir, 'orders.json'),
    lock = join(dir, 'lock')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await mkdir(lock).catch(() => {
    throw Error('Order journal locked or inaccessible')
  })
  try {
    const raw = await readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return '[]'
      throw Error('Cannot read journal')
    })
    let records: Entry[]
    try {
      records = JSON.parse(raw)
      if (
        !Array.isArray(records) ||
        records.some(
          (r) =>
            !r ||
            !Number.isSafeInteger(r.time) ||
            !Number.isFinite(r.usd) ||
            r.usd <= 0 ||
            !['pending', 'open', 'cancelled'].includes(r.state) ||
            typeof r.instrument !== 'string' ||
            typeof r.session !== 'string' ||
            typeof r.account !== 'string' ||
            (r.state === 'open' && !validId(r.id)),
        )
      )
        throw Error()
    } catch {
      throw Error('Invalid order journal')
    }
    const save = async () => {
      const tmp = file + '.' + randomUUID()
      await writeFile(tmp, JSON.stringify(records) + '\n', { flag: 'wx', mode: 0o600, flush: true })
      await rename(tmp, file)
    }
    return await fn(records, save)
  } finally {
    await rmdir(lock)
  }
}

export interface OrderRequest {
  exchange: Exchange
  symbol: string
  side: 'sell' | 'buy'
  notionalUsd: number
  fixture?: boolean
  live?: boolean
}

async function template(
  { exchange, side, notionalUsd, fixture }: OrderRequest,
  symbol: string,
): Promise<Template> {
  const base = symbol.split('/')[0]!
  const rules = fixture
    ? {
        symbol,
        price: fixtureMarket(exchange, symbol).mark!,
        step: 1e-8,
        tick: 0.01,
        multiplier: 1,
        asset: undefined,
      }
    : await instrumentRules(exchange, base).catch(() => {
        throw Error('Perpetual pricing or sizing unavailable')
      })
  const { step, tick, multiplier, asset } = rules
  if (
    !step ||
    !tick ||
    !multiplier ||
    ![step, tick, multiplier].every((v) => Number.isFinite(v) && v > 0)
  )
    throw Error('Missing contract specifications')
  const price = new Decimal(rules.price)
    .div(tick)
    .toDecimalPlaces(0, side === 'sell' ? Decimal.ROUND_UP : Decimal.ROUND_DOWN)
    .mul(tick)
  const sizingPrice = Decimal.max(price, rules.price)
  const quantity = new Decimal(notionalUsd)
    .div(sizingPrice)
    .div(multiplier)
    .div(step)
    .floor()
    .mul(step)
  if (
    price.lte(0) ||
    quantity.lte(0) ||
    !quantity.isFinite() ||
    quantity.mul(sizingPrice).mul(multiplier).gt(notionalUsd) ||
    !quantity.equals(quantity.toNumber()) ||
    !price.equals(price.toNumber())
  )
    throw Error('Unsafe size or below a contract increment')
  return {
    exchange,
    instrument: rules.symbol,
    asset,
    side,
    price: price.toFixed(),
    quantity: quantity.toFixed(),
  }
}

export type OrderPlan = Template & {
  symbol: string
  notionalUsd: number
  fixture: boolean
  type: 'post-only'
} & ({ dryRun: true; orderId?: never } | { dryRun: false; orderId: string })

export async function planOrder(input: OrderRequest): Promise<OrderPlan> {
  const request = { ...input }
  const { exchange, side, notionalUsd, fixture } = request
  const symbol = normalize(request.symbol)
  validateExchanges([exchange])
  if (side !== 'sell' && side !== 'buy') throw Error('Expected buy or sell')
  if (!Number.isFinite(notionalUsd) || notionalUsd <= 0 || notionalUsd > maximum.order)
    throw Error('Invalid size or order cap exceeded')
  const live = request.live === true
  if (live && fixture) throw Error('Cannot submit fixtures')
  const caps = live ? limits() : maximum
  if (notionalUsd > caps.order) throw Error('Order cap exceeded')
  const auth = live ? credentials(exchange) : undefined
  const order = await template(request, symbol)
  const plan = {
    ...order,
    symbol,
    notionalUsd,
    fixture: !!fixture,
    type: 'post-only' as const,
  }
  if (!auth) return { ...plan, dryRun: true }
  return journal(async (records, save) => {
    const time = Date.now(),
      day = Math.floor(time / 86400000)
    const total = (matches: (r: Entry) => boolean) =>
      records.filter(matches).reduce((s, r) => s.plus(r.usd), new Decimal(notionalUsd))
    if (total((r) => r.session === session || time - r.time < 30 * 60 * 1000).gt(caps.session))
      throw Error('Session cap exceeded')
    if (total((r) => Math.floor(r.time / 86400000) >= day).gt(caps.daily))
      throw Error('Daily cap exceeded')
    if (records.filter((r) => r.state !== 'cancelled').length >= caps.open)
      throw Error('Open order cap exceeded')
    const entry: Entry = {
      exchange,
      instrument: order.instrument,
      asset: order.asset,
      session,
      account: accountId(auth.apiKey),
      time,
      usd: notionalUsd,
      state: 'pending',
    }
    records.push(entry)
    await save()
    const result = await submit(order, auth).catch(() => undefined)
    const id = typeof result === 'number' && Number.isSafeInteger(result) ? String(result) : result
    if (!validId(id))
      throw Error('Order not confirmed. Reconcile pending journal entry before retrying.')
    entry.id = id
    entry.state = 'open'
    await save()
    return { ...plan, dryRun: false as const, orderId: id }
  })
}

export async function cancelOwned(exchange: Exchange, id: string, live = false) {
  validateExchanges([exchange])
  if (!validId(id)) throw Error('Invalid order id')
  return journal(async (records, save) => {
    const owned = records.filter(
      (r) => r.exchange === exchange && r.id === id && r.state === 'open',
    )
    if (!owned.length) throw Error('No matching owned order')
    if (live !== true) return { exchange, id, dryRun: true }
    const auth = credentials(exchange)
    const entry = owned.find((r) => r.account === accountId(auth.apiKey))
    if (!entry) throw Error('Order belongs to another account')
    if (!(await cancel(entry, id, auth).catch(() => false)))
      throw Error('Cancellation not confirmed')
    entry.state = 'cancelled'
    await save()
    return { exchange, id, dryRun: false }
  })
}
