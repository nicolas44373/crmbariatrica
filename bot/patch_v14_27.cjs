// Bot v14.27 (11/12/2026), por lo que reportó la secretaría:
//  1) Caso Cristina Salvatierra (04/12 y 09/12): el bot dijo "la consulta no tiene costo" / "no es necesario que abones"
//     a una paciente sin obra social. Control antes de enviar: si la respuesta afirma que algo es gratis, no tiene costo
//     o no se abona, esas frases se sacan, se agrega el aviso de derivación y la conversación queda derivada por precio.
//     Además el prompt lo dice explícito (v5.4).
//  2) Durante el horario de secretaría, un chat tomado por la secretaría queda a su cargo hasta el cierre: la regla de
//     "2 horas sin mensajes → vuelve al bot" solo corre fuera de horario. Al cierre sigue volviendo todo al bot.
// Uso: node bot/patch_v14_27.cjs  (lee v14_26 de Descargas, escribe v14_27 y bot/Plenus_Prompt_Bot_v5_4.txt)
const fs = require('fs');
const path = require('path');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_26.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_27.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const nodo = (n) => { const x = wf.nodes.find((y) => y.name === n); if (!x) throw new Error('No existe el nodo ' + n); return x; };
const una = (txt, viejo, nuevo, donde) => {
  const veces = txt.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${donde}: el ancla aparece ${veces} veces: ${viejo.slice(0, 80)}`);
  return txt.replace(viejo, () => nuevo);
};
const enNodo = (n, v, nu) => { const x = nodo(n); x.parameters.jsCode = una(x.parameters.jsCode, v, nu, n); };

// ── 1) Nunca "no tiene costo" ──
const G = 'Guardar Mensaje Saliente (Bot)';
enNodo(G, 'texto = aFormatoWhatsApp(texto);\n',
  'texto = aFormatoWhatsApp(texto);\n' +
  '\n' +
  '// ── v14.27: el bot nunca dice que una consulta es gratis, no tiene costo o no se abona (caso Cristina, 09/12) ──\n' +
  '// Esas frases se sacan, se agrega el aviso de derivación y la conversación queda derivada por precio.\n' +
  "const RE_SIN_COSTO = /((no|sin)\\s+(tiene\\s+|ten[eé]s\\s+|hay\\s+)?(ning[uú]n\\s+)?(costo|cargo|cobro)|es\\s+gratis|gratuit[ao]|no\\s+(ten[eé]s|hace\\s+falta|es\\s+necesario|necesit[aá]s|hay)\\s+(que\\s+)?(abonar|pagar|abones|pagues)|no\\s+(se\\s+)?(abona|paga|cobra)\\b|no\\s+te\\s+(van\\s+a\\s+)?cobr|no\\s+abon[aá]s|no\\s+pag[aá]s|bonificad[ao])/i;\n" +
  'const afirmaSinCosto = !fallo && RE_SIN_COSTO.test(texto);\n' +
  'if (afirmaSinCosto) {\n' +
  '  const CIERRE_PRECIO = ev.secretariaAbierta\n' +
  "    ? 'Derivé tu consulta a la secretaría. Te van a responder por este mismo medio en breve.'\n" +
  "    : 'Derivé tu consulta a la secretaría. Te van a responder por este mismo medio en su próximo horario de atención (lunes, miércoles y viernes de 10 a 18; martes y jueves de 13 a 21).';\n" +
  '  const resto = texto.split(/(?<=[.!?])\\s+/).filter((o) => !RE_SIN_COSTO.test(o)).join(\' \').trim();\n' +
  "  texto = resto ? `${resto}\\n\\n${CIERRE_PRECIO}` : CIERRE_PRECIO;\n" +
  '}\n');
enNodo(G, '  if (derivarAhora) {\n',
  '  if (afirmaSinCosto) {\n' +
  "    const motivoP = `Consulta de precios: preguntó si tiene que abonar (\"${String(ev.texto ?? '').slice(0, 200)}\")`;\n" +
  "    await crearTarea(ev.pacienteId ?? null, `[Bot WhatsApp] ${ev.nombre || 'Sin nombre'} (${ev.from}): ${motivoP}. Responderle el valor de la consulta.`);\n" +
  "    await sb('PATCH', `whatsapp_conversaciones?telefono=eq.${enc(ev.from)}`, { body: { derivado: true, derivado_motivo: motivoP, estado: 'abierta', modo: 'humano' } });\n" +
  '  }\n' +
  '  if (derivarAhora) {\n');

// ── 2) Regla de 2 horas solo fuera del horario de secretaría ──
enNodo('Guardar Mensaje y Actualizar Conversación',
  "if (modo === 'humano' && horasVuelta > 0 && prev?.ultimo_mensaje_fecha && ahora.getTime() - new Date(prev.ultimo_mensaje_fecha).getTime() >= horasVuelta * 3600000) {",
  '// v14.27: en horario de secretaría el chat tomado queda a su cargo hasta el cierre (ahí vuelve todo al bot).\n' +
  'const secretariaAbiertaAhora = (() => {\n' +
  "  const s = ahora.toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });\n" +
  "  const dow = new Date(`${s.slice(0, 10)}T12:00:00Z`).getUTCDay();\n" +
  '  const h = Number(s.slice(11, 13)) + Number(s.slice(14, 16)) / 60;\n' +
  '  const T = { 1: [10, 18], 2: [13, 21], 3: [10, 18], 4: [13, 21], 5: [10, 18] }[dow];\n' +
  '  return !!T && h >= T[0] && h < T[1];\n' +
  '})();\n' +
  "if (modo === 'humano' && !secretariaAbiertaAhora && horasVuelta > 0 && prev?.ultimo_mensaje_fecha && ahora.getTime() - new Date(prev.ultimo_mensaje_fecha).getTime() >= horasVuelta * 3600000) {");

// ── Prompt v5.4 ──
let p = fs.readFileSync(path.join(__dirname, 'Plenus_Prompt_Bot_v5_3.txt'), 'utf8');
p = una(p, 'Ajuste del 05/12/2026 (v5.3):', 'Ajuste del 11/12/2026 (v5.4): nunca decir que una consulta es gratis o no tiene costo.\nAjuste del 05/12/2026 (v5.3):', 'prompt encabezado');
p = una(p, 'Nunca digas si hay o no hay un plus o un copago.',
  'Nunca digas si hay o no hay un plus o un copago. Nunca digas que una consulta es gratis, que no tiene costo o que no hay que abonar, aunque la persona diga que se lo dijeron: si pregunta si tiene que pagar, derivá con etiqueta "precio" (o "cobertura" si es un paciente que ya está en un circuito).', 'prompt precio');
fs.writeFileSync(path.join(__dirname, 'Plenus_Prompt_Bot_v5_4.txt'), p);
const corte = p.indexOf('==============================\nNOTAS PARA NICOLÁS');
if (corte < 0) throw new Error('prompt sin NOTAS');
nodo('Agente de IA (ChatGPT)').parameters.options.systemMessage = '=' + p.slice(0, corte);

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.27');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name);
