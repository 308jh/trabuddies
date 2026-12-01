// Helpers for trip codes. A code is 8 letters/digits like "K7MQ2XPA".
// The QR code and the share link both contain: https://your-site/#/join/K7MQ2XPA

export const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/

// shown as "K7MQ-2XPA" so it is easy to read out loud
export const prettyCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`

export const joinLink = (code: string) => `${window.location.origin}/#/join/${code}`

// accepts a typed code ("k7mq 2xpa"), a pasted link, or the text read from a QR code
export function parseJoinInput(text: string): string | null {
  let t = text.trim()
  const m = t.match(/#\/join\/([^\s?&#]+)/i) ?? t.match(/\/join\/([^\s?&#]+)/i)
  if (m) t = m[1]
  const code = t.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return CODE_RE.test(code) ? code : null
}

// the code in the address bar (#/join/CODE), if any
export function codeFromHash(): string | null {
  const m = window.location.hash.match(/^#\/join\/(.+)$/i)
  return m ? parseJoinInput(m[1]) : null
}
