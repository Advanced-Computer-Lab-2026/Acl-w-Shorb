// Search box and filters above the course catalogue. Display only: values come from useCourseCatalogue().
import { Search } from 'lucide-react';
import { TextField, SelectField } from '../ui/FormFields';
import { COURSE_TYPE_LABELS, SEASON_LABELS, SEMESTERS, toOptions } from '../../constants/courses';

const MAJOR_OPTIONS = [
  { value: 'CS', label: 'CS' },
  { value: 'DMET', label: 'DMET' },
  { value: 'ALL', label: 'Common (all majors)' },
];
const SEMESTER_OPTIONS = SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }));

export default function CourseFilterBar({ catalogue }) {
  const { filters, setFilter, searchText, setSearchText, hasFilters, clearFilters } = catalogue;

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 space-y-4">
      <TextField label="Search" icon={Search} type="search" value={searchText} onChange={setSearchText} placeholder="Code or name, e.g. CSEN 301" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField label="Type" value={filters.courseType} onChange={(v) => setFilter('courseType', v)} options={toOptions(COURSE_TYPE_LABELS)} placeholder="All types" />
        <SelectField label="Major" value={filters.major} onChange={(v) => setFilter('major', v)} options={MAJOR_OPTIONS} placeholder="Any major" />
        <SelectField label="Semester" value={filters.semester} onChange={(v) => setFilter('semester', v)} options={SEMESTER_OPTIONS} placeholder="Any semester" />
        <SelectField label="Season" value={filters.season} onChange={(v) => setFilter('season', v)} options={toOptions(SEASON_LABELS)} placeholder="Any season" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.includeArchived === 'true'}
            onChange={(e) => setFilter('includeArchived', e.target.checked ? 'true' : '')}
            className="h-4 w-4 accent-indigo-600"
          />
          Show deleted courses
        </label>
        {hasFilters && (
          <button type="button" onClick={clearFilters} className="text-sm font-medium text-indigo-600 hover:text-indigo-500 transition-colors">
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
