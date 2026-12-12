// Advising Desk: the live queue for one office-hour slot on one day. Students join it by scanning their QR code;
// the Advisor calls them in order, completes the meeting (with an optional note) or marks a no-show.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCameFrom } from '../../hooks/useBackLink';
import { CheckCircle, UserCheck } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import errorMessage from '../../utils/errorMessage';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import DateField from '../../components/ui/DateField';
import Dialog from '../../components/ui/Dialog';
import FilterBar from '../../components/ui/FilterBar';
import TransientStatus from '../../components/ui/TransientStatus';
import { TextAreaField } from '../../components/ui/FormFields';
import { textLinkClass } from '../../components/ui/oxford';
import AdvisingProfilePanel from '../../components/advising/AdvisingProfilePanel';
import { RecordSheet } from '../../components/requests/RequestReview';
import { getSocket, SOCKET_EVENTS } from '../../utils/socket';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';
import { DAY_LABELS, cairoDay, formatAppointmentDateLong, formatClock, slotTimeRange } from '../../constants/appointments';

const OFFICE_HOURS = '/advisor/office-hours';
const maroonLink = 'min-h-11 text-[15px] font-semibold text-maroon underline decoration-1 underline-offset-4 hover:decoration-2 disabled:opacity-50';

const studentLabel = (student) => (student?.studentId ? `${student.fullName} (${student.studentId})` : student?.fullName || 'the student');

