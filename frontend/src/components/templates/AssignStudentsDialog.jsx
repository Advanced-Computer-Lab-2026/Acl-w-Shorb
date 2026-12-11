// Req 30: assign or reassign normal students to one tutorial of a published template (a study group).
// A normal student has the same tutorial number in every course, so the coordinator first picks the
// tutorial. The list shows the normal students of the same major and semester and where each is now;
// picking one from another group or tutorial moves them. Their schedule becomes that tutorial's timetable.
import { useEffect, useState } from 'react';
import {
  Search, Loader2, UsersRound, RotateCw, AlertCircle, ArrowRight, CheckCircle2,
} from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import ProblemAlert from '../ui/ProblemAlert';
import { controlClass, fieldLabelClass } from '../ui/oxford';
import { StatusText } from '../requests/RequestList';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import { tutorialName } from './templateForm';

// Is the student already in this group's chosen tutorial?
const inTutorial = (s, tutorial) => s.inThisGroup && (s.currentGroup?.tutorialNumber ?? null) === (tutorial ?? null);

// Why a student cannot be picked, or null. Moving a student with an open swap request is refused by the backend.
const blockedReason = (s, tutorial) => {
  if (inTutorial(s, tutorial)) return `Already in ${tutorialName(tutorial).toLowerCase()}`;
  if (s.currentGroup && s.hasOpenSwapRequest) return 'Has an open swap request';
  return null;
};

function CurrentGroup({ student, tutorial }) {
  if (inTutorial(student, tutorial)) return <span className="text-sm"><StatusText status="published" label={`In ${tutorialName(tutorial).toLowerCase()}`} /></span>;
  if (!student.currentGroup) return <span className="text-sm"><StatusText status="withdrawn" label="Not assigned yet" /></span>;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      <span className="inline-flex items-center gap-1.5"><ArrowRight aria-hidden="true" className="h-4 w-4" />Moves from {student.currentGroup.name}</span>
      {student.hasOpenSwapRequest && <span className="font-semibold text-maroon">Open swap request</span>}
    </span>
  );
}

