import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import type { Member } from './TripDetail'
import ItemizedForm from './ItemizedForm'
import CurrencyPicker from './CurrencyPicker'
import { allocate, convertShares } from './split'
import { convertMinor, fmtMoney, stepOf, toMinor } from './money'
import { fmtRate } from './rates'
import StepHead from './Step'

type Receipt = {
  id: number
  paid_by: number
  amount: number
  extras: number | null
  description: string | null
  original_amount: number | null
  original_currency: string | null
  fx_rate: number | null
  splits: { owed_by: number; amount: number }[]
  receipt_items: {
    id: number
    name: string
    amount: number
    item_shares: { member_id: number }[]
  }[]
}

export default function Receipts({
  tripId,
  members,
  currency,
  onChange,
}: {
  tripId: number
  members: Member[]
  currency: string // the trip's currency
  onChange: () => void
}) {
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState<number | ''>('')
  const [sharedBy, setSharedBy] = useState<number[]>([])
  const [mode, setMode] = useState<'equal' | 'items'>('equal')
  const [recCur, setRecCur] = useState(currency) // currency of the receipt being added
  const [rate, setRate] = useState<number | null>(1) // trip currency per 1 unit of recCur
  const foreign = recCur !== currency
  const [message, setMessage] = useState('')
  const [errs, setErrs] = useState<{ payer?: boolean; amount?: boolean; shared?: boolean }>({})
  const payerRef = useRef<HTMLDivElement>(null)
  const amountRef = useRef<HTMLDivElement>(null)
  const sharedRef = useRef<HTMLDivElement>(null)

  const nameOf = (id: number) => members.find((m) => m.id === id)?.display_name ?? 'Unknown'

  async function loadReceipts() {
    const { data, error } = await supabase
      .from('receipts')
      .select(
        'id, paid_by, amount, extras, description, original_amount, original_currency, fx_rate, splits(owed_by, amount), receipt_items(id, name, amount, item_shares(member_id))',
      )
      .eq('trip_id', tripId)
      .order('id', { ascending: false })
    if (error) setMessage(error.message)
    else setReceipts(data as Receipt[])
  }

  useEffect(() => {
    loadReceipts()
  }, [tripId])

  // the trip's currency was changed
  useEffect(() => {
    setRecCur(currency)
  }, [currency])

  function toggle(id: number) {
    setSharedBy((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const everyone = members.length > 0 && sharedBy.length === members.length
  function toggleEveryone() {
    setSharedBy(everyone ? [] : members.map((m) => m.id))
  }

  async function addReceipt() {
    const totalMinor = toMinor(amount, recCur)
    const bad = {
      payer: paidBy === '',
      amount: totalMinor <= 0,
      shared: sharedBy.length === 0,
    }
    if (bad.payer || bad.amount || bad.shared) {
      setErrs(bad)
      const first = bad.payer ? payerRef : bad.amount ? amountRef : sharedRef
      first.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setMessage(
        bad.payer
          ? 'Please choose who paid the bill (step 2).'
          : bad.amount
            ? 'Please type the amount (step 4).'
            : 'Please choose who shared it (step 5).',
      )
      return
    }
    if (foreign && !(rate && rate > 0)) {
      setMessage(
        'There is no exchange rate yet. Check the currency (step 3), or type your own rate.',
      )
      return
    }
    setErrs({})

    // share equally in the receipt's currency, then convert into the trip's currency so that
    // the converted shares add up exactly to the converted total
    const orig = new Map(
      allocate(
        totalMinor,
        sharedBy.map(() => 1),
        stepOf(recCur),
      ).map((v, i) => [sharedBy[i], v] as [number, number]),
    )
    const conv = foreign
      ? convertShares(orig, rate!, stepOf(currency))
      : { shares: orig, total: totalMinor }

    const { data: receipt, error } = await supabase
      .from('receipts')
      .insert({
        trip_id: tripId,
        paid_by: paidBy,
        amount: conv.total / 100,
        description: description.trim() || null,
        ...(foreign
          ? { original_amount: totalMinor / 100, original_currency: recCur, fx_rate: rate }
          : {}),
      })
      .select('id')
      .single()

    if (error || !receipt) {
      setMessage(error?.message ?? 'Could not save the receipt.')
      return
    }

    const rows = sharedBy
      .map((id) => ({
        receipt_id: receipt.id,
        owed_by: id,
        amount: (conv.shares.get(id) ?? 0) / 100,
      }))
      .filter((x) => x.amount > 0)
    const { error: splitError } = await supabase.from('splits').insert(rows)

    if (splitError) {
      // undo the receipt so we never keep one without its splits
      await supabase.from('receipts').delete().eq('id', receipt.id)
      setMessage(splitError.message)
      return
    }

    setDescription('')
    setAmount('')
    setPaidBy('')
    setSharedBy([])
    setMessage('Receipt added!')
    loadReceipts()
    onChange()
  }

  async function deleteReceipt(id: number) {
    // receipts are the history: only delete one that was entered by mistake
    if (!window.confirm('Delete this receipt? Everyone’s balances will change.')) return
    const { error } = await supabase.from('receipts').delete().eq('id', id)
    if (error) setMessage(error.message)
    else {
      loadReceipts()
      onChange()
    }
  }

  return (
    <div className="card">
      <h3>Add a receipt</h3>
      <div className="seg">
        <button
          type="button"
          className={mode === 'equal' ? 'on' : ''}
          onClick={() => {
            setMode('equal')
            setMessage('')
          }}
        >
          Split equally
        </button>
        <button
          type="button"
          className={mode === 'items' ? 'on' : ''}
          onClick={() => {
            setMode('items')
            setMessage('')
          }}
        >
          Itemized
        </button>
      </div>
      <p className="muted small">
        {mode === 'equal'
          ? 'Everyone who shares it pays the same. Good for tickets, hotels, buffets.'
          : 'Add each dish or drink and tick who had it. Good for restaurants.'}
      </p>

      <div className="step">
        <StepHead
          n={1}
          title="What was it for?"
          hint="Optional, for example Dinner or Train tickets."
        />
        <input
          placeholder="e.g. Dinner"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div ref={payerRef} className={`step ${errs.payer ? 'needs' : ''}`}>
        <StepHead
          n={2}
          title="Who paid the bill?"
          hint="Tap the person who paid at the counter."
          required
        />
        <div className="pills">
          {members.map((m) => (
            <button
              type="button"
              key={m.id}
              className={`pill ${paidBy === m.id ? 'on' : ''}`}
              onClick={() => {
                setPaidBy(m.id)
                setMessage('')
                setErrs((e) => ({ ...e, payer: false }))
              }}
            >
              {m.display_name}
            </button>
          ))}
        </div>
        {errs.payer && <p className="bad-note">Choose who paid.</p>}
      </div>

      <div className="step">
        <StepHead
          n={3}
          title="Currency"
          hint="Pick the currency printed on the receipt. If it is not the trip's currency, today's exchange rate is used."
        />
        <CurrencyPicker tripCur={currency} value={recCur} onChange={setRecCur} onRate={setRate} />
      </div>

      {mode === 'equal' ? (
        <>
          <div ref={amountRef} className={`step ${errs.amount ? 'needs' : ''}`}>
            <StepHead
              n={4}
              title="How much was the bill?"
              hint="The total amount on the receipt."
              required
            />
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="e.g. 90.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
                setErrs((x) => ({ ...x, amount: false }))
              }}
            />
            {foreign && rate && toMinor(amount, recCur) > 0 && (
              <p className="muted small">
                = {fmtMoney(convertMinor(toMinor(amount, recCur), rate, currency), currency)} at 1{' '}
                {recCur} = {fmtRate(rate)} {currency}
              </p>
            )}
          </div>
          <div ref={sharedRef} className={`step ${errs.shared ? 'needs' : ''}`}>
            <StepHead
              n={5}
              title="Who shared it?"
              hint="Tap everyone who should pay a part."
              required
            />
            <div className="pills">
              <button
                type="button"
                className={`pill ${everyone ? 'on' : ''}`}
                onClick={toggleEveryone}
              >
                Everyone
              </button>
              {members.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  className={`pill ${sharedBy.includes(m.id) ? 'on' : ''}`}
                  onClick={() => {
                    toggle(m.id)
                    setErrs((x) => ({ ...x, shared: false }))
                  }}
                >
                  {m.display_name}
                </button>
              ))}
            </div>
          </div>
          <button onClick={addReceipt}>Save receipt</button>
        </>
      ) : (
        <ItemizedForm
          tripId={tripId}
          members={members}
          description={description}
          paidBy={paidBy}
          tripCur={currency}
          cur={recCur}
          rate={rate}
          onNeedPayer={() => {
            setErrs((e) => ({ ...e, payer: true }))
            payerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }}
          onSaved={() => {
            setDescription('')
            setPaidBy('')
            setMessage('')
            loadReceipts()
            onChange()
          }}
        />
      )}
      {message && <p className={message === 'Receipt added!' ? 'ok-note' : 'warn'}>{message}</p>}

      <h3>Receipts</h3>
      {receipts.length === 0 ? (
        <p className="muted">No receipts yet.</p>
      ) : (
        <ul>
          {receipts.map((r) => (
            <li key={r.id} className="receipt">
              <div className="line">
                <div>
                  <strong>{r.description ?? 'Receipt'}</strong>
                  <span className="eyebrow">paid by {nameOf(r.paid_by)}</span>
                </div>
                <span className="amount">
                  {fmtMoney(toMinor(r.amount, currency), currency)}
                  {r.original_currency && r.original_amount !== null && r.fx_rate !== null && (
                    <span className="eyebrow conv">
                      {fmtMoney(
                        toMinor(r.original_amount, r.original_currency),
                        r.original_currency,
                      )}{' '}
                      at {fmtRate(r.fx_rate)}
                    </span>
                  )}
                </span>
              </div>
              {r.receipt_items?.length > 0 && (
                <details className="items">
                  <summary>
                    {r.receipt_items.length} item{r.receipt_items.length > 1 ? 's' : ''}
                  </summary>
                  <ul>
                    {r.receipt_items.map((it) => (
                      <li key={it.id}>
                        <span>
                          {it.name}
                          <span className="eyebrow">
                            {it.item_shares.map((x) => nameOf(x.member_id)).join(', ')}
                          </span>
                        </span>
                        <span className="amount">
                          {fmtMoney(
                            toMinor(it.amount, r.original_currency ?? currency),
                            r.original_currency ?? currency,
                          )}
                        </span>
                      </li>
                    ))}
                    {Number(r.extras) !== 0 && (
                      <li>
                        <span>
                          {Number(r.extras) > 0 ? 'Service charge, tax' : 'Discount, rounding'}
                          <span className="eyebrow">shared by order</span>
                        </span>
                        <span className="amount">
                          {fmtMoney(
                            toMinor(Number(r.extras), r.original_currency ?? currency),
                            r.original_currency ?? currency,
                          )}
                        </span>
                      </li>
                    )}
                  </ul>
                </details>
              )}
              <div className="chips">
                {r.splits.map((s, i) => (
                  <span key={i} className="chip">
                    {nameOf(s.owed_by)} {fmtMoney(toMinor(s.amount, currency), currency)}
                  </span>
                ))}
              </div>
              <div className="line-actions">
                <button className="act no" onClick={() => deleteReceipt(r.id)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
