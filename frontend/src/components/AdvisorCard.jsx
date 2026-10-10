// Req 15: an advising student sees the name and GUC email of their assigned advisor.
import { useEffect, useState } from 'react';
import { Loader2, Mail, RotateCw, UserRound } from 'lucide-react';
import { studentApi } from '../api/studentApi';
import errorMessage from '../utils/errorMessage';

export default function AdvisorCard() {
  const [result, setResult] = useState({ loading: true, advisor: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    studentApi.getMyAdvisor()
      .then((data) => { if (!ignore) setResult({ loading: false, advisor: data.advisor, error: '' }); })
      .catch((err) => { if (!ignore) setResult({ loading: false, advisor: null, error: errorMessage(err, 'Your advisor could not be loaded.') }); });
    return () => { ignore = true; };
  }, [attempt]);

  const { loading, advisor, error } = result;

  return (
    <section aria-labelledby="my-advisor-title" className="self-start overflow-hidden border border-gray-200 bg-white shadow-sm">
      <h2 id="my-advisor-title" className="border-b border-gray-200 px-6 py-4 text-base font-semibold text-gray-900">My Advisor</h2>
      <div className="px-6 py-5">
        {loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Loading your advisor…</p>
        ) : error ? (
          <div role="alert" className="space-y-3">
            <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>
            <button type="button" onClick={() => { setResult({ loading: true, advisor: null, error: '' }); setAttempt((n) => n + 1); }} className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
              <RotateCw aria-hidden="true" className="h-4 w-4" />Try again
            </button>
          </div>
        ) : advisor ? (
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><UserRound aria-hidden="true" className="h-6 w-6" /></div>
            <dl className="min-w-0 space-y-2">
              <div><dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">Name</dt><dd className="break-words text-base font-semibold text-gray-900">{advisor.fullName}</dd></div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-gray-500">GUC email</dt>
                <dd><a href={`mailto:${advisor.email}`} className="inline-flex items-center gap-1.5 break-all text-sm text-indigo-600 hover:underline"><Mail aria-hidden="true" className="h-4 w-4 shrink-0" />{advisor.email}</a></dd>
              </div>
            </dl>
          </div>
        ) : (
          <p className="text-sm text-gray-500">No advisor has been assigned to you yet.</p>
        )}
      </div>
    </section>
  );
}
