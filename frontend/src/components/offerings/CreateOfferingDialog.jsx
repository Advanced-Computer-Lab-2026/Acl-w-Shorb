// Req 22: create a course offering for the selected term. It starts as an unpublished draft;
// its lecture, tutorial and lab slots are added on the offering's page right after.
import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, CalendarRange, RotateCw, AlertCircle } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Alert from '../ui/Alert';
import ProblemAlert from '../ui/ProblemAlert';
import InstructorsEditor from './InstructorsEditor';
import EligibleGroupsEditor from './EligibleGroupsEditor';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import useInstructorAccounts from '../../hooks/useInstructorAccounts';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import { validateInstructors, instructorsPayload } from './offeringForm';
import { SLOT_TYPES, SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import { inputClass, labelClass } from './fieldStyles';

const hoursText = (course) => SLOT_TYPES
  .filter((t) => course.contactHours?.[t] > 0)
  .map((t) => `${SLOT_TYPE_LABELS[t]} ${course.contactHours[t]}h`)
  .join(' · ');

const placementsOf = (course) => (course.placements || []).map((p) => ({ major: p.major, semester: p.semester }));

export default function CreateOfferingDialog({ term, onClose, onCreated }) {
  const [catalogue, setCatalogue] = useState({ courses: [], offered: new Set(), loading: true, error: null });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [course, setCourse] = useState(null);
  const [instructors, setInstructors] = useState([]);
  const [groups, setGroups] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const accounts = useInstructorAccounts();

  // Active catalogue courses offered in this term's season, and which already have an offering here.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      courseOfferingApi.listCatalogue({ season: term.season }),
      courseOfferingApi.list({ term: term._id }),
    ]).then(([courses, { offerings }]) => {
      if (cancelled) return;
      setCatalogue({ courses, offered: new Set(offerings.map((o) => o.course?._id ?? o.course)), loading: false, error: null });
    }).catch((err) => {
      if (!cancelled) setCatalogue((c) => ({ ...c, loading: false, error: errorMessage(err, 'Could not load the course catalogue.') }));
    });
    return () => { cancelled = true; };
  }, [term._id, term.season, attempt]);

  const retry = () => {
    setCatalogue((c) => ({ ...c, loading: true, error: null }));
    setAttempt((n) => n + 1);
  };

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalogue.courses;
    return catalogue.courses.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
  }, [catalogue.courses, query]);

  const pick = (c) => {
    setCourse(c);
    setGroups(placementsOf(c));
    setErrors((e) => ({ ...e, course: undefined }));
  };

  const submit = async () => {
    const instructorErrors = validateInstructors(instructors);
    const next = { course: course ? undefined : 'Choose a course from the catalogue', instructors: instructorErrors };
    setErrors(next);
    if (next.course || Object.keys(instructorErrors).length) return;

    setSaving(true);
    setProblem(null);
    try {
      const { offering, message } = await courseOfferingApi.create({
        term: term._id, course: course._id, instructors: instructorsPayload(instructors), eligibleGroups: groups,
      });
      onCreated(offering, message);
    } catch (err) {
      setProblem(toProblem(err, 'Could not create the offering.'));
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      title="New course offering"
      description={`Offer a catalogue course in ${term.name}. It is saved as an unpublished draft; you add its lecture, tutorial and lab slots next.`}
      size="xl"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} loadingText="Creating..." disabled={catalogue.loading}>Create offering</Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />

      <div className="flex items-center gap-2 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
        <CalendarRange className="h-4 w-4 shrink-0" />
        <span>Academic term: <span className="font-semibold">{term.name}</span></span>
      </div>

      <fieldset className="space-y-3">
        <legend className={labelClass}>Course</legend>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by course code or name"
            aria-label="Search the course catalogue"
            className={`${inputClass(errors.course)} pl-9`}
          />
        </div>

        <div className={`max-h-64 overflow-y-auto rounded-xl border ${errors.course ? 'border-red-300' : 'border-gray-200'}`}>
          {catalogue.loading && (
            <p className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading the course catalogue...
            </p>
          )}
          {!catalogue.loading && catalogue.error && (
            <div className="space-y-3 p-4">
              <Alert icon={AlertCircle}>{catalogue.error}</Alert>
              <Button variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>
            </div>
          )}
          {!catalogue.loading && !catalogue.error && matches.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-gray-500">
              {catalogue.courses.length
                ? `No course matches "${query.trim()}".`
                : `No active catalogue course is offered in the ${term.season} season.`}
            </p>
          )}
          {!catalogue.loading && !catalogue.error && matches.length > 0 && (
            <ul className="divide-y divide-gray-100" role="radiogroup" aria-label="Catalogue courses">
              {matches.map((c) => {
                const taken = catalogue.offered.has(c._id);
                const selected = course?._id === c._id;
                return (
                  <li key={c._id}>
                    <label
                      className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                        taken ? 'cursor-not-allowed bg-gray-50' : selected ? 'cursor-pointer bg-indigo-50' : 'cursor-pointer hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="course"
                        value={c._id}
                        checked={selected}
                        disabled={taken}
                        onChange={() => pick(c)}
                        className="h-4 w-4 shrink-0 accent-indigo-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-semibold ${taken ? 'text-gray-500' : 'text-gray-900'}`}>
                          {c.code}
                          <span className="font-normal"> {c.name}</span>
                        </span>
                        <span className="block text-xs text-gray-500">{c.creditHours} credit hours · {hoursText(c)}</span>
                      </span>
                      {taken && <Badge>Already offered</Badge>}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {errors.course && <p className="text-sm text-red-600">{errors.course}</p>}
      </fieldset>

      {course && (
        <div className="space-y-6 animate-fade-in">
          <InstructorsEditor value={instructors} onChange={setInstructors} errors={errors.instructors} accounts={accounts} />
          <div className="space-y-2">
            <EligibleGroupsEditor value={groups} onChange={setGroups} />
            <p className="text-sm text-gray-500">Filled in from {course.code}&apos;s catalogue placements. Adjust them if this term differs.</p>
          </div>
        </div>
      )}
    </Dialog>
  );
}
