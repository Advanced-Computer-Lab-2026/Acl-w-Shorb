import React from 'react';
import { User, FileText, CheckCircle2, Clock, AlertTriangle, PlusCircle } from 'lucide-react';
import useAuth from '../context/useAuth'; // Import the auth context to check roles

export default function StudentHeaderBanner({
  student,
  selectedSchedule,
  availableSchedulesCount,
  onChangeVersionClick,
}) {
  const { user } = useAuth(); // Get the currently logged-in user

  if (!student) return null;

  // Role-based access control logic for "Create Schedule"
  const userRole = user?.role?.toLowerCase();
  const isCoordinator = userRole === 'coordinator';
  
  // Checks if the user is an advisor AND their ID matches the student's assignedAdvisor ID
  const isAssignedAdvisor = userRole === 'advisor' && student.assignedAdvisor === user?._id;
  
  // Admins are naturally excluded here (read-only)
  const canCreateSchedule = isCoordinator || isAssignedAdvisor;

  const renderStatusBadge = (state) => {
    if (!state) return null;
    const normalizedState = state.toLowerCase();

    let styles = 'bg-gray-100 text-gray-800 border-gray-200';
    let Icon = Clock;

    if (normalizedState === 'processed' || normalizedState === 'published') {
      styles = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      Icon = CheckCircle2;
    } else if (normalizedState === 'draft') {
      styles = 'bg-amber-50 text-amber-700 border-amber-200';
      Icon = FileText;
    } else if (normalizedState === 'ready_for_review') {
      styles = 'bg-blue-50 text-blue-700 border-blue-200';
      Icon = AlertTriangle;
    }

    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border ${styles} capitalize`}>
        <Icon className="w-3.5 h-3.5" />
        {state.replace(/_/g, ' ')}
      </span>
    );
  };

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

      <div className="flex items-center gap-4">
        {selectedSchedule && (
          <div className="flex items-center gap-2 mr-2">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Status:</span>
            {renderStatusBadge(selectedSchedule.state)}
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

        {/* Conditionally Rendered 'Create Schedule' Button */}
        {canCreateSchedule && (
          <button
            onClick={() => alert("Create Schedule functionality coming soon!")}
            className="text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 px-4 py-2 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
          >
            <PlusCircle className="w-4 h-4" />
            Create Schedule
          </button>
        )}
      </div>
    </div>
  );
}