// Pedidos 1.8 (caso Ybarra, 01/12/2026): mensajes de texto seguidos → una sola respuesta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, nodo } from './helpers.mjs';

const EV = { from: '5493865351390', tipoContacto: 'prospecto', pacienteId: null };
const guardar = ({ hayNuevo, pasos = [] }) => correr('Guardar Mensaje Saliente (Bot)', {
  entrada: { output: 'Estamos en San Miguel de Tucumán, en la Torre Vittalia.', intermediateSteps: pasos },
  nodos: { 'Evaluar Paciente': EV, 'Agrupar mensajes seguidos': { messageId: 'wamid.M1', from: EV.from }, 'Armar Contexto': {} },
  db: (m, r) => {
    if (m === 'GET' && r.startsWith('whatsapp_mensajes?message_id=eq.wamid.M1')) return [{ fecha: '2026-12-01T13:56:41Z' }];
    if (m === 'GET' && r.includes('remitente=eq.paciente&fecha=gt.')) return hayNuevo ? [{ fecha: '2026-12-01T13:56:50Z' }] : [];
    return [];
  },
});
const guardoRespuesta = (llamadas) => llamadas.some((l) => l.method === 'POST' && l.ruta.startsWith('whatsapp_mensajes') && l.body?.remitente === 'bot');

test('1.8: espera de 15 s para agrupar mensajes seguidos', () => {
  const c = nodo('⚙️ Config (WhatsApp)').parameters.jsCode;
  assert.match(c, /AGRUPAR_SEGUNDOS: v\('AGRUPAR_SEGUNDOS'\) \|\| '15'/);
});

test('1.8: si llegó otro mensaje mientras el agente pensaba, esta respuesta no se envía ni se guarda', async () => {
  const { salida, llamadas } = await guardar({ hayNuevo: true });
  assert.deepEqual(salida, []);
  assert.equal(guardoRespuesta(llamadas), false);
});

test('1.8: sin mensajes nuevos, la respuesta se guarda y sigue al envío', async () => {
  const { salida, llamadas } = await guardar({ hayNuevo: false });
  assert.ok(salida.length >= 1);
  assert.equal(guardoRespuesta(llamadas), true);
});

test('1.8: si esta vuelta ya hizo una gestión (derivar), se envía igual aunque haya un mensaje nuevo', async () => {
  const pasos = [{ action: { tool: 'derivar_a_secretaria' }, observation: 'Derivado' }];
  const { salida, llamadas } = await guardar({ hayNuevo: true, pasos });
  assert.ok(salida.length >= 1);
  assert.equal(guardoRespuesta(llamadas), true);
});

test('1.8: el lote del último mensaje junta todos los de la persona desde la última respuesta', async () => {
  const { salida } = await correr('Agrupar mensajes seguidos', {
    entrada: { messageId: 'wamid.M3', from: EV.from, texto: 'De donde son ustedes ?' },
    db: (m, r) => {
      if (r.startsWith('whatsapp_mensajes?message_id=')) return [{ fecha: '2026-12-01T13:56:50Z' }];
      if (r.includes('fecha=gt.')) return [];
      return [ // orden descendente
        { remitente: 'paciente', texto: 'De donde son ustedes ?', tipo: 'texto' },
        { remitente: 'paciente', texto: 'Y soy de concepcion tucuman', tipo: 'texto' },
        { remitente: 'paciente', texto: 'maría dolores ybarra 23 03 74 dni 24757556', tipo: 'texto' },
        { remitente: 'bot', texto: 'Gracias, María Dolores…', tipo: 'texto' },
      ];
    },
  });
  assert.equal(salida[0].json.loteTextos, 3);
  assert.equal(salida[0].json.texto, 'maría dolores ybarra 23 03 74 dni 24757556\nY soy de concepcion tucuman\nDe donde son ustedes ?');
});
