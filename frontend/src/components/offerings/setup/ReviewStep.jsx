// Last step, Req 23 / 27: the whole draft on one page, what still stops it from being published (each with a way
// to the step that fixes it) and the Publish action. Publish is only offered when the backend's checks pass.
import { ProblemText } from '../../ui/ProblemAlert';
import OfferingRecord from '../OfferingRecord';
import { publishBlockers, setupSteps } from '../offeringSteps';
import { OFFERING_STATUS } from '../../../constants/courseOfferings';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../ui/oxford';
import { StepHeading } from './StepRail';

const formatDate = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default function ReviewStep({
  offering, readOnly, onGo, onPublish, onUnpublish, publishing, problem,
}) {
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const blockers = publishBlockers(offering);
  const labels = Object.fromEntries(setupSteps(offering).map((s) => [s.key, s.label]));

  return (
    <div className="space-y-10">
      <StepHeading title={published ? 'Review' : 'Review and publish'}>
        {published
          ? `Published${offering.publishedAt ? ` on ${formatDate(offering.publishedAt)}` : ''}. Students can be scheduled into it.`
          : 'This is the whole draft. Students can only be scheduled into it once it is published.'}
      </StepHeading>

      {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}

      {blockers.length > 0 && (
        <section aria-labelledby="blockers-heading" className="max-w-3xl space-y-2">
          <h3 id="blockers-heading" className="font-semibold text-maroon">
            {published ? 'Problems to fix' : `Before you can publish (${blockers.length})`}
          </h3>
          <ul className="divide-y divide-rule border-y border-rule">
            {blockers.map((b) => (
              <li key={b.text} className="flex flex-wrap items-center justify-between gap-x-6 py-1">
                <span className="py-2 text-ink">{b.text}</span>
                {b.step && labels[b.step] && !readOnly && (
                  <button type="button" onClick={() => onGo(b.step)} className={textLinkClass}>Go to {labels[b.step].toLowerCase()}</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!readOnly && (
        <div className="flex flex-wrap items-center gap-4">
          {published ? (
            <button type="button" onClick={onUnpublish} disabled={publishing} className={secondaryButtonClass}>{publishing ? 'Unpublishing…' : 'Unpublish'}</button>
          ) : (
            <button type="button" onClick={onPublish} disabled={publishing || blockers.length > 0} className={primaryButtonClass}>{publishing ? 'Publishing…' : 'Publish'}</button>
          )}
          {!published && blockers.length > 0 && <p className="text-sm text-muted">Fix the items above to publish.</p>}
        </div>
      )}

      <div className="border-t border-rule pt-8">
        <OfferingRecord offering={offering} headingLevel="h3" editable={!readOnly} />
      </div>
    </div>
  );
}
