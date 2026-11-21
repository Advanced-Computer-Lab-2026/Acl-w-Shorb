import { useState, useEffect, useRef } from 'react';
import { scheduleApi } from '../api/scheduleApi';
import { useNavigate } from 'react-router-dom';
import ScheduleGrid from '../components/ScheduleGrid';
import FullPageLoader from '../components/FullPageLoader';
import PrintButton from '../components/PrintButton';
import CalendarSync from '../components/student/CalendarSync';
import { AlertCircle, Search, ArrowLeft, UserRound } from 'lucide-react';
import errorMessage from '../utils/errorMessage';

export default function StudentSchedulePage() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('');
  const [placement, setPlacement] = useState(null); // normal students: { groupNumber, tutorialNumber } (Req 30)
  const [scheduleState, setScheduleState] = useState('');

  const scheduleRef = useRef(null);
  useEffect(() => {
    async function fetchSchedule() {
      try {
        setLoading(true);
        setError('');
        const data = await scheduleApi.getMySchedule();
        setEvents(data.events);
        setScheduleState(data.state);
        if (data.groupNumber != null) setPlacement({ groupNumber: data.groupNumber, tutorialNumber: data.tutorialNumber });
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
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="bg-indigo-900 text-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-12 py-7">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/10">
              <UserRound aria-hidden="true" className="h-6 w-6 text-indigo-100" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-300">Student portal</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">My Weekly Schedule</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student')}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-900"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back to dashboard
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-8 px-12 py-8">
        <section className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-600">Academic record</p>
              <h2 className="mt-1 text-xl font-semibold text-gray-900">Weekly View</h2>
              <p className="text-gray-500 text-sm mt-1">View your courses, timings, and instructor details.</p>
              {placement && (
                <p className="mt-2 text-sm font-semibold text-gray-900">
                  Study group {placement.groupNumber}{placement.tutorialNumber != null ? ` · Tutorial ${placement.tutorialNumber} in every course` : ''}
                </p>
              )}
            </div>
            {scheduleState === 'processed'
              ? <PrintButton targetRef={scheduleRef} documentTitle="My_Weekly_Schedule" />
              : <p className="text-sm text-gray-500">Print or save as PDF after the schedule is processed.</p>}
          </div>

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm flex items-center gap-2 animate-fade-in">
              <AlertCircle className="w-5 h-5" />
              {error}
            </div>
          )}

          <div className="space-y-6">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Filter by course code or name..."
                className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all bg-white"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>

            <div ref={scheduleRef} className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
              <div className="p-6">
                <h2 className="hidden print:block text-2xl font-bold mb-4 text-center">My Weekly Schedule</h2>
                <ScheduleGrid events={filteredEvents} />
              </div>
            </div>
          </div>
        </section>
        <CalendarSync />
      </main>
    </div>
  );
}
