'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Renders text as a QR code image. Generated locally: the code (which holds the view key) is never sent anywhere. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 1, scale: 6 }).then(setSrc); }, [text]);
  return src ? <img className="qr" src={src} alt={label} /> : null;
}
