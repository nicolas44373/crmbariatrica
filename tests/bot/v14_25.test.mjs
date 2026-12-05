// v14.25 (05/12/2026): bot sin servicio → derivación + una alerta por día; máximo 5 horarios a pacientes; sin "(virtual)".
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, nodo } from './helpers.mjs';

const EV = { from: '5493815507992', nombre: 'Nico', pacienteId: 'P-1', tipoContacto: 'paciente' };
const fallo = (yaHayAlerta) => correr('Guardar Mensaje Saliente (Bot)', {
  entrada: { error: 'OpenAI: Rate limit reached' },
  nodos: { 'Evaluar Paciente': EV, 'Agrupar mensajes seguidos': {}, 'Armar Contexto': {} },
  db: (m, r) => (m === 'GET' && r.startsWith('tareas?') ? (yaHayAlerta ? [{ descripcion: '[Bot sin servicio …]' }] : []) : []),
});

test('v14.25: si el agente falla, la conversación queda derivada y en modo humano, con el error en el motivo', async () => {
  const { salida, llamadas } = await fallo(false);
  assert.match(salida[0].json.output, /inconveniente técnico/);
  const p = llamadas.find((l) => l.method === 'PATCH' && l.ruta.startsWith('whatsapp_conversaciones') && l.body?.derivado === true);
  assert.ok(p, 'deriva');
  assert.equal(p.body.modo, 'humano');
  assert.match(p.body.derivado_motivo, /Bot sin servicio.*Rate limit/);
  const t = llamadas.filter((l) => l.method === 'POST' && l.ruta === 'tareas');
  assert.equal(t.length, 1);
  assert.match(t[0].body.descripcion, /^\[Bot sin servicio \d\d\/\d\d\/\d{4}\].*crédito de OpenAI/);
});

test('v14.25: si ya hay alerta del día, no crea otra tarea (pero igual deriva)', async () => {
  const { llamadas } = await fallo(true);
  assert.equal(llamadas.filter((l) => l.method === 'POST' && l.ruta === 'tareas').length, 0);
  assert.ok(llamadas.some((l) => l.method === 'PATCH' && l.body?.derivado === true));
});

// Agenda de pacientes: Alascio martes y jueves 16:20-20:20 (12 turnos por día)
const ALASCIO = { email: 'mjalascio@plenus.ar', nombres: 'María José', apellido: 'ALASCIO', especialidad: 'Nutrición', config_turnos: { duracionTurnoMinutos: 20,
  horarios: [{ dia: 2, horaInicio: '16:20', horaFin: '20:20' }, { dia: 4, horaInicio: '16:20', horaFin: '20:20', virtual: true }] } };
const db = (m, r) => (r.startsWith('profesionales') ? [ALASCIO] : r.startsWith('pacientes?id_paciente=eq.P-1&select=etiqueta') ? [{ etiqueta_activa: 'PREBARIATRICO_INICIAL' }] : []);
const horas = (s) => (String(s).match(/\b\d\d:\d\d\b/g) || []);

test('v14.25: próxima disponibilidad de un paciente → como máximo 5 horarios, repartidos en varios días', async () => {
  const { salida } = await correr('Herramienta: Próxima disponibilidad', { nodos: { 'Evaluar Paciente': EV }, db, query: { profesional_busqueda: 'Alascio' }, ahora: '2026-12-05T13:00:00Z' });
  const lineas = String(salida).split('\n').filter((l) => /\(\d{4}-\d\d-\d\d\):/.test(l));
  assert.equal(lineas.flatMap(horas).length, 5, String(salida));
  assert.ok(lineas.length >= 2, 'más de un día');
  assert.doesNotMatch(String(salida), /\(virtual\)/);
});

test('v14.25: consultar un día sin lugar → próximos días con como máximo 5 horarios', async () => {
  const { salida } = await correr('Herramienta: Consultar disponibilidad', { nodos: { 'Evaluar Paciente': EV }, db, query: { profesional_busqueda: 'Alascio', fecha: '2026-12-07' }, ahora: '2026-12-05T13:00:00Z' });
  const lineas = String(salida).split('\n').filter((l) => /\(\d{4}-\d\d-\d\d\):/.test(l));
  assert.equal(lineas.flatMap(horas).length, 5, String(salida));
});

test('v14.25: "Horarios de atención" ya no marca "(virtual)"', () => {
  const c = nodo('Herramienta: Horarios de atención').parameters.jsCode;
  assert.doesNotMatch(c, /' \(virtual\)'/);
});
