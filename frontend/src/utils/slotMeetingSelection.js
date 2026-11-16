import { entityId, itemSections } from './schedule.js';

function meetingTime(meeting, edge) {
  if (meeting[`${edge}Time`]) return meeting[`${edge}Time`];
  const minutes = meeting[`${edge}Minute`];
  if (!Number.isFinite(minutes)) return undefined;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function meetingChoices(item) {
  return itemSections(item).flatMap((section) => {
    const meetings = section.meetings || [];
    if (!meetings.length) return [{ ...section, value: `${section.type}:none` }];
    return meetings.map((meeting, index) => ({
      ...section,
      value: `${section.type}:${index}`,
      number: meetings.length > 1 ? index + 1 : null,
      meetingId: String(meeting._id || meeting.id || ''),
      meetings: [meeting],
    }));
  });
}

export function selectableEvents(events, items) {
  const choices = items.flatMap((item) => meetingChoices(item).map((choice) => ({
    itemId: entityId(item),
    courseCode: item.courseCode || item.course?.code,
    choice,
  })));
  const used = new Set();
  return events.map((event) => {
    const match = choices.find(({ courseCode, choice }) => {
      const meeting = choice.meetings?.[0];
      return !used.has(choice) && courseCode === event.courseCode && choice.type === event.type
        && meeting && meeting.day === event.day
        && meetingTime(meeting, 'start') === meetingTime(event, 'start')
        && meetingTime(meeting, 'end') === meetingTime(event, 'end');
    });
    if (!match) return { ...event, slotChoice: null };
    used.add(match.choice);
    return { ...event, slotChoice: { itemId: match.itemId, value: match.choice.value, type: match.choice.type, meetingId: match.choice.meetingId } };
  });
}