export default function AssignStudentsDialog({ template, onClose, onAssigned }) {
  const tutorials = template.tutorials.filter((t) => t.number != null);
  const [tutorial, setTutorial] = useState(() => (tutorials.length === 1 ? tutorials[0].number : null));
  const needsTutorial = tutorials.length > 0;
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState({ key: null, students: [], truncated: false, error: null });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(() => new Map()); // studentId -> student
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);

  // Search is applied 300 ms after the last key stroke.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const key = `${query}#${attempt}`;
  useEffect(() => {
    let cancelled = false;
    scheduleGroupApi.candidates(template.id, query)
      .then(({ students, truncated }) => { if (!cancelled) setResult({ key, students, truncated, error: null }); })
      .catch((err) => { if (!cancelled) setResult({ key, students: [], truncated: false, error: errorMessage(err, 'Could not load the students.') }); });
    return () => { cancelled = true; };
  }, [template.id, query, key]);
  const loading = result.key !== key;

  const toggle = (student) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(student.studentId)) next.delete(student.studentId); else next.set(student.studentId, student);
      return next;
    });
  };

  // Students already in the chosen tutorial cannot be picked again.
  const pickTutorial = (n) => {
    setTutorial(n);
    setSelected((prev) => new Map([...prev].filter(([, s]) => !inTutorial(s, n))));
  };
  const moving = [...selected.values()].filter((s) => s.currentGroup).length;

  const submit = async () => {
    if (!selected.size || (needsTutorial && !tutorial)) return;
    setSaving(true);
    setProblem(null);
    try {
      const { message } = await scheduleGroupApi.assignStudents(template.id, [...selected.keys()], tutorial ?? undefined);
      await onAssigned(message);
    } catch (err) {
      setProblem(toProblem(err, 'Could not assign the students.'));
      setSaving(false);
    }
  };

  let list;
  if (result.error && !loading) {
    list = (
      <div className="space-y-3">
        <Alert icon={AlertCircle}>{result.error}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </div>
    );
  } else if (loading && !result.key) {
    list = <p className="flex items-center justify-center gap-2 py-10 text-muted"><Loader2 className="h-5 w-5 animate-spin" /> Loading students...</p>;
  } else if (!result.students.length) {
    list = (
      <div className="border-y border-rule py-10 text-center">
        <UsersRound className="mx-auto h-8 w-8 text-muted/60" />
        <p className="mt-2 font-semibold text-ink">{query ? 'No students match this search' : `No normal ${template.major} ${template.semester} students`}</p>
        <p className="text-sm text-muted">Only active normal students of this major and semester can join this group.</p>
      </div>
    );
  } else {
    list = (
      <ul className={`divide-y divide-rule border-y border-rule transition-opacity ${loading ? 'opacity-60' : ''}`}>
        {result.students.map((s) => {
          const reason = blockedReason(s, tutorial);
          const checked = selected.has(s.studentId);
          return (
            <li key={s.id}>
              <label className={`flex items-start gap-3 border-l-4 px-3 py-3 ${checked ? 'border-l-indigo-600' : 'border-l-transparent'} ${reason ? 'cursor-not-allowed bg-canvas' : 'cursor-pointer hover:bg-canvas'} ${checked ? 'bg-canvas' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={Boolean(reason) || saving}
                  onChange={() => toggle(s)}
                  aria-label={`Select ${s.fullName}`}
                  className="mt-1 h-4 w-4 cursor-pointer accent-indigo-600 disabled:cursor-not-allowed"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{s.fullName} <span className="font-normal text-muted">· {s.studentId}</span></span>
                    <CurrentGroup student={s} tutorial={tutorial} />
                  </span>
                  <span className="block text-sm text-muted [overflow-wrap:anywhere]">{s.email}</span>
                  {s.passedCourses?.length > 0 && <span className="block text-sm text-ink">Already passed {s.passedCourses.join(', ')}: left out of their schedule.</span>}
                  {reason && !inTutorial(s, tutorial) && <span className="block text-xs text-maroon">{reason}: it must be completed, withdrawn or expire before the student can move.</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Dialog
      open
      size="xl"
      title={`Assign students to ${template.label}`}
      appearance="record"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" icon={UsersRound} disabled={!selected.size || (needsTutorial && !tutorial)} loading={saving} loadingText="Assigning...">
            {selected.size
              ? `Assign ${selected.size} student${selected.size === 1 ? '' : 's'}${tutorial ? ` to ${tutorialName(tutorial).toLowerCase()}` : ''}`
              : 'Assign students'}
          </Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />
      {needsTutorial && (
        <fieldset>
          <legend className={fieldLabelClass}>Tutorial</legend>
          <div className="mt-2 flex flex-wrap border-l border-t border-rule" role="radiogroup" aria-label="Tutorial">
            {tutorials.map((t) => {
              const active = tutorial === t.number;
              const full = t.seatsLeft === 0;
              return (
                <label
                  key={t.number}
                  // Ring on keyboard focus only: the dialog focuses the first tutorial on open, which must not look chosen.
                  className={`flex min-h-11 min-w-36 flex-1 cursor-pointer flex-col border-b border-r border-rule border-l-4 px-3 py-2 text-sm text-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-indigo-600 ${
                    active ? 'border-l-indigo-600 bg-canvas' : 'border-l-transparent bg-white hover:bg-canvas'
                  }`}
                >
                  <input type="radio" name="tutorial" value={t.number} checked={active} onChange={() => pickTutorial(t.number)} disabled={saving} className="sr-only" />
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {active && <CheckCircle2 aria-hidden="true" className="h-4 w-4" />}
                    {tutorialName(t.number)}
                  </span>
                  <span className={`text-xs ${full ? 'font-semibold text-maroon' : 'text-muted'}`}>
                    {t.seatsLeft == null ? '' : full ? 'Full' : `${t.seatsLeft} seat${t.seatsLeft === 1 ? '' : 's'} left`}
                  </span>
                </label>
              );
            })}
          </div>
          {!tutorial && <p className="mt-2 text-sm font-semibold text-maroon">Choose a tutorial first.</p>}
        </fieldset>
      )}
      {/* Students: their own section under the tutorial choice, with a thin rule between the two. */}
      <section aria-labelledby="assign-students-heading" className={`space-y-3 ${needsTutorial ? 'border-t border-rule pt-5' : ''}`}>
        <h3 id="assign-students-heading" className={fieldLabelClass}>Students</h3>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, student ID or email"
            aria-label="Search students"
            className={`${controlClass()} pl-9`}
          />
        </div>
        {result.truncated && <Alert variant="notice">Showing the first 200 matches. Search to narrow the list.</Alert>}
        {moving > 0 && (
          <Alert variant="warning" icon={ArrowRight}>
            {moving} selected student{moving === 1 ? ' is' : 's are'} in another group or tutorial and will be reassigned. Their schedule is replaced by {tutorial ? tutorialName(tutorial).toLowerCase() : 'the chosen tutorial'}&apos;s timetable.
          </Alert>
        )}
        {list}
      </section>
    </Dialog>
  );
}
