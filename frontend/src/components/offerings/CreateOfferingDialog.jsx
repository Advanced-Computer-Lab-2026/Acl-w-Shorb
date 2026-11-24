// Req 22: create a course offering for the selected term. It starts as an unpublished draft.
// Only the course is chosen here; eligible groups come from the catalogue placements, and the
// instructors are added together with the slots on the offering's page.
import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, RotateCw, Check } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import ProblemAlert from '../ui/ProblemAlert';
import EligibleGroupsEditor from './EligibleGroupsEditor';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import { SLOT_TYPES, SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import { inputClass } from './fieldStyles';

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
  const [groups, setGroups] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);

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

  // Courses that can still be offered come first.
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = q
      ? catalogue.courses.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      : catalogue.courses;
    return [...found].sort((a, b) => Number(catalogue.offered.has(a._id)) - Number(catalogue.offered.has(b._id)));
  }, [catalogue, query]);

  const pick = (c) => {
    setCourse(c);
    setGroups(placementsOf(c));
    setError('');
  };

  const submit = async () => {
    if (!course) { setError('Choose a course.'); return; }
    setSaving(true);
    setProblem(null);
    try {
      const { offering } = await courseOfferingApi.create({
        term: term._id, course: course._id, instructors: [], eligibleGroups: groups,
      });
      onCreated(offering);
    } catch (err) {
      setProblem(toProblem(err, 'Could not create the offering.'));
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      title="Offer a course"
      description={term.name}
      size="lg"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} loadingText="Creating…" disabled={!course}>
            {course ? `Offer ${course.code}` : 'Offer course'}
          </Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />

      <div className="space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the catalogue"
            aria-label="Search the course catalogue"
            className={`${inputClass(error)} pl-9`}
          />
        </div>

        <div className={`max-h-72 min-h-[7rem] overflow-y-auto rounded-xl border ${error ? 'border-red-300' : 'border-gray-200'}`}>
          {catalogue.loading && (
            <p role="status" className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" /> Loading catalogue…
            </p>
          )}
          {!catalogue.loading && catalogue.error && (
            <div className="space-y-3 p-4 text-sm">
              <p role="alert" className="text-red-700">{catalogue.error}</p>
              <Button size="sm" variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>
            </div>
          )}
          {!catalogue.loading && !catalogue.error && matches.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-gray-500">
              {catalogue.courses.length ? `Nothing matches “${query.trim()}”.` : `No catalogue course is offered in ${term.season}.`}
            </p>
          )}
          {!catalogue.loading && !catalogue.error && matches.length > 0 && (
            <ul className="divide-y divide-gray-100" role="radiogroup" aria-label="Catalogue courses">
              {matches.map((c) => {
                const taken = catalogue.offered.has(c._id);
                const selected = course?._id === c._id;
                return (
                  <li key={c._id}>
                    <label className={`flex items-center gap-3 px-4 py-2.5 transition-colors focus-within:bg-indigo-50 ${
                      taken ? 'cursor-not-allowed' : selected ? 'cursor-pointer bg-indigo-50' : 'cursor-pointer hover:bg-gray-50'
                    }`}
                    >
                      <input type="radio" name="course" value={c._id} checked={selected} disabled={taken} onChange={() => pick(c)} className="sr-only" />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${taken ? 'text-gray-400' : 'text-gray-900'}`}>
                          <span className="font-semibold">{c.code}</span> {c.name}
                        </span>
                        <span className="block text-xs text-gray-500">{taken ? 'Already offered this term' : `${c.creditHours} credit hours · ${hoursText(c) || 'no class hours'}`}</span>
                      </span>
                      <Check className={`h-5 w-5 shrink-0 text-indigo-600 ${selected ? '' : 'invisible'}`} aria-hidden="true" />
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {course && (
        <div className="border-t border-gray-100 pt-5 animate-fade-in">
          <EligibleGroupsEditor value={groups} onChange={setGroups} legend={`Who takes ${course.code}`} />
        </div>
      )}
    </Dialog>
  );
}
