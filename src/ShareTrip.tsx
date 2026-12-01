import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { joinLink, prettyCode } from './joinCode'

// The trip code, its QR code and share buttons. Any member can share; only the creator can change the code.
export default function ShareTrip({
  tripId,
  tripName,
  code,
  isCreator,
  onNewCode,
}: {
  tripId: number
  tripName: string
  code: string
  isCreator: boolean
  onNewCode: (code: string) => void
}) {
  const [showQr, setShowQr] = useState(false)
  const [qr, setQr] = useState('')
  const [note, setNote] = useState('')
  const link = code ? joinLink(code) : ''

  useEffect(() => {
    if (!showQr || !link) return
    let alive = true
    import('qrcode').then(({ default: QR }) =>
      QR.toDataURL(link, {
        margin: 1,
        width: 480,
        errorCorrectionLevel: 'M',
        color: { dark: '#04121a', light: '#ffffff' },
      }).then((url) => alive && setQr(url)),
    )
    return () => {
      alive = false
    }
  }, [showQr, link])

  async function copy(what: string, label: string) {
    try {
      await navigator.clipboard.writeText(what)
      setNote(`${label} copied`)
    } catch {
      setNote('Could not copy. Select it and copy by hand.')
    }
    setTimeout(() => setNote(''), 2500)
  }

  async function share() {
    try {
      await navigator.share({
        title: `Join ${tripName} on TraBuddies`,
        text: `Join "${tripName}" on TraBuddies. Code: ${prettyCode(code)}`,
        url: link,
      })
    } catch {
      /* cancelled */
    }
  }

  async function renew() {
    if (!window.confirm('Make a new code? The old code and QR code will stop working.')) return
    const { data, error } = await supabase.rpc('regenerate_join_code', { t: tripId })
    if (error) setNote(error.message)
    else {
      setQr('')
      onNewCode(data as string)
      setNote('New code ready')
    }
  }

  if (!code) return null

  return (
    <div className="card share">
      <h3>Invite friends</h3>
      <p className="muted small">
        Friends sign in, tap “Join a trip”, then type this code or scan the QR code.
      </p>
      <div className="code-big" aria-label="Trip code">
        {prettyCode(code)}
      </div>
      <div className="line-actions">
        <button className="act" onClick={() => copy(prettyCode(code), 'Code')}>
          Copy code
        </button>
        <button className="act" onClick={() => copy(link, 'Link')}>
          Copy link
        </button>
        {typeof navigator.share === 'function' && (
          <button className="act ok" onClick={share}>
            Share
          </button>
        )}
        <button className="act" onClick={() => setShowQr((v) => !v)}>
          {showQr ? 'Hide QR' : 'Show QR'}
        </button>
      </div>
      {showQr && (
        <div className="qr-tile">
          {qr ? (
            <img src={qr} alt={`QR code to join ${tripName}`} width={240} height={240} />
          ) : (
            <span>Making QR…</span>
          )}
        </div>
      )}
      {isCreator && (
        <button className="ghost" onClick={renew}>
          Make a new code
        </button>
      )}
      {note && <p className="ok-note">{note}</p>}
    </div>
  )
}
