import { useEffect, useState } from 'react'
import { CURRENCIES, currencyInfo } from './currencies'
import { fmtRate, rateBetween } from './rates'
import { useRates } from './useRates'

// Pick the currency printed on a receipt. When it is not the trip's currency, shows the live
// exchange rate (daily reference rate) and lets you type your own, for example your card's rate.
export default function CurrencyPicker({
  tripCur,
  value,
  onChange,
  onRate,
}: {
  tripCur: string
  value: string
  onChange: (code: string) => void
  onRate: (rate: number | null) => void
}) {
  const foreign = value !== tripCur
  const { set, loading, error, refresh } = useRates(foreign)
  const [manual, setManual] = useState(false)
  const [text, setText] = useState('')

  const live = foreign ? rateBetween(set, value, tripCur) : 1
  const typed = parseFloat(text.replace(',', '.'))
  // no live rate available (offline / currency missing): the only way forward is typing it
  const mustType = foreign && !loading && live === null
  const rate = !foreign ? 1 : manual || mustType ? (typed > 0 ? typed : null) : live

  useEffect(() => {
    onRate(rate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate])

  // another currency chosen: back to the live rate
  useEffect(() => {
    setManual(false)
    setText('')
  }, [value])

  const when = (t: number) =>
    new Date(t).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })

  const others = CURRENCIES.filter((c) => c.code !== tripCur)
  const trip = currencyInfo(tripCur)

  return (
    <>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Currency of this receipt"
        className="cur-select"
      >
        <option value={tripCur}>
          {trip.code} · {trip.name} (trip currency)
        </option>
        {others.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} · {c.name}
          </option>
        ))}
      </select>

      {foreign && (
        <div className="rate-box">
          {loading && <p className="muted small">Getting today's exchange rate…</p>}

          {!loading && rate !== null && (
            <p className="rate-line">
              1 {value} = <strong>{fmtRate(rate)}</strong> {tripCur}
            </p>
          )}

          {!loading && set && !manual && live !== null && (
            <p className="muted small">
              {set.stale ? 'No internet: using the rate saved ' : 'Live rate, updated '}
              {when(set.updatedAt)}. It is a daily reference rate, so your bank or card may differ.{' '}
              <button type="button" className="linklike" onClick={refresh}>
                Refresh
              </button>
            </p>
          )}

          {!loading && error && <p className="warn">{error}</p>}
          {mustType && !error && (
            <p className="warn">No rate found for {value}. Type the rate yourself below.</p>
          )}

          {manual || mustType ? (
            <label className="manual-rate">
              <span>
                1 {value} = ? {tripCur}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                placeholder="Your exchange rate"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              {!mustType && (
                <button type="button" className="linklike" onClick={() => setManual(false)}>
                  Use the live rate instead
                </button>
              )}
            </label>
          ) : (
            !loading && (
              <button type="button" className="linklike" onClick={() => setManual(true)}>
                Type my own rate
              </button>
            )
          )}

          {set?.source === 'er-api' && !manual && (
            <p className="muted small credit">
              <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">
                Rates By Exchange Rate API
              </a>
            </p>
          )}
        </div>
      )}
    </>
  )
}
