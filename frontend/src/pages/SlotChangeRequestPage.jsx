import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Clock3, Loader2, Send } from 'lucide-react';
import PageShell from '../components/PageShell';
import WeeklySchedule from '../components/WeeklySchedule';
import { entityId, getDeadlineStatus, itemSections, scheduleItems } from '../utils/schedule';
import { scheduleApi } from '../api/scheduleApi';
import { termApi } from '../api/termApi';
import { createSlotChangeRequest } from '../api/slotChangeApi';
import { COMPONENT_LABELS, SCHEDULE_STATES } from '../constants/student';
import errorMessage from '../utils/errorMessage';

function formatDate(value) { if (!value) return 'Not available'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Not available' : new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' }).format(date); }
function courseLabel(item) { const code = item.courseCode || item.code || item.course?.code || 'Course'; const name = item.courseName || item.name || item.course?.name; return name ? `${code} — ${name}` : code; }
function sectionLabel(section) { return section?.label || (section?.groupNumber != null ? `Group ${section.groupNumber}` : 'Assigned section'); }

export default function SlotChangeRequestPage() {
  const [schedule, setSchedule] = useState(null);
  const [deadline, setDeadline] = useState(null);
  const [serverAllowsRequest, setServerAllowsRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [scheduleItemId, setScheduleItemId] = useState('');
  const [componentType, setComponentType] = useState('');
  const [preferenceNote, setPreferenceNote] = useState('');
  const [referenceTime, setReferenceTime] = useState(Date.now);

  useEffect(() => {
    let ignore = false;
    // The schedule comes from /schedule and the advising deadline from the current term.
    Promise.all([scheduleApi.getMySchedule(), termApi.getCurrentTerm()]).then(([data, term]) => { if (!ignore) { setSchedule(data); setDeadline(term?.advisingDeadline || null); setServerAllowsRequest(null); } }).catch((err) => { if (!ignore) setError(errorMessage(err, 'Could not load your schedule.')); }).finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  const deadlineStatus = getDeadlineStatus(deadline, referenceTime);

  useEffect(() => {
    if (!deadlineStatus.isKnown || deadlineStatus.isPassed) return undefined;

    const remaining = deadlineStatus.timestamp - Date.now();
    const timeout = window.setTimeout(
      () => setReferenceTime(Date.now()),
      Math.min(Math.max(remaining + 50, 0), 2_147_483_647),
    );
    return () => window.clearTimeout(timeout);
  }, [deadlineStatus.isKnown, deadlineStatus.isPassed, deadlineStatus.timestamp, referenceTime]);

  const items = useMemo(() => scheduleItems(schedule).filter((item) => item.state !== 'revoked'), [schedule]);
  const selectedItem = useMemo(() => items.find((item) => entityId(item) === scheduleItemId) || null, [items, scheduleItemId]);
  const availableSections = useMemo(() => itemSections(selectedItem), [selectedItem]);
  const currentSection = availableSections.find((section) => section.type === componentType) || null;
  const scheduleReady = schedule?.state === SCHEDULE_STATES.READY_FOR_REVIEW;
  const canSubmit = scheduleReady && deadlineStatus.isKnown && !deadlineStatus.isPassed && serverAllowsRequest !== false;
  const handleCourseChange = (event) => { setScheduleItemId(event.target.value); setComponentType(''); setSuccess(''); };
  const handleSubmit = async (event) => { event.preventDefault(); const currentDeadline = getDeadlineStatus(deadline); if (!selectedItem || !currentSection || !canSubmit || !currentDeadline.isKnown || currentDeadline.isPassed) { setReferenceTime(Date.now()); return; } setSubmitting(true); setError(''); setSuccess(''); try { await createSlotChangeRequest({ scheduleItemId: entityId(selectedItem), componentType, preferenceNote: preferenceNote.trim() || undefined }); setSuccess('Your slot-change request was submitted for advisor or coordinator review.'); setScheduleItemId(''); setComponentType(''); setPreferenceNote(''); } catch (err) { setError(errorMessage(err, 'Could not submit your slot-change request.')); } finally { setSubmitting(false); } };

  return <PageShell title="Request a slot change" description="Ask to change one assigned lecture, tutorial, or lab before your schedule is processed." backTo="/student" backLabel="Back to student home">{error ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">{error}</div> : null}{success ? <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-5 w-5" />{success}</div> : null}{loading ? <div className="flex justify-center py-24 text-indigo-600"><Loader2 className="h-8 w-8 animate-spin" /></div> : !schedule ? <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center"><CalendarClock className="mx-auto h-10 w-10 text-gray-300" /><h2 className="mt-4 text-lg font-semibold text-gray-900">No visible schedule</h2><p className="mt-2 text-sm text-gray-500">A completed schedule must be ready for your review before you can request a slot change.</p></div> : <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"><form onSubmit={handleSubmit} className="h-fit space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"><div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-indigo-800"><Clock3 className="h-4 w-4" />Advising deadline</div><p className="mt-1 text-sm text-indigo-700">{formatDate(deadline)}</p></div>{!scheduleReady ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Your schedule is not currently Ready for Student Review. Slot-change requests are unavailable.</div> : null}{!deadlineStatus.isKnown ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">The advising deadline is unavailable. New requests are disabled until a valid deadline is provided.</div> : null}{deadlineStatus.isPassed ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">The advising deadline has passed. The server will not accept a new request.</div> : null}{serverAllowsRequest === false && scheduleReady && deadlineStatus.isKnown && !deadlineStatus.isPassed ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">A new slot-change request is not available for this schedule right now.</div> : null}<label className="block"><span className="text-sm font-semibold text-gray-800">Course</span><select value={scheduleItemId} onChange={handleCourseChange} disabled={!canSubmit} required className="mt-2 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-100"><option value="">Select a course</option>{items.map((item) => <option key={entityId(item)} value={entityId(item)}>{courseLabel(item)}</option>)}</select></label><label className="block"><span className="text-sm font-semibold text-gray-800">Assigned component</span><select value={componentType} onChange={(event) => setComponentType(event.target.value)} disabled={!selectedItem || !canSubmit} required className="mt-2 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-100"><option value="">Select lecture, tutorial, or lab</option>{availableSections.map((section) => <option key={`${section.type}-${entityId(section)}`} value={section.type}>{COMPONENT_LABELS[section.type] || section.type} — {sectionLabel(section)}</option>)}</select></label>{currentSection ? <div className="rounded-xl bg-gray-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Current assigned slot</p><p className="mt-1 text-sm font-semibold text-gray-900">{COMPONENT_LABELS[componentType]} · {sectionLabel(currentSection)}</p><p className="mt-1 text-xs text-gray-500">Your advisor or coordinator chooses any approved replacement. This form does not change the slot directly.</p></div> : null}<label className="block"><span className="text-sm font-semibold text-gray-800">Preference note <span className="font-normal text-gray-500">(optional)</span></span><textarea value={preferenceNote} onChange={(event) => setPreferenceNote(event.target.value)} maxLength={500} disabled={!canSubmit} rows={5} placeholder="For example: I prefer a Tuesday group or a morning slot." className="mt-2 w-full resize-y rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-100" /><span className="mt-1 block text-right text-xs text-gray-400">{preferenceNote.length}/500</span></label><button type="submit" disabled={!canSubmit || !selectedItem || !currentSection || submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Submit request</button></form><section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"><h2 className="text-lg font-semibold text-gray-900">Current completed schedule</h2><p className="mb-5 mt-1 text-sm text-gray-500">Use this schedule to identify the exact assigned component you want reviewed.</p><WeeklySchedule schedule={schedule} /></section></div>}</PageShell>;
}
