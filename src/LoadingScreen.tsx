import Logo from './Logo'

// shown for a moment after login, while the app opens
export default function LoadingScreen() {
  return (
    <div className="splash" role="status" aria-live="polite">
      <Logo size={132} animate />
      <h1 className="splash-name">TraBuddies</h1>
      <span className="eyebrow splash-text">Getting your trips ready</span>
    </div>
  )
}
