// Req 7, 8 (Coordinator / Administrator) and Req 50-53 (Advisor): find a student and open their pages.
// Advisors see every advising student, including other advisors' (Req 50); search, filters and the
// "Reset all filters" button live in one toolbar and are kept in the URL (Req 51, 52).
import { Search, RotateCcw, Loader2 } from 'lucide-react';
import { useStudentList } from '../hooks/useStudentList';
import StudentFilterBar from '../components/student/StudentFilterBar';
import StudentTable from '../components/student/StudentTable';
import Button from '../components/ui/Button';
import { inputClass } from '../components/offerings/fieldStyles';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';

const StudentManagementPage = () => {
  const {
    students, loading, error, searchQuery, setSearchQuery, filters, updateFilter, hasFilters, resetFilters,
  } = useStudentList();
  const { user } = useAuth();
  const advisingOnly = user?.role === ROLES.ADVISOR;

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">{advisingOnly ? 'Advising Students' : 'Student Management'}</h1>
        <p className="mt-2 text-gray-500">
          {advisingOnly
            ? 'Every advising student, including those assigned to other advisors. Search or filter, then open a student.'
            : 'Search or filter students, then select one to view their profile and other pages.'}
        </p>
      </div>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Students">
        <div className="space-y-4 border-b border-gray-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                aria-label="Search students by ID, name or email"
                placeholder="Search by student ID (e.g. 58-1234), name or GUC email"
                className={`${inputClass()} pl-9`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="shrink-0">
              <Button variant="secondary" icon={RotateCcw} onClick={resetFilters} disabled={!hasFilters}>Reset all filters</Button>
            </div>
          </div>
          <StudentFilterBar filters={filters} updateFilter={updateFilter} advisingOnly={advisingOnly} currentUserId={user?._id} />
          <p className="text-sm text-gray-500" aria-live="polite">
            {!error && (loading ? <><Loader2 className="mr-1 inline h-4 w-4 animate-spin text-indigo-600" /> Loading students...</> : `${students.length} student${students.length === 1 ? '' : 's'}`)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <StudentTable students={students} loading={loading} error={error} />
        </div>
      </section>
    </div>
  );
};

export default StudentManagementPage;
