// Simulación con datos REALES (solo lectura) de la sección "Aviso Línea 2" de Preparar Envíos del Sistema.
// No es un test de npm test: se corre a mano con  node tests/bot/sim_aviso_linea2.mjs
// Bloquea toda escritura y todo envío (el helper intercepta las llamadas a Meta).
import fs from 'node:fs';
import { correr } from './helpers.mjs';

const key = fs.readFileSync(process.env.BOT_JSON || 'C:/Users/nicol/Downloads/Bot_Plenus_WhatsApp_v14_20.json', 'utf8').match(/sb_secret_[A-Za-z0-9_\-]+/)[0];
const BASE = 'https://rlhorylxeeskxgajmudf.supabase.co/rest/v1/';
const escrituras = [];
const db = async (method, ruta) => {
  if (method !== 'GET') { escrituras.push(`${method} ${ruta.split('?')[0]}`); return method === 'POST' ? [] : {}; }
  // Mientras no exista la columna nueva, se simula vacía
  if (ruta.startsWith('pacientes?select=aviso_linea2_at')) return [];
  const q = ruta.replace('aviso_linea2_at=is.null&', '');
  const r = await fetch(BASE + q.replace(/ /g, '%20'), { headers: { apikey: key, Authorization: 'Bearer ' + key } });
  const t = await r.json();
  if (!r.ok) throw new Error(`${q.slice(0, 80)} → ${JSON.stringify(t).slice(0, 200)}`);
  return t;
};
const ahora = process.argv[2] || '2026-12-01T14:05:00Z';
const soloAviso = { AUSENCIA_ACTIVO: 'false', RESCATE_ACTIVO: 'false', ESTANCAMIENTO_ACTIVO: 'false', POSTBARIATRICO_ACTIVO: 'false', AVISO_L2_ACTIVO: 'true', AVISO_L2_POR_DIA: '100' };
const { salida } = await correr('Preparar Envíos del Sistema', { db, ahora, cfg: soloAviso });
const avisos = salida.filter((s) => s.json.tipo === 'aviso_linea2').map((s) => s.json);
const resumen = salida.find((s) => s.json.tipo === 'resumen')?.json;
console.log('hora simulada:', ahora, '| avisos hoy:', avisos.length, '| resumen:', JSON.stringify(resumen ?? {}));
console.log('líneas usadas:', [...new Set(avisos.map((a) => a.phoneNumberId))]);
console.log('plantillas:', [...new Set(avisos.map((a) => a.metaPayload.template.name))], '| destinos únicos:', new Set(avisos.map((a) => a.metaPayload.to)).size);
console.log('primeros 5:', avisos.slice(0, 5).map((a) => `${a.metaPayload.template.components[0].parameters[0].text} → ${a.metaPayload.to}`).join(' | '));
console.log('escrituras bloqueadas:', escrituras.length ? [...new Set(escrituras)] : 'ninguna');
