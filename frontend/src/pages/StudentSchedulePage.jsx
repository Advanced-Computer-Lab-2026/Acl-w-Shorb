import { useState, useEffect } from 'react';
import { scheduleApi } from '../api/scheduleApi';
import {Link} from 'react-router-dom';
import ScheduleGrid from '../components/ScheduleGrid';
import Modal from '../components/Modal';
import CourseDetailModal from '../components/CourseDetailModal';
import FullPageLoader from '../components/FullPageLoader';
import { AlertCircle, Search , ArrowLeft } from 'lucide-react';
import errorMessage from '../utils/errorMessage';

export default function StudentSchedulePage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    async function fetchSchedule() {
      try {
        setLoading(true);
        setError('');
        const data = await scheduleApi.getMySchedule();
        setEvents(data.events);
      } catch (err) {
        setError(errorMessage(err, "Unable to Fetch schedule"));
      } finally {
        setLoading(false);
      }
    }
    fetchSchedule();
  }, []);

  const filteredEvents = events.filter(
    (event) =>
      event.courseCode?.toLowerCase().includes(filter.toLowerCase()) ||
      event.courseName?.toLowerCase().includes(filter.toLowerCase())
  );

  if (loading) return <FullPageLoader />;

  return (
    <div className="p-8 max-w-7xl mx-auto">

      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
          Back
      </Link>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">My Weekly Schedule</h1>
        <p className="text-gray-500">View your courses, timings, and instructor details.</p>
      </div>

      {error && (
        <div className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 rounded-md text-sm flex items-start gap-3 mb-6 animate-fade-in">
          <AlertCircle className="w-4 h-4 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      <div className="flex flex-col gap-6">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Filter by course code or name..."
            className="w-full pl-9 pr-4 py-1.5 text-xs rounded-lg border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all bg-white"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>

        <ScheduleGrid
          events={filteredEvents}
          onEventClick={(event) => setSelectedEvent(event)}
        />
      </div>

      <Modal
        open={!!selectedEvent}
        onClose={() => setSelectedEvent(null)}
        title="Course Details"
      >
        <CourseDetailModal event={selectedEvent} />
      </Modal>
    </div>
  );
}
