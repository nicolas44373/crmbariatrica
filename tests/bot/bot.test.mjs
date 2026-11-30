// Tests de las reglas de negocio del bot (pedidos de Plenus del 25/11/2026). Ejecutar: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { correr, nodo, wf, v5Prompt } from './helpers.mjs';

const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const dias = (n, base = Date.now()) => new Date(base - n * 86400000).toISOString();

// ── A1: el prompt cargado es idéntico al archivo v5 sin el bloque de notas ──
test('A1: prompt cargado = v5 byte a byte sin NOTAS PARA NICOLÁS', () => {
  const cargado = nodo('Agente de IA (ChatGPT)').parameters.options.systemMessage;
  assert.equal(cargado[0], '=', 'prefijo de expresión de n8n');
  assert.equal(sha(cargado.slice(1)), sha(v5Prompt()));
  assert.ok(!cargado.includes('NOTAS PARA NICOLÁS'));
  assert.ok(cargado.includes('VERSIÓN 5'));
});
test('A2: no queda el prompt v4 ni la sección de reglas dentro del prompt', () => {
  const cargado = nodo('Agente de IA (ChatGPT)').parameters.options.systemMessage;
  assert.ok(!cargado.includes('REGLAS DE AGENDA Y CASOS RESUELTOS'));
  assert.ok(!/VERSIÓN 4/.test(cargado));
});

// ── B4: agrupado de mensajes seguidos ──
test('B4: si llegó otro mensaje después, esta ejecución no responde', async () => {
  const { salida } = await correr('Agrupar mensajes seguidos', {
    entrada: { from: '549381', messageId: 'w1', texto: null, tipo: 'image', mediaTipo: 'imagen' },
    db: (m, r) => r.startsWith('whatsapp_mensajes?message_id') ? [{ fecha: '2026-11-30T12:00:00Z' }] : r.includes('fecha=gt.') ? [{ fecha: '2026-11-30T12:00:03Z' }] : [],
  });
  assert.deepEqual(salida, []);
});
test('B4/B5: el último del lote junta los tres archivos con su tipo', async () => {
  const hist = [ // del más nuevo al más viejo
    { remitente: 'paciente', texto: '', tipo: 'documento', media_mime: 'application/pdf' },
    { remitente: 'paciente', texto: 'comprobante de pago', tipo: 'imagen' },
    { remitente: 'paciente', texto: '[image]', tipo: 'texto' },
    { remitente: 'bot', texto: 'Hola' },
  ];
  const { salida } = await correr('Agrupar mensajes seguidos', {
    entrada: { from: '549381', messageId: 'w3', texto: null, tipo: 'document', mediaTipo: 'documento' },
    db: (m, r) => r.startsWith('whatsapp_mensajes?message_id') ? [{ fecha: '2026-11-30T12:00:05Z' }] : r.includes('fecha=gt.') ? [] : hist,
  });
  const j = salida[0].json;
  assert.equal(j.loteArchivos, 3);
  assert.deepEqual(j.lote.map((x) => x.nombreTipo), ['imagen', 'imagen', 'PDF']);
  assert.equal(j.texto, null);
});

