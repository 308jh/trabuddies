import { useCallback, useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabaseClient'
import type { Trip } from './Trips'
import { computeNet, settleUp } from './settle'
import JoinTrip from './JoinTrip'
import { CURRENCIES, DEFAULT_CURRENCY } from './currencies'
import { convertMinor, fmtMoney } from './money'
import { rateBetween } from './rates'
import { useRates } from './useRates'

type Member = { id: number; user_id: string | null; display_name: string }
type ReceiptRow = {
  id: number
  paid_by: number
  amount: number
  description: string | null
  splits: { owed_by: number; amount: number }[]
}
type PaymentRow = {
  id: number
  from_member: number
  to_member: number
  amount: number
  status: string
}
type TripRow = {
  id: number
  name: string
  created_at: string
  currency: string
  trip_members: Member[]
  receipts: ReceiptRow[]
  payments: PaymentRow[]
}

const toCents = (n: number) => Math.round(n * 100)
const money = (cents: number, cur: string) => fmtMoney(cents, cur)

function remembered(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* ignore */
  }
}

function Stat({
  label,
  value,
  tone,
  note,
}: {
  label: string
  value: string
  tone?: 'pos' | 'neg'
  note?: string
}) {
  return (
    <div className="card stat">
      <span className="eyebrow">{label}</span>
      <strong className={tone}>{value}</strong>
      {note && <span className="stat-note">{note}</span>}
    </div>
  )
}

