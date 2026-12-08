// Sprint 3 B5 (Bachleor.md): the student's proposal form, for a new proposal or for editing a pending one.
// Same fields and rules as the backend (bachelorRules.proposalFieldProblems), so most mistakes show before sending.
import { useId, useState } from 'react';
import { RecordRow, RecordSheet } from '../requests/RequestReview';
import { ProblemText } from '../ui/ProblemAlert';
import { SelectField, TextField } from '../ui/FormFields';
import { controlClass, fieldLabelClass, primaryButtonClass, textLinkClass } from '../ui/oxford';
import { toProblem } from '../../utils/errorMessage';

import {
  FIELD_OF, needsPartner, proposalBody, validateProposal as validate,
} from './proposalValues';

const formName = (field) => Object.keys(FIELD_OF).find((k) => FIELD_OF[k] === field) || field;

function LongText({ label, hint, value, onChange, error, max, rows }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={fieldLabelClass}>{label}</label>
      <textarea
        id={id}
        rows={rows}
        maxLength={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint`}
        className={`${controlClass(Boolean(error))} resize-y py-2.5 leading-6`}
      />
      <p id={`${id}-hint`} className={`text-sm ${error ? 'text-maroon' : 'text-muted'}`}>{error || `${hint} ${value.trim().length}/${max}`}</p>
    </div>
  );
}

/** onSubmit(body) must return a promise; on failure its error's field details are shown next to the fields. */
export default function ProposalForm({ initial, options, submitLabel, onSubmit, onCancel }) {
  const L = options.limits;
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (name) => (value) => { setValues((v) => ({ ...v, [name]: value })); setErrors((e) => ({ ...e, [name]: undefined })); };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const found = validate(values, L);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    try {
      await onSubmit(proposalBody(values));
    } catch (err) {
      const details = err.response?.data?.details;
      if (Array.isArray(details)) setErrors(Object.fromEntries(details.filter((d) => d.field).map((d) => [formName(d.field), d.message])));
      setProblem(toProblem(err, 'Your proposal could not be sent.'));
      setBusy(false);
    }
  };

  const people = (list) => list.map((p) => ({ value: String(p.id), label: `${p.fullName}${p.department ? ` (${p.department})` : ''}` }));
  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {problem && <div role="alert" className="text-maroon"><ProblemText problem={problem} /></div>}
      <RecordSheet alignTop>
        <RecordRow label="Your idea">
          <div className="max-w-3xl space-y-4">
            <TextField appearance="portal" label="Title" value={values.title} onChange={set('title')} error={errors.title} maxLength={L.TITLE_MAX} />
            <LongText label="Description" hint="What you will build or study, and how you will evaluate it." value={values.description} onChange={set('description')} error={errors.description} max={L.DESCRIPTION_MAX} rows={5} />
          </div>
        </RecordRow>
        <RecordRow label="Supervision">
          <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
            <SelectField appearance="portal" label="Preferred supervisor (doctor)" value={values.supervisorId} onChange={set('supervisorId')} options={people(options.doctors)} placeholder="Choose a doctor" error={errors.supervisorId} hint="Talk to them before you propose." />
            <SelectField appearance="portal" label="Co-supervisor (TA, optional)" value={values.coSupervisorId} onChange={set('coSupervisorId')} options={people(options.tas)} placeholder="None" error={errors.coSupervisorId} />
          </div>
        </RecordRow>
        <RecordRow label="Kind">
          <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
            <SelectField appearance="portal" label="Type" value={values.type} onChange={set('type')} options={options.types} placeholder="Choose a type" error={errors.type} />
            <SelectField appearance="portal" label="Location" value={values.location} onChange={set('location')} options={options.locations} error={errors.location} />
            <TextField appearance="portal" label={needsPartner(values) ? 'Partner company' : 'Partner company (optional)'} value={values.partner} onChange={set('partner')} error={errors.partner} maxLength={L.PARTNER_MAX} hint={needsPartner(values) ? 'Required for industry and company projects.' : null} />
            <TextField appearance="portal" label="Skills (optional)" value={values.skills} onChange={set('skills')} error={errors.skills} hint="Separate them with commas." />
          </div>
        </RecordRow>
        <RecordRow label="Motivation">
          <div className="max-w-3xl">
            <LongText label="Why this topic, and why you?" hint="Your experience and interest in it." value={values.motivation} onChange={set('motivation')} error={errors.motivation} max={L.MOTIVATION_MAX} rows={4} />
          </div>
        </RecordRow>
      </RecordSheet>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        {onCancel && <button type="button" onClick={onCancel} disabled={busy} className={textLinkClass}>Cancel</button>}
        <button type="submit" disabled={busy} className={primaryButtonClass}>{busy ? 'Sending…' : submitLabel}</button>
      </div>
    </form>
  );
}
