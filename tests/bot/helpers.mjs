// Utilidades para probar el código de los nodos del bot de n8n con una base de datos simulada.
// El JSON del bot tiene claves y no está en el repo: se lee de la carpeta Descargas (o de BOT_JSON).
import fs from 'node:fs';
import path from 'node:path';

export const BOT_JSON = process.env.BOT_JSON || 'C:/Users/nicol/Downloads/Bot_Plenus_WhatsApp_v14_25.json';
export const wf = JSON.parse(fs.readFileSync(BOT_JSON, 'utf8'));
export const nodo = (nombre) => {
  const n = wf.nodes.find((x) => x.name === nombre);
  if (!n) throw new Error('No existe el nodo ' + nombre);
  return n;
};
export const CFG = {
  SUPABASE_URL: 'https://x', SUPABASE_SECRET_KEY: 'k', WA_FORMATO_AR_15: 'true', WA_PHONE_NUMBER_ID: 'L1', WA_PHONE_NUMBER_ID_2: 'L2',
  RESCATE_ACTIVO: 'false', AUSENCIA_ACTIVO: 'false', ESTANCAMIENTO_ACTIVO: 'false', ESTANCAMIENTO_MAX_DIAS: '120', ESTANCAMIENTO_MAX_POR_DIA: '100',
  WA_TEMPLATE_ESTANCAMIENTO: 'plenus_estancamiento', WA_TEMPLATE_RESCATE_TIBIO: 'plenus_rescate_tibio', WA_TEMPLATE_RESCATE_FRIO: 'plenus_rescate_frio',
  WA_TEMPLATE_RESCATE_HIBERNADO: 'plenus_rescate_hibernado', WA_TEMPLATE_AUSENCIA: 'plenus_aviso_ausencia', ESTADO_AUSENTE: 'AUSENTE',
  AGRUPAR_SEGUNDOS: '8', RESCATE_DESDE: '', POSTBARIATRICO_ACTIVO: 'false',
  RECORDATORIO_BREVE_ACTIVO: 'true', WA_TEMPLATE_RECORDATORIO_BREVE: 'plenus_recordatorio_breve', WA_TEMPLATE_RECORDATORIO_BREVE_VARIOS: 'plenus_recordatorio_breve_varios',
  META_ACCESS_TOKEN: 't', WA_TEMPLATE_RECORDATORIO: 'plenus_recordatorio_turno', WA_TEMPLATE_RECORDATORIO_VARIOS: 'plenus_recordatorio_varios', WA_TEMPLATE_RECORDATORIO_VIRTUAL: 'plenus_recordatorio_virtual',
  WA_TEMPLATE_CONFIRMACION: 'plenus_confirmacion_turno', WA_TEMPLATE_CONFIRMACION_VIRTUAL: 'plenus_confirmacion_virtual',
  WA_TEMPLATE_AGENDADO: 'plenus_turno_agendado', WA_TEMPLATE_AGENDADO_VIRTUAL: 'plenus_turno_agendado_virtual',
};

// Fecha "ahora" fija: un Date que devuelve siempre el instante indicado al construirse sin argumentos.
export function fechaFija(iso) {
  const fijo = new Date(iso).getTime();
  return class extends Date {
    constructor(...a) { super(...(a.length ? a : [fijo])); }
    static now() { return fijo; }
  };
}

/**
 * Ejecuta el jsCode de un nodo.
 *  - db(method, path, opts) responde las llamadas a Supabase (sb y this.helpers.httpRequest a /rest/v1/).
 *  - nodos: { 'Nombre del nodo': json } para $('...').first().json; los nodos ⚙️ Config devuelven { __cfg }.
 *  - entrada: json de $input.first() (o array para $input.all()); query: parámetros de una herramienta.
 *  - meta(o): respuesta simulada para las llamadas a graph.facebook.com.
 */
export async function correr(nombreNodo, { db, nodos = {}, entrada = {}, query = {}, cfg = {}, ahora = null, meta = null } = {}) {
  const code = nodo(nombreNodo).parameters.jsCode;
  const llamadas = [];
  const conf = { ...CFG, ...cfg };
  const $ = (nombre) => {
    const json = nombre.startsWith('⚙️') ? { __cfg: conf } : nodos[nombre] ?? {};
    // Un array en `nodos` representa varios ítems de salida de ese nodo.
    if (Array.isArray(json)) return { first: () => ({ json: json[0] ?? {} }), all: () => json.map((j) => ({ json: j })), item: { json: json[0] ?? {} } };
    return { first: () => ({ json }), all: () => [{ json }], item: { json } };
  };
  const items = Array.isArray(entrada) ? entrada.map((json) => ({ json })) : [{ json: entrada }];
  const $input = { first: () => items[0], all: () => items, item: items[0] };
  const atender = async (method, ruta, opts = {}) => {
    llamadas.push({ method, ruta: decodeURIComponent(ruta), body: opts.body });
    return db ? db(method, decodeURIComponent(ruta), opts) : [];
  };
  const helpers = {
    httpRequest: async (o) => {
      if (String(o.url).includes('/rest/v1/')) return atender(o.method || 'GET', String(o.url).split('/rest/v1/')[1], { body: o.body });
      llamadas.push({ method: o.method || 'GET', ruta: o.url, body: o.body });
      // meta(o): respuesta simulada de la API de Meta (plantillas aprobadas, envíos); por defecto, envío OK y sin plantillas.
      return meta ? meta(o) : { messages: [{ id: 'wamid.test' }], data: [] };
    },
  };
  const DateFijo = ahora ? fechaFija(ahora) : Date;
  const fn = new Function('$', '$input', '$vars', 'query', 'DateTime', '$runIndex', 'Date', `return (async function () {${code}\n})`);
  const salida = await fn($, $input, {}, query, undefined, 0, DateFijo).call({ helpers });
  return { salida, llamadas };
}

export const v5Prompt = () => {
  // Prompt vigente: v5.2 (= v5 + modalidad: presencial por defecto, máx. 5 horarios; 02/12/2026)
  const v5 = fs.readFileSync(path.resolve('bot/Plenus_Prompt_Bot_v5_2.txt'), 'utf8');
  return v5.slice(0, v5.indexOf('==============================\nNOTAS PARA NICOLÁS'));
};
