// Req 114: an advising student sees their graduation plan once the Coordinator has accepted it.
// Drafts and plans still under review are never shown to the student.
import { useEffect, useState } from 'react';
import { GraduationCap, Loader2 } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import PlanTerms from '../../components/graduation/PlanTerms';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import errorMessage from '../../utils/errorMessage';
import { formatDate } from '../../constants/graduationPlans';
import { hoursLabel } from '../../utils/advising';

export default function MyGraduationPlanPage() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, plan: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    graduationPlanApi.accepted({ signal: controller.signal })
      .then((plan) => { if (!controller.signal.aborted) setState({ loading: false, plan, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, plan: null, error: errorMessage(err, 'Your graduation plan could not be loaded.') }); });
    return () => controller.abort();
  }, [attempt]);

  const { loading, plan, error } = state;
  const retry = () => { setState({ loading: true, plan: null, error: '' }); setAttempt((value) => value + 1); };

  return (
    <PageShell
      title="Graduation plan"
      description="The courses you take in each term until graduation, as accepted by the Coordinator."
      backTo="/student"
      backLabel="Back to student home"
    >
      {error && (
        <div className="space-y-3">
          <Alert>{error}</Alert>
          <Button variant="secondary" onClick={retry}>Try again</Button>
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-16 text-indigo-600" role="status" aria-label="Loading graduation plan"><Loader2 className="h-8 w-8 animate-spin" /></div>
      ) : !plan && !error ? (
        <EmptyState
          icon={GraduationCap}
          title="No accepted graduation plan yet"
          description="Your advisor builds your graduation plan and the Coordinator reviews it. It appears here once it is accepted."
        />
      ) : plan && (
        <div className="space-y-6">
          <dl className="grid gap-x-8 gap-y-3 rounded-2xl border border-gray-200 bg-white p-5 text-sm sm:grid-cols-3">
            <div><dt className="text-gray-500">Accepted</dt><dd className="mt-1 font-medium text-gray-900">{formatDate(plan.decision?.decidedAt)}{plan.decision?.decidedBy?.fullName ? ` by ${plan.decision.decidedBy.fullName}` : ''}</dd></div>
            <div><dt className="text-gray-500">Advisor</dt><dd className="mt-1 font-medium text-gray-900">{plan.advisor?.fullName || 'Not recorded'}</dd></div>
            <div><dt className="text-gray-500">Remaining</dt><dd className="mt-1 font-medium text-gray-900">{plan.terms.length} {plan.terms.length === 1 ? 'term' : 'terms'} · {hoursLabel(plan.totalHours)}</dd></div>
            {plan.decision?.note && (
              <div className="sm:col-span-3"><dt className="text-gray-500">Coordinator&apos;s note</dt><dd className="mt-1 whitespace-pre-line break-words text-gray-900">{plan.decision.note}</dd></div>
            )}
          </dl>
          <section aria-labelledby="plan-terms-title">
            <h2 id="plan-terms-title" className="mb-4 text-lg font-semibold text-gray-900">Courses by term</h2>
            <PlanTerms plan={plan} />
          </section>
        </div>
      )}
    </PageShell>
  );
}
