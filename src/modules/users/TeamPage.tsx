import { useEffect, useState } from 'react';
import { Users, Shield, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/services/supabase';
import type { OrgRole, OrganizationMember } from '@/types/domain';
import { ROLE_LABELS } from '@/utils/format';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function TeamPage() {
  const { activeOrg, activeRole, user } = useAuth();
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('access_staff');
  const [inviting, setInviting] = useState(false);

  const loadMembers = async () => {
    if (!supabase || !activeOrg) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error: err } = await supabase
      .from('organization_members')
      .select('id, organization_id, user_id, role, created_at, profiles(id, email, full_name)')
      .eq('organization_id', activeOrg.id)
      .order('created_at', { ascending: true });

    if (err) setError(err.message);
    else setMembers((data as unknown as OrganizationMember[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    loadMembers();
  }, [activeOrg?.id]);

  const handleRoleChange = async (memberId: string, newRole: OrgRole) => {
    if (!supabase) return;
    const { error: err } = await supabase
      .from('organization_members')
      .update({ role: newRole })
      .eq('id', memberId);
    if (err) setError(err.message);
    else loadMembers();
  };

  const handleRemove = async (memberId: string) => {
    if (!supabase) return;
    const { error: err } = await supabase.from('organization_members').delete().eq('id', memberId);
    if (err) setError(err.message);
    else loadMembers();
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !activeOrg || !inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    setSuccessMsg(null);

    const { error: err } = await supabase.rpc('add_organization_member_by_email', {
      p_organization_id: activeOrg.id,
      p_email: inviteEmail.trim(),
      p_role: inviteRole,
    });

    setInviting(false);
    if (err) {
      setError(err.message);
      return;
    }

    setSuccessMsg(`Miembro ${inviteEmail.trim()} asignado como ${ROLE_LABELS[inviteRole]}.`);
    setInviteEmail('');
    loadMembers();
  };

  if (!activeOrg) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate-500">
          Selecciona o crea una organización para gestionar su equipo.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Equipo y Permisos</h1>
        <p className="text-sm text-slate-500 mt-1">
          Miembros autorizados de <span className="font-medium text-slate-700">{activeOrg.name}</span>.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
          {successMsg}
        </div>
      )}

      {activeRole === 'org_admin' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-4 w-4 text-[#0077C8]" />
              Agregar Miembro por Correo
            </CardTitle>
            <CardDescription>
              El usuario debe haber creado su cuenta previamente en la pantalla de inicio de sesión.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <Input
                  label="Correo electrónico del usuario"
                  type="email"
                  required
                  placeholder="operador@empresa.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </div>
              <div className="w-full sm:w-64">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Rol</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl"
                >
                  <option value="access_staff">Personal de Acceso</option>
                  <option value="event_coordinator">Coordinador de Evento</option>
                  <option value="org_admin">Administrador de Organización</option>
                </select>
              </div>
              <Button type="submit" loading={inviting} className="w-full sm:w-auto">
                <UserPlus className="h-4 w-4" />
                Asignar Rol
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-slate-500" />
            Miembros de la Organización
          </CardTitle>
          <CardDescription>
            El personal de acceso solo puede escanear QR y consultar resultados de validación.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Cargando equipo...</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {m.profiles?.full_name || 'Usuario'}
                      {m.user_id === user?.id && (
                        <Badge className="ml-2 bg-blue-50 text-blue-700 border-blue-200">Tú</Badge>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">{m.profiles?.email}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    {activeRole === 'org_admin' && m.user_id !== user?.id ? (
                      <>
                        <select
                          value={m.role}
                          onChange={(e) => handleRoleChange(m.id, e.target.value as OrgRole)}
                          className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-xl"
                        >
                          <option value="org_admin">Administrador de Organización</option>
                          <option value="event_coordinator">Coordinador de Evento</option>
                          <option value="access_staff">Personal de Acceso</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemove(m.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                          title="Eliminar miembro"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <Badge>
                        <Shield className="h-3 w-3 mr-1" />
                        {ROLE_LABELS[m.role] || m.role}
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
