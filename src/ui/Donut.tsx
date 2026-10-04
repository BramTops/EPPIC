import { useId, type CSSProperties, type ReactNode } from 'react'

type DonutProps = Readonly<{
  /** Filled share of the ring, 0–100. */
  value: number
  size?: number
  stroke?: number
  /** Neutral surface variant with a brand-gradient arc; the default sits on a gradient tile. */
  surface?: boolean
  /** Accessible summary, e.g. "18 of 21 hosts active". */
  label: string
  children?: ReactNode
}>

/** The 3D ring: a white (or brand) arc around a recessed core holding the figure. */
export function Donut({ value, size = 150, stroke = Math.round(size * 0.14), surface = false, label, children }: DonutProps) {
  const gradient = useId()
  const radius = (size - stroke) / 2
  const share = Math.max(0, Math.min(100, value))
  return (
    <div className={`donut${surface ? ' donut--surface' : ''}`} style={{ '--size': `${size}px` } as CSSProperties} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {surface ? (
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#74e3f2" />
              <stop offset="1" stopColor="#706dd8" />
            </linearGradient>
          </defs>
        ) : null}
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="ring-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          pathLength={100}
          strokeDasharray={`${share} 100`}
          style={surface ? { stroke: `url(#${CSS.escape(gradient)})` } : undefined}
        />
      </svg>
      <div className="donut-core" aria-hidden="true">
        {children}
      </div>
    </div>
  )
}
