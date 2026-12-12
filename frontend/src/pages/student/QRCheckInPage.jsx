// Advising Desk: opened by scanning an appointment's QR code at the office door. Checks the student in and shows
// their live place in the queue.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { appointmentApi } from '../../api/appointmentApi';
import errorMessage from '../../utils/errorMessage';
import PageShell from '../../components/PageShell';
import { RecordRow, RecordSheet } from '../../components/requests/RequestReview';
import { textLinkClass } from '../../components/ui/oxford';
import QueuePosition from '../../components/appointments/QueuePosition';
import { formatAppointmentDateLong, slotTimeRange } from '../../constants/appointments';

const MY_APPOINTMENTS = '/student/appointments';

export default function QRCheckInPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qrCode = searchParams.get('code');
  const appointmentId = searchParams.get('id');

  const [result, setResult] = useState({ status: 'loading', error: '', appointment: null });
  const status = qrCode ? result.status : 'error';
  const error = qrCode ? result.error : 'This check-in link is missing its code. Open the QR code from My appointments and scan it again.';

  // The link already handled. React runs effects twice in development, and a second
  // check-in request would come back as "already checked in".
  const handledLink = useRef('');

  useEffect(() => {
    const link = `${qrCode || ''}:${appointmentId || ''}`;
    if (!qrCode || handledLink.current === link) return;
    handledLink.current = link;

    const checkIn = async () => {
      try {
        const res = await appointmentApi.checkIn(qrCode);
        // The check-in response's slot has the advisor; reload for the fully populated appointment.
        const details = await appointmentApi.getAppointmentDetails(res.data.appointment._id).then((r) => r.data).catch(() => res.data.appointment);
        setResult({ status: 'success', error: '', appointment: details });
      } catch (err) {
        if (err.response?.status === 400 && err.response.data?.message?.includes('already')) {
          const details = appointmentId
            ? await appointmentApi.getAppointmentDetails(appointmentId).then((r) => r.data).catch(() => null)
            : null;
          setResult({ status: 'already', error: '', appointment: details });
        } else {
          setResult({ status: 'error', error: errorMessage(err, 'Check-in failed. Please try again.'), appointment: null });
        }
      }
    };

    // Older codes hold only the code: look up the appointment, then check in with both.
    const resolveQrCode = async () => {
      try {
        const res = await appointmentApi.resolveQrCode(qrCode);
        navigate(`/student/appointments/qr-checkin?code=${encodeURIComponent(res.data.qrCode)}&id=${encodeURIComponent(res.data.appointmentId)}`, { replace: true });
      } catch (err) {
        setResult({ status: 'error', error: errorMessage(err, 'This QR code is not valid.'), appointment: null });
      }
    };

    if (appointmentId) checkIn();
    else resolveQrCode();
  }, [qrCode, appointmentId, navigate]);

  if (status === 'loading') {
    return (
      <PageShell title="Checking you in…" backTo={MY_APPOINTMENTS} backLabel="My appointments">
        <p role="status" className="text-muted">Joining your advisor&apos;s queue…</p>
      </PageShell>
    );
  }

  if (status === 'error') {
    return (
      <PageShell title="Couldn't check you in" backTo={MY_APPOINTMENTS} backLabel="My appointments">
        <div className="max-w-prose space-y-4">
          <p role="alert" className="text-ink">{error}</p>
          <Link to={MY_APPOINTMENTS} className={textLinkClass}>View my appointments</Link>
        </div>
      </PageShell>
    );
  }

  const { appointment } = result;
  const slot = appointment?.slot;
  return (
    <PageShell
      title={status === 'already' ? 'You are already checked in' : 'You are checked in'}
      description={status === 'already' ? 'You checked in earlier; your place in the queue is kept.' : 'Wait nearby. This page updates when your advisor calls you.'}
      backTo={MY_APPOINTMENTS}
      backLabel="My appointments"
    >
      {appointment ? (
        <RecordSheet>
          <RecordRow label="Queue">
            <QueuePosition appointmentId={appointment._id} initialStatus={appointment.status} initialQueuePosition={appointment.queuePosition} />
          </RecordRow>
          <RecordRow label="Advisor">
            <p className="text-ink">{slot?.advisor?.fullName || 'Your advisor'}</p>
          </RecordRow>
          <RecordRow label="When">
            <p className="tabular-nums text-ink">{formatAppointmentDateLong(appointment.appointmentDate)}, {slotTimeRange(slot)}</p>
          </RecordRow>
          <RecordRow label="Where">
            <p className="text-ink">{slot?.location || 'Not given'}</p>
          </RecordRow>
        </RecordSheet>
      ) : (
        <Link to={MY_APPOINTMENTS} className={textLinkClass}>See your place in the queue in My appointments</Link>
      )}
    </PageShell>
  );
}
