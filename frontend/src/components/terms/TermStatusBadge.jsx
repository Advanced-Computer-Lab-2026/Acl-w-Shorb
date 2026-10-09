// Where a term stands: the current one, one still to come, or one that has ended. Icon + text, not colour alone.
import { CalendarCheck, CalendarClock, CalendarX, Calendar } from 'lucide-react';
import Badge from '../ui/Badge';
import { termStatus } from '../../constants/terms';

const STATUS = {
  current: { color: 'indigo', icon: CalendarCheck, label: 'Current' },
  upcoming: { color: 'violet', icon: CalendarClock, label: 'Upcoming' },
  ended: { color: 'gray', icon: CalendarX, label: 'Ended' },
  past: { color: 'gray', icon: Calendar, label: 'Not current' },
};

export default function TermStatusBadge({ term }) {
  const { color, icon, label } = STATUS[termStatus(term)];
  return <Badge color={color} icon={icon}>{label}</Badge>;
}
