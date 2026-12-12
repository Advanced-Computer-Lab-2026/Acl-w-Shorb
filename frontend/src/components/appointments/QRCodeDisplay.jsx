// QR code for an appointment. It holds the check-in link (with the appointment's code), so scanning it with a phone
// opens the check-in page; the code itself is printed underneath for reading out or typing.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';
import Button from '../ui/Button';
import { checkInUrl } from '../../constants/appointments';

const QR_OPTIONS = { margin: 2, color: { dark: '#121752', light: '#ffffff' }, errorCorrectionLevel: 'M' };

export default function QRCodeDisplay({ qrCode, appointmentId, size = 224, className = '' }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ key: '', dataUrl: null, error: false });
  const key = `${qrCode}:${appointmentId}:${size}:${attempt}`;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(checkInUrl(qrCode, appointmentId), { ...QR_OPTIONS, width: size })
      .then((dataUrl) => { if (!cancelled) setState({ key, dataUrl, error: false }); })
      .catch(() => { if (!cancelled) setState({ key, dataUrl: null, error: true }); });
    return () => { cancelled = true; };
  }, [qrCode, appointmentId, size, key]);

  const generating = state.key !== key;

  const download = () => {
    if (!state.dataUrl) return;
    const link = document.createElement('a');
    link.href = state.dataUrl;
    link.download = `appointment-${qrCode}.png`;
    link.click();
  };

  if (!generating && state.error) {
    return (
      <p role="alert" className={`flex flex-wrap items-center gap-x-3 text-maroon ${className}`}>
        The QR code could not be drawn.
        <Button variant="link" size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </p>
    );
  }

  return (
    <div className={`flex flex-col items-center gap-3 ${className}`}>
      <div className="border border-rule bg-white p-3" style={{ width: size + 26, height: size + 26 }}>
        {generating
          ? <div role="status" className="grid h-full w-full place-items-center text-sm text-muted">Drawing QR code…</div>
          : <img src={state.dataUrl} alt={`Check-in QR code ${qrCode}`} width={size} height={size} className="block" />}
      </div>
      <p className="text-sm text-muted">Code <span className="font-semibold tabular-nums tracking-wide text-ink">{qrCode}</span></p>
      <Button variant="secondary" size="sm" icon={Download} onClick={download} disabled={generating}>Download QR code</Button>
    </div>
  );
}
