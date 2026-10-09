import { useEffect, useState } from 'react';
import { useParams , Link } from 'react-router-dom';
import { courseApi } from '../api/courseApi';
import FullPageLoader from '../components/FullPageLoader';
import errorMessage from '../utils/errorMessage';
import { AlertCircle , ArrowLeft} from 'lucide-react';

const CourseDetails = () => {
  const { termId, courseId } = useParams();
  const [offering, setOffering] = useState(null);
  const [error, setError] = useState(null); // Add error state

  useEffect(() => {
    // Prevent the API call entirely if termId is invalid
    if (!termId || termId === 'null') {
      setError("Invalid Term ID provided in the URL.");
      return;
    }

    courseApi.getCourseDetails(termId, courseId)
      .then(data => {
        setOffering(data);
        setError(null);
      })
      .catch(err => {
        console.error(err);
        setError(errorMessage(err, "Failed to load course details. Please try again."));
      });
  }, [termId, courseId]);

  // Display the error if one exists
  if (error) return (
    <div className="p-8">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
          Back
      </Link>
      <div className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 rounded-md text-sm flex items-start gap-3 animate-fade-in">
        <AlertCircle className="w-4 h-4 mt-0.5" />
        <p>{error}</p>
      </div>
    </div>
  );
  if (!offering) return <FullPageLoader />;

  // Assuming your populated 'sections' have a 'type' field (e.g., 'Lecture', 'Lab', 'Tutorial')
  const lectures = offering.sections?.filter(s => s.type === 'Lecture') || [];
  const tutorials = offering.sections?.filter(s => s.type === 'Tutorial') || [];
  const labs = offering.sections?.filter(s => s.type === 'Lab') || [];

  return (
    <div className="p-8">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
          Back
      </Link>
      <h1 className="text-3xl font-bold mb-2">{offering.courseCode} Details</h1>
      {/* If credit hours are stored on a populated base 'course' object: */}
      <p className="mb-6 text-gray-700">Credit Hours: {offering.course?.creditHours}</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <section className="bg-white p-4 shadow rounded">
          <h2 className="text-xl font-semibold mb-3 border-b pb-2">Lectures</h2>
          {lectures.length === 0 ? <p>No lectures scheduled.</p> : (
            <ul>
              {lectures.map(sec => (
                <li key={sec._id} className="mb-2 text-sm">
                  Group {sec.groupName}: {sec.day} at {sec.time} (Room: {sec.room})
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white p-4 shadow rounded">
          <h2 className="text-xl font-semibold mb-3 border-b pb-2">Tutorials</h2>
          {tutorials.length === 0 ? <p>No tutorials scheduled.</p> : (
            <ul>
              {tutorials.map(sec => (
                <li key={sec._id} className="mb-2 text-sm">
                  Group {sec.groupName}: {sec.day} at {sec.time} (Room: {sec.room})
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white p-4 shadow rounded">
          <h2 className="text-xl font-semibold mb-3 border-b pb-2">Labs</h2>
          {labs.length === 0 ? <p>No labs scheduled.</p> : (
            <ul>
              {labs.map(sec => (
                <li key={sec._id} className="mb-2 text-sm">
                  Group {sec.groupName}: {sec.day} at {sec.time} (Room: {sec.room})
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default CourseDetails;