// Pedidos 1.1: un recordatorio por paciente y por día, el botón confirma los turnos de su mensaje,
// confirmación escrita con un solo recordatorio pendiente, y quien responde a un mensaje automático ya está identificado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, nodo } from './helpers.mjs';

const PAC = { id_paciente: 'P1', nombres: 'LUCRECIA MARIA', apellido: 'GOMEZ', telefono: '3815652974' };
const t = (id, h, email = 'mjalascio@plenus.ar') => ({ id_turno: id, id_paciente: 'P1', fecha_turno: `2026-12-03T${h}:00-03:00`, profesional_email: email, estado: 'AGENDADO' });
const aprobadas = (o) => (o.method === 'GET' || !o.method)
  ? { data: ['plenus_recordatorio_turno', 'plenus_recordatorio_varios'].map((name) => ({ name, status: 'APPROVED' })) }
  : { messages: [{ id: 'wamid.x' }] };
const dbRec = (m, r) => (r.startsWith('pacientes?') ? [PAC] : []);
const recordatorios = (turnos) => correr('Preparar Recordatorios', { entrada: turnos, db: dbRec, meta: aprobadas });

test('1.1: dos turnos el mismo día → UN solo recordatorio, plantilla de varios, botón CONFIRMAR_DIA', async () => {
  const { salida } = await recordatorios([t('t1', '16:20'), t('t2', '17:00', 'psosa@plenus.ar')]);
  assert.equal(salida.length, 1);
  const tpl = salida[0].json.metaPayload.template;
  assert.equal(tpl.name, 'plenus_recordatorio_varios');
  assert.deepEqual(tpl.components[0].parameters.map((p) => p.text), ['Lucrecia', 'jueves 3 de diciembre', 'a las 16:20 con la Dra. María José Alascio y a las 17:00 con la Lic. Paula Sosa López']);
  assert.equal(tpl.components[1].parameters[0].payload, 'CONFIRMAR_DIA_P1_2026-12-03');
  assert.deepEqual(salida[0].json.idTurnos, ['t1', 't2']);
});

test('1.1/1.3: un turno → plantilla de un turno, nombre de pila con mayúscula y profesional con título', async () => {
  const { salida } = await recordatorios([t('t1', '16:20')]);
  const tpl = salida[0].json.metaPayload.template;
  assert.equal(tpl.name, 'plenus_recordatorio_turno');
  assert.deepEqual(tpl.components[0].parameters.map((p) => p.text), ['Lucrecia', 'jueves 3 de diciembre', '16:20', 'la Dra. María José Alascio']);
});

const aprobadasConVirtual = (o) => (o.method === 'GET' || !o.method)
  ? { data: ['plenus_recordatorio_turno', 'plenus_recordatorio_varios', 'plenus_recordatorio_virtual'].map((name) => ({ name, status: 'APPROVED' })) }
  : { messages: [{ id: 'wamid.x' }] };

test('1.14: turno virtual → plantilla virtual sin la dirección', async () => {
  const { salida } = await correr('Preparar Recordatorios', { entrada: [{ ...t('t1', '20:00', 'jpmendoza@plenus.ar'), es_videoconsulta: true }], db: dbRec, meta: aprobadasConVirtual });
  assert.equal(salida.length, 1);
  const tpl = salida[0].json.metaPayload.template;
  assert.equal(tpl.name, 'plenus_recordatorio_virtual');
  assert.deepEqual(tpl.components[0].parameters.map((p) => p.text), ['Lucrecia', 'jueves 3 de diciembre', '20:00', 'el Dr. Juan Pablo Mendoza']);
  assert.doesNotMatch(salida[0].json.textoRegistro, /Torre Vittalia/);
  assert.match(salida[0].json.textoRegistro, /tenés tu consulta virtual con el Dr\. Juan Pablo Mendoza\. Ese horario está reservado especialmente para vos\. La secretaría te va a escribir por acá antes de la consulta para coordinar la videollamada\./);
});

test('1.14: virtual + presencial el mismo día → el presencial con dirección y el virtual aparte, sin dirección', async () => {
  const { salida } = await correr('Preparar Recordatorios', { entrada: [t('t1', '16:20'), { ...t('t2', '20:00', 'jpmendoza@plenus.ar'), es_videoconsulta: true }], db: dbRec, meta: aprobadasConVirtual });
  assert.equal(salida.length, 2);
  const nombres = salida.map((s) => s.json.metaPayload.template.name).sort();
  assert.deepEqual(nombres, ['plenus_recordatorio_turno', 'plenus_recordatorio_virtual']);
});

