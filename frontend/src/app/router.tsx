import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './providers/AuthProvider';
import { usePermissions, PermissionAction } from '../lib/auth/usePermissions';
import { AppLayout } from '../components/layout/AppLayout';
import { Spinner } from '../components/ui/FeedbackStates';
import { Forbidden403Page } from '../components/common/Forbidden403Page';

// Features / Pages
import { LandingPage } from '../features/landing/LandingPage';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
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
}

// Protected Route Wrapper with RBAC & 403 Forbidden Screen
const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  module,
  action = 'read',
  ownerOnly = false,
}) => {
  const { isAuthenticated, isLoading } = useAuth();
  const { hasPermission, isOwner } = usePermissions();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Owner only route protection
  if (ownerOnly && !isOwner) {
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

      {/* Protected SaaS App Routes */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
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
          <ProtectedRoute>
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
          <ProtectedRoute ownerOnly={true}>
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
