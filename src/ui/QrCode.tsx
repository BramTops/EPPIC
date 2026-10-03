import { useMemo } from 'react'
import { renderSVG } from 'uqr'

/** Renders a QR code as inline SVG (path data only, so the markup is safe). */
export function QrCode({ value, label, className = 'qr-code' }: Readonly<{ value: string; label: string; className?: string }>) {
  const svg = useMemo(() => renderSVG(value, { ecc: 'M', border: 2 }), [value])
  return <div className={className} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />
}
