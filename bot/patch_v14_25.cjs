// Bot v14.25 (05/12/2026), tras la revisión del 3 al 5/12:
//  1) Si el agente falla (ej. "OpenAI: Rate limit reached", 04/12 16:25 a 05/12, 33 respuestas fallidas sin que nadie se
//     enterara): la conversación queda DERIVADA y en modo humano (aparece en la bandeja como derivada y sin leer, y el bot
//     no le repite el error), y se crea UNA tarea por día "[Bot sin servicio dd/mm]" con el error. Antes: una tarea suelta
//     por mensaje y la conversación seguía con el bot.
//  2) Pacientes: como máximo 5 horarios en las búsquedas de varios días (repartidos entre los días), igual que la primera consulta.
//  3) "Horarios de atención" ya no dice "(virtual)": el tilde suma la opción, el horario es presencial (1.16).
// Uso: node bot/patch_v14_25.cjs  (lee v14_24 de Descargas, escribe v14_25)
const fs = require('fs');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_24.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_25.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const nodo = (nombre) => { const n = wf.nodes.find((x) => x.name === nombre); if (!n) throw new Error('No existe el nodo ' + nombre); return n; };
const reemplazar = (nombre, viejo, nuevo) => {
  const n = nodo(nombre);
  const veces = n.parameters.jsCode.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${nombre}: el ancla aparece ${veces} veces: ${viejo.slice(0, 70)}`);
  n.parameters.jsCode = n.parameters.jsCode.replace(viejo, () => nuevo);
};

// ── 1) Bot sin servicio ──
reemplazar('Guardar Mensaje Saliente (Bot)',
  "  if (fallo) {\n    await crearTarea(ev.pacienteId ?? null, `[Bot WhatsApp] Error del agente al responder a ${ev.nombre || 'contacto'} (${ev.from}). Mensaje: ${String(ev.texto ?? '').slice(0, 300)}`);\n  }\n",
  "  if (fallo) {\n" +
  "    // v14.25: la conversación queda derivada (la ve la secretaría en la bandeja) y en modo humano (el bot no repite el error).\n" +
  "    const errAg = String($input.first().json.error ?? '').replace(/\\s+/g, ' ').slice(0, 150);\n" +
  "    await sb('PATCH', `whatsapp_conversaciones?telefono=eq.${enc(ev.from)}`, { body: { derivado: true, derivado_motivo: `Bot sin servicio: no pudo responder${errAg ? ` (${errAg})` : ''}. Responder a mano.`, estado: 'abierta', modo: 'humano' } });\n" +
  "    // Una sola alerta por día, con el error, para que se note enseguida.\n" +
  "    const etq = `[Bot sin servicio ${fmtDMA(hoyAR())}]`;\n" +
  "    const ya = await sb('GET', `tareas?descripcion=like.${enc(`${etq}*`)}&select=descripcion&limit=1`);\n" +
  "    if (!ya?.length) await crearTarea(null, `${etq} El bot de WhatsApp no está pudiendo responder${errAg ? ` (error: ${errAg})` : ''}. Las conversaciones afectadas quedan DERIVADAS en la bandeja para responderlas a mano. Avisar a Nicolás. Si el error dice \"Rate limit\", revisar el crédito de OpenAI.`);\n" +
  "  }\n");

// ── 2) Máximo 5 horarios en las búsquedas de varios días (pacientes) ──
const REPARTO = (lista) =>
  `  // v14.25: como máximo 5 horarios, repartidos entre los primeros días con lugar.\n` +
  `  for (let k = 0, total = 0; total < 5 && ${lista}.some((x) => x.hs.length > k); k++) {\n` +
  `    for (const x of ${lista}) if (total < 5 && x.hs[k]) { x.sel.push(x.hs[k]); total++; }\n` +
  `  }\n`;
reemplazar('Herramienta: Próxima disponibilidad',
  "  const encontrados = [];\n  for (let i = 0; i <= DIAS && encontrados.length < MAX_DIAS; i++) {\n    const f = sumarDias(desde, i);\n    const d = await libresFiltrados(prof, f, porDia.get(f) || [], { bloqueos, ...OPC_PV });\n    const hs = soloVirtual ? (d.libres || []).filter((h) => d.virtuales?.has(h)) : (d.libres || []);\n    if (hs.length) encontrados.push(`${diaSemana(f)} ${fmtDMA(f)} (${f}): ${fmtLibres({ libres: hs, virtuales: d.virtuales })}`);\n  }\n",
  "  const dias = [];\n  for (let i = 0; i <= DIAS && dias.length < MAX_DIAS; i++) {\n    const f = sumarDias(desde, i);\n    const d = await libresFiltrados(prof, f, porDia.get(f) || [], { bloqueos, ...OPC_PV });\n    const hs = soloVirtual ? (d.libres || []).filter((h) => d.virtuales?.has(h)) : (d.libres || []);\n    if (hs.length) dias.push({ f, hs, sel: [] });\n  }\n" +
  REPARTO('dias') +
  "  const encontrados = dias.filter((x) => x.sel.length).map(({ f, sel }) => `${diaSemana(f)} ${fmtDMA(f)} (${f}): ${sel.join(', ')}`);\n");
reemplazar('Herramienta: Consultar disponibilidad',
  "    const encontrados = [];\n    for (let i = 0; i <= 60 && encontrados.length < 3; i++) {\n      const f = sumarDias(desde, i);\n      const x = await libresFiltrados(r.prof, f, porDia.get(f) || [], { bloqueos, ...OPC_PV });\n      if (x.libres?.length) encontrados.push(`${diaSemana(f)} ${fmtDMA(f)} (${f}): ${fmtLibres(x)}`);\n    }\n",
  "    const dias = [];\n    for (let i = 0; i <= 60 && dias.length < 3; i++) {\n      const f = sumarDias(desde, i);\n      const x = await libresFiltrados(r.prof, f, porDia.get(f) || [], { bloqueos, ...OPC_PV });\n      if (x.libres?.length) dias.push({ f, hs: x.libres, sel: [] });\n    }\n" +
  REPARTO('dias').replace(/^ {2}/gm, '    ') +
  "    const encontrados = dias.filter((x) => x.sel.length).map(({ f, sel }) => `${diaSemana(f)} ${fmtDMA(f)} (${f}): ${sel.join(', ')}`);\n");
// Un día concreto: todos los horarios de ese día (puede pedir una hora puntual), pero ofrecer como máximo 5.
reemplazar('Herramienta: Consultar disponibilidad',
  'Ofrecé SOLO estos horarios, tal cual.${NOTA_MOD}`;',
  'Ofrecé SOLO estos horarios, tal cual (si pidió una hora puntual, decile si está; si no, ofrecé como máximo 5 cercanos).${NOTA_MOD}`;');

// ── 3) Horarios de atención sin "(virtual)" ──
reemplazar('Herramienta: Horarios de atención',
  ".map((h) => `${h.horaInicio} a ${h.horaFin}${bloqueVirtual(h) ? ' (virtual)' : ''}`).join(' y ');",
  ".map((h) => `${h.horaInicio} a ${h.horaFin}`).join(' y '); // v14.25: el tilde \"Virtual\" suma la opción; el horario es presencial");

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.25');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name);
