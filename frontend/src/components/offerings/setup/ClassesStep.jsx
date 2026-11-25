// Steps 4-6, Req 22 / 25 / 26: the lecture, tutorial or lab groups of the offering. The groups are listed
// in a table; adding, duplicating and editing happen in a form right below it, deleting asks first.
// Moving to another step with a finished form saves it first (the page calls save() through `ref`).
import { useImperativeHandle, useRef, useState } from 'react';
import { CopyPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { courseOfferingApi } from '../../../api/courseOfferingApi';
import { toProblem } from '../../../utils/errorMessage';
import ConfirmDialog from '../../ui/ConfirmDialog';
import { ProblemText } from '../../ui/ProblemAlert';
import ClassTable from '../ClassTable';
import ClassForm from './ClassForm';
import {
  SLOT_TYPE_LABELS, SLOT_TYPE_PLURALS, hoursText, requiredMeetings, slotName,
} from '../../../constants/courseOfferings';
import { secondaryButtonClass } from '../../ui/oxford';
import { StepHeading } from '../../ui/StepRail';

const iconButton = 'inline-grid size-9 place-items-center rounded-sm text-muted transition-colors hover:bg-indigo-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600';

export default function ClassesStep({
  ref, offering, type, readOnly, onSaved, onError,
}) {
  const slots = offering.sections.filter((s) => s.type === type);
  const [form, setForm] = useState(() => (slots.length || readOnly ? null : { mode: 'add' })); // { mode, slot? }
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [deleteState, setDeleteState] = useState({ loading: false, problem: null });
  const formRef = useRef(null);

  const label = SLOT_TYPE_LABELS[type].toLowerCase();
  const hours = offering.course.contactHours?.[type] || 0;
  const meetings = requiredMeetings(offering.course, type);
  const missing = offering.missingComponents.includes(type);

  useImperativeHandle(ref, () => ({
    isDirty: () => Boolean(form && formRef.current?.isDirty()),
    save: () => formRef.current?.save() ?? Promise.resolve(true),
  }));

  const open = (next) => { setNotice(''); setForm(next); setFormKey((k) => k + 1); };

  const remove = async () => {
    setDeleteState({ loading: true, problem: null });
    try {
      await courseOfferingApi.deleteSlot(offering._id, deleting._id);
      await onSaved();
      setNotice(`${slotName(deleting)} deleted.`);
      if (form?.slot?._id === deleting._id) setForm(null);
      setDeleting(null);
      setDeleteState({ loading: false, problem: null });
    } catch (err) {
      setDeleteState({ loading: false, problem: toProblem(err, 'Could not delete the group.') });
      onError?.();
    }
  };

  return (
    <div className="space-y-8">
      <StepHeading title={SLOT_TYPE_PLURALS[type]}>
        {hours
          ? `${offering.courseCode} has ${hoursText(hours)} of ${label}s a week, so each group meets ${meetings === 1 ? 'once' : `${meetings} times`}. Add a group for every ${label} that runs.`
          : `${offering.courseCode} has no ${label} hours in the catalogue.`}
      </StepHeading>

      {notice && <p role="status" className="font-semibold text-emerald-800">{notice}</p>}

      {slots.length > 0 ? (
        <ClassTable
          caption={`${SLOT_TYPE_PLURALS[type]} of ${offering.courseCode}`}
          slots={slots}
          offering={offering}
          highlightId={form?.slot?._id}
          actions={readOnly ? null : (slot) => (
            <>
              <button type="button" onClick={() => open({ mode: 'edit', slot })} aria-label={`Edit ${slotName(slot)}`} title="Edit" className={iconButton}><Pencil aria-hidden="true" className="h-4 w-4" /></button>
              <button type="button" onClick={() => open({ mode: 'copy', slot })} aria-label={`Duplicate ${slotName(slot)}`} title="Duplicate" className={iconButton}><CopyPlus aria-hidden="true" className="h-4 w-4" /></button>
              <button type="button" onClick={() => { setNotice(''); setDeleting(slot); }} aria-label={`Delete ${slotName(slot)}`} title={slot.assignedCount ? 'Students are assigned to this group' : 'Delete'} className={`${iconButton} hover:text-maroon`}><Trash2 aria-hidden="true" className="h-4 w-4" /></button>
            </>
          )}
        />
      ) : !form && (
        <p className={missing ? 'font-semibold text-maroon' : 'text-muted'}>
          No {label}s yet.{missing ? ` ${offering.courseCode} needs at least one before it can be published.` : ''}
        </p>
      )}

      {!readOnly && hours > 0 && (form ? (
        <ClassForm
          key={formKey}
          ref={formRef}
          offering={offering}
          type={type}
          slot={form.mode === 'edit' ? form.slot : undefined}
          template={form.mode === 'copy' ? form.slot : undefined}
          onSaved={async ({ keepOpen }) => {
            await onSaved();
            if (!keepOpen) {
              if (form.mode === 'edit') setNotice(`${slotName(form.slot)} saved.`);
              setForm(null);
            }
          }}
          onClose={() => setForm(null)}
          onError={onError}
        />
      ) : (
        <button type="button" onClick={() => open({ mode: 'add' })} className={secondaryButtonClass}>
          <Plus aria-hidden="true" className="h-4 w-4" />Add {slots.length ? 'another' : 'a'} {label}
        </button>
      ))}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={deleting ? `Delete ${slotName(deleting)}?` : ''}
        confirmLabel="Delete"
        loading={deleteState.loading}
        error={deleteState.problem && <ProblemText problem={deleteState.problem} />}
        onConfirm={remove}
        onCancel={() => { setDeleting(null); setDeleteState({ loading: false, problem: null }); }}
      >
        Not possible while students are in it or a schedule uses it.
      </ConfirmDialog>
    </div>
  );
}
