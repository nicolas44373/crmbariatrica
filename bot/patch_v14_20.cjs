// Bot v14.20: aviso diario automático por la Línea 2 (pedido del 01/12/2026).
// Todos los días, en el cron de "Envíos del sistema" (11 h AR, corre en n8n: no depende de ninguna computadora),
// manda la plantilla aprobada plenus_aviso_whatsapp, desde la Línea 2, a pacientes atendidos u operados en los
// últimos 12 meses con los que nunca hubo ningún mensaje. Una sola vez por persona, hasta 100 por día.
// Requiere en Supabase: pacientes.aviso_linea2_at y pacientes.aviso_linea2_error (ver bot/v14_20/sql.sql).
// Uso: node bot/patch_v14_20.cjs  (lee v14_19 de Descargas, escribe v14_20)
const fs = require('fs');
const path = require('path');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_19.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_20.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const snippet = fs.readFileSync(path.join(__dirname, 'v14_20', 'aviso_linea2.js'), 'utf8');

const reemplazar = (nodo, viejo, nuevo) => {
  const n = wf.nodes.find((x) => x.name === nodo);
  if (!n) throw new Error('No existe el nodo ' + nodo);
  const c = n.parameters.jsCode;
  const veces = c.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${nodo}: el ancla aparece ${veces} veces`);
  n.parameters.jsCode = c.replace(viejo, () => nuevo);
};

// 1) Configuración: en todos los nodos ⚙️ Config que tienen la sección de envíos
const ANCLA_CFG = "  WA_TEMPLATE_POSTBARIATRICO: v('WA_TEMPLATE_POSTBARIATRICO') || null,\n";
const CFG_NUEVA = ANCLA_CFG +
  "  // Aviso por la Línea 2 (01/12): una vez por paciente atendido u operado en el último año sin ningún mensaje con nosotros\n" +
  "  AVISO_L2_ACTIVO: v('AVISO_L2_ACTIVO') || 'true',\n" +
  "  AVISO_L2_POR_DIA: v('AVISO_L2_POR_DIA') || '100',\n" +
  "  WA_TEMPLATE_AVISO_L2: v('WA_TEMPLATE_AVISO_L2') || 'plenus_aviso_whatsapp',   // {{1}} nombre\n";
const configs = wf.nodes.filter((n) => n.name.startsWith('⚙️ Config') && (n.parameters.jsCode || '').includes(ANCLA_CFG));
if (!configs.some((n) => n.name === '⚙️ Config (Envíos)')) throw new Error('Config (Envíos) sin el ancla');
for (const n of configs) n.parameters.jsCode = n.parameters.jsCode.replace(ANCLA_CFG, () => CFG_NUEVA);

// 2) Preparar Envíos del Sistema: nueva sección 7 y línea forzada
reemplazar('Preparar Envíos del Sistema',
  'const lineaDe = await lineasDe(salida.map((s) => s.json.telefono));\nfor (const s of salida) s.json.phoneNumberId = lineaDe(s.json.telefono);',
  snippet + 'const lineaDe = await lineasDe(salida.map((s) => s.json.telefono));\nfor (const s of salida) s.json.phoneNumberId = s.json.forzarLinea || lineaDe(s.json.telefono);');

// 3) Registrar Envíos del Sistema: marca (también si falla) y conversación en la Línea 2
reemplazar('Registrar Envíos del Sistema',
  'async function registrarMensajeSistema(telefono, texto, metaMsgId, idPaciente = null) {',
  'async function registrarMensajeSistema(telefono, texto, metaMsgId, idPaciente = null, linea = null) {');
reemplazar('Registrar Envíos del Sistema',
  "ultimo_mensaje_sistema_at: ahora, ...(idPaciente != null ? { id_paciente: idPaciente, tipo_contacto: 'paciente' } : {}) },",
  "ultimo_mensaje_sistema_at: ahora, ...(idPaciente != null ? { id_paciente: idPaciente, tipo_contacto: 'paciente' } : {}), ...(linea ? { linea } : {}) },");
reemplazar('Registrar Envíos del Sistema',
  "  if (!msgId) {\n",
  "  if (prep.tipo === 'aviso_linea2') {\n" +
  "    // Una sola vez por persona: se marca aunque Meta lo rechace, para no reintentar todos los días.\n" +
  "    const err = msgId ? null : String(it.json?.error?.message ?? it.json?.error ?? 'desconocido').slice(0, 300);\n" +
  "    try { await sb('PATCH', `pacientes?id_paciente=eq.${enc(prep.idPaciente)}`, { body: { aviso_linea2_at: new Date().toISOString(), aviso_linea2_error: err } }); } catch (e) { /* no crítico */ }\n" +
  "  }\n" +
  "  if (!msgId) {\n");
reemplazar('Registrar Envíos del Sistema',
  '  await registrarMensajeSistema(prep.telefono, prep.textoRegistro, msgId, prep.idPaciente ?? null);',
  "  await registrarMensajeSistema(prep.telefono, prep.textoRegistro, msgId, prep.idPaciente ?? null, prep.tipo === 'aviso_linea2' ? (prep.phoneNumberId || null) : null);");

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.20');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name, '| configs:', configs.map((n) => n.name).join(', '));
