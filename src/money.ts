import { currencyInfo } from './currencies'

// Money is always kept as whole "cents" (hundredths). Currencies without decimals (yen, won...)
// move in steps of 100 "cents" = 1 unit, so they never end up with fractions of a yen.

export const stepOf = (cur: string) => (currencyInfo(cur).decimals === 0 ? 100 : 1)

// "12.5" -> 1250, rounded to the currency's smallest unit
export function toMinor(value: string | number, cur: string): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'))
  if (!Number.isFinite(n)) return 0
  const step = stepOf(cur)
  return Math.round((n * 100) / step) * step
}

// units of `to` for the given amount of another currency (rate = units of `to` per 1 unit of `from`)
export function convertMinor(minor: number, rate: number, toCur: string): number {
  const step = stepOf(toCur)
  return Math.round((minor * rate) / step) * step
}

const cache = new Map<string, Intl.NumberFormat>()
export function fmtMoney(minor: number, cur: string): string {
  const d = currencyInfo(cur).decimals
  const key = `${cur}/${d}`
  let f = cache.get(key)
  if (!f) {
    try {
      f = new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: cur,
        currencyDisplay: 'code', // "MYR 12.50": no confusion between $ dollars
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      })
    } catch {
      f = new Intl.NumberFormat(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
    }
    cache.set(key, f)
  }
  return f.format(minor / 100).replace(/ /g, ' ')
}

// plain number for an input box
export const plain = (minor: number, cur: string) =>
  (minor / 100).toFixed(currencyInfo(cur).decimals)
