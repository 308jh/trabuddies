import { useId } from 'react'

// TraBuddies mark: a slim "T" cut by a diagonal flight line, with a small plane on it.
// animate = true makes the plane fly along the line (used on the loading screen only).
// Everywhere else the plane is parked, so the logo stays calm.

const PLANE =
  'M7.7 0 L-1.1 -1.87 L-4.4 -7.04 L-6.38 -7.04 L-5.06 -1.43 L-7.92 -1.1 L-9.02 -3.08 L-10.34 -3.08 L-9.68 0 L-10.34 3.08 L-9.02 3.08 L-7.92 1.1 L-5.06 1.43 L-6.38 7.04 L-4.4 7.04 L-1.1 1.87 Z'
const LINE = 'M6 60 L60 6' // the flight line (also the cut through the T)
const T_BAR = '4,9 60,9 55,18 9,18'
const T_STEM = '28,18 36,18 36,52 28,58'

export default function Logo({ size = 36, animate = false }: { size?: number; animate?: boolean }) {
  const id = useId().replace(/:/g, '')
  const reduce =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const fly = animate && !reduce

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="TraBuddies">
      <defs>
        <linearGradient id={`t${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#9fdff5" />
        </linearGradient>
        <linearGradient id={`l${id}`} gradientUnits="userSpaceOnUse" x1="6" y1="60" x2="60" y2="6">
          <stop offset="0" stopColor="#4cc9f0" stopOpacity="0" />
          <stop offset="0.45" stopColor="#4cc9f0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#4cc9f0" />
        </linearGradient>
        {/* the slash: a gap cut through the T */}
        <mask id={`m${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <line x1="2" y1="64" x2="64" y2="2" stroke="#000" strokeWidth="3.6" />
        </mask>
      </defs>

      <g mask={`url(#m${id})`} fill={`url(#t${id})`}>
        <polygon points={T_BAR} />
        <polygon points={T_STEM} />
      </g>

      {/* the flight line, running through the gap and beyond the T */}
      <path d={LINE} fill="none" stroke={`url(#l${id})`} strokeWidth="1.4" strokeLinecap="round" />

      {fly ? (
        <g fill="#4cc9f0" stroke="#04121a" strokeWidth="0.9" strokeLinejoin="round">
          <path d={PLANE}>
            <animateMotion dur="2.4s" repeatCount="indefinite" rotate="auto" path={LINE} />
            <animate
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.12;0.86;1"
              dur="2.4s"
              repeatCount="indefinite"
            />
          </path>
        </g>
      ) : (
        <g
          transform="translate(22.2 43.8) rotate(-45)"
          fill="#4cc9f0"
          stroke="#04121a"
          strokeWidth="0.9"
          strokeLinejoin="round"
        >
          <path d={PLANE} />
        </g>
      )}
    </svg>
  )
}
