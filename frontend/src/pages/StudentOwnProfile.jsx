import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { labelFor, STUDENT_TYPES } from '../constants/student';
import './RecordView.css';
import './StudentOwnProfile.css';

const FACULTY_LABELS = { MET: 'Media Engineering and Technology' };
const MAJOR_LABELS = {
  CS: 'Computer Science and Engineering',
  DMET: 'Digital Media Engineering and Technology',
  UNDECLARED: 'Undeclared',
};
const ENROLLMENT_LABELS = { active: 'Enrolled', inactive: 'Inactive' };
const STANDING_LABELS = { good: 'Good standing', probation: 'On probation' };
const NOT_AVAILABLE = <span className="record-muted">Not available</span>;

function profileLabel(labels, value) {
  return value ? labelFor(labels, value) : NOT_AVAILABLE;
}

function ProfileFact({ label, children }) {
  return <div className="student-profile-fact">
    <dt>{label}</dt>
    <dd>{children ?? NOT_AVAILABLE}</dd>
  </div>;
}

function Email({ address }) {
  return address ? <a href={`mailto:${address}`}>{address}</a> : NOT_AVAILABLE;
}

function Gpa({ value }) {
  const [visible, setVisible] = useState(false);
  const valueId = useId();
  if (!Number.isFinite(value)) return NOT_AVAILABLE;

  const Icon = visible ? EyeOff : Eye;
  const action = visible ? 'Hide GPA' : 'Show GPA';
  return <span className="student-profile-gpa">
    <span id={valueId} className={`student-profile-gpa-value${visible ? '' : ' is-hidden'}`} aria-live="polite">
      {visible ? value.toFixed(2) : <><span aria-hidden="true">–</span><span className="sr-only">GPA hidden</span></>}
    </span>
    <button type="button" aria-label={action} aria-controls={valueId} title={action}
      onClick={() => setVisible((shown) => !shown)}>
      <Icon size={18} aria-hidden="true" />
    </button>
  </span>;
}

function AdvisorContact({ advisor }) {
  const [copyStatus, setCopyStatus] = useState('');
  const resetCopyStatus = useRef(null);
  useEffect(() => () => clearTimeout(resetCopyStatus.current), []);

  async function copyEmail() {
    clearTimeout(resetCopyStatus.current);
    try {
      await navigator.clipboard.writeText(advisor.email);
      setCopyStatus('Email copied');
      resetCopyStatus.current = setTimeout(() => setCopyStatus(''), 2000);
    } catch {
      setCopyStatus('Could not copy email');
    }
  }

  return <section className="record-view student-profile-advisor" aria-labelledby="student-profile-advisor">
    <h2 id="student-profile-advisor">My advisor</h2>
    {advisor ? <>
      <p className="student-profile-advisor-name">{advisor.fullName || NOT_AVAILABLE}</p>
      {advisor.email && <div className="student-profile-advisor-email">
        <a className="record-action" href={`mailto:${advisor.email}`}>{advisor.email}</a>
        <button className="student-profile-copy-email" type="button" title={copyStatus || 'Copy advisor email'}
          aria-label="Copy advisor email" onClick={copyEmail}>
          {copyStatus === 'Email copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        </button>
        <span role="status" className={copyStatus === 'Could not copy email' ? 'record-error' : 'sr-only'}>{copyStatus}</span>
      </div>}
    </> : <p>No advisor assigned yet.</p>}
  </section>;
}

export default function StudentOwnProfile({ profile, status }) {
  return <div className="student-profile-page">
    <article className="record-view student-profile">
    <header className="student-profile-header">
      <h1 className="record-title">My profile</h1>
    </header>
    {status}
    {profile && <>
      <div className="student-profile-split">
        <section className="student-profile-details" aria-labelledby="student-profile-details">
          <h2 className="record-heading" id="student-profile-details">Student details</h2>
          <dl>
            <ProfileFact label="Full name">{profile.fullName || NOT_AVAILABLE}</ProfileFact>
            <ProfileFact label="Student ID">{profile.studentId || NOT_AVAILABLE}</ProfileFact>
            <ProfileFact label="GUC email"><Email address={profile.email} /></ProfileFact>
            <ProfileFact label="Enrollment status">{profileLabel(ENROLLMENT_LABELS, profile.enrollmentStatus)}</ProfileFact>
          </dl>
        </section>
      <section className="student-profile-academic" aria-labelledby="student-profile-academic">
        <h2 className="record-heading" id="student-profile-academic">Academic summary</h2>
        <dl className="student-profile-metrics">
          <div>
            <dt>Cumulative GPA</dt>
            <dd><Gpa value={profile.gpa} /></dd>
          </div>
          <div>
            <dt>Completed credit hours</dt>
            <dd>{profile.completedCreditHours == null ? NOT_AVAILABLE : <>{profile.completedCreditHours} <small>credits</small></>}</dd>
          </div>
        </dl>
        <dl className="student-profile-academic-facts">
          <ProfileFact label="Faculty">{profileLabel(FACULTY_LABELS, profile.faculty)}</ProfileFact>
          <ProfileFact label="Major">{profileLabel(MAJOR_LABELS, profile.major)}</ProfileFact>
          <ProfileFact label="Current semester">{profile.currentSemester ? `Semester ${profile.currentSemester}` : NOT_AVAILABLE}</ProfileFact>
          <ProfileFact label="Academic standing">{profileLabel(STANDING_LABELS, profile.academicStanding)}</ProfileFact>
        </dl>
        {/* Req 54, 55: academic history is for advising students. */}
        {profile.studentType === STUDENT_TYPES.ADVISING && (
          <div className="student-profile-history">
            <Link className="record-action" to="/student/academic-history">View academic history <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        )}
      </section>
      </div>
    </>}
    </article>
    {profile?.studentType === STUDENT_TYPES.ADVISING && <AdvisorContact advisor={profile.assignedAdvisor} />}
  </div>;
}
