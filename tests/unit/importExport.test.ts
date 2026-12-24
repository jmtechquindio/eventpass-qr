import { describe, expect, it } from 'vitest';
import { parseAttendeeSpreadsheet } from '@/modules/attendees/ImportExportUtils';

describe('parseAttendeeSpreadsheet', () => {
  it('parses valid CSV rows and flags missing required fields or invalid emails', async () => {
    const csv = [
      'Nombres,Apellidos,Tipo Documento,Documento,Correo,Empresa',
      'Ana,Pérez,CC,10203040,ana@empresa.com,TechCorp',
      'Luis,,CC,998877,correo-invalido,Acme',
      'Carlos,Gómez,CE,,carlos@acme.co,Acme',
    ].join('\n');

    const file = new File([csv], 'asistentes.csv', { type: 'text/csv' });
    // Polyfill arrayBuffer for jsdom if needed
    if (!file.arrayBuffer) {
      Object.defineProperty(file, 'arrayBuffer', {
        value: async () => new TextEncoder().encode(csv).buffer,
      });
    }

    const rows = await parseAttendeeSpreadsheet(file);
    expect(rows).toHaveLength(3);
    expect(rows[0].error).toBeUndefined();
    expect(rows[0].first_name).toBe('Ana');
    expect(rows[1].error).toBeDefined();
    expect(rows[2].error).toBeDefined();
  });
});
