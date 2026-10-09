import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import PlaceholderHome from './pages/PlaceholderHome';
import StudentSchedulePage from './pages/StudentSchedulePage';
import StudentScheduleLookup from './pages/StudentScheduleLookup';
import SwapDestinationsPage from './pages/SwapDestinationsPage';
import StudentManagementPage from './pages/StudentManagementPage';
import TransactionHistoryPage from './pages/TransactionHistoryPage';
import AcademicHistoryPage from './pages/AcademicHistoryPage';
import AuthProvider from './context/AuthProvider';
import ProtectedRoute from './components/ProtectedRoute';
import GuestRoute from './components/GuestRoute';
import RedirectHome from './components/RedirectHome';

import Layout from './components/Layout';
import CourseDetails from './pages/CourseDetailPage'

import AppLayout from './components/layout/AppLayout';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import CourseDetailsPage from './pages/admin/CourseDetailsPage';
import CourseFormPage from './pages/admin/CourseFormPage';

import { ROLES } from './constants/roles';
import { LOGIN_REQUIRED_MESSAGE } from './constants/messages';

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
          <Route path="/forgot-password" element={<GuestRoute><ForgotPasswordPage /></GuestRoute>} />

          {/* Student Management Routes - Accessible by Coordinators and Administrators */}
          <Route path="/students" element={<ProtectedRoute roles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><StudentManagementPage /></ProtectedRoute>} />


          {/* Placeholder homes until the real role areas are built. /student/* also covers future sub-pages. */}
          
          <Route path="/student/schedule/swap" element={<ProtectedRoute roles={[ROLES.STUDENT]}><SwapDestinationsPage /></ProtectedRoute>} />
          <Route path="/student/schedule" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentSchedulePage /></ProtectedRoute>} />
          <Route path="/schedule/lookup" element={<ProtectedRoute roles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]}><StudentScheduleLookup /></ProtectedRoute>} />
          <Route path="/student/transaction-history" element={<ProtectedRoute roles={[ROLES.STUDENT]}><TransactionHistoryPage /></ProtectedRoute>} />
          <Route path="/student/academic-history" element={<ProtectedRoute roles={[ROLES.STUDENT]}><AcademicHistoryPage /></ProtectedRoute>} />
          <Route path="/advisor/academic-history" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><AcademicHistoryPage /></ProtectedRoute>} />
          <Route path="/coordinator/academic-history" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><AcademicHistoryPage /></ProtectedRoute>} />
          <Route path="/student/*" element={<ProtectedRoute roles={[ROLES.STUDENT]}><PlaceholderHome /></ProtectedRoute>} />
          <Route path="/advisor/*" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><PlaceholderHome /></ProtectedRoute>} />
          <Route path="/coordinator/*" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><PlaceholderHome /></ProtectedRoute>} />
          <Route path="/courses/:termId/:courseId" element={<ProtectedRoute roles={[ROLES.STUDENT]}><CourseDetails /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute roles={[ROLES.ADMINISTRATOR]}><AppLayout /></ProtectedRoute>}>
            <Route index element={<Navigate to="courses" replace />} />
            <Route path="courses" element={<CourseCataloguePage />} />
            <Route path="courses/new" element={<CourseFormPage />} />
            <Route path="courses/:id" element={<CourseDetailsPage />} />
            <Route path="courses/:id/edit" element={<CourseFormPage />} />
            <Route path="*" element={<Navigate to="courses" replace />} />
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
