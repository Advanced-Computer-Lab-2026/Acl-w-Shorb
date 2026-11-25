// Req 7, 8 (Coordinator / Administrator) and Req 50-53 (Advisor): find a student and open their record.
// Advisors see every advising student, including other advisors' (Req 50). Search and filters are kept in the
// URL (Req 51, 52); "My assigned students" is the Advisor filter set to the advisor themselves.
import { useStudentList } from '../hooks/useStudentList';
import StudentFilterBar from '../components/student/StudentFilterBar';
import StudentTable from '../components/student/StudentTable';
import { ResultLine } from '../components/requests/RequestList';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';

export default function StudentManagementPage() {
  const {
    students, loading, error, searchQuery, setSearchQuery, filters, updateFilter, hasFilters, resetFilters, refresh,
  } = useStudentList();
  const { user } = useAuth();
  const advisingOnly = user?.role === ROLES.ADVISOR;
  const myId = user?._id ? String(user._id) : '';

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-4xl font-semibold text-ink">{advisingOnly ? 'Advising students' : 'Student Management'}</h1>
      <StudentFilterBar
        filters={filters}
        updateFilter={updateFilter}
        advisingOnly={advisingOnly}
        currentUserId={myId}
        search={searchQuery}
        onSearch={setSearchQuery}
        canClear={hasFilters}
        onClear={resetFilters}
      />
      <div>
        {/* The count is only announced to screen readers (so a search still reports its result); it is not shown. */}
        <div className="sr-only"><ResultLine loading={loading} count={students.length} noun={advisingOnly ? 'advising student' : 'student'} hidden={Boolean(error)} /></div>
        <StudentTable
          students={students}
          loading={loading}
          error={error}
          onRetry={refresh}
          hasFilters={hasFilters}
          currentUserId={myId}
          showStudentType={!advisingOnly}
        />
      </div>
    </div>
  );
}
