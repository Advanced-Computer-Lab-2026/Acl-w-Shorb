// Req 7, 8 (Coordinator / Administrator) and Req 50-53 (Advisor): find a student and open their pages.
// Advisors see every advising student, including other advisors' (Req 50); search, filters and the
// "Reset all filters" button live in one toolbar and are kept in the URL (Req 51, 52).
import { Search, RotateCcw, Loader2, UserCheck } from 'lucide-react';
import { useStudentList } from '../hooks/useStudentList';
import StudentFilterBar from '../components/student/StudentFilterBar';
import StudentTable from '../components/student/StudentTable';
import Button from '../components/ui/Button';
import { inputClass } from '../components/offerings/fieldStyles';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';

const StudentManagementPage = () => {
  const {
    students, loading, error, searchQuery, setSearchQuery, filters, updateFilter, hasFilters, resetFilters, refresh,
  } = useStudentList();
  const { user } = useAuth();
  const advisingOnly = user?.role === ROLES.ADVISOR;
  const myId = user?._id ? String(user._id) : '';
  // Req 52: "My assigned students" is the Advisor filter set to the advisor themselves.
  const showingMine = advisingOnly && myId && filters.advisor === myId;
  const noun = advisingOnly ? 'advising student' : 'student';

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">{advisingOnly ? 'Advising Students' : 'Student Management'}</h1>
        <p className="mt-2 text-gray-500">
          {advisingOnly
            ? 'Every advising student, including those assigned to other advisors. Search or filter, then select a student to open their advising details.'
            : 'Search or filter students, then select one to view their profile and other pages.'}
        </p>
      </div>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Students">
        <div className="space-y-4 border-b border-gray-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                aria-label="Search students by ID, name or email"
                placeholder="Search by student ID (e.g. 64-12345), full name or GUC email"
                className={`${inputClass()} pl-9`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {advisingOnly && myId && (
                <button
                  type="button"
                  aria-pressed={Boolean(showingMine)}
                  onClick={() => updateFilter('advisor', showingMine ? '' : myId)}
                  className={`flex items-center gap-2 rounded-xl border px-4 py-3 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${showingMine ? 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}
                >
                  <UserCheck aria-hidden="true" className="h-5 w-5" />
                  My assigned students
                </button>
              )}
              <Button variant="secondary" icon={RotateCcw} onClick={resetFilters} disabled={!hasFilters}>Reset all filters</Button>
            </div>
          </div>
          <StudentFilterBar filters={filters} updateFilter={updateFilter} advisingOnly={advisingOnly} currentUserId={myId} />
          <p className="flex min-h-5 items-center text-sm text-gray-500" aria-live="polite">
            {!error && (loading
              ? <><Loader2 aria-hidden="true" className="mr-1 inline h-4 w-4 animate-spin text-indigo-600" /> Loading students...</>
              : `${students.length} ${noun}${students.length === 1 ? '' : 's'}${hasFilters ? ` match${students.length === 1 ? 'es' : ''} your search` : ''}`)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <StudentTable
            students={students}
            loading={loading}
            error={error}
            onRetry={refresh}
            onReset={resetFilters}
            hasFilters={hasFilters}
            currentUserId={myId}
            showStudentType={!advisingOnly}
          />
        </div>
      </section>
    </div>
  );
};

export default StudentManagementPage;
