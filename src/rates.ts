// Live exchange rates from free public services (no account or key needed).
//   1st choice: open.er-api.com (ExchangeRate-API open access, updated once a day)
//   2nd choice: api.frankfurter.dev (European Central Bank + other central banks)
// These are daily reference rates, the same kind most travel apps show. They are not the
// second-by-second rates traders see, and banks or card companies add their own margin.
// One download holds every currency (all measured against USD), so any pair can be calculated.

export type RateSet = {
  rates: Record<string, number> // units of currency per 1 USD
  updatedAt: number // when the source last updated them (ms)
  fetchedAt: number // when this phone downloaded them (ms)
  source: 'er-api' | 'frankfurter'
  stale?: boolean // true when the internet was unavailable and an older copy is used
}

const KEY = 'trabuddies.rates.v1'
const FRESH_MS = 60 * 60 * 1000 // download again after 1 hour
const TIMEOUT_MS = 8000

type Json = Record<string, unknown>

export function parseErApi(j: Json): RateSet | null {
  const rates = j?.rates as Record<string, number> | undefined
  if (!j || j.result !== 'success' || !rates || typeof rates !== 'object') return null
  if (j.base_code !== 'USD') return null
  const unix = Number(j.time_last_update_unix)
  const parsed = Date.parse(String(j.time_last_update_utc ?? ''))
  const updatedAt = Number.isFinite(unix) && unix > 0 ? unix * 1000 : parsed
  return clean({
    rates,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
    source: 'er-api',
  })
}

export function parseFrankfurter(j: Json): RateSet | null {
  const rates = j?.rates as Record<string, number> | undefined
  if (!j || !rates || typeof rates !== 'object' || (j.base && j.base !== 'USD')) return null
  const date = Date.parse(String(j.date ?? ''))
  return clean({
    rates: { ...rates, USD: 1 },
    updatedAt: Number.isFinite(date) ? date : Date.now(),
    source: 'frankfurter',
  })
}

function clean(x: {
  rates: Record<string, number>
  updatedAt: number
  source: RateSet['source']
}): RateSet | null {
  const rates: Record<string, number> = {}
  for (const [k, v] of Object.entries(x.rates)) {
    if (/^[A-Z]{3}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) rates[k] = v
  }
  if (!rates.USD) rates.USD = 1
  return Object.keys(rates).length > 5
    ? { rates, updatedAt: x.updatedAt, fetchedAt: Date.now(), source: x.source }
    : null
}

async function getJson(url: string): Promise<Json> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as Json
  } finally {
    clearTimeout(timer)
  }
}

function readCache(): RateSet | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as RateSet | null
    return v && v.rates && v.rates.USD ? v : null
  } catch {
    return null
  }
}
function writeCache(r: RateSet) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r))
  } catch {
    /* storage can be blocked: fine */
  }
}

let inFlight: Promise<RateSet> | null = null

// force = download again even if a recent copy exists
export function getRates(force = false): Promise<RateSet> {
  const cached = readCache()
  if (!force && cached && Date.now() - cached.fetchedAt < FRESH_MS) return Promise.resolve(cached)
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      let got: RateSet | null = null
      try {
        got = parseErApi(await getJson('https://open.er-api.com/v6/latest/USD'))
      } catch {
        /* try the other service */
      }
      if (!got) {
        try {
          got = parseFrankfurter(await getJson('https://api.frankfurter.dev/v1/latest?base=USD'))
        } catch {
          /* both failed */
        }
      }
      if (got) {
        writeCache(got)
        return got
      }
      if (cached) return { ...cached, stale: true } // offline: use the last copy, and say so
      throw new Error(
        'Could not load exchange rates. Check your internet, or type the rate yourself.',
      )
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

// units of `to` for 1 unit of `from`; null if either currency is not in the list
export function rateBetween(set: RateSet | null, from: string, to: string): number | null {
  if (from === to) return 1
  const a = set?.rates[from]
  const b = set?.rates[to]
  return a && b ? b / a : null
}

// a tidy number for display: 0.0302 / 150.5 / 4.2231
export function fmtRate(rate: number): string {
  const digits = rate >= 100 ? 2 : rate >= 1 ? 4 : rate >= 0.01 ? 5 : 6
  return String(Number(rate.toPrecision(digits + 1)))
}
