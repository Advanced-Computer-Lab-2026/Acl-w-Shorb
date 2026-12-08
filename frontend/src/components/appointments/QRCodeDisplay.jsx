import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download, RefreshCw } from 'lucide-react';
import Button from '../ui/Button';

/**
 * QR Code display component for appointments.
 * Generates a QR code containing the raw qrCode string (e.g., "APT-ABC1234").
 * The check-in page reads this and calls the POST /api/appointments/check-in endpoint.
 */
export default function QRCodeDisplay({ qrCode, appointmentId, size = 200, className = '' }) {
  const canvasRef = useRef(null);
  const [dataUrl, setDataUrl] = useState(null);
  const [error, setError] = useState(null);
  const [generating, setGenerating] = useState(true);

  // Encode just the raw qrCode string - the check-in page will handle the API call
  const checkInData = qrCode;

  useEffect(() => {
    let cancelled = false;
    setGenerating(true);
    setError(null);

    QRCode.toDataURL(checkInData, {
      width: size,
      margin: 2,
      color: {
        dark: '#1e3a5f', // Oxford navy
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => { cancelled = true; };
  }, [qrCode, appointmentId, size, checkInData]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `appointment-${appointmentId}-qr.png`;
    link.click();
  };

  const handleRegenerate = () => {
    setGenerating(true);
    setError(null);
    QRCode.toDataURL(checkInData, {
      width: size,
      margin: 2,
      color: { dark: '#1e3a5f', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setDataUrl(url))
      .catch((err) => setError(err.message))
      .finally(() => setGenerating(false));
  };

  if (error) {
    return (
      <div className={`flex flex-col items-center gap-4 p-6 ${className}`} role="alert">
        <p className="text-red-600 text-sm">Failed to generate QR code</p>
        <Button variant="secondary" size="sm" onClick={handleRegenerate}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-center gap-4 ${className}`}>
      {generating ? (
        <div className="flex items-center justify-center bg-gray-50 rounded-lg" style={{ width: size, height: size }}>
          <div className="h-8 w-8 animate-spin border-2 border-indigo-600 border-t-transparent rounded-full" aria-hidden="true" />
        </div>
      ) : (
        <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
          <img
            ref={canvasRef}
            src={dataUrl}
            alt={`QR code for appointment ${appointmentId}`}
            className="block"
            style={{ width: size, height: size }}
          />
        </div>
      )}

      <div className="flex items-center gap-3 w-full max-w-xs">
        <Button variant="secondary" size="sm" fullWidth onClick={handleDownload} disabled={generating}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Download QR
        </Button>
        <Button variant="link" size="sm" onClick={handleRegenerate} disabled={generating}>
          Regenerate
        </Button>
      </div>

      <p className="text-xs text-gray-500 text-center max-w-xs break-all">
        Scan at the advisor's office door to check in
      </p>
    </div>
  );
}