export default function Dashboard({
  session,
  onOpen,
  joinCode,
  onJoinDone,
}: {
  session: Session
  onOpen: (t: Trip) => void
  joinCode?: string | null // a code that arrived through a shared link or QR scan
  onJoinDone?: () => void
}) {
  const [rows, setRows] = useState<TripRow[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [joining, setJoining] = useState(!!joinCode)
  // the currency used for the totals at the top (your trips can be in different currencies)
  const [shown, setShown] = useState<string | null>(remembered('trabuddies.displayCurrency'))
  const [newCur, setNewCur] = useState(
    remembered('trabuddies.lastTripCurrency') ?? DEFAULT_CURRENCY,
  )

  const myId = session.user.id
  const firstName = (session.user.email ?? 'you').split('@')[0]

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('trips')
      .select(
        'id, name, created_at, currency, trip_members(id, user_id, display_name), receipts(id, paid_by, amount, description, splits(owed_by, amount)), payments(id, from_member, to_member, amount, status)',
      )
      .order('created_at', { ascending: false })
    if (error) setError(error.message)
    else setRows((data ?? []) as unknown as TripRow[])
    setLoading(false)
    return (data ?? []) as unknown as TripRow[]
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // a new link was opened while the dashboard is showing
  useEffect(() => {
    if (joinCode) setJoining(true)
  }, [joinCode])

  function closeJoin() {
    setJoining(false)
    onJoinDone?.()
  }

  async function joined(tripId: number) {
    const fresh = await load()
    closeJoin()
    const t = fresh.find((x) => x.id === tripId)
    if (t) open(t)
  }

  // everything below is calculated from the trips, in cents
  const view = useMemo(() => {
    const payments: {
      key: string
      text: string
      amount: number
      trip: string
      cur: string
      get: boolean
    }[] = []
    const parts: { cur: string; share: number; paid: number; owed: number; owe: number }[] = []
    const recent: {
      id: number
      trip: string
      cur: string
      title: string
      who: string
      amount: number
    }[] = []
    const approvals: { key: string; text: string; amount: number; cur: string; trip: TripRow }[] =
      []

    const cards = rows.map((t) => {
      const me = t.trip_members.find((m) => m.user_id === myId)
      const nameOf = (id: number) =>
        t.trip_members.find((m) => m.id === id)?.display_name ?? 'Unknown'

      const total = t.receipts.reduce((s, r) => s + toCents(r.amount), 0)
      // approved repayments count; pending ones wait for the receiver's approval
      const net = computeNet(t.receipts, t.payments ?? [])
      const mine = me ? (net.get(me.id) ?? 0) : 0

      const myShare = me
        ? t.receipts.reduce(
            (sum, r) =>
              sum +
              r.splits
                .filter((s) => s.owed_by === me.id)
                .reduce((a, s) => a + toCents(s.amount), 0),
            0,
          )
        : 0
      const myPaid = me
        ? t.receipts
            .filter((r) => r.paid_by === me.id)
            .reduce((sum, r) => sum + toCents(r.amount), 0)
        : 0

      parts.push({
        cur: t.currency ?? DEFAULT_CURRENCY,
        share: myShare,
        paid: myPaid,
        owed: mine > 0 ? mine : 0,
        owe: mine < 0 ? -mine : 0,
      })

      if (me) {
        for (const p of t.payments ?? []) {
          if (p.status === 'pending' && p.to_member === me.id) {
            approvals.push({
              key: String(p.id),
              text: `${nameOf(p.from_member)} says they paid you`,
              amount: toCents(p.amount),
              cur: t.currency ?? DEFAULT_CURRENCY,
              trip: t,
            })
          }
        }

        settleUp(net).forEach((p, i) => {
          if (p.from === me.id) {
            payments.push({
              key: `${t.id}-${i}`,
              text: `You pay ${nameOf(p.to)}`,
              amount: p.amount,
              trip: t.name,
              cur: t.currency ?? DEFAULT_CURRENCY,
              get: false,
            })
          } else if (p.to === me.id) {
            payments.push({
              key: `${t.id}-${i}`,
              text: `${nameOf(p.from)} pays you`,
              amount: p.amount,
              trip: t.name,
              cur: t.currency ?? DEFAULT_CURRENCY,
              get: true,
            })
          }
        })
      }

      for (const r of t.receipts) {
        recent.push({
          id: r.id,
          trip: t.name,
          cur: t.currency ?? DEFAULT_CURRENCY,
          title: r.description ?? 'Receipt',
          who: nameOf(r.paid_by),
          amount: toCents(r.amount),
        })
      }

      return {
        trip: t,
        members: t.trip_members.length,
        receipts: t.receipts.length,
        total,
        share: myShare,
        mine,
        cur: t.currency ?? DEFAULT_CURRENCY,
      }
    })

    recent.sort((a, b) => b.id - a.id)
    return { cards, parts, payments, approvals, recent: recent.slice(0, 6) }
  }, [rows, myId])

  // totals across trips, converted into one currency
  const dc = shown ?? view.parts[0]?.cur ?? DEFAULT_CURRENCY
  const mixed = view.parts.some((p) => p.cur !== dc)
  const { set: rateSet, loading: ratesLoading } = useRates(mixed)
  const totals = useMemo(() => {
    const t = { share: 0, paid: 0, owed: 0, owe: 0, missing: false, converted: false }
    for (const p of view.parts) {
      let f = 1
      if (p.cur !== dc) {
        const r = rateBetween(rateSet, p.cur, dc)
        if (r === null) {
          t.missing = true
          continue
        }
        f = r
        t.converted = true
      }
      const c = (x: number) => (f === 1 ? x : convertMinor(x, f, dc))
      t.share += c(p.share)
      t.paid += c(p.paid)
      t.owed += c(p.owed)
      t.owe += c(p.owe)
    }
    return t
  }, [view.parts, dc, rateSet])
  const note = totals.missing
    ? ratesLoading
      ? 'getting exchange rates…'
      : 'some trips left out: no exchange rate'
    : totals.converted
      ? "converted at today's rates"
      : undefined

  async function createTrip() {
    if (!name.trim()) return
    const { error } = await supabase.from('trips').insert({ name: name.trim(), currency: newCur })
    if (error) {
      setError(error.message)
      return
    }
    remember('trabuddies.lastTripCurrency', newCur)
    setName('')
    setError('')
    load()
  }

  function open(t: TripRow) {
    onOpen({ id: t.id, name: t.name, created_at: t.created_at, currency: t.currency })
  }
  function onKey(e: KeyboardEvent, t: TripRow) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      open(t)
    }
  }

  return (
    <div className="dash">
      <section className="hero">
        <span className="eyebrow">Dashboard — {firstName}</span>
        <h1>
          YOUR
          <br />
          TRIPS
        </h1>
      </section>

      <label className="show-in">
        <span className="eyebrow">Show totals in</span>
        <select
          value={dc}
          aria-label="Currency for the totals"
          onChange={(e) => {
            setShown(e.target.value)
            remember('trabuddies.displayCurrency', e.target.value)
          }}
        >
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.name}
            </option>
          ))}
        </select>
      </label>

      <section className="stats">
        <Stat label="Trips" value={String(rows.length)} />
        <Stat
          label="Your spending"
          value={money(totals.share, dc)}
          note={`you paid ${money(totals.paid, dc)} upfront${note ? ` · ${note}` : ''}`}
        />
        <Stat label="You are owed" value={money(totals.owed, dc)} tone="pos" />
        <Stat label="You owe" value={money(totals.owe, dc)} tone="neg" />
      </section>

      {error && <p className="muted">{error}</p>}

      {joining && <JoinTrip initialCode={joinCode} onClose={closeJoin} onJoined={joined} />}

      <div className="dash-grid">
        <div>
          <h3>Your trips</h3>
          {loading ? (
            <p className="muted">Loading trips...</p>
          ) : (
            <div className="trip-grid">
              {view.cards.map((c) => (
                <div
                  key={c.trip.id}
                  className="card trip-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => open(c.trip)}
                  onKeyDown={(e) => onKey(e, c.trip)}
                >
                  <span className="go">→</span>
                  <span className="eyebrow">
                    {c.cur} · {c.members} {c.members === 1 ? 'member' : 'members'} · {c.receipts}{' '}
                    {c.receipts === 1 ? 'receipt' : 'receipts'}
                  </span>
                  <h2>{c.trip.name}</h2>
                  <div className="trip-meta">
                    <span className="muted">your share {money(c.share, c.cur)}</span>
                    <span className={`chip ${c.mine > 0 ? 'pos' : c.mine < 0 ? 'neg' : ''}`}>
                      {c.mine > 0
                        ? `gets back ${money(c.mine, c.cur)}`
                        : c.mine < 0
                          ? `owes ${money(-c.mine, c.cur)}`
                          : c.total === 0
                            ? 'no receipts'
                            : 'settled'}
                    </span>
                  </div>
                </div>
              ))}

              <div className="card new-trip">
                <span className="eyebrow">New trip</span>
                <input
                  placeholder="Where are you going?"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createTrip()}
                />
                <select
                  value={newCur}
                  onChange={(e) => setNewCur(e.target.value)}
                  aria-label="Currency of the new trip"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
                <button onClick={createTrip}>Create trip</button>
              </div>

              <div className="card new-trip join-card">
                <span className="eyebrow">Got an invite?</span>
                <p className="muted small">Join a friend's trip with its code or QR code.</p>
                <button className="join-btn" onClick={() => setJoining(true)}>
                  Join a trip
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="dash-side">
          {view.approvals.length > 0 && (
            <div className="card attention">
              <h3>Needs your approval</h3>
              <ul>
                {view.approvals.map((a) => (
                  <li
                    key={a.key}
                    className="clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => open(a.trip)}
                    onKeyDown={(e) => onKey(e, a.trip)}
                  >
                    <div className="row-line">
                      <span>{a.text}</span>
                      <span className="pos-text">{money(a.amount, a.cur)}</span>
                    </div>
                    <span className="eyebrow">{a.trip.name} · tap to review</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="card">
            <h3>To settle</h3>
            {view.payments.length === 0 ? (
              <p className="muted">Nothing to settle. Everyone is square.</p>
            ) : (
              <ul>
                {view.payments.map((p) => (
                  <li key={p.key}>
                    <div className="row-line">
                      <span>{p.text}</span>
                      <span className={p.get ? 'pos-text' : 'neg-text'}>
                        {money(p.amount, p.cur)}
                      </span>
                    </div>
                    <span className="eyebrow">{p.trip}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <h3>Recent receipts</h3>
            {view.recent.length === 0 ? (
              <p className="muted">No receipts yet. Open a trip to add one.</p>
            ) : (
              <ul>
                {view.recent.map((r) => (
                  <li key={r.id}>
                    <div className="row-line">
                      <span>{r.title}</span>
                      <span>{money(r.amount, r.cur)}</span>
                    </div>
                    <span className="eyebrow">
                      {r.trip} · paid by {r.who}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
