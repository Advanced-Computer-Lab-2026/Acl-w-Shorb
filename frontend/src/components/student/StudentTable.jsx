import { Link, useLocation, useNavigate } from 'react-router-dom';
import StatusBadge from './StatusBadge';
import { User, AlertCircle } from 'lucide-react';
import { BLOCKING_STEP_LABELS, labelFor } from '../../constants/student';

// "12 Oct 2026, 14:05": the last update needs its time, not just the day (Req 50).
const formatUpdate = (iso) => new Date(iso).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

const StudentTable = ({ students, loading, error }) => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const navigationState = { directorySearch: search };

  if (loading && students.length === 0) {
    return <div className="p-8 text-center text-gray-500">Loading student data...</div>;
  }

  if (error) {
    return (
      <div className="p-4 mb-4 text-red-700 bg-red-50 rounded-lg flex items-center">
        <AlertCircle className="w-5 h-5 mr-2" />
        {error}
      </div>
    );
  }

  if (!students.length) {
    return <div className="p-8 text-center text-gray-500 bg-white border border-gray-200 rounded-lg">No students found matching your criteria.</div>;
  }

  return (
    <div className="overflow-x-auto bg-white rounded-lg shadow border border-gray-200 animate-fade-in">
      <table className="min-w-full divide-y divide-gray-200">
        <caption className="sr-only">Students matching your search. Select a name to open the student's pages.</caption>
        <thead className="bg-indigo-900 text-white">
          <tr>
            <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Student</th>
            <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Details</th>
            <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Advisor</th>
            <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Status</th>
            <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Blocking Step</th>
            <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider">Last Update</th>
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {students.map((student) => (
            <tr 
              key={student.id} 
              onClick={(event) => {
                if (event.target.closest('a') || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString()) return;
                navigate(`/students/${student.id}`, { state: navigationState });
              }}
              className="hover:bg-gray-50 cursor-pointer transition-colors"
            >
              <td className="px-6 py-4 whitespace-nowrap">
                <div className="flex items-center">
                  <div className="flex-shrink-0 h-10 w-10 bg-indigo-100 rounded-full flex items-center justify-center">
                    <User className="h-5 w-5 text-indigo-600" />
                  </div>
                  <div className="ml-4">
                    <Link to={`/students/${student.id}`} state={navigationState} className="rounded text-sm font-semibold text-indigo-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">{student.fullName}</Link>
                    <div className="text-sm text-gray-500">{student.email}</div>
                  </div>
                </div>
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                <div className="text-sm text-gray-900">{student.studentId}</div>
                <div className="text-sm text-gray-500">{student.studentType} • {student.major} • Sem {student.currentSemester}</div>
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {typeof student.assignedAdvisor === 'object' && student.assignedAdvisor !== null
                    ? student.assignedAdvisor.fullName
                    : student.assignedAdvisor || <span className="text-gray-400 italic">Unassigned</span>}
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                <StatusBadge status={student.workflowStatus} />
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {labelFor(BLOCKING_STEP_LABELS, student.blockingStep)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {student.lastUpdate ? formatUpdate(student.lastUpdate) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default StudentTable;
