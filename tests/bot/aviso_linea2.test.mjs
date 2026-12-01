// v14.20: aviso diario por la Línea 2 a pacientes atendidos u operados en el último año sin ningún mensaje con nosotros.
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr } from './helpers.mjs';

const AHORA = '2026-12-02T14:05:00Z'; // 11:05 AR (el nodo solo corre a las 11 h)
const P = (id, nombres, telefono, extra = {}) => ({ id_paciente: id, nombres, telefono, telefono_2: null, ...extra });

function armarDb({ pacientes, atendidos = [], futuros = [], cirugias = [], mensajes = [], convs = [], profs = [], bajas = [], sinColumna = false }) {
  return async (method, ruta) => {
    if (method !== 'GET') return [];
    const off = Number((ruta.match(/offset=(\d+)/) || [])[1] || 0);
    const pag = (arr) => arr.slice(off, off + 1000);
    if (ruta.startsWith('pacientes?select=aviso_linea2_at')) { if (sinColumna) throw new Error('column pacientes.aviso_linea2_at does not exist'); return []; }
    if (ruta.startsWith('pacientes?aviso_linea2_at=is.null')) return pag(pacientes);
    if (ruta.startsWith('turnos?estado=eq.ATENDIDO')) return pag(atendidos);
    if (ruta.startsWith('turnos?estado=neq.CANCELADO&id_paciente=not.is.null&fecha_turno=gte.')) return pag(futuros);
    if (ruta.startsWith('cirugias?')) return pag(cirugias);
    if (ruta.startsWith('whatsapp_mensajes?select=telefono')) return pag(mensajes);
    if (ruta.startsWith('whatsapp_conversaciones?select=telefono,id_paciente')) return pag(convs);
    if (ruta.startsWith('whatsapp_vinculos?select=telefono,id_paciente')) return [];
    if (ruta.startsWith('profesionales?select=telefono')) return pag(profs);
    if (ruta.startsWith('crm_contactos?no_contactar=eq.true')) return pag(bajas);
    return [];
  };
}
const preparar = (datos, cfg = {}) => correr('Preparar Envíos del Sistema', {
  db: armarDb(datos), ahora: AHORA,
  cfg: { AUSENCIA_ACTIVO: 'false', RESCATE_ACTIVO: 'false', ESTANCAMIENTO_ACTIVO: 'false', POSTBARIATRICO_ACTIVO: 'false', AVISO_L2_ACTIVO: 'true', AVISO_L2_POR_DIA: '100', ...cfg },
}).then(({ salida }) => salida.map((s) => s.json));
const avisos = (out) => out.filter((j) => j.tipo === 'aviso_linea2');
const visita = (id, f = '2026-10-20T13:00:00Z') => ({ id_paciente: id, fecha_turno: f });

test('v14.20: atendido en el último año y sin mensajes → recibe el aviso por la Línea 2 con la plantilla aprobada', async () => {
  const out = await preparar({ pacientes: [P('P-1', 'ANA maria', '3815391177')], atendidos: [visita('P-1')] });
  const [a] = avisos(out);
  assert.ok(a);
  assert.equal(a.phoneNumberId, 'L2');
  assert.equal(a.metaPayload.template.name, 'plenus_aviso_whatsapp');
  assert.equal(a.metaPayload.template.components[0].parameters[0].text, 'Ana');
  assert.match(a.textoRegistro, /^Hola, Ana\. Te escribimos de Plenus – Cirugía Bariátrica\. Actualizamos nuestro WhatsApp/);
});

test('v14.20: operado en el último año (fecha realizada) también lo recibe; atendido hace más de un año no', async () => {
  const out = await preparar({
    pacientes: [P('P-1', 'Ana', '3815391177'), P('P-2', 'Luis', '3815391178')],
    cirugias: [{ id_paciente: 'P-1', fecha_realizada: '2026-03-10' }],
    atendidos: [], // P-2 sin visitas en el último año (la consulta ya filtra por fecha)
  });
  assert.deepEqual(avisos(out).map((a) => a.idPaciente), ['P-1']);
});

test('v14.20: queda afuera quien tuvo cualquier mensaje, turno próximo, celular de profesional, baja o celular inválido', async () => {
  const out = await preparar({
    pacientes: [P('P-1', 'Ana', '3815391177'), P('P-2', 'Bea', '0381 15-539-1100'), P('P-3', 'Ceci', '3815391133'), P('P-4', 'Dani', '3815391144'), P('P-5', 'Eva', '3815391155'), P('P-6', 'Fer', '123'), P('P-7', 'Gabi', '3815391166')],
    atendidos: ['P-1', 'P-2', 'P-3', 'P-4', 'P-5', 'P-6', 'P-7'].map((id) => visita(id)),
    mensajes: [{ telefono: '5493815391100' }],            // P-2 (mismo número en otro formato)
    futuros: [{ id_paciente: 'P-3' }],                    // turno próximo
    profs: [{ telefono: '381 5391144' }],                 // P-4: celular de un profesional
    bajas: [{ telefono: '5493815391155' }],               // P-5: pidió no ser contactado
    convs: [{ telefono: '5493815391199', id_paciente: 'P-7' }], // P-7: chat vinculado SIN mensajes → no cuenta
  });
  assert.deepEqual(avisos(out).map((a) => a.idPaciente).sort(), ['P-1', 'P-7']);
});

