import { useEffect, useRef, useState } from 'react';
import { ListChecks, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/services/supabase';
import type { EventRecord, FieldType, RegistrationField } from '@/types/domain';
import { slugify } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';

interface Props {
  event: EventRecord;
  onEventUpdated: (ev: EventRecord) => void;
}

export function EventFormBuilder({ event, onEventUpdated }: Props) {
  const [fields, setFields] = useState<RegistrationField[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<FieldType>('text');
  const [newOptions, setNewOptions] = useState('');
  const [savingRules, setSavingRules] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const updateSeqRef = useRef(0);

  const loadFields = async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('registration_fields')
      .select('*')
      .eq('event_id', event.id)
      .order('sort_order', { ascending: true });
    if (data) setFields(data as RegistrationField[]);
  };

  useEffect(() => {
    loadFields();
  }, [event.id]);

  const toggleField = async (field: RegistrationField, key: 'is_enabled' | 'is_required') => {
    if (!supabase) return;
    setErrorMsg(null);
    const nextVal = !field[key];
    const { error } = await supabase
      .from('registration_fields')
      .update({ [key]: nextVal })
      .eq('id', field.id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    loadFields();
  };

  const addCustomField = async () => {
    if (!supabase || !newLabel.trim()) return;
    setErrorMsg(null);
    const key = `custom_${slugify(newLabel)}_${Date.now().toString().slice(-4)}`;
    const optionsArray =
      newType === 'select'
        ? newOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const { error } = await supabase.from('registration_fields').insert({
      event_id: event.id,
      field_key: key,
      label: newLabel.trim(),
      field_type: newType,
      is_system: false,
      is_enabled: true,
      is_required: false,
      options: optionsArray,
      sort_order: fields.length + 1,
    });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setNewLabel('');
    setNewOptions('');
    loadFields();
  };

  const deleteCustomField = async (id: string) => {
    if (!supabase) return;
    setErrorMsg(null);
    const { error } = await supabase.from('registration_fields').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    loadFields();
  };

  const updateRule = async (patch: Partial<EventRecord>) => {
    if (!supabase) return;
    const seq = ++updateSeqRef.current;
    const previous = event;
    // Optimistic update so checkboxes and selects respond immediately
    onEventUpdated({ ...event, ...patch });
    setSavingRules(true);
    setErrorMsg(null);
    const { data, error } = await supabase
      .from('events')
      .update(patch)
      .eq('id', event.id)
      .select('*')
      .single();
    if (seq === updateSeqRef.current) {
      setSavingRules(false);
      if (error) {
        onEventUpdated(previous);
        setErrorMsg(error.message);
        return;
      }
      if (data) onEventUpdated(data as EventRecord);
    } else if (error) {
      setErrorMsg(error.message);
    }
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {errorMsg}
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Reglas de Inscripción y Estado</CardTitle>
          <CardDescription>
            Controla la publicación, límites de duplicados y autorización de datos personales.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Select
            label="Estado del evento"
            value={event.status}
            disabled={savingRules}
            onChange={(e) => updateRule({ status: e.target.value as EventRecord['status'] })}
          >
            <option value="draft">Borrador (no visible al público)</option>
            <option value="published">Publicado (inscripciones abiertas)</option>
            <option value="active">Activo (en curso)</option>
            <option value="finished">Finalizado</option>
            <option value="cancelled">Cancelado</option>
          </Select>

          <Input
            label="Capacidad máxima"
            type="number"
            defaultValue={event.max_capacity}
            onBlur={(e) => {
              const val = Number(e.target.value);
              if (val > 0 && val !== event.max_capacity) updateRule({ max_capacity: val });
            }}
          />

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-2">
            <input
              type="checkbox"
              checked={event.public_registration_enabled}
              onChange={(e) => updateRule({ public_registration_enabled: e.target.checked })}
            />
            Habilitar registro público mediante enlace
          </label>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-2">
            <input
              type="checkbox"
              checked={event.allow_duplicate_document}
              onChange={(e) => updateRule({ allow_duplicate_document: e.target.checked })}
            />
            Permitir mismo número de documento más de una vez
          </label>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={event.allow_duplicate_email}
              onChange={(e) => updateRule({ allow_duplicate_email: e.target.checked })}
            />
            Permitir correo electrónico duplicado
          </label>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={event.require_privacy_consent}
              onChange={(e) => updateRule({ require_privacy_consent: e.target.checked })}
            />
            Exigir autorización de datos (Ley 1581 de 2012)
          </label>

          {/* Recurrencia, Solo Asistencia y Opciones de Carnet/Certificado */}
          <div className="md:col-span-2 pt-3 mt-1 border-t border-slate-100 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Modalidad, Recurrencia y Entregables
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(event.is_recurring)}
                  onChange={(e) =>
                    updateRule({
                      is_recurring: e.target.checked,
                      recurrence_rule: e.target.checked
                        ? event.recurrence_rule === 'single' || !event.recurrence_rule
                          ? 'daily'
                          : event.recurrence_rule
                        : 'single',
                      allow_multiple_checkins: e.target.checked
                        ? Boolean(event.allow_multiple_checkins)
                        : false,
                    })
                  }
                />
                El evento se repite (múltiples días o sesiones)
              </label>

              {event.is_recurring && (
                <Select
                  label="Frecuencia de repetición"
                  value={event.recurrence_rule || 'daily'}
                  disabled={savingRules}
                  onChange={(e) =>
                    updateRule({
                      recurrence_rule: e.target.value as EventRecord['recurrence_rule'],
                    })
                  }
                >
                  <option value="daily">Diario (varios días consecutivos)</option>
                  <option value="weekly">Semanal</option>
                  <option value="custom">Sesiones personalizadas</option>
                </Select>
              )}

              {event.is_recurring && (
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(event.allow_multiple_checkins)}
                    onChange={(e) => updateRule({ allow_multiple_checkins: e.target.checked })}
                  />
                  Permitir registrar asistencia 1 vez por día con el mismo QR
                </label>
              )}

              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(event.attendance_only)}
                  onChange={(e) =>
                    updateRule({
                      attendance_only: e.target.checked,
                      ...(e.target.checked
                        ? { certificate_enabled: false, diploma_enabled: false, carnet_enabled: false }
                        : {}),
                    })
                  }
                />
                Solo tomar asistencia (sin carnet ni certificado)
              </label>

              {!event.attendance_only && (
                <>
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(event.diploma_enabled ?? event.certificate_enabled)}
                      onChange={(e) => {
                        const nextDiploma = e.target.checked;
                        const currentCarnet = Boolean(event.carnet_enabled ?? event.certificate_enabled);
                        updateRule({
                          diploma_enabled: nextDiploma,
                          certificate_enabled: nextDiploma || currentCarnet,
                        });
                      }}
                    />
                    Habilitar Diploma / Certificado (opcional)
                  </label>

                  <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(event.carnet_enabled ?? event.certificate_enabled)}
                      onChange={(e) => {
                        const nextCarnet = e.target.checked;
                        const currentDiploma = Boolean(event.diploma_enabled ?? event.certificate_enabled);
                        updateRule({
                          carnet_enabled: nextCarnet,
                          certificate_enabled: nextCarnet || currentDiploma,
                        });
                      }}
                    />
                    Habilitar Carnet PDF (opcional)
                  </label>
                </>
              )}
            </div>
          </div>

          <Input
            label="URL Política de Tratamiento de Datos (opcional)"
            placeholder="https://tuorganizacion.com/privacidad"
            defaultValue={event.privacy_policy_url || ''}
            onBlur={(e) => {
              const val = e.target.value.trim() || null;
              if (val !== event.privacy_policy_url) updateRule({ privacy_policy_url: val });
            }}
          />

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Aviso de Privacidad (visible en el formulario público)
            </label>
            <textarea
              rows={2}
              defaultValue={event.privacy_notice_text || ''}
              onBlur={(e) => {
                const val = e.target.value.trim() || null;
                if (val !== event.privacy_notice_text) updateRule({ privacy_notice_text: val });
              }}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-blue-600" />
            Campos del Formulario
          </CardTitle>
          <CardDescription>
            Activa, desactiva o marca como obligatorios los campos del formulario y agrega preguntas personalizadas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {fields.map((f) => (
              <div key={f.id} className="px-4 py-3 flex items-center justify-between gap-4 bg-white">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {f.label}{' '}
                    <span className="text-xs text-slate-400 font-normal">({f.field_type})</span>
                  </p>
                  {f.field_type === 'select' && f.options?.length > 0 && (
                    <p className="text-xs text-slate-500">Opciones: {f.options.join(', ')}</p>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={f.is_enabled}
                      onChange={() => toggleField(f, 'is_enabled')}
                    />
                    Activo
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={f.is_required}
                      disabled={!f.is_enabled}
                      onChange={() => toggleField(f, 'is_required')}
                    />
                    Obligatorio
                  </label>
                  {!f.is_system && (
                    <button
                      type="button"
                      onClick={() => deleteCustomField(f.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Agregar pregunta personalizada
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                placeholder="Ej. Restricción alimentaria"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
              <Select
                value={newType}
                onChange={(e) => setNewType(e.target.value as FieldType)}
              >
                <option value="text">Texto corto</option>
                <option value="select">Lista desplegable</option>
                <option value="textarea">Texto largo</option>
                <option value="checkbox">Casilla de verificación</option>
                <option value="number">Número</option>
              </Select>
              <Button type="button" onClick={addCustomField} variant="secondary">
                <Plus className="h-4 w-4" />
                Agregar Campo
              </Button>
            </div>
            {newType === 'select' && (
              <Input
                placeholder="Opciones separadas por coma (ej. Ninguna, Vegetariano, Vegano)"
                value={newOptions}
                onChange={(e) => setNewOptions(e.target.value)}
              />
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
