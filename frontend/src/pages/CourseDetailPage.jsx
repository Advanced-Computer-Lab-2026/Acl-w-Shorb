import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { scheduleApi } from '../api/scheduleApi';
import { courseApi } from '../api/courseApi'; // Make sure this is imported
import FullPageLoader from '../components/FullPageLoader';
import errorMessage from '../utils/errorMessage';
import { AlertCircle, ArrowLeft, Clock, MapPin, BookOpen, Award, User, Users } from 'lucide-react';
import useAuth from '../context/useAuth';
import useBackLink from '../hooks/useBackLink';

const CourseDetails = () => {
  const { termId, courseId } = useParams();
  const { user } = useAuth();
  const { backTo, backLabel, backState } = useBackLink('/student/schedule', 'Back to My Schedule');
  
  const [offering, setOffering] = useState(null); // General course data fallback
  const [courseSchedule, setCourseSchedule] = useState(null); // Assigned student data
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const invalidTerm = !termId || termId === 'null';

  useEffect(() => {
    if (invalidTerm) return;

    const fetchData = async () => {
      setLoading(true);
      try {
        // 1. Always fetch the general course offering details
        const offeringData = await courseApi.getCourseDetails(termId, courseId);
        setOffering(offeringData);

        // 2. If logged in, attempt to fetch their assigned timings
        if (user?._id) {
          try {
            const scheduleData = await scheduleApi.getStudentCourseSchedule(user._id, courseId);
            setCourseSchedule(scheduleData);
          } catch (schedErr) {
            // If this fails (e.g. 404 No Schedule), we don't crash. 
            // We just leave courseSchedule as null and show the fallback UI.
            console.log("No assigned schedule found for this student.", schedErr);
            setCourseSchedule(null);
          }
        }
      } catch (err) {
        console.error(err);
        setError(errorMessage(err, "Failed to load course details."));
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [termId, courseId, user?._id, invalidTerm]);

  if (invalidTerm) return (
    <div className="p-8">
      <Link to={backTo} state={backState} className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" /> {backLabel}
      </Link>
      <div className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 rounded-md text-sm flex items-start gap-3 animate-fade-in">
        <AlertCircle className="w-4 h-4 mt-0.5" />
        <p>Invalid Term ID provided in the URL.</p>
      </div>
    </div>
  );

  if (loading) return <FullPageLoader />;

  if (error) return (
    <div className="p-8">
      <Link to={backTo} state={backState} className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" /> {backLabel}
      </Link>
      <div className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 rounded-md text-sm flex items-start gap-3 animate-fade-in">
        <AlertCircle className="w-4 h-4 mt-0.5" />
        <p>{error}</p>
      </div>
    </div>
  );

  // Derived details (Use specific schedule data, fallback to general offering data)
  const displayCode = courseSchedule?.courseCode || offering?.courseCode || offering?.course?.code || 'Course Details';
  const displayName = courseSchedule?.courseName || offering?.course?.name || '';
  const displayCredits = courseSchedule?.creditHours || offering?.course?.creditHours || '-';

  // Gather ONLY the sections that actually exist and have timings
  const activeSections = [];
  if (courseSchedule?.sections?.lecture) activeSections.push(courseSchedule.sections.lecture);
  if (courseSchedule?.sections?.tutorial) activeSections.push(courseSchedule.sections.tutorial);
  if (courseSchedule?.sections?.lab) activeSections.push(courseSchedule.sections.lab);

  // Determine dynamic grid layout to keep things centered if there are missing sections
  let gridClass = "grid grid-cols-1 gap-6";
  if (activeSections.length === 1) gridClass = "grid grid-cols-1 max-w-md mx-auto gap-6";
  if (activeSections.length === 2) gridClass = "grid grid-cols-1 md:grid-cols-2 max-w-4xl mx-auto gap-6";
  if (activeSections.length >= 3) gridClass = "grid grid-cols-1 md:grid-cols-3 gap-6";

  const SectionCard = ({ section }) => {
    if (!section) return null;

    return (
      <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 h-full">
        <div className="flex justify-between items-start mb-3">
          <div className="font-bold text-gray-900 text-sm">{section.groupLabel}</div>
          
          {section.instructor && section.instructor !== 'TBA' && (
            <div className="flex items-center gap-1.5 text-xs text-indigo-700 bg-indigo-50 px-2 py-1 rounded-full font-medium">
              <User className="w-3 h-3" /> {section.instructor}
            </div>
          )}
        </div>
        
        <div className="space-y-2 mt-2">
          {section.meetings.map((meeting, idx) => {
            
            // DYNAMIC TIME DISPLAY
            const displayTime = (meeting.startTime && meeting.endTime) 
              ? `${meeting.startTime} - ${meeting.endTime}` 
              : (meeting.time || 'Time TBA');

            return (
              <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2 text-sm text-gray-600 bg-white p-2 rounded-lg border border-gray-100 shadow-sm">
                <div className="flex items-center gap-1.5 w-32">
                  <Clock className="w-4 h-4 text-gray-400" />
                  <span className="font-medium">{meeting.day}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-indigo-600 font-medium whitespace-nowrap">{displayTime}</span>
                </div>
                <div className="flex items-center gap-1.5 sm:ml-auto">
                  <MapPin className="w-4 h-4 text-gray-400" />
                  <span className="whitespace-nowrap">{meeting.room || 'Room TBA'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <Link to={backTo} state={backState} className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" /> {backLabel}
      </Link>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden mb-8">
        {/* Header */}
        <div className="bg-indigo-900 p-6 text-white">
          <div className="flex items-center gap-3 mb-2">
            <BookOpen className="w-6 h-6 text-indigo-300" />
            <h1 className="text-3xl font-bold">{displayCode}</h1>
          </div>
          <p className="text-indigo-100 text-lg">{displayName}</p>
          <div className="mt-4 flex items-center gap-4 text-sm text-indigo-200">
            <span className="flex items-center gap-1.5">
              <Award className="w-4 h-4" />
              Credits: <strong className="text-white">{displayCredits}</strong>
            </span>
          </div>
        </div>

        <div className="p-6">
          <h2 className="text-xl font-bold text-gray-900 mb-6 text-center">Your Assigned Timings</h2>
          
          {courseSchedule ? (
            /* Has Schedule - Render dynamic Grid */
            activeSections.length > 0 ? (
              <div className={gridClass}>
                {activeSections.map((sec, idx) => (
                  <section key={idx} className="space-y-4">
                    <h3 className="text-lg font-semibold text-gray-900 border-b pb-2 text-center">{sec.type}</h3>
                    <SectionCard section={sec} />
                  </section>
                ))}
              </div>
            ) : (
              <div className="text-center p-8 bg-gray-50 rounded-xl border border-gray-200 text-gray-500 italic">
                No timings are recorded for this course.
              </div>
            )
          ) : (
            /* No Schedule Fallback */
            <div className="text-center p-8 bg-gray-50 rounded-xl border border-gray-200 max-w-2xl mx-auto">
              <Clock className="w-12 h-12 text-gray-400 mx-auto mb-3" />
              <h3 className="text-lg font-medium text-gray-900 mb-1">Schedule Not Yet Assigned</h3>
              <p className="text-gray-500 mb-6">Your personal timings for this course have not been finalized yet.</p>

              {/* Display general instructors if available */}
              {offering?.instructors && offering.instructors.length > 0 && (
                <div className="inline-block text-left bg-white p-5 rounded-xl shadow-sm border border-gray-100 min-w-[250px]">
                  <h4 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2 border-b pb-2">
                    <Users className="w-4 h-4 text-indigo-500" /> Course Instructors
                  </h4>
                  <ul className="space-y-3 mt-3">
                    {offering.instructors.map((inst, i) => (
                      <li key={i} className="flex items-center gap-2 text-sm text-gray-700">
                        <div className="w-6 h-6 rounded-full bg-indigo-50 flex items-center justify-center">
                          <User className="w-3 h-3 text-indigo-500" />
                        </div>
                        {inst.fullName || inst.name || 'Instructor'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CourseDetails;