// ── X1: tres archivos seguidos → una sola respuesta y una sola derivación ──
const baseAtajo = { from: '549381', nombre: 'X', tipoContacto: 'paciente', pacienteId: 'P-1', secretariaAbierta: false };
test('X1: tres archivos → "Recibimos tus archivos…" y una sola derivación con etiqueta archivo', async () => {
  const lote = [{ tipo: 'imagen', nombreTipo: 'imagen', texto: '' }, { tipo: 'imagen', nombreTipo: 'imagen', texto: 'estudio' }, { tipo: 'documento', nombreTipo: 'PDF', texto: '' }];
  const { salida, llamadas } = await correr('Atajos (archivo / BAJA)', { entrada: { ...baseAtajo, lote, loteArchivos: 3, loteAudios: 0, loteStickers: 0, loteTextos: 0 }, db: () => [] });
  assert.equal(salida[0].json.atajo, 'archivo');
  assert.equal(salida[0].json.output, 'Recibimos tus archivos. No puedo revisarlos por este medio, pero quedaron guardados y se los pasé a la secretaría, que los va a ver en su horario de atención.');
  assert.equal(llamadas.filter((l) => l.method === 'POST' && l.ruta.startsWith('tareas')).length, 1);
  const deriv = llamadas.filter((l) => l.method === 'PATCH' && l.body?.derivado === true);
  assert.equal(deriv.length, 1);
  assert.match(deriv[0].body.derivado_motivo, /^Archivo recibido: imagen: archivo sin aclarar; imagen: estudio; PDF: archivo sin aclarar/);
});
test('X1: un archivo → "Recibimos tu archivo…"', async () => {
  const { salida } = await correr('Atajos (archivo / BAJA)', { entrada: { ...baseAtajo, lote: [{ tipo: 'imagen', nombreTipo: 'imagen', texto: '' }], loteArchivos: 1, loteAudios: 0, loteStickers: 0, loteTextos: 0 }, db: () => [] });
  assert.equal(salida[0].json.output, 'Recibimos tu archivo. No puedo revisarlo por este medio, pero quedó guardado y se lo pasé a la secretaría, que lo va a ver en su horario de atención.');
});
test('X1: si ya respondió archivos hace poco y llega otro, no repite el mensaje', async () => {
  const { salida } = await correr('Atajos (archivo / BAJA)', { entrada: { ...baseAtajo, lote: [{ tipo: 'imagen', nombreTipo: 'imagen', texto: '' }], loteArchivos: 1, loteAudios: 0, loteStickers: 0, loteTextos: 0 }, db: (m, r) => r.includes('Recibimos tu') ? [{ fecha: 'x' }] : [] });
  assert.deepEqual(salida, []);
});

// ── X3: stickers ──
test('X3: sticker como primer mensaje → sigue al agente para saludar, sin derivar', async () => {
  const { salida, llamadas } = await correr('Atajos (archivo / BAJA)', { entrada: { ...baseAtajo, texto: null, lote: [{ tipo: 'sticker', nombreTipo: 'sticker', texto: '' }], loteArchivos: 0, loteAudios: 0, loteStickers: 1, loteTextos: 0 }, db: () => [] });
  assert.equal(salida[0].json.atajo, null);
  assert.equal(salida[0].json.stickerComoSaludo, true);
  assert.equal(llamadas.filter((l) => l.body?.derivado).length, 0);
});
test('X3: sticker en medio de la charla → sin respuesta y sin derivación', async () => {
  const { salida, llamadas } = await correr('Atajos (archivo / BAJA)', { entrada: { ...baseAtajo, texto: null, lote: [{ tipo: 'sticker', nombreTipo: 'sticker', texto: '' }], loteArchivos: 0, loteAudios: 0, loteStickers: 1, loteTextos: 0 }, db: (m, r) => r.includes('remitente=eq.bot') ? [{ fecha: 'x' }] : [] });
  assert.deepEqual(salida, []);
  assert.equal(llamadas.filter((l) => l.body?.derivado || l.ruta.startsWith('tareas')).length, 0);
});

// ── X2: audios ──
const conAudio = { ...baseAtajo, texto: null, lote: [{ tipo: 'audio', nombreTipo: 'audio', texto: '' }], loteArchivos: 0, loteAudios: 1, loteStickers: 0, loteTextos: 0 };
test('X2: primer y segundo audio → respuesta fija', async () => {
  for (const previos of [0, 1]) {
    const { salida } = await correr('Atajos (archivo / BAJA)', { entrada: conAudio, db: (m, r) => r.includes('No puedo escuchar') ? Array(previos).fill({ fecha: 'x' }) : [] });
    assert.equal(salida[0].json.output, 'No puedo escuchar audios por este medio. ¿Me lo podés escribir?');
  }
});
test('X2: tercer audio → deriva "otro" con motivo "envió audio; no puede escribir"', async () => {
  const { salida, llamadas } = await correr('Atajos (archivo / BAJA)', { entrada: conAudio, db: (m, r) => r.includes('No puedo escuchar') ? [{ fecha: 'a' }, { fecha: 'b' }] : [] });
  assert.equal(salida[0].json.atajo, 'audio_derivado');
  assert.match(salida[0].json.output, /^Derivé tu consulta a la secretaría\./);
  const d = llamadas.find((l) => l.body?.derivado === true);
  assert.equal(d.body.derivado_motivo, 'Derivación: envió audio; no puede escribir');
  assert.equal(d.body.modo, 'humano');
});

