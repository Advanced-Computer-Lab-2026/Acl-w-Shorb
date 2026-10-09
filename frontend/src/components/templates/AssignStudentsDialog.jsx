// Req 30: assign or reassign normal students to a published template. The list shows the normal
// students of the same major and semester and the group each is in now; picking one from another
// group moves them. Each student's schedule is created (or replaced) from this template.
import { useEffect, useState } from 'react';
import {
  Search, Loader2, UsersRound, RotateCw, AlertCircle, ArrowRight, ArrowLeftRight, CheckCircle2,
} from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Alert from '../ui/Alert';
import ProblemAlert from '../ui/ProblemAlert';
import { inputClass } from '../offerings/fieldStyles';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';

// Why a student cannot be picked, or null. Moving a student with an open swap request is refused by the backend.
const blockedReason = (s) => {
  if (s.inThisGroup) return 'Already in this group';
  if (s.currentGroup && s.hasOpenSwapRequest) return 'Has an open swap request';
  return null;
};

function CurrentGroup({ student }) {
  if (student.inThisGroup) return <Badge color="green" icon={CheckCircle2}>In this group</Badge>;
  if (!student.currentGroup) return <Badge color="gray">Not assigned yet</Badge>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge color="amber" icon={ArrowRight}>Moves from {student.currentGroup.name}</Badge>
      {student.hasOpenSwapRequest && <Badge color="red" icon={ArrowLeftRight}>Open swap request</Badge>}
    </span>
  );
}

export default function AssignStudentsDialog({ template, onClose, onAssigned }) {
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

  const moving = [...selected.values()].filter((s) => s.currentGroup).length;

  const submit = async () => {
    if (!selected.size) return;
    setSaving(true);
    setProblem(null);
    try {
      const { message } = await scheduleGroupApi.assignStudents(template.id, [...selected.keys()]);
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
    list = <p className="flex items-center justify-center gap-2 py-10 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading students...</p>;
  } else if (!result.students.length) {
    list = (
      <div className="rounded-xl border border-dashed border-gray-300 py-10 text-center">
        <UsersRound className="mx-auto h-8 w-8 text-gray-300" />
        <p className="mt-2 font-semibold text-gray-900">{query ? 'No students match this search' : `No normal ${template.major} ${template.semester} students`}</p>
        <p className="text-sm text-gray-500">Only active normal students of this major and semester can join this group.</p>
      </div>
    );
  } else {
    list = (
      <ul className={`divide-y divide-gray-100 rounded-xl border border-gray-200 transition-opacity ${loading ? 'opacity-60' : ''}`}>
        {result.students.map((s) => {
          const reason = blockedReason(s);
          const checked = selected.has(s.studentId);
          return (
            <li key={s.id}>
              <label className={`flex items-start gap-3 px-4 py-3 ${reason ? 'cursor-not-allowed bg-gray-50' : 'cursor-pointer hover:bg-gray-50'} ${checked ? 'bg-indigo-50/60' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={Boolean(reason) || saving}
                  onChange={() => toggle(s)}
                  aria-label={`Select ${s.fullName}`}
                  className="mt-1 h-4 w-4 cursor-pointer rounded accent-indigo-600 disabled:cursor-not-allowed"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-gray-900">{s.fullName} <span className="font-normal text-gray-500">· {s.studentId}</span></span>
                    <CurrentGroup student={s} />
                  </span>
                  <span className="block text-sm text-gray-500 [overflow-wrap:anywhere]">{s.email}</span>
                  {reason && !s.inThisGroup && <span className="block text-xs text-red-600">{reason}: it must be completed, withdrawn or expire before the student can move.</span>}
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
      description={`Normal ${template.major} semester ${template.semester} students. Each one gets this template's timetable as their schedule.`}
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" icon={UsersRound} disabled={!selected.size} loading={saving} loadingText="Assigning...">
            {selected.size ? `Assign ${selected.size} student${selected.size === 1 ? '' : 's'}` : 'Assign students'}
          </Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, student ID or email"
          aria-label="Search students"
          className={`${inputClass()} pl-9`}
        />
      </div>
      {result.truncated && <Alert variant="notice">Showing the first 200 matches. Search to narrow the list.</Alert>}
      {moving > 0 && (
        <Alert variant="warning" icon={ArrowRight}>
          {moving} selected student{moving === 1 ? ' is' : 's are'} in another group and will be reassigned. Their schedule is replaced by this template.
        </Alert>
      )}
      {list}
    </Dialog>
  );
}