test('1.14: mientras Meta no apruebe la virtual, sale la común (como hasta ahora)', async () => {
  const { salida } = await correr('Preparar Recordatorios', { entrada: [{ ...t('t1', '20:00'), es_videoconsulta: true }], db: dbRec, meta: aprobadas });
  assert.equal(salida[0].json.metaPayload.template.name, 'plenus_recordatorio_turno');
});

test('1.1: el botón del recordatorio confirma SOLO los turnos de ese paciente ese día y responde "Gracias, {nombre}. Te esperamos."', async () => {
  const db = (m, r) => {
    if (m === 'PATCH' && r.startsWith('turnos?')) return [{ id_turno: 't1', id_paciente: 'P1' }, { id_turno: 't2', id_paciente: 'P1' }];
    if (r.startsWith('pacientes?')) return [PAC];
    return [];
  };
  const { salida, llamadas } = await correr('Actualizar Estado Turno', {
    db, entrada: { idTurno: null, idPacienteDia: 'P1', fechaDia: '2026-12-03', esConfirmacion: true, telefono: '5493815652974', phoneNumberId: 'L1' },
  });
  const p = llamadas.find((l) => l.method === 'PATCH' && l.ruta.startsWith('turnos?'));
  assert.match(p.ruta, /id_paciente=eq\.P1/);
  assert.match(p.ruta, /fecha_turno=gte\.2026-12-03T00:00:00-03:00&fecha_turno=lte\.2026-12-03T23:59:59-03:00/);
  assert.match(p.ruta, /estado=in\.\(AGENDADO,CONFIRMADO\)/, 'no revive cancelados ni ausentes');
  assert.deepEqual(p.body, { estado: 'CONFIRMADO' });
  assert.equal(salida[0].json.output, 'Gracias, Lucrecia. Te esperamos.');
});

const EV = { pacienteId: 'P1', from: '5493815652974' };
const futuro = (id, fecha, rec = true, estado = 'AGENDADO') => ({ id_turno: id, fecha_turno: `${fecha}T16:20:00-03:00`, estado, recordatorio_enviado_at: rec ? '2026-12-02T12:00:00Z' : null });
const confirmarEscrito = (turnos, query = {}) => correr('Herramienta: Confirmar asistencia', {
  nodos: { 'Evaluar Paciente': EV }, query, ahora: '2026-12-02T20:00:00Z',
  db: (m, r) => (m === 'GET' && r.startsWith('turnos?') ? turnos : []),
});

test('1.1: "confirmo" con UN recordatorio pendiente → confirma los turnos de ese día', async () => {
  const { salida, llamadas } = await confirmarEscrito([futuro('t1', '2026-12-03'), futuro('t2', '2026-12-03'), futuro('t3', '2026-12-20', false)]);
  const p = llamadas.find((l) => l.method === 'PATCH');
  assert.match(p.ruta, /id_turno=in\.\(t1,t2\)/);
  assert.match(String(salida), /^Asistencia confirmada/);
});

test('1.1: "confirmo" con DOS recordatorios pendientes → no confirma y pide tocar cada botón', async () => {
  const { salida, llamadas } = await confirmarEscrito([futuro('t1', '2026-12-03'), futuro('t2', '2026-12-04')]);
  assert.equal(llamadas.filter((l) => l.method === 'PATCH').length, 0);
  assert.match(String(salida), /más de un recordatorio pendiente/);
});

test('1.1: quien responde a un mensaje automático de los últimos 7 días queda identificado (no se le pide DNI)', () => {
  const c = nodo('Evaluar Paciente').parameters.jsCode;
  assert.match(c, /cv0\?\.id_paciente != null && cv0\.ultimo_mensaje_sistema_at && Date\.now\(\) - new Date\(cv0\.ultimo_mensaje_sistema_at\)\.getTime\(\) < 7 \* 86400000/);
});

test('1.1: la tarea de las 15 h sigue apagada y el recordatorio breve está conectado', async () => {
  const { wf } = await import('./helpers.mjs');
  assert.equal(nodo('Cron diario 15 hs (turnos sin confirmar)').disabled, true);
  assert.equal(wf.connections['Cron cada 10 min (recordatorio breve)'].main[0][0].node, '⚙️ Config (Recordatorio breve)');
  assert.equal(wf.connections['⚙️ Config (Recordatorio breve)'].main[0][0].node, 'Recordatorio breve 2 h antes');
});
