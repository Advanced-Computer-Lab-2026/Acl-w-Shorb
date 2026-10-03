// pages/CourseDetailPage.jsx
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { courseApi } from '../api/courseApi';

const CourseDetails = () => {
  const { termId, courseId } = useParams();
  const [offering, setOffering] = useState(null);

  useEffect(() => {
    courseApi.getCourseDetails(termId, courseId)
      .then(data => setOffering(data))
      .catch(err => console.error(err));
  }, [termId, courseId]);

  if (!offering) return <div>Loading...</div>;

  // Assuming your populated 'sections' have a 'type' field (e.g., 'Lecture', 'Lab', 'Tutorial')
  const lectures = offering.sections?.filter(s => s.type === 'Lecture') || [];
  const tutorials = offering.sections?.filter(s => s.type === 'Tutorial') || [];
  const labs = offering.sections?.filter(s => s.type === 'Lab') || [];

  return (
    <div className="p-8">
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