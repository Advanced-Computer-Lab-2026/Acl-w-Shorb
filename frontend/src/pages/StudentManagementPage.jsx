import { Search, ArrowLeft, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useStudentList } from '../hooks/useStudentList';
import StudentFilterBar from '../components/student/StudentFilterBar';
import StudentTable from '../components/student/StudentTable';
import useAuth from '../context/useAuth';
import { ROLES, homeFor } from '../constants/roles';

const StudentManagementPage = () => {
  const { students, loading, error, searchQuery, setSearchQuery, filters, updateFilter } = useStudentList();
  const navigate = useNavigate();
  const { user } = useAuth();
  const advisingOnly = user?.role === ROLES.ADVISOR;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="bg-indigo-900 text-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-7 sm:px-8">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/10">
              <UserRound aria-hidden="true" className="h-6 w-6 text-indigo-100" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-300">Student portal</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">{advisingOnly ? 'Advising Students' : 'Student Management'}</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(homeFor(user))}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-900"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-8 px-4 py-8 sm:px-8">
        <section className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-600">Student directory</p>
              <h2 className="mt-1 text-xl font-semibold text-gray-900">Find a student</h2>
              <p className="text-gray-500 text-sm mt-1">{advisingOnly ? 'Find advising students and open their available student pages.' : 'Select a student to view their profile and available student pages.'}</p>
            </div>

            <div className="relative w-full md:w-96">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="text"
                aria-label="Search students by ID, name, or email"
                placeholder="Search by ID, Name, or Email..."
                className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg leading-5 bg-white placeholder-gray-500 focus:outline-none focus:placeholder-gray-400 focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 sm:text-sm transition-shadow"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="p-6 space-y-6">
              <StudentFilterBar filters={filters} updateFilter={updateFilter} advisingOnly={advisingOnly} />

              <StudentTable
                students={students}
                loading={loading}
                error={error}
              />
            </div>
          </div>
        </section>

      </main>
    </div>
  );
};

export default StudentManagementPage;