test('v14.20: un chat vinculado desde otro número con mensajes sí cuenta como contacto', async () => {
  const out = await preparar({
    pacientes: [P('P-1', 'Ana', '3815391177')], atendidos: [visita('P-1')],
    convs: [{ telefono: '5493819999999', id_paciente: 'P-1' }], mensajes: [{ telefono: '5493819999999' }],
  });
  assert.equal(avisos(out).length, 0);
});

test('v14.20: un celular compartido recibe un solo aviso, y hay tope diario (visita más reciente primero)', async () => {
  const pacientes = [P('P-1', 'Ana', '3815391177'), P('P-2', 'Hijo', '3815391177'), ...Array.from({ length: 5 }, (_, i) => P(`P-${10 + i}`, `N${i}`, `38150000${10 + i}`))];
  const atendidos = [visita('P-1', '2026-11-01T13:00:00Z'), visita('P-2', '2026-10-01T13:00:00Z'), ...pacientes.slice(2).map((p, i) => visita(p.id_paciente, `2026-0${i + 1}-15T13:00:00Z`))];
  const out = await preparar({ pacientes, atendidos }, { AVISO_L2_POR_DIA: '3' });
  const ids = avisos(out).map((a) => a.idPaciente);
  assert.equal(ids.length, 3);
  assert.equal(ids[0], 'P-1');
  assert.ok(!ids.includes('P-2'));
});

test('v14.20: apagado o sin la columna de marca → no se envía nada', async () => {
  const datos = { pacientes: [P('P-1', 'Ana', '3815391177')], atendidos: [visita('P-1')] };
  assert.equal(avisos(await preparar(datos, { AVISO_L2_ACTIVO: 'false' })).length, 0);
  const sinCol = await preparar({ ...datos, sinColumna: true });
  assert.equal(avisos(sinCol).length, 0);
  assert.match(sinCol.find((j) => j.tipo === 'resumen').errorAvisoLinea2, /aviso_linea2_at/);
});

test('v14.22: Preparar marca a los elegidos ANTES de enviar (un PATCH por tanda)', async () => {
  const pacientes = Array.from({ length: 3 }, (_, i) => P(`P-${i + 1}`, `N${i}`, `381539117${i}`));
  const { llamadas } = await correr('Preparar Envíos del Sistema', {
    db: armarDb({ pacientes, atendidos: pacientes.map((p) => visita(p.id_paciente)) }), ahora: AHORA,
    cfg: { AUSENCIA_ACTIVO: 'false', RESCATE_ACTIVO: 'false', ESTANCAMIENTO_ACTIVO: 'false', AVISO_L2_ACTIVO: 'true', AVISO_L2_POR_DIA: '100' },
  });
  const marca = llamadas.filter((l) => l.method === 'PATCH' && l.ruta.startsWith('pacientes?id_paciente=in.'));
  assert.equal(marca.length, 1);
  assert.match(marca[0].ruta, /in\.\(P-1,P-2,P-3\)&aviso_linea2_at=is\.null/);
  assert.ok(marca[0].body.aviso_linea2_at);
});

test('v14.22: Registrar procesa los 100 ítems aunque uno falle (antes se cortaba)', async () => {
  const prep = Array.from({ length: 100 }, (_, i) => ({ tipo: 'aviso_linea2', idPaciente: `P-${i}`, telefono: `38153900${String(i).padStart(2, '0')}`, phoneNumberId: 'L2', textoRegistro: `Hola ${i}` }));
  const { salida, llamadas } = await correr('Registrar Envíos del Sistema', {
    nodos: { 'Preparar Envíos del Sistema': prep },
    entrada: prep.map((_, i) => ({ messages: [{ id: `wamid.${i}` }] })),
    db: async (m, r, o) => { if (m === 'POST' && r === 'whatsapp_mensajes' && o.body?.texto === 'Hola 7') throw new Error('falla puntual'); return []; },
  });
  assert.equal(llamadas.filter((l) => l.method === 'PATCH' && l.ruta.startsWith('pacientes?id_paciente=eq.')).length, 100);
  assert.equal(salida[0].json.enviados, 100);
});

test('v14.20: Registrar marca al paciente aunque Meta rechace el envío, y deja la conversación en la Línea 2', async () => {
  const prep = [
    { tipo: 'aviso_linea2', idPaciente: 'P-1', telefono: '3815391177', phoneNumberId: 'L2', textoRegistro: 'Hola, Ana.' },
    { tipo: 'aviso_linea2', idPaciente: 'P-2', telefono: '3815391178', phoneNumberId: 'L2', textoRegistro: 'Hola, Luis.' },
  ];
  const { llamadas } = await correr('Registrar Envíos del Sistema', {
    nodos: { 'Preparar Envíos del Sistema': prep },
    entrada: [{ messages: [{ id: 'wamid.ok' }] }, { error: { message: 'Recipient not on WhatsApp' } }],
    db: async () => [],
  });
  const patches = llamadas.filter((l) => l.method === 'PATCH' && l.ruta.startsWith('pacientes?id_paciente=eq.'));
  assert.equal(patches.length, 2);
  assert.equal(patches[0].body.aviso_linea2_error, null);
  assert.match(patches[1].body.aviso_linea2_error, /not on WhatsApp/);
  const conv = llamadas.find((l) => l.ruta.startsWith('whatsapp_conversaciones?on_conflict'));
  assert.equal(conv.body.linea, 'L2');
  assert.equal(llamadas.filter((l) => l.ruta === 'whatsapp_mensajes').length, 1, 'solo el enviado queda en el historial');
});
