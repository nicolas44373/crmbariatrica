// v14.16 → v14.17: pedidos de Plenus del 25/11/2026 (ver TRAZABILIDAD.md).
// Uso: node bot/patch_v14_17.cjs   (lee y escribe en la carpeta Descargas; el JSON del bot tiene claves y no va al repo)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const DESCARGAS = process.env.BOT_DIR || 'C:/Users/nicol/Downloads';
const SRC = path.join(DESCARGAS, 'Bot_Plenus_WhatsApp_v14_16.json');
const DST = path.join(DESCARGAS, 'Bot_Plenus_WhatsApp_v14_17.json');
const snip = (f) => fs.readFileSync(path.join(__dirname, 'v14_17', f), 'utf8');
const wf = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const nodo = (n) => { const x = wf.nodes.find((k) => k.name === n); if (!x) throw new Error('nodo ' + n); return x; };
const N = (n) => nodo(n).parameters;
function rep(p, a, b, campo = 'jsCode') { const k = p[campo].split(a).length - 1; if (k !== 1) throw new Error(`ancla (${k}): ${a.slice(0, 100)}`); p[campo] = p[campo].replace(a, () => b); }
function entre(p, desde, hasta, nuevo) { const i = p.jsCode.indexOf(desde), j = p.jsCode.indexOf(hasta, i); if (i < 0 || j < 0) throw new Error('entre: ' + desde.slice(0, 60)); p.jsCode = p.jsCode.slice(0, i) + nuevo + p.jsCode.slice(j); }
function todos(a, b) { let n = 0; for (const nd of wf.nodes) { const c = nd.parameters?.jsCode; if (typeof c === 'string' && c.includes(a)) { nd.parameters.jsCode = c.split(a).join(b); n++; } } return n; }

// ── A1: prompt v5 byte a byte, sin el bloque "NOTAS PARA NICOLÁS" ──
const v5 = fs.readFileSync(path.join(__dirname, 'Plenus_Prompt_Bot_v5.txt'), 'utf8');
const corte = v5.indexOf('==============================\nNOTAS PARA NICOLÁS');
if (corte < 0) throw new Error('no se encontró el bloque de notas en el v5');
const PROMPT_V5 = v5.slice(0, corte);
// En n8n un valor que empieza con "=" es una expresión: se antepone "=" para que el texto (que empieza con "====") quede literal.
N('Agente de IA (ChatGPT)').options.systemMessage = '=' + PROMPT_V5;

// ── Config: agrupado, rescate y post bariátrico ──
const n1 = todos(`  ESTANCAMIENTO_MAX_POR_DIA: v('ESTANCAMIENTO_MAX_POR_DIA') || '100',\n`,
  `  ESTANCAMIENTO_MAX_POR_DIA: v('ESTANCAMIENTO_MAX_POR_DIA') || '100',
  AGRUPAR_SEGUNDOS: v('AGRUPAR_SEGUNDOS') || '8',                 // espera para agrupar mensajes seguidos antes de responder
  RESCATE_DESDE: v('RESCATE_DESDE') || '',                         // fecha de encendido del rescate (YYYY-MM-DD): solo prospectos nuevos desde ese día
  POSTBARIATRICO_ACTIVO: v('POSTBARIATRICO_ACTIVO') || 'false',    // seguimiento post bariátrico (sin textos todavía)
  POSTBARIATRICO_DESDE: v('POSTBARIATRICO_DESDE') || '',           // solo operados desde esa fecha (los anteriores van en tandas aparte)
  WA_TEMPLATE_POSTBARIATRICO: v('WA_TEMPLATE_POSTBARIATRICO') || null,
`);
if (n1 !== 8) throw new Error('config: ' + n1);

// ── B4: agrupar mensajes seguidos (Wait + Code entre el adjunto y Evaluar Paciente) ──
const ev = nodo('Evaluar Paciente');
const espera = {
  parameters: { amount: "={{ Number($('⚙️ Config (WhatsApp)').first().json.__cfg.AGRUPAR_SEGUNDOS) || 8 }}", unit: 'seconds' },
  id: crypto.randomUUID(), name: 'Esperar mensajes seguidos', type: 'n8n-nodes-base.wait', typeVersion: 1.1,
  position: [ev.position[0] - 112, ev.position[1] + 208], webhookId: crypto.randomUUID(),
};
const agrupar = {
  parameters: { jsCode: snip('agrupar_lote.js') },
  id: crypto.randomUUID(), name: 'Agrupar mensajes seguidos', type: 'n8n-nodes-base.code', typeVersion: 2,
  position: [ev.position[0] + 80, ev.position[1] + 208],
};
wf.nodes.push(espera, agrupar);
const C = wf.connections;
let rewired = 0;
for (const origen of ['¿Tiene adjunto?', 'Guardar Adjunto en Supabase']) {
  for (const salida of C[origen].main) for (const dest of salida || []) if (dest.node === 'Evaluar Paciente') { dest.node = espera.name; rewired++; }
}
if (rewired !== 2) throw new Error('reconexión: ' + rewired);
C[espera.name] = { main: [[{ node: agrupar.name, type: 'main', index: 0 }]] };
C[agrupar.name] = { main: [[{ node: 'Evaluar Paciente', type: 'main', index: 0 }]] };

