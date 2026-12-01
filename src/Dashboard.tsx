import { useCallback, useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabaseClient'
import type { Trip } from './Trips'
import { computeNet, settleUp } from './settle'
import JoinTrip from './JoinTrip'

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
  trip_members: Member[]
  receipts: ReceiptRow[]
  payments: PaymentRow[]
}

const toCents = (n: number) => Math.round(n * 100)
const money = (cents: number) => (cents / 100).toFixed(2)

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

  const myId = session.user.id
  const firstName = (session.user.email ?? 'you').split('@')[0]

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('trips')
      .select(
        'id, name, created_at, trip_members(id, user_id, display_name), receipts(id, paid_by, amount, description, splits(owed_by, amount)), payments(id, from_member, to_member, amount, status)',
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
    let share = 0 // what the trips really cost YOU (your part of every receipt)
    let paid = 0 // what you paid upfront out of your own pocket
    let owed = 0
    let owe = 0
    const payments: { key: string; text: string; amount: number; trip: string; get: boolean }[] = []
    const recent: { id: number; trip: string; title: string; who: string; amount: number }[] = []
    const approvals: { key: string; text: string; amount: number; trip: TripRow }[] = []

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

      share += myShare
      paid += myPaid
      if (mine > 0) owed += mine
      if (mine < 0) owe += -mine

      if (me) {
        for (const p of t.payments ?? []) {
          if (p.status === 'pending' && p.to_member === me.id) {
            approvals.push({
              key: String(p.id),
              text: `${nameOf(p.from_member)} says they paid you`,
              amount: toCents(p.amount),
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
              get: false,
            })
          } else if (p.to === me.id) {
            payments.push({
              key: `${t.id}-${i}`,
              text: `${nameOf(p.from)} pays you`,
              amount: p.amount,
              trip: t.name,
              get: true,
            })
          }
        })
      }

      for (const r of t.receipts) {
        recent.push({
          id: r.id,
          trip: t.name,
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
      }
    })

    recent.sort((a, b) => b.id - a.id)
    return { cards, share, paid, owed, owe, payments, approvals, recent: recent.slice(0, 6) }
  }, [rows, myId])

  async function createTrip() {
    if (!name.trim()) return
    const { error } = await supabase.from('trips').insert({ name: name.trim() })
    if (error) {
      setError(error.message)
      return
    }
    setName('')
    setError('')
    load()
  }

  function open(t: TripRow) {
    onOpen({ id: t.id, name: t.name, created_at: t.created_at })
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

      <section className="stats">
        <Stat label="Trips" value={String(rows.length)} />
        <Stat
          label="Your spending"
          value={money(view.share)}
          note={`you paid ${money(view.paid)} upfront`}
        />
        <Stat label="You are owed" value={money(view.owed)} tone="pos" />
        <Stat label="You owe" value={money(view.owe)} tone="neg" />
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
                    {c.members} {c.members === 1 ? 'member' : 'members'} · {c.receipts}{' '}
                    {c.receipts === 1 ? 'receipt' : 'receipts'}
                  </span>
                  <h2>{c.trip.name}</h2>
                  <div className="trip-meta">
                    <span className="muted">your share {money(c.share)}</span>
                    <span className={`chip ${c.mine > 0 ? 'pos' : c.mine < 0 ? 'neg' : ''}`}>
                      {c.mine > 0
                        ? `gets back ${money(c.mine)}`
                        : c.mine < 0
                          ? `owes ${money(-c.mine)}`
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
                      <span className="pos-text">{money(a.amount)}</span>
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
                      <span className={p.get ? 'pos-text' : 'neg-text'}>{money(p.amount)}</span>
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
                      <span>{money(r.amount)}</span>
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
