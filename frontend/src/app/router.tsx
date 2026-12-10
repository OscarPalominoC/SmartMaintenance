import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from './providers/AuthProvider';
import { usePermissions, PermissionAction } from '../lib/auth/usePermissions';
import { AppLayout } from '../components/layout/AppLayout';
import { Spinner } from '../components/ui/FeedbackStates';
import { Forbidden403Page } from '../components/common/Forbidden403Page';

// Features / Pages
import { LandingPage } from '../features/landing/LandingPage';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { PrivacyPage } from '../features/legal/PrivacyPage';
import { RoleDashboard } from '../features/dashboard/RoleDashboard';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { EquipmentHistoryPage } from '../features/equipment/EquipmentHistoryPage';
import { ForgotPasswordPage, ResetPasswordPage } from '../features/auth/PasswordRecoveryPages';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { IncidentsPage } from '../features/incidents/IncidentsPage';
import { PersonnelPage } from '../features/personnel/PersonnelPage';
import { RolesPage } from '../features/roles/RolesPage';
import { AlertsPage } from '../features/alerts/AlertsPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { AuditPage } from '../features/audit/AuditPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { ProfilePage } from '../features/settings/ProfilePage';
import { HelpCenterPage } from '../features/help/HelpCenterPage';

interface ProtectedRouteProps {
  children: React.ReactNode;
  module?: string;
  action?: PermissionAction;
  ownerOnly?: boolean;
  /** Owner or ADMIN role (mirrors require_owner_or_admin on the server). */
  ownerOrAdmin?: boolean;
}

// Protected Route Wrapper with RBAC & 403 Forbidden Screen
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  module,
  action = 'read',
  ownerOnly = false,
  ownerOrAdmin = false,
}) => {
  const { isAuthenticated, isLoading, sessionError, sessionExpired, retrySession, logout } = useAuth();
  const { hasPermission, isOwner, canViewAudit } = usePermissions();
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated && sessionError) {
    // Token kept after a transient failure: offer a retry instead of a forced sign-in.
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-slate-900 p-6 text-center">
        <p className="text-sm text-on-surface" role="alert">{t('auth.session.unavailable')}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => retrySession()}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-primary-container hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {t('auth.session.retry')}
          </button>
          {/* Escape hatch when the check keeps failing (e.g. a persistent 5xx). */}
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-on-surface border border-border-light hover:bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {t('auth.session.signOut')}
          </button>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={sessionExpired ? { notice: 'sessionExpired' } : undefined} />;
  }

  // Owner only route protection (and owner-or-admin)
  if ((ownerOnly && !isOwner) || (ownerOrAdmin && !canViewAudit)) {
    return (
      <AppLayout>
        <Forbidden403Page />
      </AppLayout>
    );
  }

  // Module permission protection
  if (module && !hasPermission(module, action)) {
    return (
      <AppLayout>
        <Forbidden403Page />
      </AppLayout>
    );
  }

  return <AppLayout>{children}</AppLayout>;
};

// Public Only Route Wrapper
const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

export const AppRouter: React.FC = () => {
  return (
    <Routes>
      {/* Public Pages */}
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/login"
        element={
          <PublicRoute>
            <LoginPage />
          </PublicRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicRoute>
            <RegisterPage />
          </PublicRoute>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicRoute>
            <ForgotPasswordPage />
          </PublicRoute>
        }
      />
      {/* Not a PublicRoute: a signed-in user who opens a link must still be able to use it. */}
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />

      {/* Protected SaaS App Routes */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <RoleDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/equipment"
        element={
          <ProtectedRoute module="EQUIPMENT" action="read">
            <EquipmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/equipment/:id/history"
        element={
          <ProtectedRoute module="EQUIPMENT" action="read">
            <EquipmentHistoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/work-orders"
        element={
          <ProtectedRoute module="WORK_ORDERS" action="read">
            <WorkOrdersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/calendar"
        element={
          <ProtectedRoute module="MAINTENANCE" action="read">
            <CalendarPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/incidents"
        element={
          <ProtectedRoute module="INCIDENTS" action="read">
            <IncidentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/personnel"
        element={
          <ProtectedRoute module="USERS" action="read">
            <PersonnelPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/roles"
        element={
          <ProtectedRoute ownerOnly={true}>
            <RolesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/alerts"
        element={
          <ProtectedRoute module="MAINTENANCE" action="read">
            <AlertsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute module="REPORTS" action="read">
            <ReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/audit"
        element={
          <ProtectedRoute ownerOrAdmin={true}>
            <AuditPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/help"
        element={
          <ProtectedRoute>
            <HelpCenterPage />
          </ProtectedRoute>
        }
      />

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};
