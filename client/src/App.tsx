import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AccessDeniedPage } from './pages/AccessDeniedPage';
import { CampaignWorkspacePage } from './pages/CampaignWorkspacePage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';

function ProtectedMarketingRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        Verifying session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== 'marketing') {
    return <AccessDeniedPage />;
  }

  return <>{children}</>;
}

function ProtectedAnyAuthRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/access-denied"
            element={
              <ProtectedAnyAuthRoute>
                <AccessDeniedPage />
              </ProtectedAnyAuthRoute>
            }
          />
          <Route
            path="/"
            element={
              <ProtectedMarketingRoute>
                <DashboardPage />
              </ProtectedMarketingRoute>
            }
          />
          <Route
            path="/campaigns/:id"
            element={
              <ProtectedMarketingRoute>
                <CampaignWorkspacePage />
              </ProtectedMarketingRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
