import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { SuperShell } from '@/components/layout/SuperShell';
import { MaintenanceGate } from '@/components/MaintenanceGate';
import { RequireAuth, RequireRole } from '@/auth/guards';
import { ADMIN_ROLES, CANDIDATE_ROLES, EXAM_MANAGER_ROLES, STAFF_ROLES } from '@/auth/role';
import Landing from '@/pages/Landing';
import Login from '@/pages/Login';
import AuthCallback from '@/pages/AuthCallback';
import Dashboard from '@/pages/Dashboard';
import Learning from '@/pages/Learning';
import LearningPractice from '@/pages/LearningPractice';
import Resources from '@/pages/Resources';
import PublicPlans from '@/pages/Plans';
import ExamCatalogPage from '@/pages/ExamCatalogPage';
import Admin from '@/pages/Admin';
import Audit from '@/pages/Audit';
import Applications from '@/pages/admin/Applications';
import Sessions from '@/pages/admin/Sessions';
import Pins from '@/pages/admin/Pins';
import ExamCentres from '@/pages/admin/ExamCentres';
import ApplicationDetail from '@/pages/admin/ApplicationDetail';
import Exams from '@/pages/admin/Exams';
import Sittings from '@/pages/admin/Sittings';
import Reports from '@/pages/admin/Reports';
import Notifications from '@/pages/admin/Notifications';
import SuperAdmin from '@/pages/super/SuperAdmin';
import Schools from '@/pages/super/Schools';
import SuperPlans from '@/pages/super/Plans';
import SuperSettings from '@/pages/super/Settings';
import CbtBuilder from '@/pages/admin/CbtBuilder';
import QuestionBankAdmin from '@/pages/admin/QuestionBankAdmin';
import Recruitment from '@/pages/admin/Recruitment';
import Exam from '@/pages/Exam';
import Subscription from '@/pages/admin/Subscription';
import MigrationStatus from '@/pages/admin/MigrationStatus';
import { STAGE0_APPROVED } from '@/lib/stage0Gate';
import Apply from '@/pages/apply/Apply';
import Slip from '@/pages/apply/Slip';
import AdmissionLetter from '@/pages/AdmissionLetter';
import Progress from '@/pages/Progress';
import Results from '@/pages/Results';
import Practice from '@/pages/Practice';
import ReadCbtTest from '@/pages/ReadCbtTest';
import ResetPassword from '@/pages/ResetPassword';
import Forbidden from '@/pages/Forbidden';
import NotFound from '@/pages/NotFound';

/**
 * A magic-link email can land on the site root (site_url) rather than
 * /auth/callback. Once the SDK has consumed the token and a session exists,
 * forward the user through the callback so the profile/role routing runs.
 */
function hasAuthCallbackParams(search: string, hash: string): boolean {
  const query = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
  return (
    query.has('code') ||
    query.has('token_hash') ||
    hashParams.has('access_token') ||
    hashParams.has('token_hash')
  );
}

function SessionRedirect() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (location.pathname !== '/' && location.pathname !== '/login') return;
    // Only forward genuine magic-link/OAuth callback URLs. Never bounce /login
    // just because a session already exists in storage — that traps a signed-in
    // user in their current account and blocks password sign-in into another.
    if (!hasAuthCallbackParams(location.search, location.hash)) return;
    navigate(
      { pathname: '/auth/callback', search: location.search, hash: location.hash },
      { replace: true },
    );
  }, [location.pathname, location.search, location.hash, navigate]);

  return null;
}

