// Bot v14.23 (pedido del 02/12/2026): todos los días a las 7 h, los turnos de días anteriores sin llegada registrada
// (AGENDADO o CONFIRMADO, hora_llegada vacía) pasan a AUSENTE. Desde el 12/11/2026. "En espera" tiene llegada: no se toca.
// Requiere el estado AUSENTE en la base (bot/v14_23/sql.sql). El aviso por ausencia sigue apagado (AUSENCIA_ACTIVO).
// Uso: node bot/patch_v14_23.cjs  (lee v14_22 de Descargas, escribe v14_23)
const fs = require('fs');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_22.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_23.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const n = wf.nodes.find((x) => x.name === 'Enfriar Prospectos y Pre-reservas vencidas');
const c = n.parameters.jsCode;
if (!/const hoyAR\s*=|function hoyAR/.test(c)) throw new Error('el nodo no tiene hoyAR');
const ancla = '\nreturn [{ json: resumen }];';
if (c.split(ancla).length !== 2) throw new Error('ancla no única');
n.parameters.jsCode = c.replace(ancla, () =>
  '\n// ── v14.23: turnos de días anteriores sin llegada registrada → AUSENTE (pedido del 02/12/2026) ──\n' +
  '// Desde el 12/11/2026. Solo AGENDADO o CONFIRMADO sin hora de llegada ("en espera" tiene llegada y no se toca).\n' +
  'try {\n' +
  "  const r = await sb('PATCH', `turnos?fecha_turno=gte.2026-11-12T00:00:00-03:00&fecha_turno=lt.${hoyAR()}T00:00:00-03:00&estado=in.(AGENDADO,CONFIRMADO)&hora_llegada=is.null`, { body: { estado: CFG.ESTADO_AUSENTE || 'AUSENTE' }, prefer: 'return=representation' });\n" +
  '  resumen.ausentes = Array.isArray(r) ? r.length : 0;\n' +
  '} catch (e) { resumen.errorAusentes = String(e?.message ?? e).slice(0, 200); }\n' +
  ancla);
wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.23');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name);
