import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import PlaceholderHome from './pages/PlaceholderHome';
import ProfilePage from './pages/ProfilePage';
import NotificationsPage from './pages/NotificationsPage';
import ScheduleActivityPage from './pages/ScheduleActivityPage';
import StudentSwapsPage from './pages/StudentSwapsPage';
import SlotChangeRequestPage from './pages/SlotChangeRequestPage';
import StudentSchedulePage from './pages/StudentSchedulePage';
import StudentScheduleLookup from './pages/StudentScheduleLookup';
import SwapDestinationsPage from './pages/SwapDestinationsPage';
import StudentManagementPage from './pages/StudentManagementPage';
import StudentDetailPage, { StudentOverviewPage, StudentProfilePage, StudentAcademicHistoryPage, StudentSchedulingPreferencesPage } from './pages/StudentDetailPage';
import StudentRecordSchedulePage from './pages/StudentRecordSchedulePage';
import TransactionHistoryPage from './pages/TransactionHistoryPage';
import AcademicHistoryPage from './pages/AcademicHistoryPage';
import SchedulingPreferencesPage from './pages/SchedulingPreferencesPage';
import AuthProvider from './context/AuthProvider';
import ProtectedRoute from './components/ProtectedRoute';
import StudentTypeRoute from './components/StudentTypeRoute';
import GuestRoute from './components/GuestRoute';
import RedirectHome from './components/RedirectHome';

import CourseDetails from './pages/CourseDetailPage'

import AppLayout from './components/layout/AppLayout';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import CourseDetailsPage from './pages/admin/CourseDetailsPage';
import CourseFormPage from './pages/admin/CourseFormPage';
import CourseOfferingsPage from './pages/admin/CourseOfferingsPage';
import CourseOfferingDetailPage from './pages/admin/CourseOfferingDetailPage';
import DuplicateOfferingsPage from './pages/admin/DuplicateOfferingsPage';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import UserAccountsPage from './pages/admin/UserAccountsPage';
import AdvisorManagementPage from './pages/AdvisorManagementPage';
import ScheduleTemplatesPage from './pages/coordinator/ScheduleTemplatesPage';
import TemplateBuilderPage from './pages/coordinator/TemplateBuilderPage';
import TemplateDetailPage from './pages/coordinator/TemplateDetailPage';
import PendingWorkPage from './pages/coordinator/PendingWorkPage';

import { ROLES } from './constants/roles';
import { STUDENT_TYPES } from './constants/student';
import { LOGIN_REQUIRED_MESSAGE } from './constants/messages';

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
          <Route path="/forgot-password" element={<GuestRoute><ForgotPasswordPage /></GuestRoute>} />

          <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/schedule-activity" element={<ProtectedRoute roles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><ScheduleActivityPage /></ProtectedRoute>} />
            <Route path="/student/swaps" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.NORMAL}><StudentSwapsPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/slot-changes/new" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><SlotChangeRequestPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/students" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<StudentManagementPage />} />
              <Route path=":studentId" element={<StudentDetailPage />}>
                <Route index element={<StudentOverviewPage />} />
                <Route path="profile" element={<StudentProfilePage />} />
                <Route path="schedule" element={<StudentRecordSchedulePage />} />
                <Route path="activity" element={<ProtectedRoute roles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><ScheduleActivityPage /></ProtectedRoute>} />
                <Route path="academic-history" element={<StudentAcademicHistoryPage />} />
                <Route path="scheduling-preferences" element={<StudentSchedulingPreferencesPage />} />
              </Route>
            </Route>
            <Route path="/student/schedule/swap" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.NORMAL}><SwapDestinationsPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/scheduling-preferences" element={<ProtectedRoute roles={[ROLES.STUDENT]}><SchedulingPreferencesPage /></ProtectedRoute>} />
            <Route path="/student/schedule" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentSchedulePage /></ProtectedRoute>} />
            <Route path="/schedule/lookup" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><StudentScheduleLookup /></ProtectedRoute>} />
            <Route path="/student/transaction-history" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><TransactionHistoryPage /></StudentTypeRoute></ProtectedRoute>} />
            <Route path="/student/academic-history" element={<ProtectedRoute roles={[ROLES.STUDENT]}><AcademicHistoryPage /></ProtectedRoute>} />
            <Route path="/advisor/academic-history" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><Navigate to="/students" replace /></ProtectedRoute>} />
            <Route path="/coordinator/academic-history" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><Navigate to="/students?studentType=advising" replace /></ProtectedRoute>} />
            <Route path="/student/*" element={<ProtectedRoute roles={[ROLES.STUDENT]}><PlaceholderHome /></ProtectedRoute>} />
            <Route path="/advisor/*" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><PlaceholderHome /></ProtectedRoute>} />
            <Route path="/coordinator/templates" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<ScheduleTemplatesPage />} />
              <Route path="new" element={<TemplateBuilderPage />} />
              <Route path=":id" element={<TemplateDetailPage />} />
              <Route path=":id/edit" element={<TemplateBuilderPage />} />
            </Route>
            <Route path="/coordinator/advisors" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><AdvisorManagementPage /></ProtectedRoute>} />
            <Route path="/coordinator" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><PendingWorkPage /></ProtectedRoute>} />
            <Route path="/coordinator/*" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><PlaceholderHome /></ProtectedRoute>} />
            <Route path="/courses/:termId/:courseId" element={<ProtectedRoute roles={[ROLES.STUDENT]}><CourseDetails /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute roles={[ROLES.ADMINISTRATOR]}><Outlet /></ProtectedRoute>}>
              <Route index element={<PlaceholderHome />} />
              <Route path="courses" element={<CourseCataloguePage />} />
              <Route path="courses/new" element={<CourseFormPage />} />
              <Route path="courses/:id" element={<CourseDetailsPage />} />
              <Route path="courses/:id/edit" element={<CourseFormPage />} />
              <Route path="offerings" element={<CourseOfferingsPage />} />
              <Route path="offerings/duplicate" element={<DuplicateOfferingsPage />} />
              <Route path="offerings/:id" element={<CourseOfferingDetailPage />} />
              <Route path="terms" element={<AcademicTermsPage />} />
              <Route path="users" element={<UserAccountsPage />} />
              <Route path="*" element={<Navigate to="/admin/courses" replace />} />
            </Route>
          </Route>

          {/* /login itself sends logged-in users to their home */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<RedirectHome message={LOGIN_REQUIRED_MESSAGE} />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
