import { Navigate, Route, Routes } from "react-router-dom";
import AuthLayout from "./layouts/AuthLayout";
import DashboardLayout from "./layouts/DashboardLayout";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import SetPasswordPage from "./pages/SetPasswordPage";
import DashboardPage from "./pages/DashboardPage";
import PlaceholderPage from "./pages/PlaceholderPage";
import ProductsPage from "./pages/ProductsPage";
import AccountPage from "./pages/AccountPage";
import SalesPage from "./pages/SalesPage";
import CustomersPage from "./pages/CustomersPage";
import BalancesPage from "./pages/BalancesPage";
import AuditLogPage from "./pages/AuditLogPage";
import ReportsPage from "./pages/ReportsPage";
import HumanResourcesPage from "./pages/HumanResourcesPage";
import UserManagementPage from "./pages/UserManagementPage";
import SystemSettingsPage from "./pages/SystemSettingsPage";
import AuditLogPage from "./pages/AuditLogPage";
import ProtectedRoute from "./components/ProtectedRoute";
import RoleRoute from "./components/RoleRoute";
import { useAuthStore } from "./store/authStore";

function App() {
  const user = useAuthStore((s) => s.user);
  // Superadmin, plus the offline demo account (id 0, sample data only)
  const canAudit = user?.role === "superadmin" || user?.id === 0;

  return (
    <Routes>
      {/* Pages with the top navbar */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/set-password" element={<SetPasswordPage />} />
      </Route>

      {/* Logged-in pages with the left sidebar (no navbar) */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/sales" element={<SalesPage />} />
          <Route path="/sales/balances" element={<BalancesPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route
            path="/settings"
            element={<PlaceholderPage title="Settings" />}
          />
          <Route path="/account" element={<AccountPage />} />

          <Route
            path="/audit-log"
            element={
              canAudit ? <AuditLogPage /> : <Navigate to="/dashboard" replace />
            }
          />

          {/* Admin and Superadmin */}
          <Route element={<RoleRoute allow={["admin", "superadmin"]} />}>
            <Route path="/human-resources" element={<HumanResourcesPage />} />
            <Route path="/user-management" element={<UserManagementPage />} />
          </Route>

          {/* Superadmin only */}
          <Route element={<RoleRoute allow={["superadmin"]} />}>
            <Route path="/system-settings" element={<SystemSettingsPage />} />
            <Route path="/audit-log" element={<AuditLogPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;