export default function NowServingPage() {
  // Opening a student's record from here gives it a way back to this queue.
  const cameFrom = useCameFrom('Back to Now serving');
  const [searchParams, setSearchParams] = useSearchParams();
  const slotId = searchParams.get('slotId');
  const date = searchParams.get('date') || cairoDay();
  const backTo = `${OFFICE_HOURS}${searchParams.get('termId') ? `?termId=${encodeURIComponent(searchParams.get('termId'))}` : ''}`;

  const [slotState, setSlotState] = useState({ key: '', slot: null, error: '' });
  const [queueState, setQueueState] = useState({ key: '', queue: [], error: '' });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [flash, setFlash] = useState('');
  const [completing, setCompleting] = useState(null); // { note, error }
  const [noShow, setNoShow] = useState(null); // { error }

  const requestKey = `${slotId}:${date}`;

  useEffect(() => {
    if (!slotId) return undefined;
    let cancelled = false;
    appointmentApi.getSlotDetails(slotId)
      .then((res) => { if (!cancelled) setSlotState({ key: slotId, slot: res.data, error: '' }); })
      .catch((err) => { if (!cancelled) setSlotState({ key: slotId, slot: null, error: errorMessage(err, 'This office-hour slot could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [slotId]);

  const loadQueue = useCallback(async () => {
    try {
      const res = await appointmentApi.getQueue({ slotId, date });
      setQueueState({ key: requestKey, queue: res.data, error: '' });
    } catch (err) {
      setQueueState((s) => ({ ...s, key: requestKey, error: errorMessage(err, 'The queue could not be loaded.') }));
    }
  }, [slotId, date, requestKey]);

  useEffect(() => {
    if (!slotId) return undefined;
    let cancelled = false;
    appointmentApi.getQueue({ slotId, date })
      .then((res) => { if (!cancelled) setQueueState({ key: requestKey, queue: res.data, error: '' }); })
      .catch((err) => { if (!cancelled) setQueueState({ key: requestKey, queue: [], error: errorMessage(err, 'The queue could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [slotId, date, requestKey, revision]);

  // Live updates, with a slow poll as a fallback when the socket drops.
  useEffect(() => {
    if (!slotId) return undefined;
    const socket = getSocket();
    const refresh = (data = {}) => {
      if (data.slotId && String(data.slotId) !== String(slotId)) return;
      if (data.date && data.date !== date) return;
      void loadQueue();
    };
    socket.on(SOCKET_EVENTS.QUEUE_UPDATED, refresh);
    const interval = setInterval(refresh, 15000);
    return () => {
      clearInterval(interval);
      socket.off(SOCKET_EVENTS.QUEUE_UPDATED, refresh);
    };
  }, [slotId, date, loadQueue]);

  const setDate = (value) => {
    if (!value) return;
    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.set('date', value); return next; }, { replace: true });
  };

  const serving = queueState.queue.find((e) => e.status === 'serving');
  const waiting = queueState.queue.filter((e) => e.status === 'waiting');
  const servingStudent = serving?.appointment?.student;

  const callNext = async () => {
    setBusy('next');
    setActionError('');
    try {
      await appointmentApi.callNext({ slotId, date });
      const next = waiting[0]?.appointment?.student;
      setFlash(serving ? `Meeting with ${studentLabel(servingStudent)} completed. ${next ? `Now serving ${studentLabel(next)}.` : ''}` : `Now serving ${studentLabel(next)}.`);
      await loadQueue();
    } catch (err) {
      setActionError(errorMessage(err, 'The next student could not be called.'));
    } finally {
      setBusy('');
    }
  };

  const complete = async () => {
    setCompleting((c) => ({ ...c, error: '' }));
    setBusy('complete');
    try {
      await appointmentApi.completeCurrent({ slotId, date, advisorNote: completing.note.trim() || undefined });
      setCompleting(null);
      setFlash(`Meeting with ${studentLabel(servingStudent)} completed.`);
      await loadQueue();
    } catch (err) {
      setCompleting((c) => ({ ...c, error: errorMessage(err, 'The meeting could not be completed.') }));
    } finally {
      setBusy('');
    }
  };

  const markNoShow = async () => {
    setNoShow({ error: '' });
    setBusy('no-show');
    try {
      await appointmentApi.markNoShow({ slotId, date, appointmentId: serving.appointment._id });
      setNoShow(null);
      setFlash(`${studentLabel(servingStudent)} was marked as a no-show.`);
      await loadQueue();
    } catch (err) {
      setNoShow({ error: errorMessage(err, 'The student could not be marked as a no-show.') });
    } finally {
      setBusy('');
    }
  };

  if (!slotId) {
    return (
      <PageShell title="No slot selected" backTo={OFFICE_HOURS} backLabel="Office hours">
        <p className="text-ink">Open a published slot&apos;s queue from <Link to={OFFICE_HOURS} className={textLinkClass}>Office hours</Link>.</p>
      </PageShell>
    );
  }

  const slotLoading = slotState.key !== slotId;
  if (!slotLoading && slotState.error) {
    return (
      <PageShell title="Couldn't load this queue" backTo={backTo} backLabel="Office hours">
        <p role="alert" className="text-ink">{slotState.error}</p>
      </PageShell>
    );
  }

  const { slot } = slotState;
  const queueLoading = queueState.key !== requestKey;
  const wrongDay = slot && DAY_LABELS[slot.day] && !formatAppointmentDateLong(`${date}T12:00:00Z`).startsWith(DAY_LABELS[slot.day]);

  return (
    <PageShell
      title="Now serving"
      backTo={backTo}
      backLabel="Office hours"
      description={slot ? `${DAY_LABELS[slot.day]} ${slotTimeRange(slot)}${slot.location ? ` · ${slot.location}` : ''}` : 'Loading slot…'}
      actions={(
        <Button icon={UserCheck} onClick={callNext} loading={busy === 'next'} disabled={!waiting.length || Boolean(busy)}>
          {serving ? 'Complete and call next' : 'Call next student'}
        </Button>
      )}
    >
      <div className="space-y-6">
        <FilterBar label="Queue date">
          <DateField label="Date" value={date} onChange={setDate} />
        </FilterBar>
        {wrongDay && <Alert variant="notice">This slot meets on {DAY_LABELS[slot.day]}s, so there is no queue on {formatAppointmentDateLong(`${date}T12:00:00Z`)}.</Alert>}
        {flash && <TransientStatus message={flash} onDismiss={setFlash} />}
        <Alert>{actionError}</Alert>

        {queueState.error && (
          <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
            {queueState.error}<button type="button" className={textLinkClass} onClick={() => setRevision((n) => n + 1)}>Try again</button>
          </p>
        )}

        <section aria-labelledby="serving-title" className="space-y-3">
          <h2 id="serving-title" className="font-serif text-2xl font-semibold text-ink">With you now</h2>
          {queueLoading && !queueState.queue.length ? (
            <p role="status" className="text-muted">Loading the queue…</p>
          ) : serving ? (
            <div className="flex flex-wrap items-start justify-between gap-4 border-l-2 border-indigo-600 bg-white px-5 py-4">
              <div className="min-w-0 space-y-1">
                <p className="text-lg font-semibold text-ink">
                  {servingStudent?._id
                    ? <Link to={`/students/${encodeURIComponent(servingStudent._id)}`} state={cameFrom} className="text-indigo-600 hover:underline hover:underline-offset-4">{servingStudent.fullName}</Link>
                    : servingStudent?.fullName || 'Student'}
                </p>
                <p className="text-sm tabular-nums text-muted">
                  {[servingStudent?.studentId, servingStudent?.major, servingStudent?.currentSemester ? `Semester ${servingStudent.currentSemester}` : null].filter(Boolean).join(' · ')}
                </p>
                {serving.appointment?.studentNote && <p className="max-w-prose text-sm text-muted">Reason: <span className="text-ink">{serving.appointment.studentNote}</span></p>}
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <Button icon={CheckCircle} onClick={() => setCompleting({ note: '', error: '' })} disabled={Boolean(busy)}>Complete</Button>
                <button type="button" className={maroonLink} onClick={() => setNoShow({ error: '' })} disabled={Boolean(busy)}>Mark no-show</button>
              </div>
            </div>
          ) : (
            <p className="text-muted">
              {waiting.length ? 'Nobody is with you. Call the next student when you are ready.' : 'Nobody is with you, and nobody is waiting.'}
            </p>
          )}
        </section>

        {servingStudent?._id && (
          <section aria-labelledby="profile-title" className="space-y-3">
            <h2 id="profile-title" className="font-serif text-2xl font-semibold text-ink">Advising details</h2>
            <RecordSheet>
              <AdvisingProfilePanel studentId={servingStudent._id} schedulePath={`/students/${encodeURIComponent(servingStudent._id)}/schedule`} navigationState={cameFrom} />
            </RecordSheet>
          </section>
        )}

        <section aria-labelledby="waiting-title" className="space-y-3">
          <h2 id="waiting-title" className="font-serif text-2xl font-semibold text-ink">
            Waiting <span className="font-sans text-base font-normal tabular-nums text-muted">({waiting.length})</span>
          </h2>
          {!waiting.length ? (
            <p className="text-muted">Students appear here when they scan their QR code at your door. Check-in opens 30 minutes before the slot.</p>
          ) : (
            <div className="data-card record-table-surface">
              <div className="relative overflow-x-auto" role="region" aria-labelledby="waiting-title" tabIndex={0}>
                <table className="record-table min-w-[40rem]">
                  <thead>
                    <tr>
                      <th scope="col" className="data-center">Place</th>
                      <th scope="col">Student</th>
                      <th scope="col">Checked in</th>
                      <th scope="col">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {waiting.map((entry) => {
                      const student = entry.appointment?.student;
                      return (
                        <tr key={entry._id}>
                          <td className="data-center font-semibold tabular-nums">{entry.position}</td>
                          <th scope="row" className="min-w-[11rem] !font-normal">
                            {student?._id
                              ? <Link to={`/students/${encodeURIComponent(student._id)}`} state={cameFrom} className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4">{student.fullName}</Link>
                              : <span className="text-muted">Student not found</span>}
                            {student?.studentId && <span className="block text-sm tabular-nums text-muted">{student.studentId}</span>}
                          </th>
                          <td className="whitespace-nowrap tabular-nums">{formatClock(entry.joinedAt)}</td>
                          <td className="max-w-[22rem] text-sm">{entry.appointment?.studentNote || <span className="text-muted">None given</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
          The queue updates live.
          <button type="button" className={textLinkClass} onClick={() => setRevision((n) => n + 1)}>Refresh now</button>
        </p>
      </div>

      {completing && (
        <Dialog
          open
          title="Complete this meeting"
          description={`With ${studentLabel(servingStudent)}`}
          size="md"
          busy={busy === 'complete'}
          onClose={() => setCompleting(null)}
          onSubmit={complete}
          footer={(
            <>
              <Button variant="secondary" onClick={() => setCompleting(null)} disabled={busy === 'complete'}>Cancel</Button>
              <Button type="submit" loading={busy === 'complete'} loadingText="Completing…">Complete meeting</Button>
            </>
          )}
        >
          <div className="space-y-4">
            <TextAreaField
              appearance="portal"
              label="Note for the record (optional)"
              hint="The student sees this note in their past appointments."
              value={completing.note}
              onChange={(note) => setCompleting((c) => ({ ...c, note }))}
              maxLength={1000}
              rows={4}
            />
            <Alert>{completing.error}</Alert>
          </div>
        </Dialog>
      )}

      <ConfirmDialog
        open={Boolean(noShow)}
        title="Mark as a no-show?"
        confirmLabel="Mark no-show"
        cancelLabel="Keep serving"
        loading={busy === 'no-show'}
        error={noShow?.error}
        onConfirm={markNoShow}
        onCancel={() => setNoShow(null)}
      >
        <p>{studentLabel(servingStudent)} leaves the queue and is notified, and the next waiting student is called.</p>
      </ConfirmDialog>
    </PageShell>
  );
}
