import nock from 'nock'

// Exercise the SDK serializers, transports and response unwrapping offline.
export function markets() {
  const get = (host, path, data) =>
    nock('https://' + host)
      .persist()
      .get(path)
      .query(true)
      .reply(200, data)
  get('api.gateio.ws', '/api/v4/futures/usdt/contracts/BTC_USDT', {
    position_size: 100,
    quanto_multiplier: '.01',
    mark_price: '100',
    index_price: '99',
    funding_rate: '.0001',
    funding_interval: 14400,
    order_price_round: '.1',
  })
  get('api.gateio.ws', '/api/v4/futures/usdt/tickers', [{ volume_24h_quote: '200' }])
  get('api-futures.kucoin.com', '/api/v1/contracts/XBTUSDTM', {
    code: '200000',
    data: {
      multiplier: 0.01,
      openInterest: 100,
      markPrice: 100,
      indexPrice: 99,
      fundingFeeRate: 0.0001,
      currentFundingRateGranularity: 14400000,
      turnoverOf24h: 200,
      lotSize: 1,
      tickSize: 0.1,
    },
  })
  get('api.coinbase.com', '/api/v3/brokerage/market/products', {
    products: [
      {
        product_id: 'BTC-PERP-INTX',
        price: '100',
        volume_24h: '2',
        base_increment: '.01',
        price_increment: '.1',
        future_product_details: {
          contract_size: '1',
          perpetual_details: { open_interest: '1', funding_rate: '.000025' },
        },
      },
    ],
  })
  nock('https://api.hyperliquid.xyz')
    .persist()
    .post('/info', { type: 'metaAndAssetCtxs' })
    .reply(200, [
      { universe: [{ name: 'BTC', szDecimals: 5 }] },
      [{ markPx: '100', oraclePx: '99', openInterest: '1', funding: '.000025', dayNtlVlm: '200' }],
    ])
  get('futures.kraken.com', '/derivatives/api/v3/tickers/PF_XBTUSD', {
    result: 'success',
    ticker: {
      markPrice: 100,
      indexPrice: 99,
      relativeFundingRate: 0.000025,
      openInterest: 1,
      volumeQuote: 200,
    },
  })
  get('futures.kraken.com', '/derivatives/api/v3/instruments', {
    result: 'success',
    instruments: [
      { symbol: 'PF_XBTUSD', contractSize: 1, tickSize: 0.1, contractValueTradePrecision: 4 },
    ],
  })
  const htx = (name, data) =>
    get('api.hbdm.com', '/linear-swap-api/v1/swap_' + name, { status: 'ok', data })
  htx('funding_rate', { funding_rate: '.0002', funding_time: '40000', next_funding_time: null })
  htx('open_interest', [{ amount: 1, trade_turnover: 200 }])
  htx('index', [{ index_price: 99 }])
  htx('contract_info', [{ price_tick: 0.1, contract_size: 0.01 }])
  get('api.hbdm.com', '/linear-swap-ex/market/detail/merged', { tick: { close: '100' } })
  get('api.hbdm.com', '/index/market/history/linear_swap_mark_price_kline', {
    data: [{ close: 100 }],
  })
  const bin = (path, d) => get('fapi.binance.com', '/fapi/v1/' + path, d)
  bin('premiumIndex', { markPrice: '100', indexPrice: '99', lastFundingRate: '.0002' })
  bin('openInterest', { openInterest: '1' })
  bin('ticker/24hr', { quoteVolume: '200' })
  bin('fundingInfo', [])
  bin('exchangeInfo', {
    symbols: [
      {
        symbol: 'BTCUSDT',
        filters: [
          { filterType: 'LOT_SIZE', stepSize: '.01' },
          { filterType: 'PRICE_FILTER', tickSize: '.1' },
        ],
      },
    ],
  })
  const bybit = (path, row) =>
    get('api.bybit.com', '/v5/market/' + path, { retCode: 0, result: { list: [row] } })
  bybit('tickers', {
    markPrice: '100',
    indexPrice: '99',
    fundingIntervalHour: '4',
    fundingRate: '.0001',
    openInterestValue: '100',
    turnover24h: '200',
  })
  bybit('instruments-info', { lotSizeFilter: { qtyStep: '.01' }, priceFilter: { tickSize: '.1' } })
  const ok = (path, d) => get('www.okx.com', '/api/v5/' + path, { code: '0', msg: '', data: [d] })
  ok('public/funding-rate', {
    fundingRate: '.0001',
    fundingTime: '1000',
    nextFundingTime: '14401000',
  })
  ok('public/open-interest', { oiUsd: '100' })
  ok('public/mark-price', { markPx: '100' })
  ok('public/instruments', { ctValCcy: 'BTC', ctVal: '.01', lotSz: '1', tickSz: '.1' })
  ok('market/index-tickers', { idxPx: '99' })
  ok('market/ticker', { volCcy24h: '2' })
  get('api.bitget.com', '/api/v2/mix/market/ticker', {
    code: '00000',
    data: [
      {
        markPrice: '100',
        indexPrice: '99',
        holdingAmount: '1',
        usdtVolume: '200',
        fundingRate: '.0002',
      },
    ],
  })
  get('api.bitget.com', '/api/v2/mix/market/contracts', {
    code: '00000',
    data: [{ fundInterval: '8', priceEndStep: '1', pricePlace: '1', sizeMultiplier: '.01' }],
  })
}
