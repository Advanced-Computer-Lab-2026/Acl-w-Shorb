import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const AuthPageLayout = lazy(() => import('./components/auth/AuthPageLayout'));
const PlaceholderHome = lazy(() => import('./pages/PlaceholderHome'));
const AdvisorDashboard = lazy(() => import('./components/advisor/AdvisorDashboard'));
const StudentLandingPage = lazy(() => import('./pages/StudentLandingPage'));
const WhatsAppPage = lazy(() => import('./pages/WhatsAppPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const StudentSwapsPage = lazy(() => import('./pages/StudentSwapsPage'));
const SlotChangeReviewPage = lazy(() => import('./pages/SlotChangeReviewPage'));
const SlotChangeReviewDetailsPage = lazy(() => import('./pages/SlotChangeReviewDetailsPage'));
const SlotChangeRequestPage = lazy(() => import('./pages/SlotChangeRequestPage'));
const StudentSchedulePage = lazy(() => import('./pages/StudentSchedulePage'));
const StudentScheduleLookup = lazy(() => import('./pages/StudentScheduleLookup'));
const SwapDestinationsPage = lazy(() => import('./pages/SwapDestinationsPage'));
const StudentManagementPage = lazy(() => import('./pages/StudentManagementPage'));
const StudentDetailPage = lazy(() => import('./pages/StudentDetailPage'));
const StudentOverviewPage = lazy(() => import('./pages/StudentDetailPage').then((module) => ({ default: module.StudentOverviewPage })));
const StudentProfilePage = lazy(() => import('./pages/StudentDetailPage').then((module) => ({ default: module.StudentProfilePage })));
const StudentAcademicHistoryPage = lazy(() => import('./pages/StudentDetailPage').then((module) => ({ default: module.StudentAcademicHistoryPage })));
const ScheduleActivityHistoryPageForStudent = lazy(() => import('./pages/StudentDetailPage').then((module) => ({ default: module.ScheduleActivityHistoryPageForStudent })));
const StudentRecordSchedulePage = lazy(() => import('./pages/StudentRecordSchedulePage'));
const StudentBachelorProjectPage = lazy(() => import('./pages/StudentBachelorProjectPage'));
const TransactionHistoryPage = lazy(() => import('./pages/TransactionHistoryPage'));
const FinancialRecordsPage = lazy(() => import('./pages/FinancialRecordsPage'));
const FinancialRecordDetailPage = lazy(() => import('./pages/FinancialRecordDetailPage'));
const AcademicHistoryPage = lazy(() => import('./pages/AcademicHistoryPage'));
const SchedulingPreferencesPage = lazy(() => import('./pages/SchedulingPreferencesPage'));
function LegacyExtraHoursRedirect() {
  const { requestId } = useParams();
  const { search, hash } = useLocation();
  const pathname = requestId ? '/extra-hours/' + encodeURIComponent(requestId) : '/extra-hours';
  return <Navigate to={{ pathname, search, hash }} replace />;
}
import AuthProvider from './context/AuthProvider';
import useAuth from './context/useAuth';
import ProtectedRoute from './components/ProtectedRoute';
import StudentTypeRoute from './components/StudentTypeRoute';
import GuestRoute from './components/GuestRoute';
import RedirectHome from './components/RedirectHome';

const CourseDetails = lazy(() => import('./pages/CourseDetailPage'));

import AppLayout from './components/layout/AppLayout';
const CourseCataloguePage = lazy(() => import('./pages/admin/CourseCataloguePage'));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage'));
const CourseDetailsPage = lazy(() => import('./pages/admin/CourseDetailsPage'));
const CourseFormPage = lazy(() => import('./pages/admin/CourseFormPage'));
const CourseOfferingsPage = lazy(() => import('./pages/admin/CourseOfferingsPage'));
const CourseOfferingDetailPage = lazy(() => import('./pages/admin/CourseOfferingDetailPage'));
const CourseOfferingSetupPage = lazy(() => import('./pages/admin/CourseOfferingSetupPage'));
const AcademicTermsPage = lazy(() => import('./pages/admin/AcademicTermsPage'));
const SummerCoursesAdminPage = lazy(() => import('./pages/admin/SummerCoursesPage'));
const SummerAddCoursePage = lazy(() => import('./pages/admin/SummerAddCoursePage'));
const SummerCourseDetailPage = lazy(() => import('./pages/admin/SummerCourseDetailPage'));
const StudentSummerCoursesPage = lazy(() => import('./pages/student/SummerCoursesPage'));
const AcademicTermDetailPage = lazy(() => import('./pages/admin/AcademicTermDetailPage'));
const AcademicTermFormPage = lazy(() => import('./pages/admin/AcademicTermFormPage'));
const UserAccountsPage = lazy(() => import('./pages/admin/UserAccountsPage'));
const AdvisorManagementPage = lazy(() => import('./pages/AdvisorManagementPage'));
const ScheduleTemplatesPage = lazy(() => import('./pages/coordinator/ScheduleTemplatesPage'));
const TemplateBuilderPage = lazy(() => import('./pages/coordinator/TemplateBuilderPage'));
const AutoCreateTemplatesPage = lazy(() => import('./pages/coordinator/AutoCreateTemplatesPage'));
const TemplateDetailPage = lazy(() => import('./pages/coordinator/TemplateDetailPage'));
const WorkflowDashboardPage = lazy(() => import('./pages/coordinator/WorkflowDashboardPage'));
const CoordinatorDashboardPage = lazy(() => import('./pages/coordinator/CoordinatorDashboardPage'));
const CoordinatorRequestsPage = lazy(() => import('./pages/coordinator/CoordinatorRequestsPage'));
const ScheduleActivityHistoryPage = lazy(() => import('./pages/ScheduleActivityHistoryPage'));
const GraduationPlansPage = lazy(() => import('./pages/advisor/GraduationPlansPage'));
const GraduationPlanEditorPage = lazy(() => import('./pages/advisor/GraduationPlanEditorPage'));
const MyExitExamRequestsPage = lazy(() => import('./pages/student/ExitExamRequestsPage'));
const MandatoryRemovalRequestDetailPage = lazy(() => import('./pages/coordinator/MandatoryRemovalRequestDetailPage'));
const GraduationPlanReviewDetailPage = lazy(() => import('./pages/coordinator/GraduationPlanReviewDetailPage'));
const ExitExamRequestDetailPage = lazy(() => import('./pages/coordinator/ExitExamRequestDetailPage'));
const MyGraduationPlanPage = lazy(() => import('./pages/student/GraduationPlanPage'));
// Sprint 3 bachelor topic selection (Bachleor.md, B1-B2)
const BachelorCyclesPage = lazy(() => import('./pages/bachelor/BachelorCyclesPage'));
const BachelorCyclePage = lazy(() => import('./pages/bachelor/BachelorCyclePage'));
const BachelorCycleFormPage = lazy(() => import('./pages/bachelor/BachelorCycleFormPage'));
const BachelorTopicPage = lazy(() => import('./pages/bachelor/BachelorTopicPage'));
const BachelorTopicFormPage = lazy(() => import('./pages/bachelor/BachelorTopicFormPage'));
const StudentBachelorPage = lazy(() => import('./pages/student/BachelorPage'));
const StudentBachelorTopicsPage = lazy(() => import('./pages/student/BachelorTopicsPage'));
const StudentBachelorTopicPage = lazy(() => import('./pages/student/BachelorTopicPage'));
const StudentBachelorProposalPage = lazy(() => import('./pages/student/BachelorProposalPage'));
const StudentBachelorRankingPage = lazy(() => import('./pages/student/BachelorRankingPage'));
const BachelorProposalsPage = lazy(() => import('./pages/bachelor/BachelorProposalsPage'));
const BachelorProposalReviewPage = lazy(() => import('./pages/bachelor/BachelorProposalReviewPage'));
const BachelorPreviewPage = lazy(() => import('./pages/bachelor/BachelorPreviewPage'));
const BachelorResultsPage = lazy(() => import('./pages/bachelor/BachelorResultsPage'));
const StudentBachelorMyTopicPage = lazy(() => import('./pages/student/BachelorMyTopicPage'));

import { PROFILE_ROLES, ROLES } from './constants/roles';
import { STUDENT_TYPES } from './constants/student';
import { LOGIN_REQUIRED_MESSAGE } from './constants/messages';

import ExtraHoursListPage from './pages/extra-hours/ExtraHoursListPage';
import ExtraHoursNewPage from './pages/extra-hours/ExtraHoursNewPage';
import ExtraHoursDetailPage from './pages/extra-hours/ExtraHoursDetailPage';
import ExtraHoursWorkspace from './pages/extra-hours/ExtraHoursWorkspace';

// Advising Desk (Appointments)
const OfficeHoursManagementPage = lazy(() => import('./pages/advisor/OfficeHoursManagementPage'));
const NowServingPage = lazy(() => import('./pages/advisor/NowServingPage'));
const AvailableSlotsPage = lazy(() => import('./pages/student/AvailableSlotsPage'));
const QRCheckInPage = lazy(() => import('./pages/student/QRCheckInPage'));
const MyAppointmentsPage = lazy(() => import('./pages/student/MyAppointmentsPage'));

// The Coordinator's request lists now live as tabs of /coordinator/requests. Old links and the detail pages'
// back links still point at the old list pages, so a Coordinator is sent to the matching tab (filters kept);
// Advisors and students keep their own list pages.
function CoordinatorRequestsRedirect({ type, children = null }) {
  const { user } = useAuth();
  const { search } = useLocation();
  if (user?.role === ROLES.COORDINATOR) return <Navigate to={`/coordinator/requests/${type}${search}`} replace />;
  return children;
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-gray-50 text-sm text-gray-600">Loading page...</div>}>
          <Routes>
          <Route element={<GuestRoute><AuthPageLayout /></GuestRoute>}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>

          <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
            <Route path="/whatsapp" element={<WhatsAppPage />} />
            <Route path="/profile" element={<ProtectedRoute roles={PROFILE_ROLES}><ProfilePage /></ProtectedRoute>} />
            <Route path="/financial-records" element={<ProtectedRoute roles={[ROLES.ADMINISTRATOR, ROLES.COORDINATOR]}><FinancialRecordsPage /></ProtectedRoute>} />
            <Route path="/financial-records/:id" element={<ProtectedRoute roles={[ROLES.ADMINISTRATOR, ROLES.COORDINATOR]}><FinancialRecordDetailPage /></ProtectedRoute>} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/student/notifications" element={<ProtectedRoute roles={[ROLES.STUDENT]}><NotificationsPage /></ProtectedRoute>} />
            <Route path="/extra-hours" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.STUDENT]}><ExtraHoursWorkspace /></ProtectedRoute>}>
              <Route index element={<CoordinatorRequestsRedirect type="extra-hours"><ExtraHoursListPage /></CoordinatorRequestsRedirect>} />
              <Route path="new" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><ExtraHoursNewPage /></ProtectedRoute>} />
              <Route path=":id" element={<ExtraHoursDetailPage />} />
            </Route>
            <Route path="/student/swaps" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.NORMAL}><StudentSwapsPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/slot-change-requests" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR]}><CoordinatorRequestsRedirect type="slot-changes"><SlotChangeReviewPage /></CoordinatorRequestsRedirect></ProtectedRoute>} />
            <Route path="/slot-change-requests/:id" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR]}><SlotChangeReviewDetailsPage /></ProtectedRoute>} />
            <Route path="/student/slot-changes/new" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><SlotChangeRequestPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/students" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<StudentManagementPage />} />
              <Route path=":studentId" element={<StudentDetailPage />}>
                <Route index element={<StudentOverviewPage />} />
                <Route path="profile" element={<StudentProfilePage />} />
                <Route path="schedule" element={<StudentRecordSchedulePage />} />
                <Route path="bachelor-project" element={<StudentBachelorProjectPage />} />
                <Route path="academic-history" element={<StudentAcademicHistoryPage />} />
                <Route path="schedule-history" element={<ScheduleActivityHistoryPageForStudent />} />
                {/* Preferences now live in the Schedule tab's Requests view; old links land there. */}
                <Route path="scheduling-preferences" element={<Navigate to="../schedule?view=requests" replace />} />
              </Route>
            </Route>
            <Route path="/schedule-activity" element={<ProtectedRoute roles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><ScheduleActivityHistoryPage /></ProtectedRoute>} />
            <Route path="/student/schedule/swap" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.NORMAL}><SwapDestinationsPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/scheduling-preferences" element={<ProtectedRoute roles={[ROLES.STUDENT]}><SchedulingPreferencesPage /></ProtectedRoute>} />
            <Route path="/student/schedule" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentSchedulePage /></ProtectedRoute>} />
            <Route path="/schedule/lookup" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><StudentScheduleLookup /></ProtectedRoute>} />
            <Route path="/student/transaction-history" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><TransactionHistoryPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/extra-hours" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><LegacyExtraHoursRedirect /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/extra-hours/:requestId" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><LegacyExtraHoursRedirect /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/academic-history" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><AcademicHistoryPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/advisor/academic-history" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><Navigate to="/students" replace /></ProtectedRoute>} />
            <Route path="/coordinator/academic-history" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><Navigate to="/students?studentType=advising" replace /></ProtectedRoute>} />
            <Route path="/student" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentLandingPage /></ProtectedRoute>} />
            <Route path="/student/exit-exams" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><MyExitExamRequestsPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/graduation-plan" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><MyGraduationPlanPage /></StudentTypeRoute></ProtectedRoute>} />{/* Req 114 */}
            <Route path="/student/appointments/available" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><AvailableSlotsPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/appointments/qr-checkin" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><QRCheckInPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/appointments" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><MyAppointmentsPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/advisor/graduation-plans" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<GraduationPlansPage />} />
              <Route path="new" element={<GraduationPlanEditorPage />} />{/* choose the student first */}
              <Route path="new/:studentId" element={<GraduationPlanEditorPage />} />
              <Route path=":planId" element={<GraduationPlanEditorPage />} />
            </Route>
            <Route path="/coordinator/exit-exams" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><CoordinatorRequestsRedirect type="exit-exams" /></ProtectedRoute>} />
            <Route path="/coordinator/exit-exams/:id" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><ExitExamRequestDetailPage /></ProtectedRoute>} />
            <Route path="/student/summer" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentSummerCoursesPage /></ProtectedRoute>} />{/* Sprint 3: summer courses */}
            {/* Sprint 3 bachelor topics, student side (Bachleor.md B1, B4). Eligibility is decided by the backend. */}
            <Route path="/student/bachelor" element={<ProtectedRoute roles={[ROLES.STUDENT]}><Outlet /></ProtectedRoute>}>
              <Route index element={<StudentBachelorPage />} />
              <Route path="topics" element={<StudentBachelorTopicsPage />} />
              <Route path="topics/:id" element={<StudentBachelorTopicPage />} />
              <Route path="proposal" element={<StudentBachelorProposalPage />} />
              <Route path="ranking" element={<StudentBachelorRankingPage />} />
              <Route path="my-topic" element={<StudentBachelorMyTopicPage />} />
            </Route>
            <Route path="/student/*" element={<ProtectedRoute roles={[ROLES.STUDENT]}><Navigate to="/student" replace /></ProtectedRoute>} />
            <Route path="/advisor" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><AdvisorDashboard /></ProtectedRoute>} />
            <Route path="/advisor/office-hours" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><OfficeHoursManagementPage /></ProtectedRoute>} />
            <Route path="/advisor/now-serving" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><NowServingPage /></ProtectedRoute>} />
            <Route path="/advisor/*" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><Navigate to="/advisor" replace /></ProtectedRoute>} />
            <Route path="/coordinator/templates" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<ScheduleTemplatesPage />} />
              <Route path="new" element={<TemplateBuilderPage />} />
              <Route path="auto-create" element={<AutoCreateTemplatesPage />} />
              <Route path=":id" element={<TemplateDetailPage />} />
              <Route path=":id/edit" element={<TemplateBuilderPage />} />
            </Route>
            <Route path="/coordinator/advisors" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><AdvisorManagementPage /></ProtectedRoute>} />
            <Route path="/coordinator" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<CoordinatorDashboardPage />} />
              {/* Summer courses (Sprint 3 extra feature): the Coordinator reads them and assigns classes */}
              <Route path="summer" element={<SummerCoursesAdminPage basePath="/coordinator/summer" canManage={false} />} />
              <Route path="summer/:id" element={<SummerCourseDetailPage basePath="/coordinator/summer" canManage={false} />} />
              <Route path="dashboard" element={<Navigate to="/coordinator" replace />} />
              <Route path="pending-work" element={<WorkflowDashboardPage />} />
              <Route path="requests/:type?" element={<CoordinatorRequestsPage />} />
              {/* Req 65-69 (the R64 notification links to the detail page) */}
              <Route path="mandatory-removal-requests" element={<CoordinatorRequestsRedirect type="mandatory-removals" />} />
              <Route path="mandatory-removal-requests/:id" element={<MandatoryRemovalRequestDetailPage />} />
              {/* Req 110-113: Coordinator review of graduation plans */}
              <Route path="graduation-plans" element={<CoordinatorRequestsRedirect type="graduation-plans" />} />
              <Route path="graduation-plans/:id" element={<GraduationPlanReviewDetailPage />} />
              <Route path="*" element={<PlaceholderHome />} />
            </Route>
            {/* Sprint 3 bachelor topics (Bachleor.md): cycles (B1, Admin read-only) and the topic catalogue (B2). */}
            <Route path="/bachelor" element={<ProtectedRoute roles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<Navigate to="cycles" replace />} />
              <Route path="cycles" element={<BachelorCyclesPage />} />
              <Route path="cycles/new" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><BachelorCycleFormPage /></ProtectedRoute>} />
              <Route path="cycles/:id" element={<BachelorCyclePage />} />
              <Route path="cycles/:id/edit" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><BachelorCycleFormPage /></ProtectedRoute>} />
              <Route path="cycles/:id/topics/new" element={<BachelorTopicFormPage mode="new" />} />
              <Route path="topics/:id" element={<BachelorTopicPage />} />
              <Route path="topics/:id/edit" element={<BachelorTopicFormPage mode="edit" />} />
              {/* B5: proposal review is the Coordinator's */}
              <Route path="cycles/:id/proposals" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><BachelorProposalsPage /></ProtectedRoute>} />
              <Route path="proposals/:id" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><BachelorProposalReviewPage /></ProtectedRoute>} />
              {/* B7: preview / release and the results are the Coordinator's */}
              <Route path="cycles/:id/preview" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><BachelorPreviewPage /></ProtectedRoute>} />
              <Route path="cycles/:id/results" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><BachelorResultsPage /></ProtectedRoute>} />
              <Route path="*" element={<Navigate to="/bachelor/cycles" replace />} />
            </Route>
            <Route path="/courses/:termId/:courseId" element={<ProtectedRoute roles={[ROLES.STUDENT]}><CourseDetails /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute roles={[ROLES.ADMINISTRATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<AdminDashboardPage />} />
              <Route path="courses" element={<CourseCataloguePage />} />
              <Route path="courses/new" element={<CourseFormPage />} />
              <Route path="courses/:id" element={<CourseDetailsPage />} />
              <Route path="courses/:id/edit" element={<CourseFormPage />} />
              <Route path="offerings" element={<CourseOfferingsPage />} />
              {/* Req 22, 25: step-by-step setup; "new" is matched before ":id" by React Router's ranking */}
              <Route path="offerings/new" element={<CourseOfferingSetupPage />} />
              <Route path="offerings/:id" element={<CourseOfferingDetailPage />} />
              <Route path="offerings/:id/setup/:step?" element={<CourseOfferingSetupPage />} />
              {/* Summer course registration (Sprint 3 extra feature) */}
              <Route path="summer" element={<SummerCoursesAdminPage />} />
              <Route path="summer/add" element={<SummerAddCoursePage />} />
              <Route path="summer/:id" element={<SummerCourseDetailPage />} />
              <Route path="terms" element={<AcademicTermsPage />} />
              <Route path="terms/new" element={<AcademicTermFormPage />} />
              <Route path="terms/:id" element={<AcademicTermDetailPage />} />
              <Route path="terms/:id/edit" element={<AcademicTermFormPage />} />
              <Route path="users" element={<UserAccountsPage />} />
              <Route path="*" element={<Navigate to="/admin/courses" replace />} />
            </Route>
          </Route>

          {/* /login itself sends logged-in users to their home */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<RedirectHome message={LOGIN_REQUIRED_MESSAGE} />} />
          </Routes>
        </Suspense>
      </Router>
    </AuthProvider>
  );
}

export default App;
