// Sección 3 de Pedidos: aviso de turno agendado con el texto del documento, y rescate v2 con botón de baja (apagado).
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, wf } from './helpers.mjs';

const T = { id_turno: 't1', estado: 'AGENDADO', fecha_turno: '2026-12-03T16:20:00-03:00', id_paciente: 'P1', profesional_email: 'mjalascio@plenus.ar', es_videoconsulta: false };
const db = (turno = T) => (m, r) => {
  if (r.startsWith('turnos?')) return [turno];
  if (r.startsWith('pacientes?')) return [{ nombres: 'LUCRECIA', apellido: 'GOMEZ', telefono: '3815652974' }];
  if (r.startsWith('profesionales?')) return [{ nombres: 'María José', apellido: 'ALASCIO' }];
  return [];
};
const meta = (aprobadas) => (o) => ({ data: aprobadas.map((name) => ({ name, status: 'APPROVED' })) });
const avisar = (turno, aprobadas) => correr('Confirmar Turno', {
  nodos: { 'Webhook Confirmar Turno': { body: { id_turno: 't1' } } }, entrada: { body: { id_turno: 't1' } }, db: db(turno), meta: meta(aprobadas),
});

test('3: con la plantilla nueva aprobada → "Tu turno en Plenus quedó agendado" (no "Te confirmamos")', async () => {
  const { salida } = await avisar(T, ['plenus_turno_agendado', 'plenus_turno_agendado_virtual']);
  const j = salida[0].json;
  assert.equal(j.metaPayload.template.name, 'plenus_turno_agendado');
  assert.match(j.textoRegistro, /^Hola, Lucrecia\. Tu turno en Plenus quedó agendado: la Dra\. María José Alascio, el jueves 3 de diciembre a las 16:20, en Torre Vittalia/);
  assert.deepEqual(j.metaPayload.template.components[0].parameters.map((p) => p.text), ['Lucrecia', 'la Dra. María José Alascio', 'jueves 3 de diciembre', '16:20']);
});

test('3: virtual → "Tu consulta virtual en Plenus quedó agendada", con el profesional dos veces', async () => {
  const { salida } = await avisar({ ...T, es_videoconsulta: true }, ['plenus_turno_agendado', 'plenus_turno_agendado_virtual']);
  const j = salida[0].json;
  assert.equal(j.metaPayload.template.name, 'plenus_turno_agendado_virtual');
  assert.match(j.textoRegistro, /Tu consulta virtual en Plenus quedó agendada/);
  assert.equal(j.metaPayload.template.components[0].parameters.length, 5);
});

test('3: mientras Meta no apruebe la nueva, sigue la anterior', async () => {
  const { salida } = await avisar(T, ['plenus_confirmacion_turno']);
  assert.equal(salida[0].json.metaPayload.template.name, 'plenus_confirmacion_turno');
});

test('3: rescate v2 (botón de baja) configurado y el rescate sigue APAGADO', () => {
  for (const n of wf.nodes.filter((x) => x.name.startsWith('⚙️ Config'))) {
    assert.ok(n.parameters.jsCode.includes("'plenus_rescate_frio_v2'"), n.name);
    assert.ok(n.parameters.jsCode.includes("'plenus_rescate_hibernado_v2'"), n.name);
    assert.ok(/RESCATE_ACTIVO:\s+v\('RESCATE_ACTIVO'\)\s+\|\| 'false'/.test(n.parameters.jsCode), n.name + ': rescate apagado');
  }
  const c = wf.nodes.find((x) => x.name === 'Preparar Envíos del Sistema').parameters.jsCode;
  assert.doesNotMatch(c, /respondé BAJA/);
});
