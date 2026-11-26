import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, CheckCircle2, Clock3, Loader2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import PageShell from '../components/PageShell';
import ConfirmDialog from '../components/ConfirmDialog';
import WeeklySchedule from '../components/WeeklySchedule';
import { entityId, groupLabel } from '../utils/schedule';
import { swapApi } from '../api/swapApi';
import errorMessage from '../utils/errorMessage';
import { SWAP_STATUS_LABELS } from '../constants/student';

const asRequests = (data) => Array.isArray(data) ? data : (Array.isArray(data?.requests) ? data.requests : []);
function formatDate(value) { if (!value) return 'Not available'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Not available' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date); }

function StatusBadge({ status }) {
  const tones = { open: 'border-blue-200 bg-blue-50 text-blue-700', completed: 'border-emerald-200 bg-emerald-50 text-emerald-700', withdrawn: 'border-gray-200 bg-gray-100 text-gray-600', expired: 'border-amber-200 bg-amber-50 text-amber-700' };
  return <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${tones[status] || tones.withdrawn}`}>{SWAP_STATUS_LABELS[status] || status}</span>;
}

function GroupChips({ groups }) {
  if (!groups?.length) return <span className="text-sm text-gray-500">None listed</span>;
  return <div className="flex flex-wrap gap-2">{groups.map((group) => <span key={`${entityId(group) || groupLabel(group)}-${group?.tutorialNumber ?? ''}`} className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{groupLabel(group)}</span>)}</div>;
}

function EligibleSwapCard({ request, onComplete, busy }) {
  return <article className="rounded-2xl border border-gray-200 bg-white shadow-sm"><div className="flex flex-col gap-4 border-b border-gray-100 p-5 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><ShieldCheck className="h-4 w-4" />Eligible anonymous request</div><h2 className="mt-2 text-xl font-semibold text-gray-900">Move into {groupLabel(request.currentGroup)}</h2><p className="mt-1 text-sm text-gray-500">The requester selected your current group as an acceptable destination.</p></div><button type="button" onClick={() => onComplete(request)} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowLeftRight className="h-4 w-4" />}Complete swap</button></div><div className="space-y-5 p-5"><div className="grid gap-4 sm:grid-cols-2"><div className="rounded-xl bg-gray-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Requester’s current group</p><p className="mt-1 font-semibold text-gray-900">{groupLabel(request.currentGroup)}</p></div><div className="rounded-xl bg-gray-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Requester’s desired groups</p><div className="mt-2"><GroupChips groups={request.desiredGroups} /></div></div></div><div><h3 className="mb-3 text-sm font-semibold text-gray-900">Complete schedule you will receive</h3><WeeklySchedule schedule={request.requesterSchedule || request.schedule} /></div><div className="flex items-center gap-2 text-xs text-gray-500"><Clock3 className="h-4 w-4" />Available until {formatDate(request.expiresAt)}</div></div></article>;
}

function MySwapCard({ request, onWithdraw, busy }) {
  return <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-3"><h2 className="text-lg font-semibold text-gray-900">{groupLabel(request.currentGroup)}</h2><StatusBadge status={request.status} /></div><p className="mt-2 text-sm text-gray-500">Submitted {formatDate(request.createdAt)}</p></div>{request.status === 'open' ? <button type="button" onClick={() => onWithdraw(request)} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}Withdraw</button> : null}</div><div className="mt-5 grid gap-4 sm:grid-cols-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Requested destination groups</p><div className="mt-2"><GroupChips groups={request.desiredGroups} /></div></div><div><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Result</p><p className="mt-2 text-sm font-medium text-gray-900">{request.status !== 'completed' ? 'Not completed' : request.role === 'completer' ? `You moved from ${groupLabel(request.previousGroup)} to ${groupLabel(request.newGroup)}` : 'Another student accepted your request'}</p></div></div></article>;
}

export default function StudentSwapsPage() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => params.get('tab') === 'mine' ? 'mine' : 'eligible');
  const [eligible, setEligible] = useState([]);
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dialog, setDialog] = useState(null);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let ignore = false;
    Promise.all([swapApi.listEligibleRequests(), swapApi.listMyRequests()]).then(([a, b]) => { if (!ignore) { setEligible(asRequests(a)); setMine(asRequests(b)); } }).catch((err) => { if (!ignore) setError(errorMessage(err, 'Could not load schedule swap requests.')); }).finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  const reload = async () => { setRefreshing(true); setError(''); try { const [a, b] = await Promise.all([swapApi.listEligibleRequests(), swapApi.listMyRequests()]); setEligible(asRequests(a)); setMine(asRequests(b)); } catch (err) { setError(errorMessage(err, 'Could not refresh schedule swap requests.')); } finally { setRefreshing(false); } };
  const confirmAction = async () => { if (!dialog?.request) return; const id = entityId(dialog.request); setBusyId(id); setError(''); setSuccess(''); try { if (dialog.kind === 'complete') { await swapApi.completeRequest(id); setSuccess('The whole-schedule swap was completed successfully.'); } else { await swapApi.withdrawRequest(id); setSuccess('Your open swap request was withdrawn.'); } setDialog(null); await reload(); } catch (err) { setError(errorMessage(err, dialog.kind === 'complete' ? 'Could not complete this swap.' : 'Could not withdraw this request.')); setDialog(null); } finally { setBusyId(''); } };

  return <PageShell title="Schedule swaps" description="Review eligible anonymous requests or track the requests you submitted." backTo="/student" backLabel="Back to student home" actions={<button type="button" onClick={reload} disabled={loading || refreshing} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />Refresh</button>}><div className="flex flex-wrap gap-2 rounded-2xl border border-gray-200 bg-white p-2 shadow-sm"><button type="button" onClick={() => setTab('eligible')} className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === 'eligible' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>Eligible requests ({eligible.length})</button><button type="button" onClick={() => setTab('mine')} className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === 'mine' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>My requests ({mine.length})</button></div>{error ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">{error}</div> : null}{success ? <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-5 w-5" />{success}</div> : null}{loading ? <div className="flex justify-center py-24 text-indigo-600"><Loader2 className="h-8 w-8 animate-spin" /></div> : tab === 'eligible' ? eligible.length ? <div className="space-y-6">{eligible.map((request) => <EligibleSwapCard key={entityId(request)} request={request} busy={busyId === entityId(request)} onComplete={(value) => setDialog({ kind: 'complete', request: value })} />)}</div> : <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center"><ArrowLeftRight className="mx-auto h-10 w-10 text-gray-300" /><h2 className="mt-4 text-lg font-semibold text-gray-900">No eligible swaps</h2><p className="mt-2 text-sm text-gray-500">There are no open requests matching your term, group, subjects, and processed schedule.</p></div> : mine.length ? <div className="space-y-4">{mine.map((request) => <MySwapCard key={entityId(request)} request={request} busy={busyId === entityId(request)} onWithdraw={(value) => setDialog({ kind: 'withdraw', request: value })} />)}</div> : <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center"><ArrowLeftRight className="mx-auto h-10 w-10 text-gray-300" /><h2 className="mt-4 text-lg font-semibold text-gray-900">No swap requests</h2><p className="mt-2 text-sm text-gray-500">You have not submitted or completed a whole-schedule swap request.</p></div>}<ConfirmDialog open={Boolean(dialog)} title={dialog?.kind === 'complete' ? 'Complete this whole-schedule swap?' : 'Withdraw this swap request?'} description={dialog?.kind === 'complete' ? `You will move into ${groupLabel(dialog?.request?.currentGroup)} and exchange every lecture, tutorial, and lab slot. The server will revalidate eligibility before making any change.` : 'Only an open request can be withdrawn. This action does not change your current schedule.'} confirmLabel={dialog?.kind === 'complete' ? 'Complete swap' : 'Withdraw request'} tone={dialog?.kind === 'withdraw' ? 'red' : 'indigo'} busy={Boolean(busyId)} onCancel={() => { if (!busyId) setDialog(null); }} onConfirm={confirmAction} /></PageShell>;
}
