// v14.18: el historial de turnos vale más que el profesional asignado en la ficha (caso Torrente Bonkosky / Alascio).
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr } from './helpers.mjs';

const PROFES = [
  { email: 'mjalascio@plenus.ar', nombres: 'Maria Jose', apellido: 'ALASCIO', especialidad: 'Clinica Medica / Nutricion', config_turnos: { horarios: [] } },
  { email: 'psosa@plenus.ar', nombres: 'Paula Maria', apellido: 'SOSA LOPEZ', especialidad: 'Nutrición', config_turnos: { horarios: [] } },
];

// db simulada: el paciente tiene asignada a Sosa López; `historial` = turnos previos con Alascio; `yaDicho` = el bot ya se lo dijo hoy.
const armarDb = ({ historial, yaDicho }) => async (method, ruta) => {
  if (ruta.startsWith('profesionales?activo=eq.true')) return PROFES;
  if (ruta.startsWith('profesionales?email=eq.psosa')) return [{ nombres: 'Paula Maria', apellido: 'SOSA LOPEZ' }];
  if (ruta.startsWith('pacientes?id_paciente=eq.P-1')) return [{ nutricionista_email: 'psosa@plenus.ar', psicologa_email: null }];
  if (ruta.startsWith('turnos?id_paciente=eq.P-1&profesional_email=eq.mjalascio@plenus.ar&estado=neq.CANCELADO&select=id_turno'))
    return historial ? [{ id_turno: 't-viejo' }] : [];
  if (ruta.startsWith('whatsapp_mensajes?telefono=eq.5493815652974&remitente=eq.bot')) return yaDicho ? [{ fecha: '2026-11-30T15:29:00Z' }] : [];
  return [];
};
const correrAgendar = (estado) => correr('Herramienta: Agendar turno', {
  db: armarDb(estado),
  nodos: { 'Evaluar Paciente': { pacienteId: 'P-1', from: '5493815652974' } },
  query: { profesional_busqueda: 'Alascio', fecha: '2026-12-15', hora_inicio: '18:00' },
  ahora: '2026-11-30T15:30:00Z',
});

test('v14.18: con turnos previos con la profesional pedida, se agenda aunque la ficha diga otra', async () => {
  const { salida, llamadas } = await correrAgendar({ historial: true, yaDicho: false });
  assert.doesNotMatch(String(salida), /en la ficha/);
  assert.ok(llamadas.some((l) => l.ruta.includes('profesional_email=eq.mjalascio@plenus.ar&estado=neq.CANCELADO&select=id_turno')));
  assert.ok(!llamadas.some((l) => l.ruta.startsWith('whatsapp_mensajes')), 'no busca si ya se lo dijo');
});

test('v14.18: sin turnos previos, la primera vez lo dice y pregunta (regla de la ficha intacta)', async () => {
  const { salida } = await correrAgendar({ historial: false, yaDicho: false });
  assert.match(String(salida), /^No se agendó: en la ficha, el paciente tiene asignado\/a a Paula Maria SOSA LOPEZ/);
  assert.match(String(salida), /Decíselo UNA sola vez/);
});

test('v14.18: si ya se lo dijo en las últimas 24 h, no repite la pregunta y deriva', async () => {
  const { salida, llamadas } = await correrAgendar({ historial: false, yaDicho: true });
  assert.match(String(salida), /YA se lo dijiste/);
  assert.match(String(salida), /derivar_a_secretaria/);
  const q = llamadas.find((l) => l.ruta.startsWith('whatsapp_mensajes'));
  assert.match(q.ruta, /texto=ilike\.\*ficha\*&texto=ilike\.\*sosa\*/);
  assert.match(q.ruta, /fecha=gte\.2026-11-29T15:30:00/);
});
