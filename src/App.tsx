import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { isSupabaseConfigured } from '@/services/supabase';
import { SupabaseConfigBanner } from '@/components/SupabaseConfigBanner';
import { AdminLayout } from '@/layouts/AdminLayout';
import { LoginPage } from '@/pages/LoginPage';
import { EventsListPage } from '@/modules/events/EventsListPage';
import { EventDetailPage } from '@/modules/events/EventDetailPage';
import { OrganizationsPage } from '@/modules/organizations/OrganizationsPage';
import { TeamPage } from '@/modules/users/TeamPage';
import { ScannerPage } from '@/modules/check-in/ScannerPage';
import { PublicEventPage } from '@/modules/registrations/PublicEventPage';
import { HelpPage } from '@/modules/help/HelpPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-slate-900 border-t-transparent animate-spin" />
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

      <Route path="/" element={<Navigate to="/admin/eventos" replace />} />
      <Route path="*" element={<Navigate to="/admin/eventos" replace />} />
    </Routes>
  );
}
