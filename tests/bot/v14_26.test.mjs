// v14.26 (05/12/2026): borrador del v6 (cambios 1 a 6) como prompt v5.3, y los ajustes del sistema que necesita.
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, nodo, v5Prompt } from './helpers.mjs';

const p = v5Prompt();

test('v6 cambio 1: un saludo nunca se deriva y no se comenta', () => {
  assert.match(p, /Un saludo nunca se deriva: si la persona solo saluda, presentate y preguntá en qué podés ayudarla\. No comentes lo que escribió \(por ejemplo, "Veo que saludaste"\)/);
});

test('v6 cambio 2: primer contacto corto con los dos mensajes modelo y sin "¿Querés saber algo más?"', () => {
  assert.match(p, /en 3 o 4 líneas como máximo/);
  assert.match(p, /¿Querés que te cuente cómo es el proceso para operarse\?/);
  assert.match(p, /¿Querés que te busque un turno para esa primera consulta\?/);
  assert.match(p, /No cierres con "¿Querés saber algo más\?"/);
  assert.doesNotMatch(p, /Cerrá preguntando si quiere saber algo más sobre la cirugía/);
  assert.match(p, /el bloque \[SISTEMA\] dice que ya le escribimos antes/);
});

test('v6 cambio 3: mirar la conversación, turnos pasados, reprogramar sin vueltas, días de atención y presentación', () => {
  assert.match(p, /Antes de responder, mirá los últimos mensajes de la conversación, incluidos los de la secretaría/);
  assert.match(p, /Nunca pidas confirmar un turno que ya pasó/);
  assert.match(p, /repetí el cambio una sola vez .* No vuelvas a pedir confirmación\. Si el turno actual es en menos de 24 horas/);
  assert.match(p, /Nunca digas qué días atiende un profesional/);
  assert.match(p, /y la secretaría tampoco escribió en esas 24 horas/);
});

test('v6 cambio 4: plus y copago son precio; tema ya derivado; obra social de otra persona sin dar esperanzas', () => {
  assert.match(p, /incluidos plus, copago, diferencia, bono o token → etiqueta "precio"\. Nunca digas si hay o no hay un plus o un copago/);
  assert.match(p, /La secretaría ya tiene tu consulta y te va a responder por acá\./);
  assert.match(p, /sin dar a entender que podría ser posible/);
});

test('v6 cambio 5: para qué es el turno al principio de PACIENTES, "¿Te reservo…?" y número distinto con anotar_en_ficha', () => {
  assert.match(p, /PACIENTES: TURNOS, REPROGRAMACIONES Y CANCELACIONES\n- Si un paciente pide un turno sin decir con quién ni para qué/);
  assert.match(p, /¿Te reservo el turno con el Dr\/a\. \[nombre\]/);
  assert.doesNotMatch(p, /Confirmo turno con el Dr\/a\./);
  assert.match(p, /anotar_en_ficha \(texto: "Actualizar teléfono de la ficha/);
  assert.doesNotMatch(p, /informale que la secretaría lo actualizará/);
});

test('v6 cambio 6: obra social fuera de la lista sin "Atendemos tu obra social"; vive lejos', () => {
  assert.match(p, /Cualquier otra obra social: no digas si se atiende o no\. Decí "La secretaría verifica tu cobertura cuando confirme el turno\."/);
  assert.doesNotMatch(p, /Atendemos tu obra social\. La secretaría confirmará/);
  assert.match(p, /vive lejos o en el interior, podés mencionar una sola vez que la consulta también puede ser virtual/);
});

test('v14.26: el prompt cargado en el agente es el v5.3 (sin las notas)', () => {
  const sm = nodo('Agente de IA (ChatGPT)').parameters.options.systemMessage;
  assert.equal(sm, '=' + p);
});

// ── Sistema ──
const EVD = { from: '5493816990755', texto: 'Hola. ¿Puedo obtener más información sobre esto?', tipoContacto: 'desconocido', secretariaAbierta: false, equipo: [] };
const contexto = (ev, db) => correr('Armar Contexto', { nodos: { 'Evaluar Paciente': ev }, entrada: { ...ev, horasDesdeUltimoMensaje: 500 }, db }).then((x) => x.salida[0].json);

test('v14.26: a quien ya le escribimos antes, el [SISTEMA] se lo avisa (caso Frann)', async () => {
  const j = await contexto(EVD, (m, r) => (r.includes('remitente=eq.bot&texto=not.ilike') ? [{ fecha: '2026-11-07T15:00:00Z' }] : []));
  assert.match(j.contexto, /Ya le escribimos antes \(primer mensaje del asistente: 7\/11\/2026\)/);
});

test('v14.26: a un paciente no se le agrega el aviso', async () => {
  const j = await contexto({ ...EVD, tipoContacto: 'paciente', pacienteDetalles: {} }, (m, r) => (r.includes('remitente=eq.bot&texto=not.ilike') ? [{ fecha: '2026-11-07T15:00:00Z' }] : []));
  assert.doesNotMatch(j.contexto, /Ya le escribimos antes/);
});

test('v14.26: no se vuelve a presentar si la secretaría escribió en las últimas 24 h', async () => {
  const hace = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const db = (secretariaHace) => (m, r) => {
    if (r.includes('remitente=eq.bot&order=fecha.desc')) return [{ fecha: hace(48) }];
    if (r.includes('remitente=not.in.(paciente,bot,sistema)')) return [{ fecha: hace(secretariaHace) }];
    return [];
  };
  assert.equal((await contexto(EVD, db(2))).debePresentarse, false, 'secretaría hace 2 h');
  assert.equal((await contexto(EVD, db(30))).debePresentarse, true, 'secretaría hace 30 h');
});

test('v14.26: las herramientas no le dicen al bot qué días atiende; "horarios de atención" ofrece horarios concretos', async () => {
  for (const nm of ['Herramienta: Consultar disponibilidad', 'Herramienta: Próxima disponibilidad', 'Herramienta: Agendar turno']) {
    const c = nodo(nm).parameters.jsCode;
    assert.doesNotMatch(c, /decile qué días atiende|Días en que atiende: \$\{/, nm);
  }
  const MENDOZA = { email: 'jpmendoza@plenus.ar', nombres: 'Juan Pablo', apellido: 'MENDOZA', especialidad: 'Cirujano', config_turnos: { duracionTurnoMinutos: 20, horarios: [{ dia: 1, horaInicio: '10:40', horaFin: '13:40' }] } };
  const { salida } = await correr('Herramienta: Horarios de atención', { nodos: { 'Evaluar Paciente': EVD }, db: (m, r) => (r.startsWith('profesionales') ? [MENDOZA] : []), query: { profesionales: 'Mendoza' } });
  assert.match(String(salida), /^Por este medio NO se informan los días de atención/);
  assert.match(String(salida), /buscar_proxima_disponibilidad/);
});
