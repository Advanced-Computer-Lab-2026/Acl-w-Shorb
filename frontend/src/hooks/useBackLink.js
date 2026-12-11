// The way back from a page that several pages open (a student's record, a course offering ...): it returns to the
// page it was opened from, not always to its own list. Never uses the browser history.
//
//   Opening page:  const state = useCameFrom('Back to the template');   <Link to={...} state={state}>
//   Opened page:   const { backTo, backLabel, backState, back } = useBackLink('/students', 'Back to student management');
//
// Opened from the sidebar or a pasted link, the page has no origin and uses the given list. `back` is the origin
// itself ({ to, label, state } or undefined), to pass on to the page's own tabs and steps.
import { useLocation } from 'react-router-dom';

export function useCameFrom(label) {
  const { pathname, search, state } = useLocation();
  return { back: { to: `${pathname}${search}`, label, state } };
}

export default function useBackLink(listTo, listLabel, listState) {
  const back = useLocation().state?.back;
  return back
    ? { backTo: back.to, backLabel: back.label, backState: back.state, back }
    : { backTo: listTo, backLabel: listLabel, backState: listState, back };
}
