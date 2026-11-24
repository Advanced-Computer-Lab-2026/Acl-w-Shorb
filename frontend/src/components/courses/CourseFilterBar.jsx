// Search box and filters above the course catalogue. Display only: values come from useCourseCatalogue().
import { Search } from 'lucide-react';
import FilterBar from '../ui/FilterBar';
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
    <FilterBar
      label="Course filters"
      search={<TextField appearance="filter" label="Search" icon={Search} type="search" value={searchText} onChange={setSearchText} placeholder="Code or name, e.g. CSEN 301" />}
      onClear={hasFilters ? clearFilters : undefined}
      secondaryControls={(
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={filters.includeArchived === 'true'}
            onChange={(e) => setFilter('includeArchived', e.target.checked ? 'true' : '')}
            className="h-4 w-4 accent-[#121752]"
          />
          Show deleted courses
        </label>
      )}
    >
      <SelectField appearance="filter" label="Type" value={filters.courseType} onChange={(v) => setFilter('courseType', v)} options={toOptions(COURSE_TYPE_LABELS)} placeholder="All types" />
      <SelectField appearance="filter" label="Major" value={filters.major} onChange={(v) => setFilter('major', v)} options={MAJOR_OPTIONS} placeholder="Any major" />
      <SelectField appearance="filter" label="Semester" value={filters.semester} onChange={(v) => setFilter('semester', v)} options={SEMESTER_OPTIONS} placeholder="Any semester" />
      <SelectField appearance="filter" label="Season" value={filters.season} onChange={(v) => setFilter('season', v)} options={toOptions(SEASON_LABELS)} placeholder="Any season" />
    </FilterBar>
  );
}
