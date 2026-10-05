export const entityId = (value) => String(value?.id || value?._id || value || '');

export function groupLabel(group) {
  if (!group) return 'Not available';
  if (typeof group === 'string' || typeof group === 'number') return `Group ${group}`;
  return group.label || (group.groupNumber != null ? `Group ${group.groupNumber}` : 'Group details unavailable');
}

export function scheduleItems(schedule) {
  return Array.isArray(schedule?.items) ? schedule.items : (Array.isArray(schedule?.courses) ? schedule.courses : []);
}

export function itemSections(item) {
  if (Array.isArray(item?.sections)) return item.sections;
  return Object.entries(item?.sections || {}).filter(([, section]) => section).map(([type, section]) => typeof section === 'object' ? { type, ...section } : { type, id: section });
}
