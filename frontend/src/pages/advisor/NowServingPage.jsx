import { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useCameFrom } from '../../hooks/useBackLink';
import { UserCheck, X, Clock, CheckCircle, Loader2, RefreshCw, MessageSquare } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import errorMessage from '../../utils/errorMessage';
import Button from '../../components/ui/Button';
import PageShell from '../../components/PageShell';
import EmptyState from '../../components/ui/EmptyState';
import AdvisingProfilePanel from '../../components/advising/AdvisingProfilePanel';
import { RecordSheet } from '../../components/requests/RequestReview';
import { getSocket, SOCKET_EVENTS } from '../../utils/socket';
import './NowServingPage.css';

function formatTime(minutes) {
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

function QueueEntryRow({ entry, onCallNext, onNoShow, onComplete, callingNext, noShowId, completingId }) {
  const isServing = entry.status === 'serving';
  const isWaiting = entry.status === 'waiting';

  const student = entry.appointment?.student;
  const cameFrom = useCameFrom('Back to Now Serving');

  return (
    <tr className={`border-b border-gray-100 ${isServing ? 'bg-indigo-50' : 'hover:bg-gray-50'}`}>
      <td className="px-4 py-3 font-mono text-sm text-gray-500 text-center">{entry.position}</td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-semibold">
            {student?.fullName?.charAt(0) || '?'}
          </div>
          <div>
            {student?._id
              ? <Link to={`/students/${encodeURIComponent(student._id)}`} state={cameFrom} className="font-medium text-indigo-700 hover:underline">{student.fullName}</Link>
              : <p className="font-medium text-gray-900">{student?.fullName || 'Unknown'}</p>}
            <p className="text-sm text-gray-500">{student?.studentId || ''}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-gray-600">{student?.major || '—'}</td>
      <td className="px-4 py-3 text-sm text-gray-600">{student?.currentSemester ? `Sem ${student.currentSemester}` : '—'}</td>
      <td className="px-4 py-3">
        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
          isServing ? 'bg-indigo-100 text-indigo-700' :
          isWaiting ? 'bg-yellow-100 text-yellow-700' :
          'bg-gray-100 text-gray-700'
        }`}>
          {isServing ? (
            <>
              <UserCheck className="h-3 w-3 mr-1" aria-hidden="true" />
              Now Serving
            </>
          ) : isWaiting ? (
            <>
              <Clock className="h-3 w-3 mr-1" aria-hidden="true" />
              Waiting
            </>
          ) : 'Unknown'}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          {isWaiting && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onCallNext(entry.appointment?._id)}
              loading={callingNext === entry.appointment?._id}
              aria-label="Call next student"
            >
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              Call
            </Button>
          )}
          {isServing && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onComplete(entry.appointment?._id)}
                loading={completingId === entry.appointment?._id}
                aria-label="Complete appointment"
              >
                <CheckCircle className="h-4 w-4" aria-hidden="true" />
                Complete
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => onNoShow(entry.appointment?._id)}
                loading={noShowId === entry.appointment?._id}
                aria-label="Mark as no-show"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                No Show
              </Button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function NowServingPage() {
  const cameFrom = useCameFrom('Back to Now Serving');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const slotId = searchParams.get('slotId');
  const termId = searchParams.get('termId');
  const dateParam = searchParams.get('date') || new Date().toISOString().split('T')[0];

  const [slot, setSlot] = useState(null);
  const [queue, setQueue] = useState([]);
  const [loadedRequest, setLoadedRequest] = useState('');
  const requestKey = `${slotId || ''}:${dateParam}`;
  const loading = Boolean(slotId) && loadedRequest !== requestKey;
  const [error, setError] = useState('');
  const [callingNext, setCallingNext] = useState(null);
  const [noShowId, setNoShowId] = useState(null);
  const [completingId, setCompletingId] = useState(null);
  const [completionDialog, setCompletionDialog] = useState({ open: false, appointmentId: null, advisorNote: '' });

  const loadQueue = useCallback(async () => {
    if (!slotId) return;
    try {
      const res = await appointmentApi.getQueue({ slotId, date: dateParam });
      setQueue(res.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Failed to load queue'));
    }
  }, [slotId, dateParam]);

  const loadSlot = useCallback(async () => {
    if (!slotId) return;
    try {
      const res = await appointmentApi.getAdvisorAppointments({ termId, date: dateParam });
      // Find the slot from appointments
      if (res.data.length > 0) {
        setSlot(res.data[0].slot);
      }
    } catch (err) {
      console.warn('Could not load slot details:', err.message);
    }
  }, [slotId, termId, dateParam]);

  useEffect(() => {
    if (!slotId) return undefined;
    let active = true;
    Promise.resolve()
      .then(() => Promise.all([loadQueue(), loadSlot()]))
      .finally(() => {
        if (active) setLoadedRequest(requestKey);
      });
    return () => { active = false; };
  }, [slotId, dateParam, loadQueue, loadSlot, requestKey]);

  useEffect(() => {
    if (!slotId) return undefined;
    const socket = getSocket();
    const refresh = (data = {}) => {
      if (data.slotId && String(data.slotId) !== String(slotId)) return;
      if (data.date && data.date !== dateParam) return;
      void Promise.all([loadQueue(), loadSlot()]);
    };
    socket.on(SOCKET_EVENTS.QUEUE_UPDATED, refresh);
    const interval = setInterval(refresh, 10000);
    return () => {
      clearInterval(interval);
      socket.off(SOCKET_EVENTS.QUEUE_UPDATED, refresh);
    };
  }, [slotId, dateParam, loadQueue, loadSlot]);

  const handleCallNext = async (appointmentId) => {
    if (!appointmentId) return;
    setCallingNext(appointmentId);
    try {
      await appointmentApi.callNext({ slotId, date: dateParam });
      await loadQueue();
    } catch (err) {
      setError(errorMessage(err, 'Failed to call next student'));
    } finally {
      setCallingNext(null);
    }
  };

  const handleNoShow = async (appointmentId) => {
    if (!appointmentId) return;
    if (!window.confirm('Mark this student as no-show? Their appointment will be cancelled.')) return;
    setNoShowId(appointmentId);
    try {
      await appointmentApi.markNoShow({ slotId, date: dateParam, appointmentId });
      await loadQueue();
    } catch (err) {
      setError(errorMessage(err, 'Failed to mark no-show'));
    } finally {
      setNoShowId(null);
    }
  };

  const handleComplete = (appointmentId) => {
    if (!appointmentId) return;
    setCompletionDialog({ open: true, appointmentId, advisorNote: '' });
  };

  const handleConfirmComplete = async () => {
    const { appointmentId, advisorNote } = completionDialog;
    if (!appointmentId) return;
    setCompletingId(appointmentId);
    try {
      await appointmentApi.completeCurrent({ slotId, date: dateParam, advisorNote });
      await loadQueue();
      setCompletionDialog({ open: false, appointmentId: null, advisorNote: '' });
    } catch (err) {
      setError(errorMessage(err, 'Failed to complete appointment'));
    } finally {
      setCompletingId(null);
    }
  };

  const handleCancelComplete = () => {
    setCompletionDialog({ open: false, appointmentId: null, advisorNote: '' });
  };

  const handleBack = () => {
    navigate('/advisor/office-hours');
  };

  const servingEntry = queue.find((entry) => entry.status === 'serving');
  const servingStudent = servingEntry?.appointment?.student;

  if (!slotId) {
    return (
      <PageShell title="Now Serving" backTo="/advisor/office-hours" backLabel="Office Hours">
        <EmptyState
          title="No slot selected"
          description="Select an office hour slot from the Office Hours page to view its live queue."
          action={<Button variant="primary" onClick={handleBack}>Back to Office Hours</Button>}
        />
      </PageShell>
    );
  }

  return (
    <PageShell
      title="Now Serving"
      description={slot ? `${DAY_LABELS[slot.day]} ${formatTime(slot.startMinute)}–${formatTime(slot.endMinute)} · ${slot.location || 'No location set'}` : 'Live queue for your office hour slot'}
      backTo="/advisor/office-hours"
      backLabel="Office Hours"
    >
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 mb-6" role="alert">
          <p className="text-red-800">{error}</p>
        </div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
        {/* Current Serving Banner */}
        {servingEntry && (
          <div className="bg-indigo-600 text-white p-6">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 rounded-full bg-white/20 flex items-center justify-center text-2xl font-bold">
                  {servingStudent?.fullName?.charAt(0) || '?'}
                </div>
                <div>
                  <p className="text-lg font-semibold">Now Serving</p>
                  <p className="text-indigo-100">
                    {servingStudent?._id
                      ? <Link
                          to={`/students/${encodeURIComponent(servingStudent._id)}`}
                          state={cameFrom}
                          className="text-white underline decoration-white/60 hover:decoration-white"
                        >
                          {servingStudent.fullName || 'Student'}
                        </Link>
                      : servingStudent?.fullName || 'Student'}
                    {servingStudent?.studentId && (
                      <span className="ml-2 px-2 py-0.5 bg-white/20 rounded text-xs">{servingStudent.studentId}</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex gap-3">
                <Button variant="secondary" onClick={() => handleComplete(servingEntry.appointment._id)} loading={completingId === servingEntry.appointment._id}>
                  <CheckCircle className="h-4 w-4 mr-1" aria-hidden="true" />
                  Complete
                </Button>
                <Button variant="danger" onClick={() => handleNoShow(servingEntry.appointment._id)} loading={noShowId === servingEntry.appointment._id}>
                  <X className="h-4 w-4 mr-1" aria-hidden="true" />
                  No Show
                </Button>
              </div>
            </div>
          </div>
        )}

        {servingStudent?._id && (
          <section aria-label="Currently serving student's advising details" className="space-y-3 border-b border-gray-200 p-4 sm:p-6">
            <h2 className="text-lg font-semibold text-gray-900">Student Advising Details</h2>
            <RecordSheet>
              <AdvisingProfilePanel
                studentId={servingStudent._id}
                schedulePath={`/students/${encodeURIComponent(servingStudent._id)}/schedule`}
                navigationState={cameFrom}
              />
            </RecordSheet>
          </section>
        )}

        {/* Queue Table */}
        <div className="overflow-x-auto">
          <table className="w-full" role="table">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">#</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Student</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Major</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Semester</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" aria-hidden="true" />
                    Loading queue…
                  </td>
                </tr>
              ) : queue.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                    <Clock className="h-10 w-10 mx-auto mb-2 text-gray-300" aria-hidden="true" />
                    <p>No students in queue yet</p>
                    <p className="text-sm mt-1">Students will appear here after checking in via QR code</p>
                  </td>
                </tr>
              ) : (
                queue.map(entry => (
                  <QueueEntryRow
                    key={entry._id}
                    entry={entry}
                    onCallNext={handleCallNext}
                    onNoShow={handleNoShow}
                    onComplete={handleComplete}
                    callingNext={callingNext}
                    noShowId={noShowId}
                    completingId={completingId}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Auto-refresh indicator */}
        <div className="p-4 border-t border-gray-200 flex items-center justify-between text-sm text-gray-500">
          <span>Auto-refreshes every 10 seconds</span>
          <Button variant="secondary" size="sm" onClick={loadQueue} loading={loading}>
            <RefreshCw className="h-4 w-4 mr-1" aria-hidden="true" />
            Refresh Now
          </Button>
        </div>
      </div>

      {/* Complete Appointment Dialog */}
      {completionDialog.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true" aria-labelledby="complete-dialog-title">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full">
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700">
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 id="complete-dialog-title" className="text-lg font-semibold text-gray-900">Complete Appointment</h2>
              </div>
              <p className="text-gray-600 mb-4">Add an optional note for this appointment completion (visible to student and for records).</p>
              <textarea
                value={completionDialog.advisorNote}
                onChange={(e) => setCompletionDialog(prev => ({ ...prev, advisorNote: e.target.value }))}
                placeholder="Enter your note here..."
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none"
                rows={4}
                aria-label="Advisor note for appointment completion"
              />
              <div className="flex justify-end gap-3 mt-6">
                <Button variant="secondary" onClick={handleCancelComplete} disabled={completingId}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleConfirmComplete} loading={completingId}>
                  <CheckCircle className="h-4 w-4 mr-1" aria-hidden="true" />
                  Complete
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}

// Helper for day labels
const DAY_LABELS = { SAT: 'Saturday', SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday' };