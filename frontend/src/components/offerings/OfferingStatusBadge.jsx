// Req 27: publication status of a course offering. Icon + text so the state is not shown by colour alone.
import { CheckCircle2, PencilLine } from 'lucide-react';
import Badge from '../ui/Badge';
import { OFFERING_STATUS } from '../../constants/courseOfferings';

export default function OfferingStatusBadge({ status }) {
  return status === OFFERING_STATUS.PUBLISHED
    ? <Badge color="green" icon={CheckCircle2}>Published</Badge>
    : <Badge color="gray" icon={PencilLine}>Draft</Badge>;
}
