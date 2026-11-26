import { useId, useRef } from 'react';
import './ButtonWithBlockers.css';

export default function ButtonWithBlockers({ blockers = [], blockedAction, className, disabled, onClick, children, tooltipAbove = false, destructiveLink = false }) {
  const reasonId = useId();
  const tooltipRef = useRef(null);
  if (!blockers.length) return <button type="button" className={className} disabled={disabled} onClick={onClick}>{children}</button>;

  const reason = blockers[0].split(';', 1)[0].trim().replace(/\.$/, '');
  const explanation = reason
    .replace(/^\d+ student seats? (?:is|are) (?:still )?assigned$/, 'students are assigned to it')
    .replace(/^used by \d+ student schedules?$/, 'it is on a student schedule')
    .replace(/^used by \d+ schedule templates?$/, 'it is used in a schedule template')
    .replace(/^\d+ pending slot-change requests? refers? to it$/, 'a pending slot-change request refers to it')
    .replace(/^.+ has ended$/, 'the term has ended')
    .replace(/^used by /, 'it is used by ');
  const message = blockedAction
    ? `Cannot ${blockedAction} this offering because ${explanation}.`
    : `${explanation.charAt(0).toUpperCase()}${explanation.slice(1)}.`;
  const blockedStyle = destructiveLink
    ? 'button-with-blockers-destructive underline decoration-1 underline-offset-4'
    : 'justify-center rounded-sm border border-rule bg-transparent px-5 text-muted';

  const placeTooltip = (event) => {
    if (event.pointerType !== 'mouse' || event.currentTarget.querySelector('button:focus-visible')) return;
    const tooltip = tooltipRef.current;
    const gap = 12;
    tooltip.dataset.pointerPosition = '';
    const { width, height } = tooltip.getBoundingClientRect();
    const left = Math.max(gap, Math.min(event.clientX + gap, window.innerWidth - width - gap));
    const above = event.clientY - height - gap;
    const top = above >= gap ? above : Math.min(event.clientY + gap, window.innerHeight - height - gap);
    tooltip.style.setProperty('--tooltip-left', `${left}px`);
    tooltip.style.setProperty('--tooltip-top', `${Math.max(gap, top)}px`);
  };

  return (
    <span className="button-with-blockers relative inline-flex" onPointerEnter={placeTooltip}>
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={reasonId}
        onFocus={(event) => {
          const button = event.currentTarget;
          if (button.matches(':focus-visible') && !button.parentElement.matches(':hover')) {
            delete tooltipRef.current.dataset.pointerPosition;
          }
        }}
        className={`inline-flex min-h-11 cursor-not-allowed items-center text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${blockedStyle}`}
      >
        {children}
      </button>
      <span
        id={reasonId}
        ref={tooltipRef}
        role="tooltip"
        className={`button-with-blockers-tooltip fixed inset-x-4 bottom-4 z-40 border border-rule bg-white px-3 py-2 text-sm font-normal text-ink lg:absolute lg:left-auto lg:right-0 lg:w-56 ${tooltipAbove ? 'lg:bottom-full' : 'lg:bottom-auto lg:top-full'}`}
      >
        {message}
      </span>
    </span>
  );
}
