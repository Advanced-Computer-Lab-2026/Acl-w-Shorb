// A cycle stage or topic status as a word with a small dot: the app's shared StatusText, so the colours match
// every other record page (the tones live in components/requests/RequestList.jsx).
import { StatusText } from '../requests/RequestList';

export default function StatusWord({ status, label }) {
  return <StatusText status={status} label={label} />;
}
