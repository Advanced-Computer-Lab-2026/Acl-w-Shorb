import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle, AlertCircle, Clock, Loader2, ArrowLeft, QrCode, UserCheck } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import errorMessage from '../../utils/errorMessage';
import Button from '../../components/ui/Button';
import PageShell from '../../components/PageShell';
import QRCodeDisplay from '../../components/appointments/QRCodeDisplay';
import QueuePosition from '../../components/appointments/QueuePosition';
import './QRCheckInPage.css';

export default function QRCheckInPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const qrCode = searchParams.get('code');
  const appointmentId = searchParams.get('id');

  const [result, setResult] = useState({ status: 'loading', error: '', appointment: null });
  const resolving = result.status === 'loading' && !appointmentId;
  const status = !qrCode ? 'error' : (resolving ? 'resolving' : result.status);
  const error = qrCode ? result.error : 'Invalid check-in link. Missing QR code.';
  const appointment = result.appointment;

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
        setResult({ status: 'success', error: '', appointment: res.data.appointment });
      } catch (err) {
        if (err.response?.status === 400 && err.response.data?.message?.includes('already')) {
          let details = null;
          try {
            const res = await appointmentApi.getAppointmentDetails(appointmentId);
            details = res.data;
          } catch (detailsError) {
            console.warn('Could not reload checked-in appointment:', detailsError.message);
          }
          setResult({ status: 'already_checked_in', error: '', appointment: details });
        } else {
          setResult({
            status: 'error',
            error: errorMessage(err, 'Check-in failed. Please try again.'),
            appointment: null,
          });
        }
      }
    };

    const resolveQrCode = async () => {
      try {
        // Call the new GET endpoint to resolve qrCode to appointment details
        const res = await appointmentApi.resolveQrCode(qrCode);
        const { appointmentId: resolvedId, qrCode: resolvedCode } = res.data;

        // Redirect to the check-in page with both code and id
        navigate(`/student/appointments/qr-checkin?code=${encodeURIComponent(resolvedCode)}&id=${encodeURIComponent(resolvedId)}`, { replace: true });
      } catch (err) {
        setResult({
          status: 'error',
          error: errorMessage(err, 'Invalid or expired QR code.'),
          appointment: null,
        });
      }
    };

    // With both code and id, check in. With only the code, look up the appointment first.
    if (appointmentId) checkIn();
    else resolveQrCode();
  }, [qrCode, appointmentId, navigate]);

  const handleGoToAppointments = () => {
    navigate('/student/appointments');
  };

  const handleBack = () => {
    navigate('/student/appointments');
  };

  if (status === 'loading' || status === 'resolving') {
    return (
      <PageShell title="Checking In..." backTo="/student/appointments" backLabel="My Appointments" description="Please wait while we process your check-in">
        <div className="flex flex-col items-center justify-center py-16">
          <Loader2 className="h-12 w-12 animate-spin text-indigo-600" aria-hidden="true" />
          <p className="mt-4 text-gray-600">
            {status === 'resolving' ? 'Resolving QR code…' : 'Processing your check-in…'}
          </p>
        </div>
      </PageShell>
    );
  }

  if (status === 'error') {
    return (
      <PageShell title="Check-in Failed" backTo="/student/appointments" backLabel="My Appointments">
        <div className="text-center py-12">
          <AlertCircle className="h-16 w-16 text-red-500 mx-auto mb-4" aria-hidden="true" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Check-in Failed</h2>
          <p className="text-gray-600 mb-6 max-w-md mx-auto">{error}</p>
          <Button variant="primary" onClick={handleGoToAppointments}>View My Appointments</Button>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell title="Check-in Successful" backTo="/student/appointments" backLabel="My Appointments">
      <div className="max-w-2xl mx-auto space-y-8">
        {/* Success Banner */}
        <div className={`rounded-xl p-6 text-center ${status === 'already_checked_in' ? 'bg-yellow-50 border border-yellow-200' : 'bg-green-50 border border-green-200'}`}>
          <div className={`inline-flex items-center justify-center h-16 w-16 rounded-full mb-4 ${status === 'already_checked_in' ? 'bg-yellow-100 text-yellow-600' : 'bg-green-100 text-green-600'}`}>
            {status === 'already_checked_in' ? (
              <Clock className="h-8 w-8" aria-hidden="true" />
            ) : (
              <CheckCircle className="h-8 w-8" aria-hidden="true" />
            )}
          </div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            {status === 'already_checked_in' ? 'Already Checked In' : 'Check-in Successful!'}
          </h2>
          <p className="text-gray-600">
            {status === 'already_checked_in'
              ? 'You have already checked in for this appointment.'
              : 'You are now in the queue. Wait for your advisor to call you.'}
          </p>
        </div>

        {/* Appointment Details */}
        {appointment && (
          <section className="rounded-xl border border-gray-200 bg-white p-6 space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <QrCode className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              Appointment Details
            </h3>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-gray-500">Advisor</dt>
                <dd className="font-medium">{appointment.slot?.advisor?.fullName || '—'}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Date</dt>
                <dd className="font-medium">{new Date(appointment.appointmentDate).toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Africa/Cairo' })}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Time</dt>
                <dd className="font-medium">{formatTime(appointment.slot?.startMinute)} – {formatTime(appointment.slot?.endMinute)}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Location</dt>
                <dd className="font-medium">{appointment.slot?.location || 'Not specified'}</dd>
              </div>
            </dl>
          </section>
        )}

        {/* QR Code Display */}
        {appointment && (
          <section className="rounded-xl border border-gray-200 bg-white p-6 space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <QrCode className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              Your QR Code
            </h3>
            <p className="text-sm text-gray-600">Show this QR code at the advisor's office door to check in.</p>
            <QRCodeDisplay
              qrCode={appointment.qrCode}
              appointmentId={appointment._id}
              size={256}
            />
          </section>
        )}

        {/* Queue Position */}
        {appointment && (
          <QueuePosition
            appointmentId={appointment._id}
            initialStatus={appointment.status}
            initialQueuePosition={appointment.queuePosition}
          />
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button variant="primary" onClick={handleGoToAppointments} className="w-full sm:w-auto">
            <UserCheck className="h-4 w-4 mr-1" aria-hidden="true" />
            View My Appointments
          </Button>
          <Button variant="secondary" onClick={handleBack} className="w-full sm:w-auto">
            <ArrowLeft className="h-4 w-4 mr-1" aria-hidden="true" />
            Back
          </Button>
        </div>
      </div>
    </PageShell>
  );
}

function formatTime(minutes) {
  if (!minutes && minutes !== 0) return '—';
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}