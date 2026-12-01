import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import QrScanner from './QrScanner'
import StepHead from './Step'
import { parseJoinInput, prettyCode } from './joinCode'

type Preview = {
  trip_id: number
  name: string
  members: number
  already_member: boolean
  guests: { id: number; display_name: string }[]
}

// Join a trip: type the code, scan its QR code, or arrive here from a shared link.
export default function JoinTrip({
  initialCode,
  onClose,
  onJoined,
}: {
  initialCode?: string | null
  onClose: () => void
  onJoined: (tripId: number) => void
}) {
  const [tab, setTab] = useState<'type' | 'scan'>('type')
  const [text, setText] = useState(initialCode ?? '')
  const [code, setCode] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [claim, setClaim] = useState<number | null>(null) // a guest seat that is really me
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const tried = useRef(false)

  async function lookUp(raw: string) {
    const c = parseJoinInput(raw)
    if (!c) {
      setMessage('A trip code has 8 letters and numbers, like K7MQ-2XPA.')
      return
    }
    setBusy(true)
    setMessage('')
    const { data, error } = await supabase.rpc('preview_trip_by_code', { code: c })
    setBusy(false)
    if (error) return setMessage(error.message)
    if (!data?.found) {
      return setMessage(
        data?.reason === 'too_many'
          ? 'Too many wrong codes. Please wait a few minutes and try again.'
          : 'No trip matches that code. Check it with the person who invited you.',
      )
    }
    setCode(c)
    setClaim(null)
    setPreview(data as Preview)
    setTab('type')
  }

  // arrived from a shared link or QR: look the trip up straight away
  useEffect(() => {
    if (initialCode && !tried.current) {
      tried.current = true
      lookUp(initialCode)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function join() {
    setBusy(true)
    setMessage('')
    const { data, error } = await supabase.rpc('join_trip_by_code', { code, claim })
    setBusy(false)
    if (error) return setMessage(error.message)
    if (!data?.ok) {
      return setMessage(
        data?.reason === 'too_many'
          ? 'Too many wrong codes. Please wait a few minutes and try again.'
          : 'That code no longer works. Ask for a new one.',
      )
    }
    onJoined(data.trip_id as number)
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Join a trip">
      <div className="modal-card card">
        <button className="modal-x" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <h2>Join a trip</h2>

        {preview ? (
          <>
            <div className="found">
              <span className="eyebrow">Trip found</span>
              <strong>{preview.name}</strong>
              <span className="muted">
                {preview.members} {preview.members === 1 ? 'person' : 'people'} so far · code{' '}
                {prettyCode(code)}
              </span>
            </div>

            {preview.already_member ? (
              <>
                <p className="ok-note">You are already in this trip.</p>
                <button onClick={() => onJoined(preview.trip_id)}>Open trip</button>
              </>
            ) : (
              <>
                {preview.guests.length > 0 && (
                  <div className="step">
                    <StepHead
                      n={1}
                      title="Which one are you?"
                      hint="If the trip owner already added you by name, pick it so your receipts stay with you."
                    />
                    <div className="pills">
                      {preview.guests.map((g) => (
                        <button
                          type="button"
                          key={g.id}
                          className={`pill ${claim === g.id ? 'on' : ''}`}
                          onClick={() => setClaim(g.id)}
                        >
                          {g.display_name}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={`pill ${claim === null ? 'on' : ''}`}
                        onClick={() => setClaim(null)}
                      >
                        I am someone new
                      </button>
                    </div>
                  </div>
                )}
                <button onClick={join} disabled={busy}>
                  {busy ? 'Joining…' : 'Join this trip'}
                </button>
              </>
            )}
            <button
              className="ghost"
              onClick={() => {
                setPreview(null)
                setMessage('')
              }}
            >
              Use a different code
            </button>
          </>
        ) : (
          <>
            <div className="seg">
              <button
                type="button"
                className={tab === 'type' ? 'on' : ''}
                onClick={() => setTab('type')}
              >
                Type the code
              </button>
              <button
                type="button"
                className={tab === 'scan' ? 'on' : ''}
                onClick={() => setTab('scan')}
              >
                Scan QR
              </button>
            </div>

            {tab === 'type' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  lookUp(text)
                }}
              >
                <p className="muted small">
                  Ask the trip owner for the code. Letters are not case sensitive.
                </p>
                <input
                  className="code-input"
                  placeholder="K7MQ-2XPA"
                  value={text}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={40}
                  onChange={(e) => setText(e.target.value)}
                />
                <button type="submit" disabled={busy}>
                  {busy ? 'Looking…' : 'Find trip'}
                </button>
              </form>
            ) : (
              <QrScanner
                onResult={(t) => {
                  setText(t)
                  const c = parseJoinInput(t)
                  if (c) lookUp(c)
                  else {
                    setTab('type')
                    setMessage('That QR code is not a TraBuddies trip.')
                  }
                }}
              />
            )}
          </>
        )}
        {message && <p className="warn">{message}</p>}
      </div>
    </div>
  )
}
