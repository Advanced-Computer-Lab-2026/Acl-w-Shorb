// B2: a cycle's topics in the admin table card: title and supervisor, majors, kind, seats, demand and status.
// The whole row opens the topic (the title link stretches over the row, one keyboard stop per row).
import { Link } from 'react-router-dom';
import { AlertTriangle, Lock } from 'lucide-react';
import StatusWord from './StatusWord';
import { TOPIC_STATUS_LABELS, majorsText, topicPath } from '../../constants/bachelor';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

export default function TopicsTable({ topics, released, caption = 'Bachelor topics' }) {
  return (
    <div className="data-card record-table-surface">
      <p aria-live="polite" className="mb-3 text-sm text-muted">{topics.length} {topics.length === 1 ? 'topic' : 'topics'}</p>
      <div className="relative overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
        <table className="record-table min-w-[56rem] table-fixed">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="w-[34%]">Topic</th>
              <th scope="col" className="w-[11%]">Majors</th>
              <th scope="col" className="w-[18%]">Kind</th>
              <th scope="col" className="w-[9%] data-end">Seats</th>
              <th scope="col" className="w-[12%] data-end" title="Students who ranked it first / anywhere in their ranking">
                Demand<span className="sr-only">: ranked first / ranked anywhere</span>
              </th>
              <th scope="col" className="w-[16%]">Status</th>
            </tr>
          </thead>
          <tbody>
            {topics.map((topic) => (
              <tr key={topic.id} className="data-row-link relative">
                <td>
                  <Link
                    to={topicPath(topic.id)}
                    className="block break-words font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600"
                  >
                    {topic.title}
                  </Link>
                  <span className="mt-0.5 block break-words text-sm text-muted">{topic.supervisor?.fullName || 'No supervisor'}</span>
                  {(topic.flags?.inactiveSupervisor || topic.reservedFor) && (
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                      {topic.flags?.inactiveSupervisor && (
                        <span className="inline-flex items-center gap-1 text-[#9a6700]"><AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />Supervisor inactive</span>
                      )}
                      {topic.reservedFor && (
                        <span className="inline-flex items-center gap-1 text-ink"><Lock aria-hidden="true" className="h-3.5 w-3.5 text-muted" />Reserved for {topic.reservedFor.fullName}</span>
                      )}
                    </span>
                  )}
                </td>
                <td className="text-ink">{majorsText(topic.majors)}</td>
                <td>
                  <span className="block text-ink">{topic.typeLabel}</span>
                  <span className="block text-sm text-muted">{topic.locationLabel}{topic.partner ? ` · ${topic.partner}` : ''}</span>
                </td>
                <td className="data-end tabular-nums text-ink">{released ? `${topic.assignedCount} of ${topic.capacity}` : topic.capacity}</td>
                <td className="data-end tabular-nums text-ink" title={`${topic.demand.firstChoice} ranked it first, ${topic.demand.anywhere} ranked it anywhere`}>{topic.demand.firstChoice} / {topic.demand.anywhere}</td>
                <td><StatusWord status={topic.status} label={TOPIC_STATUS_LABELS[topic.status] || topic.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
