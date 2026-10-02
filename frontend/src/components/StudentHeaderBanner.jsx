// Displays student profile metadata and triggers version selection for advising students.
import React from 'react';
import { User, FileText } from 'lucide-react';

export default function StudentHeaderBanner({
  student,
  selectedSchedule,
  availableSchedulesCount,
  onChangeVersionClick,
}) {
  if (!student) return null;

  return (
    <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
          <User className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-md font-semibold text-gray-800">{student.fullName}</h2>
          <p className="text-xs text-gray-500">
            ID: {student.studentId} | Major: {student.major || 'MET'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {selectedSchedule && (
          <div className="text-right mr-2">
            <div className="text-xs text-gray-500">Schedule Status</div>
            <div className="text-xs font-semibold capitalize text-indigo-600">
              {selectedSchedule.state?.replace('_', ' ') || 'Processed'}
            </div>
          </div>
        )}

        {availableSchedulesCount > 1 && (
          <button
            onClick={onChangeVersionClick}
            className="text-xs font-medium bg-indigo-50 text-indigo-600 hover:bg-indigo-100 px-3 py-2 rounded-lg border border-indigo-200 flex items-center gap-1.5 transition"
          >
            <FileText className="w-4 h-4" />
            Change Version ({availableSchedulesCount})
          </button>
        )}
      </div>
    </div>
  );
}