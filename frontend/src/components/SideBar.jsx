import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { courseApi } from '../api/courseApi';
import { ROLES } from '../constants/roles';
import useAuth from '../context/useAuth'; 

const Sidebar = ({ userId }) => {
  const { user } = useAuth(); // Get the currently logged-in user
  const [courses, setCourses] = useState([]);
  const [totalCredits, setTotalCredits] = useState(0);
  const [loading, setLoading] = useState(true);

  // Determine if the current user is allowed to see the registered courses
  const canViewCourses = user?.role === ROLES.STUDENT || user?.role === ROLES.ADVISOR;

  useEffect(() => {
    // Only fetch if they have permission and we have a student ID to look up
    if (canViewCourses && userId) {
      courseApi.getCurrentCourses(userId)
        .then(data => {
          setCourses(data.courses);
          setTotalCredits(data.totalCreditHours);
        })
        .catch(err => console.error('Failed to fetch sidebar courses:', err))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [userId, canViewCourses]);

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
        <p className="text-gray-500">Loading...</p>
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