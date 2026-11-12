import { UserRound } from 'lucide-react';

const readable = (value) => value == null || value === '' ? 'Not available' : String(value).replace(/_/g, ' ');

// Shared identity header. Page-specific actions and advising summaries remain with their callers.
export default function StudentIdentityBanner({ student, headingAs: Heading = 'h1', contextLabel, children }) {
  return (
    <header className="overflow-hidden rounded-xl bg-indigo-900 text-white">
      <div className="flex flex-col gap-5 px-6 py-8 sm:flex-row sm:items-center sm:px-8">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10"><UserRound aria-hidden="true" className="h-8 w-8" /></div>
        <div className="min-w-0 flex-1">
          {contextLabel && <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200">{contextLabel}</p>}
          <Heading className={`${contextLabel ? 'mt-2 ' : ''}break-words text-2xl font-semibold sm:text-3xl`}>{student.fullName}</Heading>
          <p className="mt-2 break-all text-sm text-indigo-100">{student.email || 'Email unavailable'}</p>
        </div>
        <div className="text-sm text-indigo-100 sm:border-l sm:border-white/20 sm:pl-6">
          <p className="font-semibold text-white">{student.studentId || 'Student ID unavailable'}</p>
          <p className="mt-1">{readable(student.major)} · Semester {student.currentSemester ?? 'Not available'}</p>
          <p className="mt-1 capitalize">{student.studentType ? `${readable(student.studentType)} student` : 'Student type unavailable'}</p>
        </div>
      </div>
      {children}
    </header>
  );
}
