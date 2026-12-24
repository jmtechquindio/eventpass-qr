import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const mockRpc = vi.fn();

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    activeOrg: { id: 'org-1', name: 'Org Demo' },
    activeRole: 'access_staff',
  }),
}));

vi.mock('@/services/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          in: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  {
                    id: 'evt-1',
                    name: 'Evento Activo',
                    status: 'active',
                    starts_at: '2026-11-10T14:00:00Z',
                  },
                ],
                error: null,
              }),
          }),
        }),
      }),
    }),
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

import { ScannerPage } from '@/modules/check-in/ScannerPage';

describe('ScannerPage integration', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('renders scanner controls and manual search for access staff', async () => {
    render(<ScannerPage />);
    expect(await screen.findByText(/Control de Acceso QR/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Iniciar Escáner/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Documento, nombre o REG-/i)).toBeInTheDocument();
  });
});
