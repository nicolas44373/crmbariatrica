// Bot v14.18: el historial de turnos vale más que el profesional asignado en la ficha.
// - Si el paciente ya tuvo un turno (no cancelado) con el profesional que pide, se agenda directo aunque la ficha diga otro.
// - Si nunca se atendió con él, la regla de la ficha sigue igual, pero se lo dice UNA sola vez: si en las últimas 24 h
//   el bot ya se lo dijo, la herramienta indica derivar directamente sin repetir la pregunta.
// El prompt v5 no se toca. Uso: node bot/patch_v14_18.cjs  (lee v14_17 de Descargas, escribe v14_18)
const fs = require('fs');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_17.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_18.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));

const reemplazar = (nodo, viejo, nuevo) => {
  const n = wf.nodes.find((x) => x.name === nodo);
  if (!n) throw new Error('No existe el nodo ' + nodo);
  const c = n.parameters.jsCode;
  const veces = c.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${nodo}: el ancla aparece ${veces} veces`);
  n.parameters.jsCode = c.replace(viejo, () => nuevo);
};

reemplazar('Herramienta: Agendar turno',
  "  if (asignado && asignado !== prof.email) {\n    const a = (await sb('GET', `profesionales?email=eq.${enc(asignado)}&select=nombres,apellido`))?.[0];\n    const asig = a ? `${a.nombres} ${a.apellido}`.trim() : 'otro/a profesional';\n",
  "  // v14.18: si ya se atendió (o tiene turno) con el profesional que pide, el historial manda sobre la ficha.\n" +
  "  let yaSeAtiende = false;\n" +
  "  if (asignado && asignado !== prof.email) {\n" +
  "    const previos = await sb('GET', `turnos?id_paciente=eq.${enc(id)}&profesional_email=eq.${enc(prof.email)}&estado=neq.CANCELADO&select=id_turno&limit=1`);\n" +
  "    yaSeAtiende = Array.isArray(previos) && previos.length > 0;\n" +
  "  }\n" +
  "  if (asignado && asignado !== prof.email && !yaSeAtiende) {\n" +
  "    const a = (await sb('GET', `profesionales?email=eq.${enc(asignado)}&select=nombres,apellido`))?.[0];\n" +
  "    const asig = a ? `${a.nombres} ${a.apellido}`.trim() : 'otro/a profesional';\n" +
  "    // Una sola vez: si en las últimas 24 h el bot ya le dijo lo de la ficha, no se repite la pregunta.\n" +
  "    const desde24 = new Date(Date.now() - 24 * 3600e3).toISOString();\n" +
  "    const apAsig = (norm(a?.apellido || '').split(/\\s+/).filter((w) => w.length > 2)[0]) || '';\n" +
  "    const yaDicho = apAsig ? await sb('GET', `whatsapp_mensajes?telefono=eq.${enc(EV.from)}&remitente=eq.bot&fecha=gte.${enc(desde24)}&texto=ilike.${enc('*ficha*')}&texto=ilike.${enc('*' + apAsig + '*')}&select=fecha&limit=1`) : [];\n" +
  "    if (Array.isArray(yaDicho) && yaDicho.length) {\n" +
  "      return `No se agendó: en la ficha figura ${asig}. YA se lo dijiste en esta conversación: NO lo repitas ni le vuelvas a preguntar. Si confirmó o insiste en ${nombreProf(prof)}, derivá ahora con derivar_a_secretaria (etiqueta \"otro\", motivo: \"pide turno con ${nombreProf(prof)}; en la ficha figura ${asig}\") y avisale que la secretaría le da el turno.`;\n" +
  "    }\n");

const pre = wf.nodes.find((n) => n.name === 'Herramienta: Agendar turno').parameters.jsCode;
if (!/yaSeAtiende/.test(pre) || !/yaDicho/.test(pre)) throw new Error('parche no aplicado');
if (!/\bEV\b/.test(pre.split('yaDicho')[0])) throw new Error('EV no está definido antes del uso');

wf.name = (wf.name || 'Bot Plenus WhatsApp').replace(/v14[._]\d+/, 'v14.18');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name);
