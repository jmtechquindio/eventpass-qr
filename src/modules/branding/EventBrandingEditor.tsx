import React, { useEffect, useState } from 'react';
import { Eye, Image as ImageIcon, Palette, Save, Upload } from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventBranding, EventRecord } from '@/types/domain';
import { validateAndPrepareImageUpload } from '@/utils/sanitizeSvg';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';

interface Props {
  event: EventRecord;
}

export function EventBrandingEditor({ event }: Props) {
  const [branding, setBranding] = useState<EventBranding | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'logo' | 'cover' | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase
      .from('event_branding')
      .select('*')
      .eq('event_id', event.id)
      .single()
      .then(({ data }) => {
        if (data) setBranding(data as EventBranding);
      });
  }, [event.id]);

  const handleUpload = async (kind: 'logo' | 'cover', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase || !branding) return;
    setUploading(kind);
    setMessage(null);
    try {
      const maxBytes = kind === 'logo' ? 2 * 1024 * 1024 : 5 * 1024 * 1024;
      const { fileToUpload, contentType, extension } = await validateAndPrepareImageUpload(file, maxBytes);
      const path = `${event.organization_id}/${event.id}/${kind}-${Date.now()}.${extension}`;
      const { error: upErr } = await supabase.storage
        .from('event-assets')
        .upload(path, fileToUpload, { contentType, upsert: true });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from('event-assets').getPublicUrl(path);
      const field = kind === 'logo' ? 'logo_url' : 'cover_image_url';
      const updated = { ...branding, [field]: pub.publicUrl };
      setBranding(updated);

      const { error: dbErr } = await supabase
        .from('event_branding')
        .update({ [field]: pub.publicUrl })
        .eq('event_id', event.id);
      if (dbErr) throw dbErr;

      setMessage({ type: 'ok', text: `${kind === 'logo' ? 'Logotipo' : 'Portada'} actualizado.` });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Error al subir imagen' });
    } finally {
      setUploading(null);
    }
  };

  const handleSave = async () => {
    if (!supabase || !branding) return;
    setSaving(true);
    setMessage(null);
    const { error } = await supabase
      .from('event_branding')
      .update({
        organizer_display_name: branding.organizer_display_name,
        primary_color: branding.primary_color,
        secondary_color: branding.secondary_color,
        background_color: branding.background_color,
        welcome_title: branding.welcome_title,
        welcome_message: branding.welcome_message,
        access_instructions: branding.access_instructions,
        show_platform_brand: branding.show_platform_brand,
      })
      .eq('event_id', event.id);

    setSaving(false);
    if (error) setMessage({ type: 'err', text: error.message });
    else setMessage({ type: 'ok', text: 'Identidad visual guardada correctamente.' });
  };

  if (!branding) {
    return <div className="p-8 text-center text-sm text-slate-500">Cargando editor de branding...</div>;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Editor Controls */}
      <div className="lg:col-span-7 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-blue-600" />
              Identidad Visual del Evento
            </CardTitle>
            <CardDescription>
              Personaliza logo, portada, colores y textos. Se aplicará a la página pública, QR, correos y certificados.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {message && (
              <div
                className={`p-3 rounded-xl text-sm border ${
                  message.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {message.text}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 border border-dashed border-slate-300 rounded-xl space-y-2">
                <span className="text-xs font-medium text-slate-700 block">
                  Logotipo (PNG, JPG, WEBP o SVG)
                </span>
                {branding.logo_url && (
                  <img
                    src={branding.logo_url}
                    alt="Logo"
                    className="h-14 object-contain bg-slate-50 rounded-lg p-1"
                  />
                )}
                <label className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  {uploading === 'logo' ? 'Subiendo...' : 'Subir Logotipo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => handleUpload('logo', e)}
                  />
                </label>
              </div>

              <div className="p-4 border border-dashed border-slate-300 rounded-xl space-y-2">
                <span className="text-xs font-medium text-slate-700 block">
                  Imagen de portada
                </span>
                {branding.cover_image_url && (
                  <img
                    src={branding.cover_image_url}
                    alt="Portada"
                    className="h-14 w-full object-cover rounded-lg"
                  />
                )}
                <label className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <ImageIcon className="h-3.5 w-3.5" />
                  {uploading === 'cover' ? 'Subiendo...' : 'Subir Portada'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => handleUpload('cover', e)}
                  />
                </label>
              </div>
            </div>

            <Input
              label="Nombre del organizador (visible al asistente)"
              value={branding.organizer_display_name || ''}
              onChange={(e) =>
                setBranding({ ...branding, organizer_display_name: e.target.value })
              }
            />

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Color principal
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={branding.primary_color}
                    onChange={(e) => setBranding({ ...branding, primary_color: e.target.value })}
                    className="h-9 w-11 rounded border border-slate-300 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-600">{branding.primary_color}</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Color secundario
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={branding.secondary_color}
                    onChange={(e) => setBranding({ ...branding, secondary_color: e.target.value })}
                    className="h-9 w-11 rounded border border-slate-300 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-600">{branding.secondary_color}</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Color de fondo
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={branding.background_color}
                    onChange={(e) => setBranding({ ...branding, background_color: e.target.value })}
                    className="h-9 w-11 rounded border border-slate-300 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-600">{branding.background_color}</span>
                </div>
              </div>
            </div>

            <Input
              label="Título de bienvenida"
              value={branding.welcome_title || ''}
              onChange={(e) => setBranding({ ...branding, welcome_title: e.target.value })}
            />

            <Textarea
              label="Mensaje de bienvenida"
              rows={2}
              value={branding.welcome_message || ''}
              onChange={(e) => setBranding({ ...branding, welcome_message: e.target.value })}
            />

            <Textarea
              label="Instrucciones de ingreso (en acreditación)"
              rows={2}
              value={branding.access_instructions || ''}
              onChange={(e) => setBranding({ ...branding, access_instructions: e.target.value })}
            />

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={branding.show_platform_brand}
                onChange={(e) => setBranding({ ...branding, show_platform_brand: e.target.checked })}
                className="rounded border-slate-300"
              />
              Mostrar marca de la plataforma en el pie de página público
            </label>

            <div className="pt-2 flex justify-end">
              <Button onClick={handleSave} loading={saving}>
                <Save className="h-4 w-4" />
                Guardar Identidad Visual
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live Preview */}
      <div className="lg:col-span-5">
        <Card className="sticky top-6 overflow-hidden">
          <CardHeader className="py-3.5 bg-slate-50 flex flex-row items-center justify-between">
            <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <Eye className="h-4 w-4" />
              Vista Previa en Vivo
            </span>
            <span className="text-[11px] font-mono text-slate-400">/registro/{event.slug}</span>
          </CardHeader>
          <div
            className="p-5 min-h-[420px]"
            style={{ backgroundColor: branding.background_color }}
          >
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
              {branding.cover_image_url ? (
                <img
                  src={branding.cover_image_url}
                  alt="Cover preview"
                  className="h-28 w-full object-cover"
                />
              ) : (
                <div
                  className="h-20 w-full"
                  style={{
                    background: `linear-gradient(135deg, ${branding.primary_color}, ${branding.secondary_color})`,
                  }}
                />
              )}
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3">
                  {branding.logo_url && (
                    <img
                      src={branding.logo_url}
                      alt="Logo preview"
                      className="h-10 w-10 rounded-lg object-contain border border-slate-200 bg-white p-1"
                    />
                  )}
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {branding.organizer_display_name || 'Organizador'}
                    </p>
                    <h4 className="text-base font-bold" style={{ color: branding.primary_color }}>
                      {event.name}
                    </h4>
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {branding.welcome_title || event.name}
                  </p>
                  <p className="text-xs text-slate-600">{branding.welcome_message}</p>
                </div>

                <div className="space-y-2 pt-2">
                  <div className="h-8 bg-slate-100 rounded-lg" />
                  <div className="h-8 bg-slate-100 rounded-lg" />
                  <div
                    className="h-9 rounded-xl flex items-center justify-center text-xs font-semibold text-white"
                    style={{ backgroundColor: branding.secondary_color }}
                  >
                    Confirmar Inscripción
                  </div>
                </div>
              </div>
            </div>
            {branding.show_platform_brand && (
              <p className="text-center text-[10px] text-slate-400 mt-3">
                Tecnología EventPass QR
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
