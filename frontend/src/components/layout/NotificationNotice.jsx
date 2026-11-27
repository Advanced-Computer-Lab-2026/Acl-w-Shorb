import { ChevronDown } from 'lucide-react';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' });

export default function NotificationNotice({ item, expanded = false }) {
  const date = Date.parse(item.createdAt);
  return (
    <li className="notification-inbox-notice">
      <span className="notification-inbox-dot" aria-hidden="true" />
      <div>
        {Number.isFinite(date) && <time className="notification-inbox-date" dateTime={item.createdAt}>{dateFormat.format(date)}</time>}
        <details className="notification-inbox-details" open={expanded || undefined}>
          <summary className="notification-inbox-title">
            <span>{item.title}</span><ChevronDown size={16} aria-hidden="true" />
          </summary>
          {item.message && <p className="notification-inbox-message">{item.message}</p>}
        </details>
      </div>
    </li>
  );
}
