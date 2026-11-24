// Req 27: where the offering stands and its one next action. The blockers come straight from the API
// (the same checks the backend runs on publish), so Publish is only offered when it can succeed.
import { CheckCircle2, CircleDashed, Lock, Send, EyeOff } from 'lucide-react';
import Button from '../ui/Button';
import { OFFERING_STATUS, SLOT_TYPE_LABELS } from '../../constants/courseOfferings';

/** What still stops this offering from being published (empty = publishable). */
function publishBlockers(offering) {
  const missing = offering.missingComponents;
  return [
    ...missing.map((t) => `Add a ${SLOT_TYPE_LABELS[t].toLowerCase()}`),
    ...offering.catalogueProblems,
    ...offering.meetingProblems,
    // "has no instructors" goes away by itself once a slot is added, so it is not listed next to a missing slot.
    ...(offering.instructorProblems ?? []).filter((p) => !(missing.length && !offering.instructors.length && p.includes('has no instructors'))),
    ...offering.conflicts.map((c) => c.message),
  ];
}

const formatDate = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default function PublishBar({
  offering, publishing, onPublish, onUnpublish,
}) {
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const blockers = publishBlockers(offering);

  if (offering.termEnded) {
    return (
      <div className="flex items-center gap-3 border-y border-gray-200 py-4 text-sm text-gray-600">
        <Lock className="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
        {offering.term.name} has ended, so this offering is read-only.
      </div>
    );
  }

  let icon;
  let title;
  let detail;
  let action;
  if (published) {
    icon = <CheckCircle2 className="h-6 w-6 text-green-600" aria-hidden="true" />;
    title = 'Published';
    detail = offering.publishedAt ? `Since ${formatDate(offering.publishedAt)} · students can be scheduled into it` : 'Students can be scheduled into it';
    action = <Button variant="secondary" icon={EyeOff} onClick={onUnpublish} loading={publishing} loadingText="Unpublishing…">Unpublish</Button>;
  } else if (blockers.length) {
    icon = <CircleDashed className="h-6 w-6 text-amber-500" aria-hidden="true" />;
    title = `Draft · ${blockers.length} thing${blockers.length === 1 ? '' : 's'} left before publishing`;
    detail = (
      <ul className="mt-1 space-y-0.5">
        {blockers.map((b) => <li key={b} className="flex gap-2"><span aria-hidden="true" className="text-amber-500">•</span>{b}</li>)}
      </ul>
    );
    action = <Button icon={Send} disabled title="Fix the items listed first">Publish</Button>;
  } else {
    icon = <CheckCircle2 className="h-6 w-6 text-indigo-600" aria-hidden="true" />;
    title = 'Draft · ready to publish';
    detail = 'Students can be scheduled into it once it is published.';
    action = <Button icon={Send} onClick={onPublish} loading={publishing} loadingText="Publishing…">Publish</Button>;
  }

  return (
    <section aria-label="Publication" className="flex flex-col gap-4 border-y border-gray-200 py-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="min-w-0 text-sm text-gray-600">
          <p className="text-base font-semibold text-gray-950">{title}</p>
          {detail}
        </div>
      </div>
      <div className="shrink-0">{action}</div>
    </section>
  );
}
