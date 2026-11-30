import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface LiveQrCodeProps {
  value: string;
  size?: number;
  className?: string;
}

/**
 * Pure crisp vector SVG QR Code (ISO/IEC 18004, EC level M) rendered client-side
 * with zero external requests, zero borderlines, and high-contrast quiet zone
 * so students can scan effortlessly from the back row of a lecture hall.
 */
export const LiveQrCode: React.FC<LiveQrCodeProps> = ({
  value,
  size = 148,
  className = '',
}) => {
  const qr = useMemo(() => {
    try {
      const model = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const count = model.modules.size;
      const quiet = 2;
      const total = count + quiet * 2;
      const parts: string[] = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (model.modules.get(r, c)) {
            parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
          }
        }
      }
      return { total, pathData: parts.join('') };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) return null;

  return (
    <svg
      viewBox={`0 0 ${qr.total} ${qr.total}`}
      width={size}
      height={size}
      role="img"
      aria-label={value}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={qr.total} height={qr.total} fill="#FFFFFF" />
      <path d={qr.pathData} fill="#181A1F" />
    </svg>
  );
};
