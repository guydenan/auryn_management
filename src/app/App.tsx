import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import DashboardLayout from "./components/DashboardLayout";
import LoginPage from "./pages/LoginPage";
import SetupPage from "./pages/SetupPage";
import CustomersListPage from "./pages/CustomersListPage";
import CustomerDetailPage from "./pages/CustomerDetailPage";
import OrdersListPage from "./pages/OrdersListPage";
import EventsListPage from "./pages/EventsListPage";
import ReportsPage from "./pages/ReportsPage";
import OrderFormPage from "./pages/OrderFormPage";
import EventContentPage from "./pages/EventContentPage";
import UsersPage from "./pages/UsersPage";

function Gate() {
  const { user, loading, needsSetup } = useAuth();
  if (loading) return <div className="page-loading">Loading…</div>;
  if (needsSetup) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function AdminGate() {
  const { user } = useAuth();
  if (user?.role !== "admin") return <Navigate to="/orders" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/setup" element={<SetupPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route element={<Gate />}>
            <Route element={<DashboardLayout />}>
              <Route path="/" element={<Navigate to="/orders" replace />} />
              <Route path="/customers" element={<CustomersListPage />} />
              <Route path="/customers/:id" element={<CustomerDetailPage />} />
              <Route path="/orders" element={<OrdersListPage />} />
              <Route path="/events" element={<EventsListPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/orders/new" element={<OrderFormPage />} />
              <Route path="/orders/:id" element={<OrderFormPage />} />
              <Route path="/settings/event-content" element={<EventContentPage />} />
              <Route element={<AdminGate />}>
                <Route path="/settings/users" element={<UsersPage />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
