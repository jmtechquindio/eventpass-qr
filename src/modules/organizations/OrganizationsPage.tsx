import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, Plus, Upload, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/services/supabase';
import { slugify } from '@/utils/format';
import { validateAndPrepareImageUpload } from '@/utils/sanitizeSvg';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';

const orgSchema = z.object({
  name: z.string().min(2, 'Nombre requerido'),
  slug: z.string().min(2, 'Slug requerido').regex(/^[a-z0-9-]+$/, 'Solo minúsculas, números y guiones'),
  tax_id: z.string().optional(),
  contact_email: z.string().email('Correo inválido').optional().or(z.literal('')),
  contact_phone: z.string().optional(),
  website: z.string().optional(),
});

type OrgFormValues = z.infer<typeof orgSchema>;

export function OrganizationsPage() {
  const { memberships, activeOrg, setActiveOrgId, refreshMemberships } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OrgFormValues>({
    resolver: zodResolver(orgSchema),
  });

  const onCreateOrg = async (values: OrgFormValues) => {
    if (!supabase) return;
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('create_organization_with_owner', {
      p_name: values.name,
      p_slug: values.slug,
      p_tax_id: values.tax_id || null,
      p_contact_email: values.contact_email || null,
      p_contact_phone: values.contact_phone || null,
      p_website: values.website || null,
    });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    await refreshMemberships();
    if (data?.id) setActiveOrgId(data.id);
    reset();
    setModalOpen(false);
  };

  const handleLogoUpload = async (orgId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;
    setUploadingId(orgId);
    setErrorMsg(null);
    try {
      const { fileToUpload, contentType, extension } = await validateAndPrepareImageUpload(file);
      const path = `${orgId}/logo-${Date.now()}.${extension}`;
      const { error: upErr } = await supabase.storage
        .from('organization-assets')
        .upload(path, fileToUpload, { contentType, upsert: true });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from('organization-assets').getPublicUrl(path);
      const { error: updErr } = await supabase
        .from('organizations')
        .update({ logo_url: pub.publicUrl })
        .eq('id', orgId);
      if (updErr) throw updErr;

      await refreshMemberships();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al subir logotipo');
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Organizaciones</h1>
          <p className="text-sm text-slate-500 mt-1">
            Administra tus empresas o instituciones organizadoras con aislamiento independiente.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Nueva Organización
        </Button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {errorMsg}
        </div>
      )}

      {memberships.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Crea tu primera organización
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-1">
                Cada organización tiene sus propios eventos, asistentes, marca y equipo de trabajo.
              </p>
            </div>
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Crear Organización
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {memberships.map(({ organizations: org, role }) => {
            const isActive = activeOrg?.id === org.id;
            return (
              <Card
                key={org.id}
                className={isActive ? 'ring-2 ring-slate-900 border-slate-900' : ''}
              >
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    {org.logo_url ? (
                      <img
                        src={org.logo_url}
                        alt={org.name}
                        className="h-12 w-12 rounded-xl object-contain border border-slate-200 bg-white p-1"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
                        <Building2 className="h-6 w-6" />
                      </div>
                    )}
                    <div>
                      <CardTitle>{org.name}</CardTitle>
                      <CardDescription>/{org.slug}</CardDescription>
                    </div>
                  </div>
                  {isActive && (
                    <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">
                      <CheckCircle2 className="h-3 w-3 mr-1" />
                      Activa
                    </Badge>
                  )}
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-xs text-slate-600">
                    <div>
                      <span className="text-slate-400 block">NIT / ID</span>
                      <span className="font-medium text-slate-800">{org.tax_id || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Correo</span>
                      <span className="font-medium text-slate-800 truncate block">
                        {org.contact_email || '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    {!isActive && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setActiveOrgId(org.id)}
                      >
                        Seleccionar
                      </Button>
                    )}
                    {role === 'org_admin' && (
                      <label className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingId === org.id ? 'Subiendo...' : 'Subir Logo'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="hidden"
                          onChange={(e) => handleLogoUpload(org.id, e)}
                        />
                      </label>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nueva Organización"
        description="Registra una empresa o institución organizadora de eventos."
      >
        <form onSubmit={handleSubmit(onCreateOrg)} className="space-y-4">
          <Input
            label="Nombre comercial"
            required
            placeholder="Ej. Cámara de Comercio Tech"
            {...register('name', {
              onChange: (e) => setValue('slug', slugify(e.target.value)),
            })}
            error={errors.name?.message}
          />
          <Input
            label="Identificador (slug)"
            required
            placeholder="camara-comercio-tech"
            {...register('slug')}
            error={errors.slug?.message}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="NIT / ID Empresa (opcional)" placeholder="900.123.456-7" {...register('tax_id')} />
            <Input label="Teléfono de contacto" placeholder="+57 300 000 0000" {...register('contact_phone')} />
          </div>
          <Input
            label="Correo institucional"
            type="email"
            placeholder="eventos@empresa.com"
            {...register('contact_email')}
            error={errors.contact_email?.message}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Crear Organización
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