// ── B5 / X1-X3: archivos, audios y stickers del lote (v5) + baja con botón (F7) ──
entre(N('Atajos (archivo / BAJA)'), 'if (d.mediaTipo) {', "  atajo = 'baja';", snip('atajos_lote.js'));

// ── B1: operado = tiene cargada la fecha realizada de la cirugía ──
rep(N('Evaluar Paciente'), '// Nombres del equipo asignado (para el bloque [SISTEMA]',
  `// Fechas de cirugía (historia clínica): programada → Perioperatorio; realizada → operado (prompt v5, Pedidos 25/11 3.5)
if (det) {
  try {
    const cx = (await sb('GET', \`cirugias?id_paciente=eq.\${enc(det.id_paciente)}&select=fecha_programada,fecha_realizada&limit=1\`))?.[0];
    det.fecha_programada = cx?.fecha_programada ?? null;
    det.fecha_realizada = cx?.fecha_realizada ?? null;
  } catch (e) { /* sin datos de cirugía */ }
}
// Nombres del equipo asignado (para el bloque [SISTEMA]`);
const ac = N('Armar Contexto');
rep(ac, "const operado = p.etiqueta_circuito === 'POSBARIATRICO' || p.cg_operado === true;", 'const operado = !!p.fecha_realizada; // tiene cargada la fecha realizada de la cirugía');
rep(ac, "const periop = !operado && p.etiqueta_circuito === 'PERIOPERATORIO';", "const periop = !operado && (p.etiqueta_circuito === 'PERIOPERATORIO' || (!!p.fecha_programada && String(p.fecha_programada).slice(0, 10) >= hoyAR()));");
rep(ac, "${p.fecha_cirugia ? `; cirugía del ${fmtDMA(p.fecha_cirugia)}` : ''}", "${p.fecha_realizada ? `; fecha realizada de la cirugía: ${fmtDMA(p.fecha_realizada)}` : ''}");
rep(ac, "${p.fecha_cirugia ? `; cirugía el ${fmtDMA(p.fecha_cirugia)}` : ''}", "${(p.fecha_programada || p.fecha_cirugia) ? `; cirugía programada el ${fmtDMA(p.fecha_programada || p.fecha_cirugia)}` : ''}");
// B5 + reglas complementarias (opción B de P1)
rep(ac, '// Historial de los últimos 7 días', snip('contexto_extra.js') + '\n// Historial de los últimos 7 días');

// ── E2: sin la tarea de las 15 h (la pestaña "Sin confirmar" sigue mostrando la lista) ──
nodo('Cron diario 15 hs (turnos sin confirmar)').disabled = true;

// ── D7: turnos sueltos bloqueados (config_turnos.turnosBloqueados [{fecha, hora}]) ──
const nD7 = todos('      if (ocupados.some((o) => t < o.ini + o.dur && o.ini < t + dur)) continue; // solapamiento\n',
  "      if (ocupados.some((o) => t < o.ini + o.dur && o.ini < t + dur)) continue; // solapamiento\n      if ((config.turnosBloqueados || []).some((b) => String(b.fecha ?? '').slice(0, 10) === fecha && b.hora === aHHMM(t))) continue; // turno suelto bloqueado\n");
if (nD7 < 8) throw new Error('D7: ' + nD7);

// ── F1-F4: rescate (apagado) con escalera y corte por fecha de encendido ──
const pe = N('Preparar Envíos del Sistema');
const ini = pe.jsCode.indexOf('// ── 3) Rescate de prospectos');
const fin = pe.jsCode.indexOf('// ── 4) Aviso por estancamiento');
const viejo = pe.jsCode.slice(ini, fin);
const textos = viejo.slice(viejo.indexOf('const TEXTOS = {'), viejo.indexOf('};', viejo.indexOf('const TEXTOS = {')) + 3);
if (!textos.includes('hibernado')) throw new Error('TEXTOS');
pe.jsCode = pe.jsCode.slice(0, ini) + textos + snip('rescate.js') + '\n' + pe.jsCode.slice(fin);
// ── E8/E9: seguimiento post bariátrico (lógica lista, sin envío) ──
rep(pe, 'resumen.ausenciasEnviadas = salida.filter', snip('postbariatrico.js') + '\nresumen.ausenciasEnviadas = salida.filter');

wf.name = 'Bot Plenus — WhatsApp, Turnos y Primer Contacto (v14.17)';
fs.writeFileSync(DST, JSON.stringify(wf, null, 2));
let err = 0;
for (const nd of wf.nodes) { const c = nd.parameters?.jsCode; if (typeof c !== 'string') continue; try { new Function('$', '$input', '$vars', 'query', 'DateTime', '$runIndex', `return (async () => {${c}\n})`); } catch (e) { err++; console.log('SINTAXIS', nd.name, e.message); } }
console.log('errores de sintaxis:', err, '| turnos sueltos en', nD7, 'nodos ->', DST);
if (err) process.exit(1);
