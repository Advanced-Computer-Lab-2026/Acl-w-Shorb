// The slot table shared by Req 47 (compare a slot-change request's alternatives) and Req 75-77 (assign or
// change an advising student's slot): the current slot first, then every alternative with its meetings,
// remaining seats and the clashes it would cause. The first column is supplied by the caller (a radio
// button, or Assign / Change / Remove buttons) through renderAction(slot, { current, reason }).
// Uses the shared record-table styles (navy top rule, quiet navy headings, thin row rules), like the admin tables.
// compact (slot-change review): styled like the admin course catalogue; the alternatives sit under study-group
// rows that open one at a time, without the course code the page title already gives; the current slot is pinned
// first. Rows that can't be chosen are muted, and onSelect makes the whole row choosable.
import { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import CapacityBar from '../offerings/CapacityBar';
import { meetingLabel, meetingTime } from '../../utils/slotChanges';
import { cohortLabel, slotName, slotTitle, unavailableReason } from '../../utils/slotOptions';
import '../ui/RecordTable.css';
import '../ui/DataCard.css'; // the course catalogue's table look: tinted header band, navy rule, row hover

// The first and last cells keep some padding so the tinted "Current" row does not touch its text.
const edge = '[&>:first-child]:!pl-3 [&>:last-child]:!pr-3';

function Clashes({ slot, reason }) {
  return (
    <>
      {slot.clashes.length > 0 && (
        <ul className="space-y-1 text-maroon">
          {slot.clashes.map((clash) => <li key={`${clash.with}-${clash.when}`}>{clash.with} · {clash.when}</li>)}
        </ul>
      )}
      {reason === 'Full' && <p className="mt-1 font-semibold text-maroon">No seats left</p>}
    </>
  );
}

// Seats as the admin ClassTable shows them: "24 / 25", or "Full" in maroon.
function SeatsLeft({ slot }) {
  const full = slot.remainingSeats <= 0;
  return (
    <>
      <span aria-hidden="true" className={full ? 'font-semibold text-maroon' : undefined}>
        {full ? 'Full' : slot.remainingSeats}
        <span className="font-normal text-muted"> / {slot.capacity}</span>
      </span>
      <span className="sr-only">{full ? 'Full, ' : `${slot.remainingSeats} of `}{slot.capacity} seats left</span>
    </>
  );
}

// current: the student's own slot, pinned at the top; it has no radio and can't be chosen.
function CompactRow({ slot, current = false, highlighted, renderAction, onSelect }) {
  const reason = current ? null : unavailableReason(slot);
  const selectable = Boolean(onSelect) && !current && !reason;
  const tone = reason ? 'text-muted' : 'text-ink';
  return (
    <tr
      className={`[&>*]:!align-middle ${highlighted ? 'bg-indigo-50' : ''} ${selectable ? 'data-row-link' : ''}`}
      onClick={selectable ? () => onSelect(slot) : undefined}
    >
      <td>{renderAction(slot, { current, reason })}</td>
      <th scope="row" className={`whitespace-nowrap font-semibold ${tone}`}>{slotName(slot)}</th>
      <td className={`!text-center ${tone}`}>
        {slot.meetings.map((meeting, index) => <span key={index} className="block whitespace-nowrap tabular-nums">{meetingTime(meeting)}</span>)}
      </td>
      <td className={`!text-center ${tone}`}>
        {slot.meetings.map((meeting, index) => <span key={index} className="block whitespace-nowrap">{meeting.room || '—'}</span>)}
      </td>
      <td className={`!text-center [overflow-wrap:anywhere] ${tone}`}>{slot.instructor || <span className="text-muted">Not assigned</span>}</td>
      <td className={`!text-center whitespace-nowrap tabular-nums ${tone}`}><SeatsLeft slot={slot} /></td>
      <td className="min-w-[10rem] !text-center text-sm">
        {slot.clashes.length > 0 && (
          <ul className="space-y-1 text-maroon">
            {/* Wraps only between the class and its time, never inside "Wed 13:45-15:15". */}
            {slot.clashes.map((clash) => (
              <li key={`${clash.with}-${clash.when}`}><span className="whitespace-nowrap">{clash.with}</span> · <span className="whitespace-nowrap">{clash.when}</span></li>
            ))}
          </ul>
        )}
      </td>
    </tr>
  );
}

// "2 available", plus the chosen one while its group is closed.
function groupSummary(slots, chosen) {
  const free = slots.filter((slot) => !unavailableReason(slot)).length;
  return [`${free} available`, chosen && `${slotName(chosen)} chosen`].filter(Boolean);
}

/** Alternatives by study group, in the order the API returns them; untagged slots come last (like ClassTable). */
function byCohort(slots) {
  const parts = new Map();
  slots.forEach((slot) => {
    const key = cohortLabel(slot.cohort) || '';
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(slot);
  });
  return [...parts.entries()]
    .sort(([a], [b]) => Number(a === '') - Number(b === ''))
    .map(([key, list]) => ({ key, title: key || 'No study group', slots: list }));
}

// The slot-change review table, styled like the admin course catalogue (tinted header band, navy rule, 15px rows,
// row hover). Each study group is a row that opens to show its slots, one group at a time, so the page starts
// as a short list of groups; a closed group still says which slot was chosen in it. The current slot is pinned
// first, under a fixed "Current" heading, with the same columns as the options.
// defaultOpenKey: the study group (its label) open at first, e.g. the one the course's other slots are in.
function CompactTable({
  current, alternatives, caption, actionHeader, nameHeader, renderAction, isHighlighted, onSelect, currentLabel, defaultOpenKey,
}) {
  const parts = byCohort(alternatives);
  const grouped = parts.length > 1 || (parts[0] && parts[0].key !== '');
  const [openKey, setOpenKey] = useState(defaultOpenKey ?? null);
  const baseId = useId();
  const columns = 7;

  const rowsOf = (part) => part.slots.map((slot) => (
    <CompactRow key={slot.id} slot={slot} highlighted={isHighlighted(slot)} renderAction={renderAction} onSelect={onSelect} />
  ));

  return (
    <div className="data-card record-table-surface relative overflow-x-auto !p-0" role="region" aria-label={caption} tabIndex={0}>
      {/* Fixed column widths, so the columns don't shift when a different study group is opened. */}
      <table className="record-table min-w-[56rem] table-fixed">
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          <col className="w-12" />
          <col className="w-28" />
          <col className="w-40" />
          <col className="w-24" />
          <col />
          <col className="w-28" />
          <col className="w-60" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">{actionHeader}</span></th>
            <th scope="col">{nameHeader}</th>
            <th scope="col" className="!text-center">Time</th>
            <th scope="col" className="!text-center">Location</th>
            <th scope="col" className="!text-center">Instructor</th>
            <th scope="col" className="!text-center">Seats left</th>
            <th scope="col" className="!text-center">Clash</th>
          </tr>
        </thead>
        {/* Heading rows (Current, each study group) use the same columns as the slot rows: the chevron sits in the
            radio column and the title starts exactly where the slot names start, so each group's slots read as
            belonging under it. The current slot's heading has no chevron: it doesn't close. */}
        {current && (
          <tbody>
            <tr>
              <td aria-hidden="true" />
              <th scope="colgroup" colSpan={columns - 1} className="!py-0">
                <span className="flex min-h-12 items-center gap-2">
                  <span className="font-semibold text-indigo-600">{currentLabel}</span>
                  {cohortLabel(current.cohort) && <><span aria-hidden="true" className="text-muted">·</span><span className="font-semibold text-ink">{cohortLabel(current.cohort)}</span></>}
                </span>
              </th>
            </tr>
            <CompactRow slot={current} current renderAction={renderAction} />
          </tbody>
        )}
        {!grouped && <tbody>{parts.flatMap(rowsOf)}</tbody>}
        {grouped && parts.map((part, index) => {
          const open = openKey === part.key;
          const chosen = part.slots.find((slot) => isHighlighted(slot));
          const panelId = `${baseId}-group-${index}`;
          const toggle = () => setOpenKey(open ? null : part.key);
          return (
            <tbody key={part.key} id={panelId}>
              <tr className="data-row-link" onClick={toggle}>
                <td className="!py-0 !align-middle">
                  <ChevronRight aria-hidden="true" className={`h-4 w-4 text-indigo-600 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
                </td>
                <td colSpan={columns - 1} className="!py-0">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={(event) => { event.stopPropagation(); toggle(); }}
                    className="flex min-h-12 w-full items-center gap-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    <span className="font-semibold text-ink">{part.title}</span>
                    <span className="ml-auto flex flex-wrap justify-end gap-x-2 text-sm text-muted">
                      {groupSummary(part.slots, open ? null : chosen).map((piece, i) => (
                        <span key={piece} className={i === 2 ? 'font-semibold text-indigo-600' : undefined}>{i > 0 && <span aria-hidden="true" className="mr-2">·</span>}{piece}</span>
                      ))}
                    </span>
                  </button>
                </td>
              </tr>
              {open && rowsOf(part)}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function SlotRow({ courseCode, slot, current, highlighted, renderAction }) {
  const reason = current ? null : unavailableReason(slot);
  return (
    <tr className={`${edge} ${current ? 'bg-indigo-50' : highlighted ? 'bg-white' : ''}`}>
      <td className="w-28">
        <div className="flex flex-col items-start gap-2">
          {current && <span className="text-xs font-semibold text-indigo-600">Current</span>}
          {renderAction(slot, { current, reason })}
        </div>
      </td>
      <td className="min-w-[10rem]">
        <p className="whitespace-nowrap font-semibold text-ink">{slotTitle(courseCode, slot)}</p>
        {cohortLabel(slot.cohort) && <p className="whitespace-nowrap text-xs text-muted">{cohortLabel(slot.cohort)}</p>}
        {slot.instructor && <p className="text-xs text-muted">{slot.instructor}</p>}
      </td>
      <td className="text-sm text-ink">
        {slot.meetings.map((meeting, index) => <p key={index} className="whitespace-nowrap tabular-nums">{meetingLabel(meeting)}</p>)}
      </td>
      <td><CapacityBar assigned={slot.assignedCount} capacity={slot.capacity} remaining={slot.remainingSeats} /></td>
      <td className="min-w-[8rem] text-sm">
        {!slot.clashes.length && <span className="text-emerald-800">No clashes</span>}
        <Clashes slot={slot} reason={reason} />
      </td>
    </tr>
  );
}

export default function SlotOptionsTable({
  courseCode, current, alternatives, caption, actionHeader = 'Select', renderAction, isHighlighted = () => false,
  compact = false, onSelect, nameHeader = 'Slot', currentLabel = 'Current', defaultOpenKey,
}) {
  if (compact) {
    return (
      <CompactTable
        currentLabel={currentLabel}
        defaultOpenKey={defaultOpenKey}
        current={current}
        alternatives={alternatives}
        caption={caption}
        actionHeader={actionHeader}
        nameHeader={nameHeader}
        renderAction={renderAction}
        isHighlighted={isHighlighted}
        onSelect={onSelect}
      />
    );
  }
  return (
    <div className="record-table-surface overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="record-table min-w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className={`${edge} [&>th]:text-left`}>
            <th scope="col" className="w-28">{actionHeader}</th>
            <th scope="col">Slot</th>
            <th scope="col">Meets</th>
            <th scope="col">Seats</th>
            <th scope="col">Clashes</th>
          </tr>
        </thead>
        <tbody>
          {current && <SlotRow courseCode={courseCode} slot={current} current renderAction={renderAction} />}
          {alternatives.map((slot) => (
            <SlotRow key={slot.id} courseCode={courseCode} slot={slot} highlighted={isHighlighted(slot)} renderAction={renderAction} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
