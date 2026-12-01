// v14.19: aceptar una pre-reserva deja el turno AGENDADO (CONFIRMADO lo pone solo el paciente con el recordatorio).
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr } from './helpers.mjs';

const correrConfirmar = (estado) => correr('Confirmar Turno', {
  nodos: { 'Webhook Confirmar Turno': { headers: {}, body: { id_turno: 't-1', email_secretaria: 'sec@plenus.ar' } } },
  ahora: '2026-11-30T15:00:00Z',
  db: async (method, ruta) => {
    if (method === 'GET' && ruta.startsWith('turnos?id_turno=eq.t-1'))
      return [{ id_turno: 't-1', estado, fecha_turno: '2027-01-11T15:20:00+00:00', id_paciente: estado === 'PRE_RESERVA' ? null : 'P-9', profesional_email: 'jpmendoza@plenus.ar', es_videoconsulta: false }];
    if (ruta.startsWith('rpc/confirmar_prereserva_bot')) return { ok: true, id_paciente: 'P-9', telefono: '5493810000000', nombres: 'Ana', profesional: 'Juan Pablo Mendoza' };
    if (ruta.startsWith('pacientes?id_paciente=eq.P-9')) return [{ nombres: 'Ana', telefono: '5493810000000' }];
    return [];
  },
});

test('v14.19: al aceptar la pre-reserva, el turno queda AGENDADO', async () => {
  const { salida, llamadas } = await correrConfirmar('PRE_RESERVA');
  const rpc = llamadas.findIndex((l) => l.ruta.startsWith('rpc/confirmar_prereserva_bot'));
  const patch = llamadas.findIndex((l) => l.method === 'PATCH' && l.ruta.startsWith('turnos?id_turno=eq.t-1&estado=eq.CONFIRMADO'));
  assert.ok(rpc >= 0 && patch > rpc, 'después de la RPC lo pasa a AGENDADO');
  assert.deepEqual(llamadas[patch].body, { estado: 'AGENDADO' });
  assert.equal(salida[0].json.id_paciente, 'P-9');
});

test('v14.19: avisar el turno de un paciente existente no cambia su estado', async () => {
  const { llamadas } = await correrConfirmar('AGENDADO');
  assert.ok(!llamadas.some((l) => l.method === 'PATCH' && l.ruta.startsWith('turnos')));
});
