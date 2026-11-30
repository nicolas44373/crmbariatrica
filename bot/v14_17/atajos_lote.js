// Archivos, audios y stickers del lote (prompt v5, sección ARCHIVOS, AUDIOS Y STICKERS). Solo si el lote no trae texto
// escrito: si trae texto, lo resuelve el agente con el tipo de cada mensaje en el bloque [SISTEMA].
const lote = Array.isArray(d.lote) ? d.lote : [];
const nArchivos = Number(d.loteArchivos) || 0;
const nAudios = Number(d.loteAudios) || 0;
const nStickers = Number(d.loteStickers) || 0;
const conTexto = (Number(d.loteTextos) || 0) > 0;
const CIERRE_DERIVACION = d.secretariaAbierta
  ? 'Derivé tu consulta a la secretaría. Te van a responder por este mismo medio en breve.'
  : 'Derivé tu consulta a la secretaría. Te van a responder por este mismo medio en su próximo horario de atención (lunes, miércoles y viernes de 10 a 18; martes y jueves de 13 a 21).';
const haceMin = (min) => new Date(Date.now() - min * 60000).toISOString();

if (nArchivos > 0 && !conTexto) {
  // Si ya respondió y derivó archivos hace poco y llega otro enseguida, no repite el mensaje: la secretaría ya lo va a ver.
  const yaRespondio = await sb('GET', `whatsapp_mensajes?telefono=eq.${enc(d.from)}&remitente=eq.bot&fecha=gte.${haceMin(10)}&texto=like.Recibimos%20tu*&select=fecha&limit=1`);
  if (yaRespondio?.length) return [];
  atajo = 'archivo';
  texto = nArchivos === 1
    ? 'Recibimos tu archivo. No puedo revisarlo por este medio, pero quedó guardado y se lo pasé a la secretaría, que lo va a ver en su horario de atención.'
    : 'Recibimos tus archivos. No puedo revisarlos por este medio, pero quedaron guardados y se los pasé a la secretaría, que los va a ver en su horario de atención.';
  const detalle = lote.filter((x) => ['imagen', 'documento', 'video'].includes(x.tipo)).map((x) => `${x.nombreTipo}: ${x.texto ? x.texto.slice(0, 80) : 'archivo sin aclarar'}`).join('; ');
  await crearTarea(d.pacienteId ?? null, `[Bot WhatsApp] Archivo recibido: ${quien}${d.tipoContacto === 'prospecto' ? ' - prospecto' : d.tipoContacto === 'desconocido' ? ' - contacto NO identificado' : ''}: ${detalle}. Ver en la conversación.`);
  try {
    await sb('PATCH', `whatsapp_conversaciones?telefono=eq.${enc(d.from)}`, { body: { derivado: true, derivado_motivo: `Archivo recibido: ${detalle}`.slice(0, 300), estado: 'abierta' } });
  } catch (e) { /* no crítico */ }
} else if (nAudios > 0 && !conTexto) {
  // Audios: se pide que lo escriba. Al tercer audio sin escribir, se deriva (NO DAR VUELTAS). El audio queda guardado igual.
  const pedidos = await sb('GET', `whatsapp_mensajes?telefono=eq.${enc(d.from)}&remitente=eq.bot&fecha=gte.${haceMin(24 * 60)}&texto=like.No%20puedo%20escuchar%20audios*&select=fecha`);
  if ((pedidos?.length || 0) >= 2) {
    atajo = 'audio_derivado';
    texto = CIERRE_DERIVACION;
    const motivo = 'Derivación: envió audio; no puede escribir';
    await crearTarea(d.pacienteId ?? null, `[Bot WhatsApp] ${quien}: ${motivo}. Escuchar el audio en la conversación.`);
    try {
      await sb('PATCH', `whatsapp_conversaciones?telefono=eq.${enc(d.from)}`, { body: { derivado: true, derivado_motivo: motivo, estado: 'abierta', modo: 'humano' } });
    } catch (e) { /* no crítico */ }
  } else {
    atajo = 'audio';
    texto = 'No puedo escuchar audios por este medio. ¿Me lo podés escribir?';
  }
} else if (nStickers > 0 && !conTexto) {
  // Sticker: es un saludo o un agradecimiento. Si es el primer mensaje de la conversación, saluda el agente; si no, no se responde.
  const ultBot = await sb('GET', `whatsapp_mensajes?telefono=eq.${enc(d.from)}&remitente=eq.bot&fecha=gte.${haceMin(24 * 60)}&select=fecha&limit=1`);
  if (ultBot?.length) return [];
  d.stickerComoSaludo = true; // sigue al agente, que saluda como siempre
} else if (d.tipoContacto === 'prospecto' && (/^\s*baja\s*[.!]*\s*$/i.test(String(d.texto ?? '')) || /^\s*no quiero recibir m[aá]s mensajes\s*$/i.test(String(d.texto ?? '')))) {
