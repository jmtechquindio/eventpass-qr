import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarDays,
  HelpCircle,
  LogOut,
  Menu,
  ScanLine,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { ROLE_LABELS } from '@/utils/format';
import { KirmaLogo } from '@/components/KirmaLogo';
import { OrganizerGuideWidget } from '@/components/OrganizerGuideWidget';

export function AdminLayout() {
  const { profile, memberships, activeOrg, activeRole, setActiveOrgId, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems =
    activeRole === 'access_staff'
      ? [
          { to: '/admin/escaner', label: 'Control de Acceso', icon: ScanLine },
          { to: '/admin/ayuda', label: 'Ayuda y Presentación', icon: HelpCircle },
        ]
      : [
          { to: '/admin/eventos', label: 'Eventos', icon: CalendarDays },
          { to: '/admin/escaner', label: 'Control de Acceso', icon: ScanLine },
          ...(activeRole === 'org_admin' || profile?.is_superadmin
            ? [
                { to: '/admin/equipo', label: 'Equipo y Roles', icon: Users },
                { to: '/admin/organizaciones', label: 'Organizaciones', icon: Building2 },
              ]
            : [{ to: '/admin/organizaciones', label: 'Organizaciones', icon: Building2 }]),
          { to: '/admin/ayuda', label: 'Ayuda y Presentación', icon: HelpCircle },
        ];

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 fixed inset-y-0 z-30">
        <div className="h-16 px-4 border-b border-slate-100 flex items-center">
          <KirmaLogo size="md" showTagline />
        </div>

        {/* Organization Switcher */}
        <div className="p-4 border-b border-slate-100">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
            Organización Activa
          </label>
          {memberships.length > 0 ? (
            <select
              value={activeOrg?.id ?? ''}
              onChange={(e) => setActiveOrgId(e.target.value)}
              className="w-full h-9 px-2.5 text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              {memberships.map((m) => (
                <option key={m.organization_id} value={m.organization_id}>
                  {m.organizations.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              Sin organización asignada
            </div>
          )}
          {activeRole && (
            <p className="text-[11px] text-blue-600 font-medium mt-1.5 px-1">
              {ROLE_LABELS[activeRole] ?? activeRole}
            </p>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = location.pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#0B2D5B] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B2D5B]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-semibold text-sm shrink-0">
              {profile?.full_name?.charAt(0).toUpperCase() || 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">
                {profile?.full_name || 'Usuario'}
              </p>
              <p className="text-xs text-slate-500 truncate">{profile?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="lg:hidden h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2">
            <KirmaLogo size="sm" showWordmark={false} />
            <span className="font-semibold text-sm text-[#0B2D5B]">
              {activeOrg?.name || 'KIRMA · EventPass QR'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Menú"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 p-4 space-y-2">
            {memberships.length > 0 && (
              <select
                value={activeOrg?.id ?? ''}
                onChange={(e) => setActiveOrgId(e.target.value)}
                className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl mb-2"
              >
                {memberships.map((m) => (
                  <option key={m.organization_id} value={m.organization_id}>
                    {m.organizations.name}
                  </option>
                ))}
              </select>
            )}
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50"
            >
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto pb-20">
          <Outlet />
        </main>
      </div>
      {activeRole !== 'access_staff' && <OrganizerGuideWidget />}
    </div>
  );
}
