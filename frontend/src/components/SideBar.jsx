import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { courseApi } from '../api/courseApi';
import { ROLES } from '../constants/roles';
import useAuth from '../context/useAuth';
import errorMessage from '../utils/errorMessage';
import { Loader2 } from 'lucide-react';

const Sidebar = () => {
  const { user } = useAuth(); // Get the currently logged-in user
  const [courses, setCourses] = useState([]);
  const [totalCredits, setTotalCredits] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const currentUserId = user?._id;
  // Determine if the current user is allowed to see the registered courses
  const canViewCourses = user?.role === ROLES.STUDENT;

  useEffect(() => {
    // Only fetch if they have permission and we have a student ID to look up
    if (canViewCourses && currentUserId) {
      courseApi.getCurrentCourses(currentUserId)
        .then(data => {
          setCourses(data.courses);
          setTotalCredits(data.totalCreditHours);
          setError(null);
        })
        .catch(err => {
          console.error('Failed to fetch sidebar courses:', err);
          setError(errorMessage(err, 'Failed to load registered courses'));
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [currentUserId, canViewCourses]);

  // If the user isn't a student or advisor, either return nothing or a generic staff menu
  if (!canViewCourses) {
    return (
      <aside className="w-64 bg-gray-100 h-screen p-4 shadow-md flex flex-col">
        <h2 className="text-xl font-bold mb-4">Staff Menu</h2>
        {/* Add coordinator/admin/advisor specific links here later */}
      </aside>
    );
  }

  return (
    <aside className="w-64 bg-gray-100 h-screen p-4 flex flex-col shadow-md">
      <h2 className="text-xl font-bold mb-4">Registered Courses</h2>

      {loading ? (
        <div className="flex items-center gap-2 text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading...</span>
        </div>
      ) : error ? (
        <div className="bg-red-50 text-red-700 p-2 rounded text-xs border border-red-200">
          {error}
        </div>
      ) : (
        <>
          <ul className="flex-1 overflow-y-auto">
            {courses.length === 0 && <li className="text-sm text-gray-500">No active courses</li>}
            {courses.map(attempt => (
              <li key={attempt.course} className="mb-2">
                <Link
                  to={`/courses/${attempt.term}/${attempt.course}`}
                  className="text-indigo-600 hover:underline block p-2 rounded hover:bg-gray-200"
                >
                  {attempt.courseCode}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-4 border-t border-gray-300 font-semibold">
            Total Credit Hours: {totalCredits}
          </div>
        </>
      )}
    </aside>
  );
};

export default Sidebar;