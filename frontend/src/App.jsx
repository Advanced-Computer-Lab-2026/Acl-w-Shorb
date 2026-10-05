import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import PlaceholderHome from './pages/PlaceholderHome';
import ProfilePage from './pages/ProfilePage';
import NotificationsPage from './pages/NotificationsPage';
import StudentSwapsPage from './pages/StudentSwapsPage';
import SlotChangeRequestPage from './pages/SlotChangeRequestPage';
import AuthProvider from './context/AuthProvider';
import ProtectedRoute from './components/ProtectedRoute';
import StudentTypeRoute from './components/StudentTypeRoute';
import GuestRoute from './components/GuestRoute';
import RedirectHome from './components/RedirectHome';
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

          <Route path="/student/swaps" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.NORMAL}><StudentSwapsPage /></StudentTypeRoute></ProtectedRoute>} />
          <Route path="/student/slot-changes/new" element={<ProtectedRoute roles={[ROLES.STUDENT]}><StudentTypeRoute type={STUDENT_TYPES.ADVISING}><SlotChangeRequestPage /></StudentTypeRoute></ProtectedRoute>} />

          {/* Placeholder homes until the remaining role areas are built. */}
          <Route path="/student/*" element={<ProtectedRoute roles={[ROLES.STUDENT]}><PlaceholderHome /></ProtectedRoute>} />
          <Route path="/advisor/*" element={<ProtectedRoute roles={[ROLES.ADVISOR]}><PlaceholderHome /></ProtectedRoute>} />
          <Route path="/coordinator/*" element={<ProtectedRoute roles={[ROLES.COORDINATOR]}><PlaceholderHome /></ProtectedRoute>} />
          <Route path="/admin/*" element={<ProtectedRoute roles={[ROLES.ADMINISTRATOR]}><PlaceholderHome /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />

          {/* /login itself sends logged-in users to their home */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<RedirectHome message={LOGIN_REQUIRED_MESSAGE} />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
