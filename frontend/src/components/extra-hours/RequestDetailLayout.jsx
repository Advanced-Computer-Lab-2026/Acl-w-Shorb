import { CircleCheck, CircleMinus, CircleX, Clock } from 'lucide-react';
import { money, statusLabel } from '../../constants/extraHours';

const decisionStyles = {
  pending: [Clock, 'bg-amber-50 text-amber-900'],
  approved: [CircleCheck, 'bg-emerald-50 text-emerald-800'],
  rejected: [CircleX, 'bg-red-50 text-red-800'],
  withdrawn: [CircleMinus, 'bg-gray-100 text-gray-700'],
};

export function DecisionBadge({ status }) {
  const [Icon, colors] = decisionStyles[status] ?? decisionStyles.withdrawn;
  return <span className={'inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ' + colors}>
    <Icon aria-hidden="true" className="h-4 w-4" />{statusLabel(status)}
  </span>;
}

export function RequestDetailLayout({ summary, children }) {
  return <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6">
    {summary}
    <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">{children}</div>
  </div>;
}

export function RequestCostSummary({ totalCost, currency, requestedHours, costStatus, settlementStatus, actions, details, children }) {
  return <aside aria-labelledby="request-cost" className={`min-w-0 self-start border-y border-gray-200 py-3 lg:col-start-2 lg:row-start-1 lg:border-y-0 lg:border-l lg:py-0 lg:pl-5 ${actions ? '' : 'lg:sticky lg:top-6'}`}>
    <h2 id="request-cost" className="text-base font-semibold text-gray-900">Total cost</h2>
    <p className="mt-1 text-3xl font-bold tracking-tight text-gray-900 tabular-nums">{money(totalCost, currency)}</p>
    <p className="mt-1 text-sm text-gray-700">{costStatus} ? {requestedHours} credit hours</p>
    <dl className="mt-3 space-y-2 border-t border-gray-200 pt-3 text-sm">
      {settlementStatus && settlementStatus !== 'not_applicable' && <div><dt className="text-gray-600">Settlement status</dt><dd className="font-semibold">{statusLabel(settlementStatus)}</dd></div>}
      {children}
    </dl>
    {details}
    {actions && <div className="mt-3 space-y-3">{actions}</div>}
  </aside>;
}
