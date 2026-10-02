import { BookOpen, Clock, MapPin, User, Award } from 'lucide-react'

export default function CourseDetailModal({ event }) {
  if (!event) return null;

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center gap-3 mb-6">
        <span className="p-2 bg-blue-50 text-blue-600 rounded-lg">
          <BookOpen className="w-5 h-5" />
        </span>
        <div>
          <span className="text-xs font-semibold text-blue-600 uppercase tracking-wider">
            {event.slotLabel || event.type}
          </span>
          <h3 className="text-lg font-bold text-gray-900 leading-tight">
            {event.courseCode}
          </h3>
        </div>
      </div>

      <div>
        <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-1">
          Course Name
        </h4>
        <p className="font-semibold text-gray-800 text-base">{event.courseName}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-gray-400 shrink-0" />
          <div>
            <p className="text-[10px] text-gray-400 font-medium uppercase">Time</p>
            <p className="font-semibold text-gray-700 text-xs">
              {event.startTime} - {event.endTime}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-gray-400 shrink-0" />
          <div>
            <p className="text-[10px] text-gray-400 font-medium uppercase">Room</p>
            <p className="font-semibold text-gray-700 text-xs">{event.room}</p>
          </div>
        </div>
      </div>

      <div className="flex justify-between items-center text-xs text-gray-600 pt-1">
        <span className="flex items-center gap-1.5">
          <Award className="w-4 h-4 text-gray-400" />
          Credit Hours: <strong className="text-gray-900">{event.creditHours || 'N/A'}</strong>
        </span>
        <span className="px-2 py-0.5 rounded-full bg-gray-100 font-medium capitalize text-gray-600">
          {event.type}
        </span>
      </div>

      <div className="pt-2 border-t border-gray-100">
        <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
          <User className="w-3.5 h-3.5" /> Instructors
        </h4>
        <div className="space-y-2">
          {event.instructors && event.instructors.length > 0 ? (
            event.instructors.map((ins, i) => (
              <div key={i} className="flex flex-col text-xs">
                <span className="font-semibold text-gray-800">{ins.fullName}</span>
                <span className="text-gray-400">{ins.email}</span>
              </div>
            ))
          ) : (
            <p className="text-xs text-gray-400 italic">No instructor information</p>
          )}

          {event.sectionInstructor && (
            <div className="mt-2 p-2.5 bg-blue-50/60 rounded-lg border border-blue-100">
              <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider block">
                Section Instructor
              </span>
              <p className="text-xs font-medium text-blue-900">
                {event.sectionInstructor.fullName}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}