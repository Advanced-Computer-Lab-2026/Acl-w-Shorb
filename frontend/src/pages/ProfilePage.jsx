// Req 4: the signed-in user's own profile, as a ruled record sheet (same look as the review pages).
import { useCallback, useEffect, useMemo, useState } from 'react';
import useAuth from '../context/useAuth';
import { homeFor, ROLE_LABELS } from '../constants/roles';
import { userApi } from '../api/userApi';
import PageShell from '../components/PageShell';
import { Fact, Facts, RecordRow, RecordSheet } from '../components/requests/RequestReview';
import { StatusText } from '../components/requests/RequestList';
import { textLinkClass } from '../components/ui/oxford';
import errorMessage from '../utils/errorMessage';

// Frontend mirror of the backend's active account status.
const ACTIVE = 'active';
const NA = <span className="text-muted">Not available</span>;
const show = (value) => (value === undefined || value === null || value === '' ? NA : value);

function AccountStatus({ status }) {
  if (!status) return <span className="capitalize">unknown</span>;
  return <span className="capitalize"><StatusText status={status === ACTIVE ? 'approved' : 'withdrawn'} label={status} /></span>;
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    userApi.getMyProfile().then((data) => { if (!ignore) { setProfile(data); setError(''); } })
      .catch((err) => { if (!ignore) setError(errorMessage(err, 'Could not load profile.')); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [attempt]);
  const retry = useCallback(() => { setLoading(true); setError(''); setAttempt((value) => value + 1); }, []);

  const isStudent = profile?.role === 'student';
  const roleLabel = useMemo(() => ROLE_LABELS[profile?.role] || ROLE_LABELS[user?.role] || 'User', [profile?.role, user?.role]);

  return (
    <PageShell title="Profile" description="The account details the system already knows about you." backTo={homeFor(user)} backLabel="Back to home">
      {loading ? <p role="status" className="border-y border-rule py-6 text-muted">Loading your profile…</p>
        : error ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4">
            <p className="font-semibold text-maroon">{error}</p>
            <button type="button" onClick={retry} className={textLinkClass}>Try again</button>
          </div>
        ) : profile ? (
          <RecordSheet>
            <RecordRow label="Account">
              <Facts>
                <Fact label="Full name">{show(profile.fullName)}</Fact>
                <Fact label="GUC email"><span className="break-all">{show(profile.email)}</span></Fact>
                <Fact label="Role">{roleLabel}</Fact>
                <Fact label="Account status"><AccountStatus status={profile.accountStatus || user?.accountStatus} /></Fact>
              </Facts>
            </RecordRow>
            {isStudent ? (
              <>
                <RecordRow label="Academic">
                  <Facts>
                    <Fact label="Student ID"><span className="tabular-nums">{show(profile.studentId)}</span></Fact>
                    <Fact label="Student type"><span className="capitalize">{show(profile.studentType)}</span></Fact>
                    <Fact label="Faculty">{show(profile.faculty)}</Fact>
                    <Fact label="Major">{show(profile.major)}</Fact>
                    <Fact label="Current semester">{show(profile.currentSemester)}</Fact>
                    <Fact label="Enrollment status">{show(profile.enrollmentStatus)}</Fact>
                    <Fact label="Academic standing">{show(profile.academicStanding)}</Fact>
                    <Fact label="GPA">{show(profile.gpa)}</Fact>
                    <Fact label="Completed credit hours">{show(profile.completedCreditHours)}</Fact>
                  </Facts>
                </RecordRow>
                <RecordRow label="Advisor">
                  {profile.assignedAdvisor ? (
                    <Facts>
                      <Fact label="Advisor name">{show(profile.assignedAdvisor.fullName)}</Fact>
                      <Fact label="Advisor email"><span className="break-all">{show(profile.assignedAdvisor.email)}</span></Fact>
                    </Facts>
                  ) : <p className="text-muted">No advisor is assigned yet.</p>}
                </RecordRow>
                <RecordRow label="Workflow">
                  {profile.scheduleStatus ? (
                    <Facts>
                      <Fact label="Current status">{show(profile.scheduleStatus.status)}</Fact>
                      <Fact label="Blocking step">{show(profile.scheduleStatus.blockingStep)}</Fact>
                      <Fact label="Updated at"><span className="tabular-nums">{profile.scheduleStatus.updatedAt ? new Date(profile.scheduleStatus.updatedAt).toLocaleString() : NA}</span></Fact>
                    </Facts>
                  ) : <p className="text-muted">No schedule workflow snapshot is available yet.</p>}
                </RecordRow>
              </>
            ) : (
              <RecordRow label="Staff">
                <Facts>
                  <Fact label="Title">{show(profile.title)}</Fact>
                  <Fact label="Department">{show(profile.department)}</Fact>
                  <Fact label="GUC email"><span className="break-all">{show(profile.email)}</span></Fact>
                  <Fact label="Role">{roleLabel}</Fact>
                  <Fact label="Advising member">{profile.advising?.isMember ? 'Yes' : 'No'}</Fact>
                </Facts>
              </RecordRow>
            )}
          </RecordSheet>
        ) : null}
    </PageShell>
  );
}
