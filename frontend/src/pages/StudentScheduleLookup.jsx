import React, { useState } from 'react';
import { Calendar, AlertCircle, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import StudentSearchBar from '../components/SearchBar';
import StudentHeaderBanner from '../components/StudentHeaderBanner';
import ScheduleGrid from '../components/ScheduleGrid';
import ScheduleVersionModal from '../components/MultiScheduleModal';
import { scheduleApi } from '../api/scheduleApi';

export default function StudentScheduleLookup() {
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [availableSchedules, setAvailableSchedules] = useState([]);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [events, setEvents] = useState([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [error, setError] = useState(null);

  const handleSelectStudent = async (student) => {
    setSelectedStudent(student);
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
    setSelectedSchedule(scheduleMeta);

    try {
      // Pass scheduleId as a query param as expected by the backend
      const data = await scheduleApi.getMySchedule(studentId, {
        params: { scheduleId: scheduleMeta._id }
      });
      setEvents(data.events || []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to fetch schedule data');
    } finally {
      setLoadingSchedule(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
        Back
      </Link>
      {/* Top Search Area */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
        <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
          <Calendar className="w-6 h-6 text-indigo-600" />
          Student Schedule Lookup
        </h1>
        <StudentSearchBar onSelectStudent={handleSelectStudent} />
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
      {selectedStudent && (
        <ScheduleGrid events={events} isLoading={loadingSchedule} />
      )}

      {/* Version Picker Modal */}
      <ScheduleVersionModal
        isOpen={showVersionModal}
        onClose={() => setShowVersionModal(false)}
        schedules={availableSchedules}
        selectedSchedule={selectedSchedule}
        onSelectSchedule={(sch) => loadScheduleData(selectedStudent._id, sch)}
      />
    </div>
  );
}
