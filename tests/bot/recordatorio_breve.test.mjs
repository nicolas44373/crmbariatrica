// v14.24: recordatorio breve 2 horas antes del primer turno del día, solo si el paciente no confirmó (Pedidos 1.1 y 1.2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr } from './helpers.mjs';

const NODO = 'Recordatorio breve 2 h antes';
const AHORA = '2026-12-03T11:40:00Z'; // 08:40 AR del 03/12
const T = (h) => `2026-12-03T${h}:00-03:00`;
const REC = '2026-12-02T12:00:00Z';   // recibió el recordatorio del día anterior
const base = { profesional_email: 'mjalascio@plenus.ar', es_videoconsulta: false, recordatorio_enviado_at: REC, recordatorio_breve_at: null, estado: 'AGENDADO' };

const TURNOS = [
  { ...base, id_turno: 'a1', id_paciente: 'A', fecha_turno: T('10:40') },                                       // ✔ uno
  { ...base, id_turno: 'b1', id_paciente: 'B', fecha_turno: T('10:40'), estado: 'CONFIRMADO' },                 // ya confirmó
  { ...base, id_turno: 'c1', id_paciente: 'C', fecha_turno: T('14:00') },                                       // falta mucho
  { ...base, id_turno: 'd1', id_paciente: 'D', fecha_turno: T('10:20') },                                       // ✔ varios
  { ...base, id_turno: 'd2', id_paciente: 'D', fecha_turno: T('11:00'), profesional_email: 'psosa@plenus.ar' },
  { ...base, id_turno: 'e1', id_paciente: 'E', fecha_turno: T('10:40'), recordatorio_breve_at: '2026-12-03T11:30:00Z' }, // ya lo recibió
  { ...base, id_turno: 'f1', id_paciente: 'F', fecha_turno: T('10:40'), recordatorio_enviado_at: null },        // nunca se le pidió confirmación
  { ...base, id_turno: 'g1', id_paciente: 'G', fecha_turno: T('10:40'), es_videoconsulta: true },               // virtual: queda afuera
  { ...base, id_turno: 'h1', id_paciente: 'H', fecha_turno: T('08:00'), estado: 'ATENDIDO' },                   // su primer turno ya pasó
  { ...base, id_turno: 'h2', id_paciente: 'H', fecha_turno: T('10:40') },
];
const PACS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((id) => ({ id_paciente: id, nombres: `NOMBRE${id} SEGUNDO`, apellido: `APELLIDO${id}`, telefono: '3816000000' }));

function db(m, r) {
  if (m === 'GET' && r.startsWith('turnos?')) return TURNOS;
  if (m === 'GET' && r.startsWith('pacientes?')) return PACS;
  return [];
}
const aprobadas = (nombres) => (o) => (o.method === 'GET' || !o.method)
  ? { data: nombres.map((name) => ({ name, status: 'APPROVED' })) }
  : { messages: [{ id: 'wamid.' + Math.random() }] };
const correrBreve = (opts = {}) => correr(NODO, { db, ahora: AHORA, meta: aprobadas(['plenus_recordatorio_breve', 'plenus_recordatorio_breve_varios']), ...opts });
const envios = (llamadas) => llamadas.filter((l) => l.method === 'POST' && String(l.ruta).includes('/messages'));

test('v14.24: manda el breve solo a quien no confirmó, con turno en ~2 h y recordatorio previo', async () => {
  const { salida, llamadas } = await correrBreve();
  const e = envios(llamadas);
  assert.equal(e.length, 2, 'solo A (un turno) y D (varios)');
  const porPayload = Object.fromEntries(e.map((x) => [x.body.template.components[1].parameters[0].payload, x.body.template]));
  const a = porPayload['CONFIRMAR_DIA_A_2026-12-03'];
  assert.equal(a.name, 'plenus_recordatorio_breve');
  assert.deepEqual(a.components[0].parameters.map((p) => p.text), ['Nombrea', '10:40', 'la Dra. María José Alascio']);
  const d = porPayload['CONFIRMAR_DIA_D_2026-12-03'];
  assert.equal(d.name, 'plenus_recordatorio_breve_varios');
  assert.deepEqual(d.components[0].parameters.map((p) => p.text), ['Nombred', 'a las 10:20 con la Dra. María José Alascio y a las 11:00 con la Lic. Paula Sosa López']);
  assert.equal(salida[0].json.enviados, 2);
  assert.equal(salida[0].json.omitidosVirtual, 1);
});

