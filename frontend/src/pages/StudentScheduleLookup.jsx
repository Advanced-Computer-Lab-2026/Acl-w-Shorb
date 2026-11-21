import { useState } from 'react';
import { AlertCircle, ArrowLeft, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import StudentSearchBar from '../components/SearchBar';
import StudentHeaderBanner from '../components/StudentHeaderBanner';
import ScheduleGrid from '../components/ScheduleGrid';
import ScheduleVersionModal from '../components/MultiScheduleModal';
import { scheduleApi } from '../api/scheduleApi';

export default function StudentScheduleLookup() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [availableSchedules, setAvailableSchedules] = useState([]);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [events, setEvents] = useState([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [error, setError] = useState(null);

  const handleSelectStudent = async (student) => {
    setSelectedStudent(student);
    setSelectedSchedule(null); // CRITICAL FIX: Clears the old schedule status immediately
    setError(null);
    setLoadingSchedule(true);

    try {
      const data = await scheduleApi.getStudentScheduleVersions(student._id);
      const schedulesList = data.schedules || [];

      if (schedulesList.length === 0) {
        setError('No schedules found for this student.');
        setEvents([]);
        return;
      }

      setAvailableSchedules(schedulesList);

      if (student.isAdvising && schedulesList.length > 1) {
        setShowVersionModal(true);
      } else {
        loadScheduleData(student._id, schedulesList[0]);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to fetch student schedules');
      setEvents([]);
    } finally {
      setLoadingSchedule(false);
    }
  };

  const loadScheduleData = async (studentId, scheduleMeta) => {
    setLoadingSchedule(true);
    setShowVersionModal(false);
    setSelectedSchedule(scheduleMeta); // Sets initial status from the version list

    try {
      const data = await scheduleApi.getMySchedule(studentId, {
        params: { scheduleId: scheduleMeta._id }
      });
      
      // Ensures the status is perfectly synced with the detailed fetched schedule
      setSelectedSchedule(prev => ({
        ...prev,
        state: data.state || prev.state
      }));
      setEvents(data.events || []);
      
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to fetch schedule data');
    } finally {
      setLoadingSchedule(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-6 sm:px-8 lg:px-12">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-gray-200 bg-blue-50">
              <UserRound aria-hidden="true" className="h-6 w-6 text-blue-700" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Student portal</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-gray-900">Student Schedule Lookup</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(homeFor(user))}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back to home
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-8 px-4 py-8 sm:px-8 lg:px-12">
        <section className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-600">Schedule lookup</p>
              <h2 className="mt-1 text-xl font-semibold text-gray-900">Student Schedule</h2>
              <p className="text-gray-500 text-sm mt-1">Search for students to view and manage their academic schedules.</p>
            </div>

            <div className="relative w-full md:w-96">
              <StudentSearchBar onSelectStudent={handleSelectStudent} />
            </div>
          </div>

          {/* Selected Student Banner */}
          <StudentHeaderBanner
            student={selectedStudent}
            selectedSchedule={selectedSchedule}
            availableSchedulesCount={availableSchedules.length}
            onChangeVersionClick={() => setShowVersionModal(true)}
          />

          {/* Error Feedback */}
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              {error}
            </div>
          )}

          {/* Schedule Grid */}
          {selectedStudent && !error && (
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
              <div className="p-6">
                <ScheduleGrid events={events} isLoading={loadingSchedule} />
              </div>
            </div>
          )}
        </section>

        {/* Version Picker Modal */}
        <ScheduleVersionModal
          isOpen={showVersionModal}
          onClose={() => setShowVersionModal(false)}
          schedules={availableSchedules}
          selectedSchedule={selectedSchedule}
          onSelectSchedule={(sch) => loadScheduleData(selectedStudent._id, sch)}
        />
      </main>
    </div>
  );
}