// ── F7: baja con el botón ──
test('F7: el botón "No quiero recibir más mensajes" da de baja al prospecto', async () => {
  const { salida, llamadas } = await correr('Atajos (archivo / BAJA)', { entrada: { ...baseAtajo, tipoContacto: 'prospecto', prospectoId: 'c1', pacienteId: null, texto: 'No quiero recibir más mensajes', lote: [{ tipo: 'texto', nombreTipo: 'texto', texto: 'No quiero recibir más mensajes' }], loteArchivos: 0, loteAudios: 0, loteStickers: 0, loteTextos: 1 }, db: () => [] });
  assert.equal(salida[0].json.atajo, 'baja');
  assert.ok(llamadas.some((l) => l.ruta.startsWith('crm_contactos') && l.body?.estado === 'Descartado' && l.body?.no_contactar === true));
});

// ── B1: operado = fecha realizada cargada ──
const evPac = (det) => ({ from: '549381', texto: 'hola', tipoContacto: 'paciente', secretariaAbierta: false, equipo: [], pacienteDetalles: det });
async function contexto(det) {
  const ev = evPac(det);
  const { salida } = await correr('Armar Contexto', { nodos: { 'Evaluar Paciente': ev }, entrada: { ...ev, horasDesdeUltimoMensaje: 1 }, db: () => [] });
  return salida[0].json.contexto;
}
test('B1: con fecha realizada → OPERADO', async () => {
  const c = await contexto({ nombres: 'ANA', apellido: 'X', etiqueta_circuito: 'PERIOPERATORIO', fecha_realizada: '2026-10-01', fecha_programada: '2026-10-01' });
  assert.match(c, /Situación quirúrgica: OPERADO/);
});
test('B1: sin fecha realizada (aunque tenga cg_operado o etiqueta Posbariátrico) → no operado', async () => {
  const c = await contexto({ nombres: 'ANA', apellido: 'X', etiqueta_circuito: 'POSBARIATRICO', cg_operado: true, fecha_realizada: null });
  assert.doesNotMatch(c, /Situación quirúrgica: OPERADO/);
});
test('B1: fecha programada sin realizada → con fecha de cirugía (Perioperatorio)', async () => {
  const c = await contexto({ nombres: 'ANA', apellido: 'X', etiqueta_circuito: 'PERIOPERATORIO', fecha_programada: '2099-01-01', fecha_realizada: null });
  assert.match(c, /CON FECHA DE CIRUGÍA/);
});
test('B5 / opción B: el contexto lleva el tipo de cada mensaje y las reglas complementarias', async () => {
  const ev = evPac({ nombres: 'ANA', apellido: 'X' });
  const { salida } = await correr('Armar Contexto', { nodos: { 'Evaluar Paciente': ev }, entrada: { ...ev, horasDesdeUltimoMensaje: 1, lote: [{ tipo: 'texto', nombreTipo: 'texto', texto: 'te mando esto' }, { tipo: 'documento', nombreTipo: 'PDF', texto: '' }] }, db: () => [] });
  assert.match(salida[0].json.contexto, /Mensajes que mandó la persona en este turno \(2\), en orden: texto, PDF/);
  assert.match(salida[0].json.contexto, /Reglas complementarias de Plenus/);
});

// ── E2: sin la tarea de las 15 h ──
test('E2: el cron de las 15 h está desactivado', () => {
  assert.equal(nodo('Cron diario 15 hs (turnos sin confirmar)').disabled, true);
});

