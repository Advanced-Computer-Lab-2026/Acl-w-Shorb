import { COURSE_TYPE_LABELS, FACULTY_LABELS, MAJOR_LABELS, SEASON_LABELS, normalizeCourseCode } from '../../constants/courses';
import { fieldLabelClass, textLinkClass } from '../ui/oxford';

export default function CourseFormReview({ form, totalHours, onEdit, disabled }) {
  const sections = [
    ['Course basics', [
      ['Code', normalizeCourseCode(form.code)],
      ['Name', form.name.trim()],
      ['Course type', COURSE_TYPE_LABELS[form.courseType]],
      ['Faculty', FACULTY_LABELS[form.faculty]],
    ]],
    ['Teaching hours', [
      ['Lecture hours', Number(form.lecture)],
      ['Tutorial hours', Number(form.tutorial)],
      ['Lab hours', Number(form.lab)],
      ['Credits', totalHours],
    ]],
    ['Curriculum and offering', [
      ['Taught in', form.placements.map(({ major, semester }) => `${MAJOR_LABELS[major]} · Semester ${semester}`).join(', ')],
      ['Offering seasons', form.offeringSeasons.map((season) => SEASON_LABELS[season]).join(', ')],
    ]],
    ['Optional details', [
      ['Prerequisites', form.prerequisites.join(', ') || 'None'],
      ['Bachelor project', form.isBachelorProject ? 'Yes' : 'No'],
      ['Description', form.description.trim() || 'None'],
    ]],
  ];

  return (
    <div className="space-y-5">
      {sections.map(([title, values], index) => (
        <section key={title} className="border-t border-rule pt-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className={fieldLabelClass}>{title}</h3>
            <button type="button" className={textLinkClass} aria-label={`Edit ${title.toLowerCase()}`} disabled={disabled} onClick={() => onEdit(index)}>Edit</button>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            {values.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="whitespace-pre-wrap font-normal [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
