export default function NotificationBellIcon({ size = 22, ringing = false }) {
  return (
    <svg className={ringing ? 'notification-bell-ringing' : undefined}
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 4.5-1 6.2-2.4 7.8A1.3 1.3 0 0 0 4.6 18h14.8a1.3 1.3 0 0 0 1-2.2C19 14.2 18 12.5 18 8Z" />
      <path d="M10 21a2.4 2.4 0 0 0 4 0" />
    </svg>
  );
}
