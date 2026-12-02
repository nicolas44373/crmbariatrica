// Pedidos 1.15 / D4.6 (caso Milagros): al reprogramar, el turno anterior queda en el historial (CANCELADO enlazado al
// nuevo, se ve "Reprogramado") y el nuevo nace AGENDADO.
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr } from './helpers.mjs';

const AHORA = '2026-11-30T14:00:00Z'; // lunes
const MENDOZA = { email: 'jpmendoza@plenus.ar', nombres: 'Juan Pablo', apellido: 'MENDOZA', especialidad: 'Cirujano', config_turnos: { duracionTurnoMinutos: 20, horarios: [1, 2, 3, 4, 5].map((dia) => ({ dia, horaInicio: '10:00', horaFin: '12:00' })) } };
const VIEJO = { id_turno: 'T-VIEJO', id_paciente: 'P-1', fecha_turno: '2026-12-04T10:00:00-03:00', profesional_email: MENDOZA.email, estado: 'CONFIRMADO', duracion_min: 20, especialidad: 'Cirujano', es_primera_vez: false, origen: 'bot', nota_interna: 'trae estudios', recordatorio_enviado_at: '2026-12-03T12:00:00Z' };
const EVPAC = { from: '549381', pacienteId: 'P-1', tipoContacto: 'paciente' };

function db({ fallaAlta = false } = {}) {
  return (m, r, o) => {
    if (r.startsWith('profesionales')) return [MENDOZA];
    if (m === 'GET' && r.startsWith('turnos?id_paciente=eq.P-1')) return [VIEJO];
    if (m === 'GET' && r.startsWith('turnos?id_turno=eq.T-VIEJO')) return [VIEJO];
    if (m === 'PATCH' && r.startsWith('turnos?id_turno=eq.T-VIEJO') && o?.body?.estado === 'CANCELADO') return [{ ...VIEJO, estado: 'CANCELADO' }];
    if (m === 'POST' && r === 'turnos') { if (fallaAlta) throw new Error('duplicate key'); return [{ ...o.body, id_turno: 'T-NUEVO' }]; }
    return [];
  };
}
const reprogramar = (opts) => correr('Herramienta: Reprogramar turno', {
  nodos: { 'Evaluar Paciente': EVPAC }, ahora: AHORA, db: db(opts),
  query: { fecha_actual: '2026-12-04', hora_actual: '10:00', nueva_fecha: '2026-12-09', nueva_hora: '10:40' },
});

test('1.15: el turno anterior queda CANCELADO y enlazado; el nuevo nace AGENDADO con los datos del anterior', async () => {
  const { salida, llamadas } = await reprogramar();
  assert.match(String(salida), /^Turno reprogramado: ahora es el miércoles 09\/12\/2026 a las 10:40/);
  const cancela = llamadas.find((l) => l.method === 'PATCH' && l.body?.estado === 'CANCELADO');
  const alta = llamadas.find((l) => l.method === 'POST' && l.ruta === 'turnos');
  const enlace = llamadas.find((l) => l.method === 'PATCH' && l.body?.reprogramado_a);
  assert.ok(cancela && alta && enlace);
  assert.ok(llamadas.indexOf(cancela) < llamadas.indexOf(alta), 'primero libera el horario');
  assert.equal(alta.body.estado, 'AGENDADO');
  assert.equal(alta.body.fecha_turno, '2026-12-09T10:40:00-03:00');
  assert.equal(alta.body.id_paciente, 'P-1');
  assert.equal(alta.body.profesional_email, MENDOZA.email);
  assert.equal(alta.body.nota_interna, 'trae estudios');
  assert.equal(alta.body.recordatorio_enviado_at, undefined, 'el nuevo vuelve a recibir su recordatorio');
  assert.equal(enlace.body.reprogramado_a, 'T-NUEVO');
  assert.ok(!llamadas.some((l) => l.method === 'PATCH' && l.body?.fecha_turno), 'ya no se cambia la fecha del mismo turno');
});

test('1.15: si el alta del nuevo falla, el anterior vuelve a su estado y se deriva', async () => {
  const { salida, llamadas } = await reprogramar({ fallaAlta: true });
  assert.match(String(salida), /No se pudo reprogramar/);
  const restaura = llamadas.filter((l) => l.method === 'PATCH' && l.ruta.startsWith('turnos?id_turno=eq.T-VIEJO')).pop();
  assert.deepEqual(restaura.body, { estado: 'CONFIRMADO' });
});
