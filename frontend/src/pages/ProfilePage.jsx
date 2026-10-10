import { useEffect, useMemo, useState } from 'react';
import { BadgeInfo, BriefcaseBusiness, Building2, GraduationCap, Loader2, UserRound } from 'lucide-react';
import useAuth from '../context/useAuth';
import { homeFor, ROLE_LABELS } from '../constants/roles';
import { userApi } from '../api/userApi';
import PageShell from '../components/PageShell';
import errorMessage from '../utils/errorMessage';

function SectionCard({ title, icon: Icon, children }) {
  return <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700"><Icon className="h-5 w-5" /></div><h2 className="text-lg font-semibold text-gray-900">{title}</h2></div>{children}</section>;
}

function Field({ label, value }) {
  return <div className="rounded-xl border border-gray-100 bg-gray-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p><div className="mt-1 break-words text-sm font-medium text-gray-900">{value ?? 'Not available'}</div></div>;
}

function StatusPill({ status }) {
  const tone = status === 'active' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700';
  return <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${tone}`}>{status || 'unknown'}</span>;
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    userApi.getMyProfile().then((data) => { if (!ignore) setProfile(data); }).catch((err) => { if (!ignore) setError(errorMessage(err, 'Could not load profile.')); }).finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  const isStudent = profile?.role === 'student';
  const roleLabel = useMemo(() => ROLE_LABELS[profile?.role] || ROLE_LABELS[user?.role] || 'User', [profile?.role, user?.role]);

  return (
    <PageShell title="Profile" description="View the account details the system already knows about you." backTo={homeFor(user)} backLabel="Back to home" actions={<><StatusPill status={profile?.accountStatus || user?.accountStatus} /><span className="text-sm font-medium text-gray-500">{roleLabel}</span></>}>
      {loading ? <div className="flex justify-center py-24 text-indigo-600"><Loader2 className="h-8 w-8 animate-spin" /></div> : error ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">{error}</div> : profile ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <SectionCard title="Account Summary" icon={UserRound}><div className="space-y-4"><Field label="Full name" value={profile.fullName} /><Field label="GUC email" value={profile.email} /><Field label="Role" value={roleLabel} /><Field label="Account status" value={<StatusPill status={profile.accountStatus} />} /></div></SectionCard>
          <div className="space-y-6 lg:col-span-2">
            {isStudent ? <><SectionCard title="Academic Information" icon={GraduationCap}><div className="grid gap-4 sm:grid-cols-2"><Field label="Student ID" value={profile.studentId} /><Field label="Student type" value={profile.studentType} /><Field label="Faculty" value={profile.faculty} /><Field label="Major" value={profile.major} /><Field label="Current semester" value={profile.currentSemester} /><Field label="Enrollment status" value={profile.enrollmentStatus} /><Field label="Academic standing" value={profile.academicStanding} /><Field label="GPA" value={profile.gpa ?? 'Not available'} /><Field label="Completed credit hours" value={profile.completedCreditHours ?? 'Not available'} /></div></SectionCard><SectionCard title="Assigned Advisor" icon={BriefcaseBusiness}>{profile.assignedAdvisor ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Advisor name" value={profile.assignedAdvisor.fullName} /><Field label="Advisor email" value={profile.assignedAdvisor.email} /></div> : <p className="text-sm text-gray-500">No advisor is assigned yet.</p>}</SectionCard><SectionCard title="Workflow Snapshot" icon={BadgeInfo}>{profile.scheduleStatus ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Current status" value={profile.scheduleStatus.status} /><Field label="Blocking step" value={profile.scheduleStatus.blockingStep} /><Field label="Updated at" value={profile.scheduleStatus.updatedAt ? new Date(profile.scheduleStatus.updatedAt).toLocaleString() : 'Not available'} /></div> : <p className="text-sm text-gray-500">No schedule workflow snapshot is available yet.</p>}</SectionCard></> : <SectionCard title="Staff Information" icon={Building2}><div className="grid gap-4 sm:grid-cols-2"><Field label="Title" value={profile.title} /><Field label="Department" value={profile.department} /><Field label="GUC email" value={profile.email} /><Field label="Role" value={roleLabel} /><Field label="Advising member" value={profile.advising?.isMember ? 'Yes' : 'No'} /></div></SectionCard>}
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}
