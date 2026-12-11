import QRCode from 'qrcode'
import { useEffect, useState } from 'react'

/** QR code dessiné en image, aux couleurs du site. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    QRCode.toDataURL(value, { width: 320, margin: 1, color: { dark: '#1a0d0e', light: '#f6ead2' } })
      .then(setSrc)
      .catch(() => setSrc(''))
  }, [value])

  return src ? <img className="qr" src={src} alt={label} width={160} height={160} /> : null
}
