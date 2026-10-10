// Swap requests come back as { requestId }, everything else as { id } or { _id }.
export const entityId = (value) => String(value?.id || value?._id || value?.requestId || value || '');

// Swaps are between tutorials (Reqs 34-37): "Group 2 · Tutorial 4". Older requests have no tutorial.
export function groupLabel(group) {
  if (!group) return 'Not available';
  if (typeof group === 'string' || typeof group === 'number') return `Group ${group}`;
  if (group.tutorialNumber != null && group.groupNumber != null) return `Group ${group.groupNumber} · Tutorial ${group.tutorialNumber}`;
  return group.label || (group.groupNumber != null ? `Group ${group.groupNumber}` : 'Group details unavailable');
}

export function scheduleItems(schedule) {
  return Array.isArray(schedule?.items) ? schedule.items : (Array.isArray(schedule?.courses) ? schedule.courses : []);
}

export function itemSections(item) {
  if (Array.isArray(item?.sections)) return item.sections;
  return Object.entries(item?.sections || {}).filter(([, section]) => section).map(([type, section]) => typeof section === 'object' ? { type, ...section } : { type, id: section });
}

export function getDeadlineStatus(value, now = Date.now()) {
  if (!value) return { isKnown: false, isPassed: false, timestamp: null };

  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return { isKnown: false, isPassed: false, timestamp: null };

  return { isKnown: true, isPassed: timestamp <= now, timestamp };
}
