import { useState, useEffect , useRef } from 'react';
import { scheduleApi } from '../api/scheduleApi';
import {Link} from 'react-router-dom';
import ScheduleGrid from '../components/ScheduleGrid';
import FullPageLoader from '../components/FullPageLoader';
import PrintButton from '../components/PrintButton';
import { AlertCircle, Search , ArrowLeft } from 'lucide-react';
import errorMessage from '../utils/errorMessage';

export default function StudentSchedulePage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('');

  // Create a reference for the grid
  const scheduleRef = useRef(null);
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

      {/* Container to push items to opposite ends */}
      <div className="flex justify-between items-center mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </Link>
        
        <PrintButton targetRef={scheduleRef} documentTitle="My_Weekly_Schedule" />
      </div>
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
        {/* wrap schedule gtid in div with ref={scheduleRef} to print */}
        <div ref={scheduleRef} className="bg-white p-4">
          {/* print only title */}
          <h2 className="hidden print:block text-2xl font-bold mb-4 text-center">My Weekly Schedule</h2>
          <ScheduleGrid events={filteredEvents} />
        </div>
      </div>
    </div>
  );
}