test('v14.24: marca los turnos ANTES de enviar, registra el mensaje y deja tarea a la secretaría', async () => {
  const { llamadas } = await correrBreve();
  const iMarca = llamadas.findIndex((l) => l.method === 'PATCH' && l.ruta.startsWith('turnos?id_turno=in.'));
  const iEnvio = llamadas.findIndex((l) => l.method === 'POST' && String(l.ruta).includes('/messages'));
  assert.ok(iMarca >= 0 && iMarca < iEnvio, 'marca antes de enviar');
  assert.match(llamadas[iMarca].ruta, /in\.\(a1,d1,d2\)|in\.\(d1,d2,a1\)/);
  assert.ok(llamadas[iMarca].body.recordatorio_breve_at);
  const registros = llamadas.filter((l) => l.method === 'POST' && l.ruta === 'whatsapp_mensajes');
  assert.equal(registros.length, 2);
  assert.ok(registros.some((r) => r.body.texto === 'Hola, Nombrea. Te esperamos hoy a las 10:40 con la Dra. María José Alascio en Torre Vittalia, Santiago 157, Piso 9 “F”. Confirmanos tu asistencia tocando el botón 👇\n\n[Confirmo asistencia]\n\nEl equipo de Plenus'));
  const tareas = llamadas.filter((l) => l.method === 'POST' && l.ruta === 'tareas');
  assert.equal(tareas.length, 2);
  assert.ok(tareas.every((t) => t.body.descripcion.startsWith('[Sin confirmar hoy]') && t.body.id_paciente));
});

test('v14.24: si Meta rechaza el envío, la tarea pide llamarlo y no queda registrado como enviado', async () => {
  const meta = (o) => (o.method === 'POST' ? (() => { throw new Error('131026 no entregable'); })() : { data: [{ name: 'plenus_recordatorio_breve', status: 'APPROVED' }] });
  const { salida, llamadas } = await correrBreve({ meta });
  assert.equal(llamadas.filter((l) => l.ruta === 'whatsapp_mensajes').length, 0);
  const tareas = llamadas.filter((l) => l.ruta === 'tareas');
  assert.ok(tareas.length >= 1 && tareas.every((t) => /NO se pudo enviar/.test(t.body.descripcion)));
  assert.equal(salida[0].json.enviados, 0);
});

test('v14.24: sin la plantilla aprobada en Meta no hace nada', async () => {
  const { llamadas } = await correrBreve({ meta: aprobadas(['plenus_recordatorio_turno']) });
  assert.equal(envios(llamadas).length, 0);
  assert.equal(llamadas.filter((l) => l.method === 'PATCH').length, 0);
});

test('v14.24: si solo está aprobada la de un turno, a quien tiene varios le manda la de su primer turno', async () => {
  const { llamadas } = await correrBreve({ meta: aprobadas(['plenus_recordatorio_breve']) });
  const e = envios(llamadas);
  assert.equal(e.length, 2);
  assert.ok(e.every((x) => x.body.template.name === 'plenus_recordatorio_breve'));
});

test('v14.24: fuera de 7 a 21 h o apagado, no hace nada', async () => {
  assert.equal((await correrBreve({ ahora: '2026-12-03T09:00:00Z' })).llamadas.length, 0); // 06 h AR
  const { llamadas } = await correrBreve({ cfg: { RECORDATORIO_BREVE_ACTIVO: 'false' } });
  assert.equal(llamadas.length, 0);
});

test('v14.24: la confirmación escrita sigue contando un solo recordatorio pendiente (el breve no suma)', async () => {
  // La herramienta cuenta días con recordatorio_enviado_at; el breve usa otra columna.
  const { nodo } = await import('./helpers.mjs');
  const c = nodo('Herramienta: Confirmar asistencia').parameters.jsCode;
  assert.match(c, /recordatorio_enviado_at\)\.map\(\(t\) => fechaAR/);
  assert.doesNotMatch(c, /recordatorio_breve_at/);
});
