import { UserRound } from 'lucide-react';

const readable = (value) => value == null || value === '' ? 'Not available' : String(value).replace(/_/g, ' ');

// Shared identity header. Page-specific actions and advising summaries remain with their callers.
export default function StudentIdentityBanner({ student, headingAs: Heading = 'h1', contextLabel, children }) {
  return (
    <header className="overflow-hidden rounded-xl border border-gray-200 bg-blue-50 text-gray-900">
      <div className="flex flex-col gap-5 px-6 py-8 sm:flex-row sm:items-center sm:px-8">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-blue-700"><UserRound aria-hidden="true" className="h-8 w-8" /></div>
        <div className="min-w-0 flex-1">
          {contextLabel && <p className="text-xs font-semibold uppercase tracking-widest text-gray-600">{contextLabel}</p>}
          <Heading className={`${contextLabel ? 'mt-2 ' : ''}break-words text-2xl font-semibold sm:text-3xl`}>{student.fullName}</Heading>
          <p className="mt-2 break-all text-sm text-gray-600">{student.email || 'Email unavailable'}</p>
        </div>
        <div className="text-sm text-gray-600 sm:border-l sm:border-gray-200 sm:pl-6">
          <p className="font-semibold text-gray-900">{student.studentId || 'Student ID unavailable'}</p>
          <p className="mt-1">{readable(student.major)} · Semester {student.currentSemester ?? 'Not available'}</p>
          <p className="mt-1 capitalize">{student.studentType ? `${readable(student.studentType)} student` : 'Student type unavailable'}</p>
        </div>
      </div>
      {children}
    </header>
  );
}
