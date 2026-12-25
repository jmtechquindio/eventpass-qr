import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mockRpc = vi.fn();

vi.mock('@/services/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    functions: {
      invoke: vi.fn().mockResolvedValue({ data: null, error: null }),
    },
  },
}));

import { PublicEventPage } from '@/modules/registrations/PublicEventPage';

const samplePayload = {
  event: {
    id: 'evt-1',
    name: 'Congreso Empresarial 2026',
    slug: 'congreso-empresarial',
    description: 'Encuentro anual',
    starts_at: '2026-11-10T14:00:00Z',
    ends_at: '2026-11-10T22:00:00Z',
    schedule_text: '09:00 - 17:00',
    location: 'Centro de Convenciones',
    max_capacity: 100,
    remaining_capacity: 50,
    public_registration_enabled: true,
    require_privacy_consent: true,
    privacy_notice_text: 'Autorizo tratamiento de datos.',
    privacy_policy_url: null,
  },
  branding: {
    organizer_display_name: 'Cámara Tech',
    logo_url: null,
    cover_image_url: null,
    primary_color: '#0F172A',
    secondary_color: '#2563EB',
    background_color: '#F8FAFC',
    welcome_title: 'Bienvenido al Congreso',
    welcome_message: 'Regístrate para obtener tu QR.',
    access_instructions: 'Presenta tu QR en la entrada.',
    show_platform_brand: false,
  },
  fields: [
    { id: 'f1', event_id: 'evt-1', field_key: 'first_name', label: 'Nombres', field_type: 'text', is_system: true, is_enabled: true, is_required: true, options: [], placeholder: null, sort_order: 1 },
    { id: 'f2', event_id: 'evt-1', field_key: 'last_name', label: 'Apellidos', field_type: 'text', is_system: true, is_enabled: true, is_required: true, options: [], placeholder: null, sort_order: 2 },
    { id: 'f3', event_id: 'evt-1', field_key: 'document_type', label: 'Tipo de documento', field_type: 'select', is_system: true, is_enabled: true, is_required: true, options: ['CC', 'CE'], placeholder: null, sort_order: 3 },
    { id: 'f4', event_id: 'evt-1', field_key: 'document_number', label: 'Número de documento', field_type: 'text', is_system: true, is_enabled: true, is_required: true, options: [], placeholder: null, sort_order: 4 },
    { id: 'f5', event_id: 'evt-1', field_key: 'email', label: 'Correo electrónico', field_type: 'email', is_system: true, is_enabled: true, is_required: true, options: [], placeholder: null, sort_order: 5 },
  ],
};

describe('PublicEventPage integration', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('loads event branding and completes public registration with QR accreditation', async () => {
    mockRpc.mockImplementation((fnName: string) => {
      if (fnName === 'get_public_event_by_slug') {
        return Promise.resolve({ data: samplePayload, error: null });
      }
      if (fnName === 'register_attendee_for_event') {
        return Promise.resolve({
          data: {
            registration_id: 'reg-1',
            registration_code: 'EP-2026-0001',
            qr_token: 'tok_secure_random_hash_payload_123',
            attendee: {
              first_name: 'María',
              last_name: 'López',
              document_type: 'CC',
              document_number: '1094888777',
              email: 'maria@ejemplo.co',
            },
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    render(
      <MemoryRouter initialEntries={['/registro/congreso-empresarial']}>
        <Routes>
          <Route path="/registro/:slug" element={<PublicEventPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Congreso Empresarial 2026')).toBeInTheDocument();
    expect(screen.getByText('Bienvenido al Congreso')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nombres/i), { target: { value: 'María' } });
    fireEvent.change(screen.getByLabelText(/Apellidos/i), { target: { value: 'López' } });
    fireEvent.change(screen.getByLabelText(/Número de documento/i), { target: { value: '1094888777' } });
    fireEvent.change(screen.getByLabelText(/Correo electrónico/i), { target: { value: 'maria@ejemplo.co' } });
    fireEvent.click(screen.getByRole('checkbox'));

    fireEvent.click(screen.getByRole('button', { name: /Confirmar Inscripción/i }));

    await waitFor(() => {
      expect(screen.getByText('EP-2026-0001')).toBeInTheDocument();
      expect(screen.getByText(/María López/)).toBeInTheDocument();
    });
  });

  it('shows capacity exhausted banner when remaining_capacity is 0', async () => {
    const fullPayload = {
      ...samplePayload,
      event: { ...samplePayload.event, remaining_capacity: 0 },
    };
    mockRpc.mockResolvedValueOnce({ data: fullPayload, error: null });

    render(
      <MemoryRouter initialEntries={['/registro/congreso-empresarial']}>
        <Routes>
          <Route path="/registro/:slug" element={<PublicEventPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Cupos agotados/i)).toBeInTheDocument();
  });
});
