import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { isSupabaseConfigured } from '@/services/supabase';
import { SupabaseConfigBanner } from '@/components/SupabaseConfigBanner';
import { AdminLayout } from '@/layouts/AdminLayout';

const PublicHomePage = lazy(() =>
  import('@/pages/PublicHomePage').then((m) => ({ default: m.PublicHomePage }))
);
const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const EventsListPage = lazy(() =>
  import('@/modules/events/EventsListPage').then((m) => ({ default: m.EventsListPage }))
);
const EventDetailPage = lazy(() =>
  import('@/modules/events/EventDetailPage').then((m) => ({ default: m.EventDetailPage }))
);
const OrganizationsPage = lazy(() =>
  import('@/modules/organizations/OrganizationsPage').then((m) => ({ default: m.OrganizationsPage }))
);
const TeamPage = lazy(() =>
  import('@/modules/users/TeamPage').then((m) => ({ default: m.TeamPage }))
);
const ScannerPage = lazy(() =>
  import('@/modules/check-in/ScannerPage').then((m) => ({ default: m.ScannerPage }))
);
const PublicEventPage = lazy(() =>
  import('@/modules/registrations/PublicEventPage').then((m) => ({ default: m.PublicEventPage }))
);
const HelpPage = lazy(() =>
  import('@/modules/help/HelpPage').then((m) => ({ default: m.HelpPage }))
);

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 rounded-full border-2 border-[#0B2D5B] border-t-transparent animate-spin" />
        <p className="text-sm text-slate-500">Cargando módulo...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-[#0B2D5B] border-t-transparent animate-spin" />
          <p className="text-sm text-slate-500">Cargando sesión...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function App() {
  if (!isSupabaseConfigured) {
    return (
      <Routes>
        <Route path="/registro/:slug" element={<SupabaseConfigBanner />} />
        <Route path="*" element={<SupabaseConfigBanner />} />
      </Routes>
    );
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/registro/:slug" element={<PublicEventPage />} />
        <Route path="/ayuda" element={<HelpPage isPublic />} />
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/admin/eventos" replace />} />
          <Route path="eventos" element={<EventsListPage />} />
          <Route path="eventos/:eventId" element={<EventDetailPage />} />
          <Route path="escaner" element={<ScannerPage />} />
          <Route path="equipo" element={<TeamPage />} />
          <Route path="organizaciones" element={<OrganizationsPage />} />
          <Route path="ayuda" element={<HelpPage />} />
        </Route>

        <Route path="/" element={<PublicHomePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