// ── E3-E5: estancamiento ──
const AHORA = '2026-11-30T14:00:00Z'; // lunes
function dbEstancamiento({ ultimoAsistido, avisoAt = null, conTurnoFuturo = false, extra = () => null }) {
  return (m, r) => {
    const e = extra(m, r); if (e) return e;
    if (r.startsWith('pacientes?etiqueta_activa')) return [{ id_paciente: 'P-1', nombres: 'ANA', apellido: 'X', telefono: '3815551234', aviso_estancamiento_at: avisoAt }];
    if (r.startsWith('turnos?id_paciente=in.')) return [{ id_paciente: 'P-1', fecha_turno: ultimoAsistido, estado: 'ATENDIDO' }, ...(conTurnoFuturo ? [{ id_paciente: 'P-1', fecha_turno: '2027-01-01T12:00:00Z', estado: 'AGENDADO' }] : [])];
    return [];
  };
}
const enviosEstanc = (db) => correr('Preparar Envíos del Sistema', { db, ahora: AHORA, cfg: { ESTANCAMIENTO_ACTIVO: 'true' } });
test('E3: 119 días desde el último turno asistido → recibe el aviso', async () => {
  const { salida } = await enviosEstanc(dbEstancamiento({ ultimoAsistido: dias(119, Date.parse(AHORA)) }));
  assert.equal(salida.filter((s) => s.json.tipo === 'estancamiento').length, 1);
});
test('E4: 121 días → no recibe el aviso', async () => {
  const { salida } = await enviosEstanc(dbEstancamiento({ ultimoAsistido: dias(121, Date.parse(AHORA)) }));
  assert.equal(salida.filter((s) => s.json.tipo === 'estancamiento').length, 0);
});
test('E5: no hay segundo mensaje (ya avisado en este estancamiento)', async () => {
  const base = Date.parse(AHORA);
  const { salida } = await enviosEstanc(dbEstancamiento({ ultimoAsistido: dias(60, base), avisoAt: dias(20, base) }));
  assert.equal(salida.filter((s) => s.json.tipo === 'estancamiento').length, 0);
});
test('E3: con turno futuro no se avisa', async () => {
  const { salida } = await enviosEstanc(dbEstancamiento({ ultimoAsistido: dias(60, Date.parse(AHORA)), conTurnoFuturo: true }));
  assert.equal(salida.filter((s) => s.json.tipo === 'estancamiento').length, 0);
});
test('E5: 7 días sin respuesta → queda derivado con "Sin respuesta"', async () => {
  const base = Date.parse(AHORA);
  const { llamadas } = await enviosEstanc(dbEstancamiento({ ultimoAsistido: dias(60, base), extra: (m, r) => {
    if (r.startsWith('pacientes?aviso_estancamiento_at=lte')) return [{ id_paciente: 'P-1', telefono: '3815551234', aviso_estancamiento_at: dias(8, base) }];
    if (r.startsWith('whatsapp_conversaciones?telefono')) return [{ ultimo_mensaje_paciente_at: dias(30, base) }];
    return null;
  } }));
  const d = llamadas.find((l) => l.body?.derivado === true);
  assert.ok(d, 'se derivó');
  assert.match(d.body.derivado_motivo, /^Sin respuesta: aviso por estancamiento/);
});

