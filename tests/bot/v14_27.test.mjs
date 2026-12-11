// v14.27 (11/12/2026): el bot nunca dice que una consulta no tiene costo (caso Cristina) y, en horario de secretaría,
// un chat tomado no vuelve solo al bot por la regla de las 2 horas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, v5Prompt } from './helpers.mjs';

const EV = { from: '5493816037241', nombre: 'Cristina', pacienteId: 'P-1', tipoContacto: 'paciente', secretariaAbierta: false, texto: 'Estoy sin dinero dijeron que nada me cobra' };
const guardar = (output) => correr('Guardar Mensaje Saliente (Bot)', {
  entrada: { output, intermediateSteps: [] },
  nodos: { 'Evaluar Paciente': EV, 'Agrupar mensajes seguidos': {}, 'Armar Contexto': {} },
  db: () => [],
});
const derivoPorPrecio = (llamadas) => llamadas.some((l) => l.method === 'PATCH' && l.body?.derivado === true && /Consulta de precios/.test(l.body.derivado_motivo) && l.body.modo === 'humano');

test('v14.27: "La consulta con el Dr. Mendoza no tiene costo para vos" → no se envía y deriva por precio (caso Cristina 09/12)', async () => {
  const { salida, llamadas } = await guardar('Así es, Cristina. La consulta con el Dr. Mendoza no tiene costo para vos. Si necesitás algo más, estoy para ayudarte.');
  const out = salida[0].json.output;
  assert.doesNotMatch(out, /no tiene costo/);
  assert.match(out, /Derivé tu consulta a la secretaría/);
  assert.ok(derivoPorPrecio(llamadas));
  assert.ok(llamadas.some((l) => l.ruta === 'tareas' && /Responderle el valor de la consulta/.test(l.body.descripcion)));
});

test('v14.27: "No es necesario que abones" se saca pero el resto del mensaje (el turno) se mantiene (caso Cristina 04/12)', async () => {
  const { salida, llamadas } = await guardar('Te esperamos el jueves 10 de diciembre a las 19:40 en Torre Vittalia. No es necesario que abones por esta consulta. Te esperamos.');
  const out = salida[0].json.output;
  assert.match(out, /jueves 10 de diciembre a las 19:40/);
  assert.doesNotMatch(out, /abones/);
  assert.match(out, /Derivé tu consulta a la secretaría/);
  assert.ok(derivoPorPrecio(llamadas));
});

test('v14.27: otras formas ("es gratis", "no se cobra", "sin cargo") también se cortan', async () => {
  for (const t of ['La primera consulta es gratis.', 'Esa consulta no se cobra.', 'La consulta es sin cargo.', 'No tenés que pagar nada.']) {
    const { salida } = await guardar(t);
    assert.match(salida[0].json.output, /^Derivé tu consulta a la secretaría/, t);
  }
});

test('v14.27: una respuesta normal no se toca', async () => {
  const { salida, llamadas } = await guardar('De nada, Cristina. Te esperamos mañana a las 19:40 con el Dr. Mendoza.');
  assert.equal(salida[0].json.output, 'De nada, Cristina. Te esperamos mañana a las 19:40 con el Dr. Mendoza.');
  assert.ok(!derivoPorPrecio(llamadas));
});

test('v14.27: el prompt v5.4 prohíbe decir que una consulta no tiene costo', () => {
  assert.match(v5Prompt(), /Nunca digas que una consulta es gratis, que no tiene costo o que no hay que abonar/);
});

// Regla de las 2 horas
const recibir = (ahora) => correr('Guardar Mensaje y Actualizar Conversación', {
  entrada: { from: '5493816037241', texto: 'hola', tipo: 'text' }, ahora,
  db: (m, r) => {
    if (m === 'GET' && r.startsWith('whatsapp_conversaciones?telefono=eq.')) return [{ modo: 'humano', ultimo_mensaje_fecha: new Date(new Date(ahora).getTime() - 3 * 3600000).toISOString() }];
    if (m === 'POST' && r.startsWith('whatsapp_conversaciones')) return [{ modo: 'humano' }];
    return [];
  },
});
const volvioAlBot = (llamadas) => llamadas.some((l) => l.method === 'PATCH' && l.body?.modo === 'bot');

test('v14.27: en horario de secretaría (jueves 15 h) un chat tomado NO vuelve solo al bot tras 3 h sin mensajes', async () => {
  const { llamadas } = await recibir('2026-12-10T18:00:00Z'); // jueves 15:00 AR
  assert.equal(volvioAlBot(llamadas), false);
});

test('v14.27: fuera de horario (jueves 23 h) sí vuelve al bot tras 2 h sin mensajes', async () => {
  const { llamadas } = await recibir('2026-12-11T02:00:00Z'); // jueves 23:00 AR
  assert.equal(volvioAlBot(llamadas), true);
});
