import React from 'react';
import StatusBadge from './statusBadge';
import { User, AlertCircle } from 'lucide-react';

const StudentTable = ({ students, loading, error, onRowClick }) => {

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
              onClick={() => onRowClick(student.id)}
              className="hover:bg-gray-50 cursor-pointer transition-colors"
            >
              <td className="px-6 py-4 whitespace-nowrap">
                <div className="flex items-center">
                  <div className="flex-shrink-0 h-10 w-10 bg-indigo-100 rounded-full flex items-center justify-center">
                    <User className="h-5 w-5 text-indigo-600" />
                  </div>
                  <div className="ml-4">
                    <div className="text-sm font-medium text-gray-900">{student.fullName}</div>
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
                <StatusBadge status={student.workflowStatus} type={student.studentType} />
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {student.blockingStep || '-'}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {student.lastUpdate ? new Date(student.lastUpdate).toLocaleDateString() : '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default StudentTable;