// ── F1-F4: rescate ──
function dbRescate(contactos) {
  return (m, r) => {
    if (r.startsWith('crm_contactos?is_patient=eq.false')) { dbRescate.ultimaConsulta = r; return contactos; }
    return [];
  };
}
const base = Date.parse(AHORA);
const contactosRescate = [
  { id_contacto: 'nuevo4d', nombres: 'ANA', telefono: '3815550001', ultimo_mensaje_at: dias(4, base) },
  { id_contacto: 'tibio_y_respondio', nombres: 'BETO', telefono: '3815550002', ultimo_mensaje_at: dias(3.5, base), rescate_tibio_at: dias(10, base) },
  { id_contacto: 'tibio_sin_responder', nombres: 'CARLA', telefono: '3815550003', ultimo_mensaje_at: dias(8, base), rescate_tibio_at: dias(5, base) },
  { id_contacto: 'los_tres', nombres: 'DANI', telefono: '3815550004', ultimo_mensaje_at: dias(200, base), rescate_tibio_at: dias(197, base), rescate_frio_at: dias(185, base), rescate_hibernado_at: dias(140, base) },
];
test('F1/G1: con el interruptor apagado no sale ningún rescate (ni tareas)', async () => {
  const { salida, llamadas } = await correr('Preparar Envíos del Sistema', { db: dbRescate(contactosRescate), ahora: AHORA });
  assert.equal(salida.filter((s) => s.json.tipo === 'rescate').length, 0);
  assert.equal(llamadas.filter((l) => l.ruta.startsWith('tareas')).length, 0);
});
test('F3: encendido en test: ningún escalón se repite y como máximo 3', async () => {
  const { salida } = await correr('Preparar Envíos del Sistema', { db: dbRescate(contactosRescate), ahora: AHORA, cfg: { RESCATE_ACTIVO: 'true', RESCATE_DESDE: '2026-11-01' } });
  const r = Object.fromEntries(salida.filter((s) => s.json.tipo === 'rescate').map((s) => [s.json.idContacto, s.json.etapa]));
  assert.equal(r.nuevo4d, 'tibio');
  assert.equal(r.tibio_y_respondio, 'frio', 'respondió y volvió a quedar en silencio: escalón siguiente a los 3 días');
  assert.equal(r.tibio_sin_responder, undefined, 'sin responder, el frío espera los 15 días');
  assert.equal(r.los_tres, undefined, 'ya recibió los 3');
});
test('F4: solo prospectos ingresados desde la fecha de encendido; sin fecha no envía', async () => {
  await correr('Preparar Envíos del Sistema', { db: dbRescate(contactosRescate), ahora: AHORA, cfg: { RESCATE_ACTIVO: 'true', RESCATE_DESDE: '2026-11-01' } });
  assert.match(dbRescate.ultimaConsulta, /fecha_ingreso=gte\.2026-11-01/);
  const { salida } = await correr('Preparar Envíos del Sistema', { db: dbRescate(contactosRescate), ahora: AHORA, cfg: { RESCATE_ACTIVO: 'true', RESCATE_DESDE: '' } });
  assert.equal(salida.filter((s) => s.json.tipo === 'rescate').length, 0);
});

// ── E8: calendario post bariátrico desde la fecha realizada ──
test('E8: calendario de controles contado desde la fecha realizada', () => {
  const src = fs.readFileSync('bot/v14_17/postbariatrico.js', 'utf8');
  const { calendarioControles, controlParaRecordar } = new Function('activo', 'CFG', 'resumen', src + '\nreturn { calendarioControles, controlParaRecordar };')(() => false, {}, { notas: [] });
  const c = calendarioControles('2026-01-10');
  const de = (q) => c.filter((x) => x.quien === q).map((x) => x.fecha);
  assert.deepEqual(de('cirujano'), ['2026-01-20', '2026-02-09', '2026-04-10', '2026-07-10', '2027-01-10']);
  assert.deepEqual(de('nutricionista').slice(0, 4), ['2026-01-17', '2026-01-25', '2026-02-09', '2026-03-10']);
  assert.equal(de('nutricionista').length, 11);
  assert.equal(de('psicologa').length, 13);
  assert.deepEqual(de('laboratorio'), ['2026-04-10', '2026-07-10', '2026-10-10', '2027-01-10']);
  assert.deepEqual(de('ecografia'), ['2026-07-10']);
  assert.equal(c.filter((x) => x.quien === 'veda').length, 0, 'VEDA solo a demanda');
  assert.equal(controlParaRecordar('2026-01-10', '2026-03-01', new Set(['nutricionista', 'psicologa'])), null);
});
test('E9/G6: el seguimiento post bariátrico está apagado y sin plantilla', () => {
  const cfg = nodo('⚙️ Config (Envíos)').parameters.jsCode;
  assert.match(cfg, /POSTBARIATRICO_ACTIVO: v\('POSTBARIATRICO_ACTIVO'\) \|\| 'false'/);
  assert.match(cfg, /WA_TEMPLATE_POSTBARIATRICO: v\('WA_TEMPLATE_POSTBARIATRICO'\) \|\| null/);
});
test('G1: rescate apagado en todos los nodos de configuración', () => {
  const cfgs = wf.nodes.filter((n) => n.name.startsWith('⚙️'));
  assert.ok(cfgs.length >= 8);
  for (const n of cfgs) assert.match(n.parameters.jsCode, /RESCATE_ACTIVO:\s+v\('RESCATE_ACTIVO'\)\s+\|\| 'false'/);
});

