import { ConnectionNotice } from './context/Operations.jsx';
import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { ROLES, ROLE_DEFAULT_ROUTES } from './constants/domainConstants.js';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { AccountsPage } from './pages/AccountsPage.jsx';
import { BillingPage } from './pages/BillingPage.jsx';
import { CancelApprovalsPage } from './pages/CancelApprovalsPage.jsx';
import { FloorMapPage } from './pages/FloorMapPage.jsx';
import { KitchenBarPage } from './pages/KitchenBarPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { MenuAvailabilityPage } from './pages/MenuAvailabilityPage.jsx';
import { ReadyItemsPage } from './pages/ReadyItemsPage.jsx';
import { TableOrderPage } from './pages/TableOrderPage.jsx';

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_DEFAULT_ROUTES[user.role] || '/tables'} replace />;
}

/**
 * Dùng HashRouter để tương thích 100% cả khi chạy Vite Dev (localhost:5173)
 * lẫn khi Backend B1 mount tĩnh qua FRONTEND_DIR (FastAPI StaticFiles tại localhost:8000/).
 */
export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ConnectionNotice />
        <HashRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            {/* UC-04, UC-05, UC-06, UC-14 */}
            <Route
              path="/tables"
              element={
                <ProtectedRoute allowedRoles={[ROLES.WAITER, ROLES.CASHIER, ROLES.MANAGER]}>
                  <AppShell>
                    <FloorMapPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            {/* UC-07, UC-08, UC-10 */}
            <Route
              path="/orders/:orderId"
              element={
                <ProtectedRoute allowedRoles={[ROLES.WAITER, ROLES.CASHIER, ROLES.MANAGER]}>
                  <AppShell>
                    <TableOrderPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            {/* UC-10 */}
            <Route
              path="/ready-items"
              element={
                <ProtectedRoute allowedRoles={[ROLES.WAITER]}>
                  <AppShell>
                    <ReadyItemsPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            {/* UC-09 */}
            <Route
              path="/kitchen-bar"
              element={
                <ProtectedRoute allowedRoles={[ROLES.KITCHEN]}>
                  <AppShell>
                    <KitchenBarPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            {/* UC-11 */}
            <Route
              path="/menu-availability"
              element={
                <ProtectedRoute allowedRoles={[ROLES.KITCHEN, ROLES.MANAGER]}>
                  <AppShell>
                    <MenuAvailabilityPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            {/* UC-12, UC-13 */}
            <Route
              path="/billing"
              element={
                <ProtectedRoute allowedRoles={[ROLES.CASHIER]}>
                  <AppShell>
                    <BillingPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            {/* UC-08 (Quản lý hủy món ngoại lệ PREPARING/READY) */}
            <Route
              path="/cancel-approvals"
              element={
                <ProtectedRoute allowedRoles={[ROLES.MANAGER]}>
                  <AppShell>
                    <CancelApprovalsPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            {/* UC-03 */}
            <Route
              path="/accounts"
              element={
                <ProtectedRoute allowedRoles={[ROLES.MANAGER]}>
                  <AppShell>
                    <AccountsPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route path="/" element={<HomeRedirect />} />
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
