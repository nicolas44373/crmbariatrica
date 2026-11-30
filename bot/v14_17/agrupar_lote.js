// Agrupado de mensajes seguidos (Pedidos 25/11, 1.3; prompt v5, notas). Cada mensaje entrante espera AGRUPAR_SEGUNDOS
// (nodo Wait anterior). Si en ese tiempo llegó otro mensaje del mismo número, esta ejecución termina sin responder:
// responde la ejecución del último mensaje, con todo el lote, para que haya una sola respuesta y una sola derivación.
const CFG = $('⚙️ Config (WhatsApp)').first().json.__cfg;
if (!CFG) throw new Error('No se encontró la configuración del nodo "⚙️ Config (WhatsApp)"');
const d = $input.first().json;
const enc = encodeURIComponent;
const sbGet = (path) => this.helpers.httpRequest({ method: 'GET', url: `${CFG.SUPABASE_URL}/rest/v1/${path}`, headers: { apikey: CFG.SUPABASE_SECRET_KEY }, json: true });

const yo = (await sbGet(`whatsapp_mensajes?message_id=eq.${enc(d.messageId)}&select=fecha&limit=1`))?.[0];
if (yo?.fecha) {
  const posterior = await sbGet(`whatsapp_mensajes?telefono=eq.${enc(d.from)}&remitente=eq.paciente&fecha=gt.${enc(yo.fecha)}&select=fecha&limit=1`);
  if (posterior?.length) return []; // llegó otro mensaje después: lo responde esa ejecución
}

// Lote: mensajes de la persona desde la última respuesta (bot, sistema o secretaría), de los últimos 10 minutos (máx. 20).
const desde = new Date(Date.now() - 10 * 60000).toISOString();
const hist = (await sbGet(`whatsapp_mensajes?telefono=eq.${enc(d.from)}&fecha=gte.${enc(desde)}&order=fecha.desc&limit=20&select=remitente,texto,tipo,media_mime,media_nombre,fecha`)) || [];
const crudo = [];
for (const m of hist) { if (m.remitente !== 'paciente') break; crudo.unshift(m); }
if (!crudo.length) crudo.push({ remitente: 'paciente', texto: d.texto ?? `[${d.tipo}]`, tipo: d.mediaTipo || 'texto', media_mime: d.mediaMime, media_nombre: d.mediaNombre });

// Tipo de cada mensaje (prompt v5: texto, imagen, PDF o documento, video, audio o sticker). Mientras el adjunto se está
// guardando, el mensaje figura como "[image]", "[audio]", etc.
const TIPO_META = { image: 'imagen', audio: 'audio', voice: 'audio', video: 'video', document: 'documento', sticker: 'sticker' };
function clasificar(m) {
  const raw = String(m.texto ?? '').trim().match(/^\[(\w+)\]$/);
  let tipo = m.tipo && m.tipo !== 'texto' ? m.tipo : raw ? (TIPO_META[raw[1]] || 'otro') : 'texto';
  const texto = raw ? '' : String(m.texto ?? '').trim();
  const nombreTipo = tipo === 'documento' && /pdf/i.test(`${m.media_mime || ''} ${m.media_nombre || ''}`) ? 'PDF' : tipo;
  return { tipo, nombreTipo, texto };
}
// Reacciones y mensajes sin contenido (ubicación vacía, "otro" sin texto) no cuentan.
const lote = crudo.map(clasificar).filter((x) => x.tipo !== 'otro' || x.texto);
if (!lote.length) return []; // solo una reacción u otro evento sin contenido: no se responde
const textos = lote.filter((x) => x.tipo === 'texto' && x.texto).map((x) => x.texto);
return [{ json: {
  ...d,
  texto: textos.join('\n') || null,
  lote,
  loteArchivos: lote.filter((x) => ['imagen', 'documento', 'video'].includes(x.tipo)).length,
  loteAudios: lote.filter((x) => x.tipo === 'audio').length,
  loteStickers: lote.filter((x) => x.tipo === 'sticker').length,
  loteTextos: textos.length,
} }];