// ── B9 / D7 / C1 (bot): primera consulta sin afiliado, feriados y turnos sueltos ──
const MENDOZA = { email: 'jpmendoza@plenus.ar', nombres: 'Juan Pablo', apellido: 'MENDOZA', especialidad: 'Cirujano', config_turnos: { duracionTurnoMinutos: 20, horarios: [1, 2, 3, 4, 5].map((dia) => ({ dia, horaInicio: '10:00', horaFin: '12:00' })) } };
const prospecto = { id_contacto: 'c1', nombres: 'Ana', apellido: 'X', dni: '30111222', fecha_nacimiento: '1990-01-01', obra_social: 'Subsidio', nro_afiliado: null, estado: 'Interesado', motivo_consulta: 'bariátrica' };
const EVP = { from: '549381', pacienteId: null, prospectoId: 'c1', tipoContacto: 'prospecto' };
const dbPrimera = (extra = {}) => (m, r) => {
  if (r.startsWith('crm_contactos?id_contacto')) return [prospecto];
  if (r.startsWith('profesionales')) return [extra.prof || MENDOZA];
  if (r.startsWith('bloqueos_centro')) return extra.bloqueos || [];
  if (r.startsWith('rpc/prereservar_turno_bot')) return { ok: true, id_turno: 't1' };
  return [];
};
test('B9: disponibilidad de primera consulta sin número de afiliado', async () => {
  const { salida } = await correr('Herramienta: Disponibilidad primera consulta', { nodos: { 'Evaluar Paciente': EVP }, db: dbPrimera(), query: {}, ahora: AHORA });
  assert.match(String(salida), /Cupos de PRIMERA CONSULTA/);
});
test('B9: pre-reserva sin número de afiliado', async () => {
  const { salida } = await correr('Herramienta: Pre-reservar primera consulta', { nodos: { 'Evaluar Paciente': EVP }, db: dbPrimera(), query: { fecha: '2026-12-09', hora_inicio: '10:00' }, ahora: AHORA });
  assert.match(String(salida), /^Pre-reserva creada/);
});
const EVPAC = { from: '549381', pacienteId: 'P-1', tipoContacto: 'paciente' };
test('C1 (bot): feriado → el bot no da turnos ese día', async () => {
  const { salida } = await correr('Herramienta: Consultar disponibilidad', { nodos: { 'Evaluar Paciente': EVPAC }, db: dbPrimera({ bloqueos: [{ fecha: '2026-12-08', motivo: 'Feriado: Inmaculada Concepción' }] }), query: { profesional_busqueda: 'Mendoza', fecha: '2026-12-08' }, ahora: AHORA });
  assert.match(String(salida), /El centro no atiende el 08\/12\/2026/);
});
test('C2 (bot): feriado desbloqueado (anulado) → el bot sí da turnos', async () => {
  // La consulta del bot excluye los anulados (or=(origen.is.null,origen.neq.anulado)): la base no los devuelve.
  const { salida, llamadas } = await correr('Herramienta: Consultar disponibilidad', { nodos: { 'Evaluar Paciente': EVPAC }, db: dbPrimera({ bloqueos: [] }), query: { profesional_busqueda: 'Mendoza', fecha: '2026-12-08' }, ahora: AHORA });
  assert.ok(llamadas.some((l) => l.ruta.includes('origen.neq.anulado')));
  assert.match(String(salida), /Horarios disponibles el martes 08\/12\/2026/);
});
test('D7 (bot): un turno suelto bloqueado no se ofrece', async () => {
  const prof = { ...MENDOZA, config_turnos: { ...MENDOZA.config_turnos, turnosBloqueados: [{ fecha: '2026-12-09', hora: '10:20' }] } };
  const { salida } = await correr('Herramienta: Consultar disponibilidad', { nodos: { 'Evaluar Paciente': EVPAC }, db: dbPrimera({ prof }), query: { profesional_busqueda: 'Mendoza', fecha: '2026-12-09' }, ahora: AHORA });
  assert.match(String(salida), /10:00, 10:40/);
  assert.doesNotMatch(String(salida), /10:20/);
});