export default function App() {
  return (
    <>
      <SessionRedirect />
      <MaintenanceGate>
        <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/forbidden" element={<Forbidden />} />
      <Route path="/apply" element={<Apply />} />
      <Route path="/practice" element={<Practice />} />
      <Route path="/results" element={<Results />} />
      <Route path="/resources" element={<Resources />} />
      <Route path="/plans" element={<PublicPlans />} />
      <Route path="/exams" element={<ExamCatalogPage />} />
      <Route
        path="/slip/:applicationNo"
        element={
          <RequireAuth>
            <Slip />
          </RequireAuth>
        }
      />
      <Route
        path="/letter/:applicationNo"
        element={
          <RequireAuth>
            <AdmissionLetter />
          </RequireAuth>
        }
      />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route
          path="/dashboard"
          element={
            <RequireRole roles={CANDIDATE_ROLES}>
              <Dashboard />
            </RequireRole>
          }
        />
        <Route
          path="/progress"
          element={
            <RequireRole roles={CANDIDATE_ROLES}>
              <Progress />
            </RequireRole>
          }
        />
        <Route
          path="/exam"
          element={
            <RequireRole roles={CANDIDATE_ROLES}>
              <Exam />
            </RequireRole>
          }
        />
        <Route
          path="/read-cbt-test"
          element={
            <RequireRole roles={CANDIDATE_ROLES}>
              <ReadCbtTest />
            </RequireRole>
          }
        />
        <Route
          path="/learning"
          element={
            <RequireRole roles={CANDIDATE_ROLES}>
              <Learning />
            </RequireRole>
          }
        />
        <Route
          path="/learning/practice"
          element={
            <RequireRole roles={CANDIDATE_ROLES}>
              <LearningPractice />
            </RequireRole>
          }
        />
        <Route
          path="/admin/cbt"
          element={
            <RequireRole roles={EXAM_MANAGER_ROLES}>
              <CbtBuilder />
            </RequireRole>
          }
        />
        <Route
          path="/admin/question-bank"
          element={
            <RequireRole roles={EXAM_MANAGER_ROLES}>
              <QuestionBankAdmin />
            </RequireRole>
          }
        />
        <Route
          path="/admin/recruitment"
          element={
            <RequireRole roles={ADMIN_ROLES}>
              <Recruitment />
            </RequireRole>
          }
        />
        <Route
          path="/admin/subscription"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <Subscription />
            </RequireRole>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <Admin />
            </RequireRole>
          }
        />
        <Route
          path="/admin/applications"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <Applications />
            </RequireRole>
          }
        />
        <Route
          path="/admin/sessions"
          element={
            <RequireRole roles={ADMIN_ROLES}>
              <Sessions />
            </RequireRole>
          }
        />
        <Route
          path="/admin/pins"
          element={
            <RequireRole roles={ADMIN_ROLES}>
              <Pins />
            </RequireRole>
          }
        />
        <Route
          path="/admin/centres"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <ExamCentres />
            </RequireRole>
          }
        />
        <Route
          path="/admin/applications/:id"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <ApplicationDetail />
            </RequireRole>
          }
        />
        <Route
          path="/admin/exams"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <Exams />
            </RequireRole>
          }
        />
        <Route
          path="/admin/sittings"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <Sittings />
            </RequireRole>
          }
        />
        <Route
          path="/admin/reports"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <Reports />
            </RequireRole>
          }
        />
        <Route
          path="/admin/notifications"
          element={
            <RequireRole roles={STAFF_ROLES}>
              <Notifications />
            </RequireRole>
          }
        />
        <Route
          path="/admin/migration"
          element={
            STAGE0_APPROVED ? (
              <RequireRole roles={ADMIN_ROLES}>
                <MigrationStatus />
              </RequireRole>
            ) : (
              <Navigate to="/forbidden" replace />
            )
          }
        />
        <Route
          path="/admin/audit"
          element={
            <RequireRole roles={ADMIN_ROLES}>
              <Audit />
            </RequireRole>
          }
        />
      </Route>

      <Route
        element={
          <RequireAuth>
            <RequireRole roles={['SUPER_ADMIN']}>
              <SuperShell />
            </RequireRole>
          </RequireAuth>
        }
      >
        <Route path="/super" element={<SuperAdmin />} />
        <Route path="/super/schools" element={<Schools />} />
        <Route path="/super/plans" element={<SuperPlans />} />
        <Route path="/super/settings" element={<SuperSettings />} />
      </Route>

      <Route path="*" element={<NotFound />} />
      </Routes>
      </MaintenanceGate>
    </>
  );
}


