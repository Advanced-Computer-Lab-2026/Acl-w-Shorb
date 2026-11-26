// Req 4: the signed-in user's own profile, as a ruled record sheet (same look as the review pages).
import { useCallback, useEffect, useState } from 'react';
import useAuth from '../context/useAuth';
import { homeFor, ROLES } from '../constants/roles';
import { userApi } from '../api/userApi';
import BackLink from '../components/ui/BackLink';
import { StatusText } from '../components/requests/RequestList';
import { textLinkClass } from '../components/ui/oxford';
import errorMessage from '../utils/errorMessage';
import StudentOwnProfile from './StudentOwnProfile';
import './RecordView.css';
import './AdvisorProfile.css';

function StaffRegister({ profile }) {
  const member = profile.advising?.isMember === true;
  const active = profile.accountStatus === 'active';

  return (
    <>
      <div className="advisor-profile-identity">
        <div>
          <h2 className="record-title">{profile.fullName}</h2>
          <p className="record-muted">Advisor</p>
        </div>
        <dl className="advisor-profile-contact">
          <dt className="record-muted">GUC email</dt>
          <dd>
            {profile.email ? <a href={`mailto:${profile.email}`}>{profile.email}</a> : 'Not available'}
          </dd>
        </dl>
      </div>
      <section className="advisor-register" aria-labelledby="advisor-staff-record">
        <h2 className="record-heading" id="advisor-staff-record">Staff record</h2>
        <dl>
          <div>
            <dt>Department</dt>
            <dd>{profile.department || 'Not available'}</dd>
          </div>
          {profile.title && (
            <div>
              <dt>Title</dt>
              <dd>{profile.title}</dd>
            </div>
          )}
          <div>
            <dt>Account status</dt>
            <dd>
              {profile.accountStatus
                ? <StatusText status={active ? 'approved' : 'withdrawn'} label={active ? 'Active' : 'Deactivated'} />
                : 'Not available'}
            </dd>
          </div>
          <div>
            <dt>Advising membership</dt>
            <dd>
              <strong>{member ? 'Active member' : 'Not a member'}</strong>
              {!member && <p className="record-muted">The coordinator manages advising membership.</p>}
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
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
    <article className="record-view advisor-profile">
      <BackLink to={homeFor(user)}>Back to dashboard</BackLink>
      <h1 className="record-heading">Profile</h1>
      {status || (profile && <StaffRegister profile={profile} />)}
    </article>
  );
}
