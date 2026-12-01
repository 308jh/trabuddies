import { useEffect, useRef, useState } from 'react'

// Opens the camera and looks for a QR code. Everything happens on the phone; no video is uploaded.
export default function QrScanner({ onResult }: { onResult: (text: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(true)
  const done = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let raf = 0
    let stopped = false

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This browser cannot use the camera here. Type the code instead.')
        setStarting(false)
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
      } catch (e) {
        const name = e instanceof DOMException ? e.name : ''
        setError(
          name === 'NotAllowedError'
            ? 'Camera permission is off. Allow the camera for this site, or type the code instead.'
            : name === 'NotFoundError'
              ? 'No camera found. Type the code instead.'
              : 'Could not open the camera. Type the code instead.',
        )
        setStarting(false)
        return
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const video = videoRef.current!
      video.srcObject = stream
      await video.play().catch(() => {})
      setStarting(false)

      const { default: jsQR } = await import('jsqr')
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!

      const tick = () => {
        if (stopped || done.current) return
        if (video.readyState >= 2 && video.videoWidth > 0) {
          const scale = Math.min(1, 640 / video.videoWidth)
          canvas.width = Math.round(video.videoWidth * scale)
          canvas.height = Math.round(video.videoHeight * scale)
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
          if (hit?.data) {
            done.current = true
            onResult(hit.data)
            return
          }
        }
        raf = requestAnimationFrame(tick)
      }
      tick()
    }

    start()
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop()) // turn the camera light off
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (error) return <p className="warn">{error}</p>

  return (
    <div className="scanner">
      <video ref={videoRef} playsInline muted />
      <div className="scan-frame" />
      <span className="scan-hint">
        {starting ? 'Opening the camera…' : 'Point the camera at the QR code'}
      </span>
    </div>
  )
}
