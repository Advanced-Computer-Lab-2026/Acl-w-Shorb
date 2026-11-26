// Req 4: the signed-in user's own profile, as a ruled record sheet (same look as the review pages).
import { useCallback, useEffect, useState } from 'react';
import useAuth from '../context/useAuth';
import { homeFor, ROLES, ROLE_LABELS } from '../constants/roles';
import { userApi } from '../api/userApi';
import PageShell from '../components/PageShell';
import { Fact, Facts, RecordRow, RecordSheet } from '../components/requests/RequestReview';
import { StatusText } from '../components/requests/RequestList';
import { textLinkClass } from '../components/ui/oxford';
import errorMessage from '../utils/errorMessage';
import StudentOwnProfile from './StudentOwnProfile';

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

  const role = profile?.role || user?.role;
  const roleLabel = ROLE_LABELS[role] || 'User';
  const status = loading ? <p role="status" className="border-y border-rule py-6 text-muted">Loading your profile…</p>
    : error ? (
      <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4">
        <p className="font-semibold text-maroon">{error}</p>
        <button type="button" onClick={retry} className={textLinkClass}>Try again</button>
      </div>
    ) : null;

  if (role === ROLES.STUDENT) {
    return <StudentOwnProfile profile={status ? null : profile} status={status} />;
  }

  return (
    <PageShell title="Profile" description="The account details the system already knows about you." backTo={homeFor(user)} backLabel="Back to home">
      {status || (profile ? (
          <RecordSheet>
            <RecordRow label="Account">
              <Facts>
                <Fact label="Full name">{show(profile.fullName)}</Fact>
                <Fact label="GUC email"><span className="break-all">{show(profile.email)}</span></Fact>
                <Fact label="Role">{roleLabel}</Fact>
                <Fact label="Account status"><AccountStatus status={profile.accountStatus || user?.accountStatus} /></Fact>
              </Facts>
            </RecordRow>
            <RecordRow label="Staff">
              <Facts>
                <Fact label="Title">{show(profile.title)}</Fact>
                <Fact label="Department">{show(profile.department)}</Fact>
                <Fact label="GUC email"><span className="break-all">{show(profile.email)}</span></Fact>
                <Fact label="Role">{roleLabel}</Fact>
                <Fact label="Advising member">{profile.advising?.isMember ? 'Yes' : 'No'}</Fact>
              </Facts>
            </RecordRow>
          </RecordSheet>
        ) : null)}
    </PageShell>
  );
}
