import { UserRound } from 'lucide-react';
import useAuth from '../context/useAuth';
import { ROLE_LABELS, ROLES } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';
import AdvisorCard from '../components/AdvisorCard';

function initialsFor(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function displayStatus(status) {
  if (status === undefined || status === null || status === '') return '—';
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export default function PlaceholderHome() {
  const { user } = useAuth();
  const name = user?.fullName || 'Name unavailable';
  const role = ROLE_LABELS[user?.role] || 'User';
  const username = user?.username || user?.email?.split('@')[0] || 'Not available';
  const isStudent = user?.role === ROLES.STUDENT;
  const isCoordinator = user?.role === ROLES.COORDINATOR;
  const isAdministrator = user?.role === ROLES.ADMINISTRATOR;

  const rows = [
    { label: 'Name', value: name },
    { label: 'Email', value: user?.email || 'Not available' },
    ...(user?.studentId ? [{ label: 'ID', value: user.studentId }] : []),
    { label: 'Account status', value: displayStatus(user?.accountStatus) },
    ...(isCoordinator || isAdministrator
      ? [{ label: 'Role', value: role }]
      : [
        { label: 'Role', value: role },
        { label: 'Username', value: username },
      ]),
    ...(isStudent
      ? [
        { label: 'Student type', value: displayStatus(user?.studentType) },
        { label: 'Faculty', value: displayStatus(user?.faculty) },
        { label: 'Major', value: displayStatus(user?.major) },
        { label: 'Current semester', value: user?.currentSemester ?? '—' },
      ]
      : isAdministrator
        ? [{ label: 'Faculty', value: displayStatus(user?.department) }]
        : [
        ...(user?.title ? [{ label: 'Title', value: user.title }] : []),
        ...(user?.department ? [{ label: 'Department', value: user.department }] : []),
        ]),
  ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section
        aria-labelledby="profile-panel-title"
        className="overflow-hidden border border-gray-200 bg-white shadow-sm"
      >
        <div className="flex min-h-40 items-center gap-4 border-b border-gray-200 bg-blue-50 px-6 py-7 text-gray-900 sm:px-8">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-lg font-semibold text-blue-700">
            {initialsFor(name) || <UserRound aria-hidden="true" className="h-7 w-7" />}
          </div>
          <div className="min-w-0">
            <h1 id="profile-panel-title" className="mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">
              {name}
            </h1>
            <p className="mt-1 text-sm text-gray-600">{role}</p>
          </div>
        </div>

        <dl className="divide-y divide-gray-200">
          {rows.map(({ label, value }) => (
            <div key={label} className="grid grid-cols-1 gap-1 px-5 py-4 sm:grid-cols-[minmax(8rem,0.8fr)_minmax(0,1.2fr)] sm:items-center sm:gap-4 sm:px-6">
              <dt className="text-sm font-semibold text-gray-700">{label}</dt>
              <dd className="break-all text-sm text-gray-600 sm:text-right">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {isStudent && user?.studentType === STUDENT_TYPES.ADVISING && <AdvisorCard />}
    </div>
  );
}
