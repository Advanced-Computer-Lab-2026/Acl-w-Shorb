import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { swapApi } from '../api/swapApi';
import ScheduleComparisonModal from '../components/ScheduleComparisonModal';
import ScheduleGrid from '../components/ScheduleGrid';
import { Calendar, Loader2, AlertCircle , ArrowLeft} from 'lucide-react';
import errorMessage from '../utils/errorMessage';

export default function SwapDestinationsPage() {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        setIsLoading(true);
        const response = await swapApi.getScheduleData();
        // Adjust .data based on your axios interceptor
        setData(response.data || response); 
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setIsLoading(false);
      }
    };
    fetchDashboard();
  }, []);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-indigo-600 animate-pulse gap-3">
        <Loader2 className="animate-spin w-8 h-8" />
        <p className="font-medium">Finding eligible swap destinations...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto p-6">
        <Link
        to="/student/schedule"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
          Back to My Schedule
      </Link>
        <div className="p-4 bg-red-50 text-red-700 rounded-lg flex items-center gap-3">
          <AlertCircle size={20} />
          <p>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-6 animate-fade-in">
      <Link
        to="/student/schedule"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
          Back to My Schedule
      </Link>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Available Swap Destinations</h1>
        <p className="text-gray-500 mt-1">
          These tutorials (in any study group of your major and semester) have exactly your courses. Click one to compare schedules.
        </p>
        {data.currentTutorialNumber != null && (
          <p className="mt-2 text-sm font-medium text-gray-700">
            You are in Group {data.currentGroupNumber} · Tutorial {data.currentTutorialNumber}.
          </p>
        )}
      </div>

      {data.destinations.length === 0 ? (
        <div className="text-center py-16 bg-gray-50 rounded-xl border border-gray-200 flex flex-col items-center">
          <Calendar size={48} className="text-gray-300 mb-4" />
          <h3 className="text-lg font-medium text-gray-900">No matches found</h3>
          <p className="text-gray-500">There are currently no other published tutorials that exactly match your enrolled courses.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {data.destinations.map(group => (
            <button
              key={`${group._id}-${group.tutorialNumber ?? ''}`}
              onClick={() => setSelectedGroup(group)}
              className="flex flex-col text-left bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:shadow-md hover:border-indigo-300 hover:ring-1 hover:ring-indigo-300 transition-all group focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              <div className="flex justify-between items-start mb-4 w-full">
                <div>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 mb-2">
                    Exact Match
                  </span>
                  <h3 className="text-lg font-bold text-gray-900 group-hover:text-indigo-600 transition-colors">
                    {group.tutorialNumber != null ? `Group ${group.groupNumber} · Tutorial ${group.tutorialNumber}` : `Group ${group.groupNumber}`}
                  </h3>
                  {group.tutorialNumber == null && group.label && <p className="text-xs text-gray-500">{group.label}</p>}
                </div>
              </div>
              
              <div className="w-full relative aspect-[4/3] bg-gray-50 rounded-lg overflow-hidden border border-gray-100 pointer-events-none">
                <div className="absolute top-0 left-0 origin-top-left scale-[0.35] w-[285%] h-[285%]">
                  <ScheduleGrid events={group.events} />
                </div>
              </div>

              <p className="text-[10px] text-gray-400 text-center mt-3 uppercase tracking-wider w-full">
                Click to Compare
              </p>
            </button>
          ))}
        </div>
      )}

      {/* Comparison Modal */}
      <ScheduleComparisonModal 
        isOpen={!!selectedGroup}
        onClose={() => setSelectedGroup(null)}
        currentEvents={data.currentScheduleEvents} // Formatted in backend
        targetGroup={selectedGroup} 
      />
    </div>
  );
}