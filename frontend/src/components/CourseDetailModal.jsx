export default function CourseDetailModal({ event }) {
  if (!event) return null;

  const fields = [
    ['Course code', event.courseCode],
    ['Class type', event.type],
    ['Section', event.slotLabel],
    ['Time', event.startTime && event.endTime ? `${event.startTime}–${event.endTime}` : null],
    ['Room', event.room],
    ['Credit hours', event.creditHours],
  ];

  return (
    <div className="text-sm text-[#20272e]">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-[#dddcd7] pb-4">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[#53606a]">{label}</dt>
            <dd className="mt-1 font-semibold tabular-nums [overflow-wrap:anywhere]">{value || value === 0 ? value : 'Not recorded'}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-4 font-semibold">Instructors</h3>
      {event.instructors?.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {event.instructors.map((instructor, index) => (
            <li key={instructor.email || index} className="[overflow-wrap:anywhere]">
              <span className="font-semibold">{instructor.fullName}</span>
              {instructor.email && <span className="block text-[#53606a]">{instructor.email}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[#53606a]">No instructor information.</p>
      )}
      {event.sectionInstructor && (
        <dl className="mt-3">
          <dt className="text-[#53606a]">Section instructor</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">{event.sectionInstructor.fullName}</dd>
        </dl>
      )}
    </div>
  );
}
