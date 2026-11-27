// Request lists can open on one status (the Coordinator's lists open on "Pending") while the URL stays clean:
// no status in the URL means the default, and the "All" button stores status=all, which is never sent to the API.
export const ALL_STATUSES = 'all';

export const statusFromParams = (params, key = 'status', fallback = ALL_STATUSES) => params.get(key) || fallback;

// The URL's filters as the API expects them: the default status filled in, "all" removed.
// Every request list shows this many requests a page (the extra-hours API's fixed page size), with numbered pages.
export const REQUEST_PAGE_SIZE = 20;

export function listQuery(params, key = 'status', fallback) {
  const query = Object.fromEntries(params);
  if (!query[key] && fallback) query[key] = fallback;
  if (query[key] === ALL_STATUSES) delete query[key];
  query.pageSize = String(REQUEST_PAGE_SIZE); // fixed: no "Rows per page" choice
  return query;
}

// "01/10/2026" for chips, from the ISO YYYY-MM-DD the filters store.
export const chipDate = (iso) => iso.split('-').reverse().join('/');

// The empty-table line: "No pending requests.", "No slot-change requests yet." or "No requests match these filters."
export function emptyText(options, status, filtered, noun = 'requests') {
  if (filtered) return `No ${noun} match these filters.`;
  const option = options.find((choice) => choice.value === status);
  return !option || option.value === 'all' ? `No ${noun} yet.` : `No ${option.label.toLowerCase()} ${noun}.`;
}
