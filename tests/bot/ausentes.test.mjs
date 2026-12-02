// v14.23: a las 7 h, los turnos de días anteriores sin llegada registrada pasan a AUSENTE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr } from './helpers.mjs';

const mantenimiento = (ahora) => correr('Enfriar Prospectos y Pre-reservas vencidas', {
  ahora, db: async (m, r) => (m === 'PATCH' && r.startsWith('turnos?fecha_turno=gte.2026-11-12') ? [{ id_turno: 't1' }, { id_turno: 't2' }] : []),
});

test('v14.23: a las 7 h marca AUSENTE solo AGENDADO/CONFIRMADO sin llegada, de días anteriores y desde el 12/11', async () => {
  const { salida, llamadas } = await mantenimiento('2026-12-03T10:05:00Z'); // 07:05 AR del 03/12
  const p = llamadas.find((l) => l.method === 'PATCH' && l.ruta.startsWith('turnos?fecha_turno=gte.2026-11-12'));
  assert.ok(p, 'hace el PATCH');
  assert.match(p.ruta, /fecha_turno=lt\.2026-12-03T00:00:00-03:00/, 'solo días anteriores (hoy no)');
  assert.match(p.ruta, /estado=in\.\(AGENDADO,CONFIRMADO\)/, 'no toca EN_ESPERA, ATENDIDO, CANCELADO ni PRE_RESERVA');
  assert.match(p.ruta, /hora_llegada=is\.null/, 'solo sin llegada registrada');
  assert.deepEqual(p.body, { estado: 'AUSENTE' });
  assert.equal(salida[0].json.ausentes, 2);
});

test('v14.23: fuera de las 7 h no hace nada', async () => {
  const { llamadas } = await mantenimiento('2026-12-03T15:00:00Z'); // 12 h AR
  assert.equal(llamadas.length, 0);
});
