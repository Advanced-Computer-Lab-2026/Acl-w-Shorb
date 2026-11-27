import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { swapApi } from '../api/swapApi';
import ScheduleGrid from '../components/ScheduleGrid';
import Alert from '../components/ui/Alert';
import Button from '../components/ui/Button';
import Dialog from '../components/ui/Dialog';
import { textLinkClass } from '../components/ui/oxford';
import useDeadlineStatus from '../hooks/useDeadlineStatus';
import errorMessage from '../utils/errorMessage';
import './RecordView.css';
import './SwapDestinationsPage.css';

const placeKey = (group) => `${group._id}:${group.tutorialNumber ?? ''}`;
const placeName = ({ groupNumber, tutorialNumber }) =>
  tutorialNumber == null ? `Group ${groupNumber}` : `Group ${groupNumber} · Tutorial ${tutorialNumber}`;
const deadlineFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo',
});
const closedMessage = 'The swap request window has closed.';

function ScheduleOption({ schedule, active, onPreview }) {
  const name = placeName(schedule);

  return (
    <div className="swap-option" data-active={active}>
      <button type="button" className="swap-option-preview" aria-pressed={active} aria-controls="swap-preview" onClick={onPreview}>
        <strong>{name}</strong>
      </button>
    </div>
  );
}

export default function SwapDestinationsPage() {
  const [result, setResult] = useState({ data: null, loading: true, error: '' });
  const [previewKey, setPreviewKey] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const { data, loading, error } = result;
  const closesAt = data?.swapClosesAt ?? data?.swapDeadline;
  const { isKnown, isPassed, refreshDeadline } = useDeadlineStatus(closesAt);
  const deadlinePassed = !isKnown || isPassed;

  useEffect(() => {
    const controller = new AbortController();
    swapApi.getScheduleData({ signal: controller.signal }).then((response) => {
      if (!controller.signal.aborted) setResult({ data: response.data || response, loading: false, error: '' });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ data: null, loading: false, error: errorMessage(error) });
    });
    return () => controller.abort();
  }, []);

  async function submitRequest() {
    if (!isKnown || new Date(closesAt).getTime() <= refreshDeadline()) {
      setSubmitError(closedMessage);
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      await swapApi.submitRequest(confirmation.map((group) => ({
        groupId: group._id,
        tutorialNumber: group.tutorialNumber ?? null,
      })));
      setSubmitted(true);
      setConfirmation(null);
    } catch (error) {
      setSubmitError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  const current = data && {
    groupNumber: data.currentGroupNumber,
    tutorialNumber: data.currentTutorialNumber,
    events: data.currentScheduleEvents ?? [],
  };
  const destinations = data?.destinations ?? [];
  const destination = previewKey === 'current' ? null
    : destinations.find((group) => placeKey(group) === previewKey) ?? destinations[0];
  const preview = destination ?? current;
  const canChoose = !deadlinePassed && !submitted;

  return (
    <div className="swap-page">
      <header className="swap-page-header">
        <div>
          <h1>Schedule swap</h1>
        </div>
        {isKnown && (
          <p className="swap-deadline">
            <strong>{deadlinePassed ? 'Requests closed' : 'Deadline'}</strong>
            <time dateTime={closesAt}>{deadlineFormat.format(new Date(closesAt))}</time>
          </p>
        )}
      </header>

      {loading && <p className="swap-state" role="status">Loading swap destinations…</p>}
      {error && <div className="swap-state"><Alert>{error}</Alert></div>}

      {preview && (
        <>
          {submitted && (
            <div className="swap-notice" role="status">
              <strong>Swap request submitted</strong>
              <Link to="/student/swaps?tab=mine" className={textLinkClass}>View my requests</Link>
            </div>
          )}
          <div className="swap-workspace">
            <aside className="swap-index" aria-label="Schedules">
              <div className="swap-assignment">
                <button
                  type="button"
                  className="swap-assignment-button"
                  aria-pressed={!destination}
                  aria-controls="swap-preview"
                  onClick={() => setPreviewKey('current')}
                >
                  <CalendarDays size={18} aria-hidden="true" className="shrink-0" />
                  <span>
                    My Schedule
                    <small>{placeName(current)}</small>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" className="ml-auto shrink-0" />
                </button>
              </div>
              <div className="swap-index-header">
                <h2 className="swap-index-heading" id="swap-destinations-heading">Available groups</h2>
                <span>{destinations.length}</span>
              </div>
              {destinations.length > 0 ? (
                <div className="swap-group-scroll" role="region" aria-labelledby="swap-destinations-heading" tabIndex={0}>
                  <ul>
                    {destinations.map((group) => {
                      const key = placeKey(group);
                      return (
                        <li key={key}>
                          <ScheduleOption
                            schedule={group}
                            active={group === destination}
                            onPreview={() => setPreviewKey(key)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : <p className="swap-index-note">No other published groups match your registered courses.</p>}
            </aside>

            <section className="swap-preview" id="swap-preview" aria-labelledby="swap-preview-heading">
              <h2 id="swap-preview-heading">{placeName(preview)}</h2>
              {preview.events.length ? (
                <ScheduleGrid key={destination ? placeKey(destination) : 'current'} events={preview.events} fitToWidth compact />
              ) : <p className="swap-preview-empty" role="status">No classes are scheduled.</p>}
              {canChoose && destination && (
                <div className="swap-request-action">
                  <Button onClick={() => { setSubmitError(''); setConfirmation([destination]); }}>Request swap</Button>
                </div>
              )}
            </section>
          </div>
          {!isKnown && <p className="swap-closed" role="status">Swap requests are currently unavailable.</p>}
        </>
      )}

      <Dialog
        open={Boolean(confirmation)}
        title="Confirm swap request"
        appearance="record"
        size="md"
        busy={submitting}
        onClose={() => setConfirmation(null)}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmation(null)} disabled={submitting}>Cancel</Button>
          <Button loading={submitting} disabled={deadlinePassed} onClick={submitRequest}>Confirm request</Button>
        </>}
      >
        <div className="space-y-3">
          <p>Request a swap to {confirmation && <strong>{placeName(confirmation[0])}</strong>}?</p>
          <p className="text-sm text-muted">Your assigned schedule stays in place until a swap is completed.</p>
          <Alert>{submitError || (deadlinePassed ? closedMessage : '')}</Alert>
        </div>
      </Dialog>
    </div>
  );
}
