// Bot v14.24 (Pedidos 1.1 y 1.2): recordatorio breve 2 horas antes del primer turno del día, solo si el paciente
// no confirmó, con alerta (tarea) para la secretaría. Rama nueva: cron cada 10 min → ⚙️ Config (Recordatorio breve)
// → "Recordatorio breve 2 h antes". No envía nada hasta que Meta apruebe la plantilla plenus_recordatorio_breve.
// Requiere en Supabase: turnos.recordatorio_breve_at (bot/v14_24/sql.sql).
// Uso: node bot/patch_v14_24.cjs  (lee v14_23 de Descargas, escribe v14_24)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_23.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_24.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const snippet = fs.readFileSync(path.join(__dirname, 'v14_24', 'recordatorio_breve.js'), 'utf8');
const nodo = (nombre) => { const n = wf.nodes.find((x) => x.name === nombre); if (!n) throw new Error('No existe el nodo ' + nombre); return n; };
const entre = (texto, desde, hasta) => {
  const i = texto.indexOf(desde), j = texto.indexOf(hasta, i);
  if (i < 0 || j < 0) throw new Error(`no encontré el tramo "${desde}" … "${hasta}"`);
  return texto.slice(i, j);
};

// 1) Configuración nueva en todos los ⚙️ Config
const ANCLA_CFG = "  WA_TEMPLATE_RECORDATORIO_VIRTUAL: v('WA_TEMPLATE_RECORDATORIO_VIRTUAL') || null,";
const CFG_NUEVA =
  "  // Recordatorio breve 2 h antes (1.1): solo si no confirmó. No envía hasta que Meta apruebe la plantilla.\n" +
  "  RECORDATORIO_BREVE_ACTIVO: v('RECORDATORIO_BREVE_ACTIVO') || 'true',\n" +
  "  WA_TEMPLATE_RECORDATORIO_BREVE: v('WA_TEMPLATE_RECORDATORIO_BREVE') || 'plenus_recordatorio_breve',               // {{1}} nombre, {{2}} hora, {{3}} profesional + botón\n" +
  "  WA_TEMPLATE_RECORDATORIO_BREVE_VARIOS: v('WA_TEMPLATE_RECORDATORIO_BREVE_VARIOS') || 'plenus_recordatorio_breve_varios', // {{1}} nombre, {{2}} turnos + botón\n" +
  ANCLA_CFG;
const configs = wf.nodes.filter((n) => n.name.startsWith('⚙️ Config') && (n.parameters.jsCode || '').includes(ANCLA_CFG));
if (configs.length !== wf.nodes.filter((n) => n.name.startsWith('⚙️ Config')).length) throw new Error('algún ⚙️ Config no tiene el ancla');
for (const n of configs) n.parameters.jsCode = n.parameters.jsCode.replace(ANCLA_CFG, () => CFG_NUEVA);

// 2) Rama nueva (copias del cron y la config de "Sin confirmar")
const cron15 = nodo('Cron diario 15 hs (turnos sin confirmar)');
const cfgSin = nodo('⚙️ Config (Sin confirmar)');
const avisar = nodo('Avisar Turnos Sin Confirmar');
const prep = nodo('Preparar Recordatorios');
const Y = 4400;
const CRON = 'Cron cada 10 min (recordatorio breve)';
const CFGN = '⚙️ Config (Recordatorio breve)';
const BREVE = 'Recordatorio breve 2 h antes';

const preludio = entre(avisar.parameters.jsCode, '// Configuración leída del nodo', '// Control de las 15:00')
  .split('⚙️ Config (Sin confirmar)').join(CFGN);
const nombresProf = entre(prep.parameters.jsCode, '// Nombre de cada profesional', '// Un solo recordatorio por paciente');

wf.nodes.push(
  { parameters: { rule: { interval: [{ field: 'cronExpression', expression: '*/10 7-21 * * *' }] } }, id: crypto.randomUUID(), name: CRON, type: cron15.type, typeVersion: cron15.typeVersion, position: [0, Y] },
  { parameters: { jsCode: cfgSin.parameters.jsCode.replace('CONFIGURACIÓN DE ESTA RAMA (Sin confirmar)', 'CONFIGURACIÓN DE ESTA RAMA (Recordatorio breve)') }, id: crypto.randomUUID(), name: CFGN, type: cfgSin.type, typeVersion: cfgSin.typeVersion, position: [240, Y] },
  { parameters: { jsCode: preludio + nombresProf + snippet }, id: crypto.randomUUID(), name: BREVE, type: avisar.type, typeVersion: avisar.typeVersion, position: [480, Y], onError: 'continueRegularOutput' },
  { parameters: { content: '## Recordatorio breve 2 h antes (cada 10 min, 7 a 21 h)\nSi el paciente no confirmó, 2 horas antes de su primer turno del día le manda la plantilla plenus_recordatorio_breve (o _varios) con el botón "Confirmo asistencia", una sola vez, y deja una tarea "[Sin confirmar hoy]" para la secretaría. No envía nada mientras Meta no apruebe la plantilla. Los turnos virtuales no lo reciben: ese día les escribe la secretaría.', height: 200, width: 760, color: 3 }, id: crypto.randomUUID(), name: 'Nota recordatorio breve', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [0, Y - 224] },
);
wf.connections[CRON] = { main: [[{ node: CFGN, type: 'main', index: 0 }]] };
wf.connections[CFGN] = { main: [[{ node: BREVE, type: 'main', index: 0 }]] };

// 3) La nota de "Sin confirmar" (cron de las 15 h, apagado) ya no describe lo vigente
nodo('Nota sin confirmar').parameters.content = '## Turnos sin confirmar (15 hs) — APAGADO\nReemplazado por el recordatorio breve 2 h antes (Pedidos 1.1). La lista sigue en el CRM: WhatsApp → Sin confirmar.';

// 4) Pedidos 1.3: los mensajes nunca completan el nombre con "paciente". Sin nombre en la ficha, no se envía la plantilla.
const reemplazar = (nombre, viejo, nuevo) => {
  const n = nodo(nombre);
  const veces = n.parameters.jsCode.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${nombre}: el ancla aparece ${veces} veces`);
  n.parameters.jsCode = n.parameters.jsCode.replace(viejo, () => nuevo);
};
reemplazar('Preparar Recordatorios',
  "  const nombre = primerNombre(p.nombres) || primerNombre(p.apellido) || 'paciente';\n",
  "  const nombre = primerNombre(p.nombres) || primerNombre(p.apellido);\n" +
  "  if (!nombre) { sinNombre.push(`${tel} (${lista.map((t) => horaAR(t.fecha_turno)).join(' y ')})`); continue; } // 1.3: nunca \"paciente\"\n");
reemplazar('Preparar Recordatorios',
  'const invalidos = [];\n',
  'const invalidos = [];\nconst sinNombre = [];\n');
reemplazar('Preparar Recordatorios',
  '// Línea por la que la persona escribió por última vez',
  "if (sinNombre.length) {\n" +
  "  try {\n" +
  "    await sb('POST', 'tareas', { body: { id_paciente: null, descripcion: `[Recordatorio NO enviado] ${sinNombre.length} paciente(s) con turno mañana no tienen nombre en la ficha: ${sinNombre.join('; ')}. Completar el nombre y avisarles por teléfono.`.slice(0, 900), fecha_vencimiento: hoyAR(), estado: 'Pendiente', creado_por_email: 'bot@plenus.ar' } });\n" +
  "  } catch (e) { /* no crítico */ }\n" +
  "}\n" +
  '// Línea por la que la persona escribió por última vez');
reemplazar('Confirmar Turno',
  "const nombre = primerNombre(nombres) || 'paciente';\n",
  "const nombre = primerNombre(nombres);\n" +
  "if (!nombre) throw new Error('La ficha del paciente no tiene nombre: completalo y volvé a avisar el turno.'); // 1.3: nunca \"paciente\"\n");
reemplazar('Preparar Envíos del Sistema',
  "    const nombre = primerNombre(nombres) || 'paciente';\n",
  "    const nombre = primerNombre(nombres);\n" +
  "    if (!nombre) { resumen.notas.push(`ausencia ${t.id_turno}: sin nombre en la ficha`); continue; } // 1.3: nunca \"paciente\"\n");

// 5) Pedidos 1.13: plantilla sin variables (mensaje de inicio sin nombre) → no se manda el componente body vacío.
reemplazar('Armar Mensaje',
  "{ type: 'body', parameters: (b.parametros || []).map((t) => ({ type: 'text', text: String(t) })) }] } };",
  "...((b.parametros || []).length ? [{ type: 'body', parameters: b.parametros.map((t) => ({ type: 'text', text: String(t) })) }] : [])] } };");

// 6) Pedidos 1.8 (caso Ybarra, 01/12): tres mensajes de texto con 14 y 9 s de diferencia recibieron tres respuestas.
//    a) Espera para agrupar: 8 → 15 s.
//    b) Antes de enviar: si mientras el agente pensaba llegó otro mensaje de la persona, esta respuesta no se envía
//       (la ejecución de ese último mensaje responde todo el lote). Excepción: si esta vuelta ya hizo una gestión
//       (agendar, pre-reservar, derivar, registrar…), se envía igual para no perder lo hecho.
let nAgrupar = 0;
for (const n of wf.nodes.filter((x) => x.name.startsWith('⚙️ Config'))) {
  const c = n.parameters.jsCode;
  const viejo = "AGRUPAR_SEGUNDOS: v('AGRUPAR_SEGUNDOS') || '8',";
  if (c.includes(viejo)) { n.parameters.jsCode = c.replace(viejo, () => "AGRUPAR_SEGUNDOS: v('AGRUPAR_SEGUNDOS') || '15',"); nAgrupar++; }
}
if (!nAgrupar) throw new Error('no encontré AGRUPAR_SEGUNDOS');
reemplazar('Guardar Mensaje Saliente (Bot)',
  "const ev = $('Evaluar Paciente').first().json;\n",
  "const ev = $('Evaluar Paciente').first().json;\n" +
  "// ── v14.24 (1.8): si llegó otro mensaje de la persona mientras el agente pensaba, responde la ejecución de ese mensaje ──\n" +
  "{\n" +
  "  const GESTIONES = ['agendar_nuevo_turno', 'pre_reservar_primera_consulta', 'reprogramar_turno', 'cancelar_turno_existente', 'confirmar_turnos', 'derivar_a_secretaria', 'registrar_prospecto', 'anotar_en_ficha'];\n" +
  "  const pasosAg = Array.isArray($input.first().json.intermediateSteps) ? $input.first().json.intermediateSteps : [];\n" +
  "  const hizoGestion = pasosAg.some((p) => GESTIONES.includes(p?.action?.tool));\n" +
  "  let msgId = null;\n" +
  "  try { msgId = $('Agrupar mensajes seguidos').first().json.messageId || null; } catch (e) { msgId = null; }\n" +
  "  if (!hizoGestion && msgId) {\n" +
  "    try {\n" +
  "      const yo = (await sb('GET', `whatsapp_mensajes?message_id=eq.${enc(msgId)}&select=fecha&limit=1`))?.[0];\n" +
  "      if (yo?.fecha) {\n" +
  "        const nuevo = await sb('GET', `whatsapp_mensajes?telefono=eq.${enc(ev.from)}&remitente=eq.paciente&fecha=gt.${enc(yo.fecha)}&select=fecha&limit=1`);\n" +
  "        if (nuevo?.length) return []; // la respuesta la da la ejecución del mensaje más nuevo, con todo el lote\n" +
  "      }\n" +
  "    } catch (e) { /* ante la duda, se envía */ }\n" +
  "  }\n" +
  "}\n");

// 7) Pedidos 1.14 (caso Milagros Mazzucco): el recordatorio de un turno VIRTUAL no lleva la dirección.
//    Plantilla plenus_recordatorio_virtual (texto aprobado el 02/12). Un turno virtual va en su propio mensaje;
//    mientras Meta no la apruebe, se usa la común (como hasta ahora).
for (const n of wf.nodes.filter((x) => x.name.startsWith('⚙️ Config'))) {
  const viejo = "WA_TEMPLATE_RECORDATORIO_VIRTUAL: v('WA_TEMPLATE_RECORDATORIO_VIRTUAL') || null,";
  if (!n.parameters.jsCode.includes(viejo)) throw new Error(n.name + ' sin WA_TEMPLATE_RECORDATORIO_VIRTUAL');
  n.parameters.jsCode = n.parameters.jsCode.replace(viejo, () => "WA_TEMPLATE_RECORDATORIO_VIRTUAL: v('WA_TEMPLATE_RECORDATORIO_VIRTUAL') || 'plenus_recordatorio_virtual',");
}
reemplazar('Preparar Recordatorios',
  'let nuevasAprobadas = false;\n',
  'let nuevasAprobadas = false;\nlet virtualAprobada = false; // 1.14: recordatorio de turno virtual, sin la dirección\n');
reemplazar('Preparar Recordatorios',
  '  nuevasAprobadas = ok.has(CFG.WA_TEMPLATE_RECORDATORIO) && ok.has(CFG.WA_TEMPLATE_RECORDATORIO_VARIOS);\n',
  '  nuevasAprobadas = ok.has(CFG.WA_TEMPLATE_RECORDATORIO) && ok.has(CFG.WA_TEMPLATE_RECORDATORIO_VARIOS);\n' +
  '  virtualAprobada = nuevasAprobadas && !!CFG.WA_TEMPLATE_RECORDATORIO_VIRTUAL && ok.has(CFG.WA_TEMPLATE_RECORDATORIO_VIRTUAL);\n');
reemplazar('Preparar Recordatorios',
  "  const k = nuevasAprobadas ? `${t.id_paciente}|${fechaAR(t.fecha_turno)}` : `${t.id_paciente}|${fechaAR(t.fecha_turno)}|${t.id_turno}`;\n",
  "  // Un turno virtual va en su propio mensaje (plantilla sin dirección); los presenciales del día, juntos.\n" +
  "  const k = nuevasAprobadas ? `${t.id_paciente}|${fechaAR(t.fecha_turno)}${virtualAprobada && t.es_videoconsulta ? `|v${t.id_turno}` : ''}` : `${t.id_paciente}|${fechaAR(t.fecha_turno)}|${t.id_turno}`;\n");
reemplazar('Preparar Recordatorios',
  '  } else if (lista.length === 1) {\n',
  '  } else if (virtualAprobada && lista.length === 1 && lista[0].es_videoconsulta) {\n' +
  '    const hora = horaAR(lista[0].fecha_turno);\n' +
  '    plantilla = CFG.WA_TEMPLATE_RECORDATORIO_VIRTUAL;\n' +
  '    parametros = [nombre, dia, hora, prof(lista[0])];\n' +
  '    textoRegistro = `Hola, ${nombre}. Mañana ${dia} a las ${hora} tenés tu consulta virtual con ${prof(lista[0])}. Ese horario está reservado especialmente para vos. La secretaría te va a escribir por acá antes de la consulta para coordinar la videollamada. ${PIE}`;\n' +
  '  } else if (lista.length === 1) {\n');

// 8) Pedidos 1.15 / D4.6 (caso Milagros): al reprogramar, el turno anterior queda en el historial como reprogramado
//    (CANCELADO + reprogramado_a = turno nuevo, así libera su horario en toda la agenda) y el nuevo nace AGENDADO.
//    Requiere turnos.reprogramado_a (bot/v14_24/sql.sql).
reemplazar('Herramienta: Reprogramar turno',
  "  const r = await sb('PATCH', `turnos?id_turno=eq.${enc(t.id_turno)}&id_paciente=eq.${enc(id)}&estado=neq.CANCELADO`, {\n" +
  "    body: { fecha_turno: `${nuevaFecha}T${nuevaHora}:00-03:00`, recordatorio_enviado_at: null, es_videoconsulta: virtual },\n" +
  "    prefer: 'return=representation',\n" +
  "  });\n" +
  "  if (!r?.length) return 'No se pudo reprogramar el turno. Derivá a secretaría.';\n",
  "  // El turno anterior se cancela (libera su horario) y queda enlazado al nuevo; el nuevo nace AGENDADO (D4.6).\n" +
  "  const viejo = (await sb('GET', `turnos?id_turno=eq.${enc(t.id_turno)}&id_paciente=eq.${enc(id)}&select=*`))?.[0];\n" +
  "  if (!viejo || viejo.estado === 'CANCELADO') return 'No se pudo reprogramar el turno. Derivá a secretaría.';\n" +
  "  const r = await sb('PATCH', `turnos?id_turno=eq.${enc(t.id_turno)}&id_paciente=eq.${enc(id)}&estado=neq.CANCELADO`, { body: { estado: 'CANCELADO' }, prefer: 'return=representation' });\n" +
  "  if (!r?.length) return 'No se pudo reprogramar el turno. Derivá a secretaría.';\n" +
  "  const COPIAR = ['id_paciente', 'profesional_email', 'especialidad', 'nota_interna', 'es_sobreturno', 'duracion_min', 'es_primera_vez', 'origen', 'motivo_consulta', 'id_contacto'];\n" +
  "  const datosNuevo = Object.fromEntries(COPIAR.filter((k) => viejo[k] !== undefined).map((k) => [k, viejo[k]]));\n" +
  "  let nuevo = null;\n" +
  "  try {\n" +
  "    nuevo = (await sb('POST', 'turnos', { body: { ...datosNuevo, fecha_turno: `${nuevaFecha}T${nuevaHora}:00-03:00`, estado: 'AGENDADO', es_videoconsulta: virtual, creado_por_email: 'bot@plenus.ar' }, prefer: 'return=representation' }))?.[0];\n" +
  "  } catch (e) { nuevo = null; }\n" +
  "  if (!nuevo?.id_turno) {\n" +
  "    try { await sb('PATCH', `turnos?id_turno=eq.${enc(t.id_turno)}`, { body: { estado: viejo.estado } }); } catch (e) { /* se informa abajo */ }\n" +
  "    return 'No se pudo reprogramar el turno. Derivá a secretaría.';\n" +
  "  }\n" +
  "  try { await sb('PATCH', `turnos?id_turno=eq.${enc(t.id_turno)}`, { body: { reprogramado_a: nuevo.id_turno } }); } catch (e) { /* sin la columna: queda cancelado igual */ }\n");

// 9) Pedidos 1.16: modalidad (el tilde "Virtual" suma la opción), máximo 5 horarios, paciente nuevo sin consultas →
//    bloques de primera vez, prompt v5.2. Detalle en bot/v14_24/modalidad.cjs.
require('./v14_24/modalidad.cjs')(wf);

// 10) Sección 3: plantillas con el texto del documento.
//  a) Aviso de turno agendado: "Tu turno en Plenus quedó agendado: …" (presencial) y "Tu consulta virtual en Plenus quedó
//     agendada: …" (virtual), en vez de "Te confirmamos…" (CONFIRMADO lo marca solo el paciente). Se usan cuando Meta las
//     aprueba; mientras tanto, las anteriores. Mismas variables: {{1}} nombre, {{2}} profesional, {{3}} día, {{4}} hora (+{{5}}).
//  b) Rescate frío e hibernado v2: el botón "No quiero recibir más mensajes" reemplaza "respondé BAJA" (el rescate sigue APAGADO).
for (const n of wf.nodes.filter((x) => x.name.startsWith('⚙️ Config'))) {
  let c = n.parameters.jsCode;
  const anclaConf = "  WA_TEMPLATE_CONFIRMACION_VIRTUAL: v('WA_TEMPLATE_CONFIRMACION_VIRTUAL')";
  if (!c.includes(anclaConf)) throw new Error(n.name + ' sin WA_TEMPLATE_CONFIRMACION_VIRTUAL');
  c = c.replace(anclaConf, () =>
    "  WA_TEMPLATE_AGENDADO: v('WA_TEMPLATE_AGENDADO') || 'plenus_turno_agendado',                         // 3: texto del documento (si Meta lo aprobó)\n" +
    "  WA_TEMPLATE_AGENDADO_VIRTUAL: v('WA_TEMPLATE_AGENDADO_VIRTUAL') || 'plenus_turno_agendado_virtual',\n" + anclaConf);
  c = c.replace("v('WA_TEMPLATE_RESCATE_FRIO')         || 'plenus_rescate_frio',", () => "v('WA_TEMPLATE_RESCATE_FRIO')         || 'plenus_rescate_frio_v2',");
  c = c.replace("v('WA_TEMPLATE_RESCATE_HIBERNADO')    || 'plenus_rescate_hibernado',", () => "v('WA_TEMPLATE_RESCATE_HIBERNADO')    || 'plenus_rescate_hibernado_v2',");
  n.parameters.jsCode = c;
}
reemplazar('Confirmar Turno',
  'const plantilla = virtual ? CFG.WA_TEMPLATE_CONFIRMACION_VIRTUAL : CFG.WA_TEMPLATE_CONFIRMACION;\nconst textoRegistro = virtual\n',
  "// Sección 3: \"quedó agendado\" (texto del documento) si Meta ya aprobó la plantilla nueva; si no, la anterior.\n" +
  "let aprobadasConf = new Set();\n" +
  "try {\n" +
  "  const r = await H.httpRequest({ method: 'GET', url: `https://graph.facebook.com/v20.0/1758755278760396/message_templates?fields=name,status&limit=100`, headers: { Authorization: `Bearer ${CFG.META_ACCESS_TOKEN}` }, json: true });\n" +
  "  aprobadasConf = new Set((r?.data || []).filter((x) => x.status === 'APPROVED').map((x) => x.name));\n" +
  "} catch (e) { /* sin lista: plantilla anterior */ }\n" +
  "const usarAgendado = aprobadasConf.has(virtual ? CFG.WA_TEMPLATE_AGENDADO_VIRTUAL : CFG.WA_TEMPLATE_AGENDADO);\n" +
  "const plantilla = usarAgendado\n" +
  "  ? (virtual ? CFG.WA_TEMPLATE_AGENDADO_VIRTUAL : CFG.WA_TEMPLATE_AGENDADO)\n" +
  "  : (virtual ? CFG.WA_TEMPLATE_CONFIRMACION_VIRTUAL : CFG.WA_TEMPLATE_CONFIRMACION);\n" +
  "const textoRegistro = usarAgendado\n" +
  "  ? (virtual\n" +
  "    ? `Hola, ${nombre}. Tu consulta virtual en Plenus quedó agendada: ${prof}, el ${dia} a las ${hora}. El día del turno, la secretaría se va a comunicar con vos por este medio para registrar tu consulta y, si corresponde, el pago. Después, ${prof} te llama por videollamada de WhatsApp. Si necesitás cambiarla, escribinos por acá.\\n\\nEl equipo de Plenus`\n" +
  "    : `Hola, ${nombre}. Tu turno en Plenus quedó agendado: ${prof}, el ${dia} a las ${hora}, en Torre Vittalia, Santiago 157, Piso 9 \"F\". Para la consulta, traé tu DNI, la credencial de tu obra social y los estudios que tengas. Si necesitás cambiar el turno, escribinos por acá.\\n\\nEl equipo de Plenus`)\n" +
  "  : virtual\n");
reemplazar('Preparar Envíos del Sistema',
  "lo resolvemos por acá.\\n\\nEl equipo de Plenus`,\n  hibernado:",
  "lo resolvemos por acá.\\n\\n[No quiero recibir más mensajes]\\n\\nEl equipo de Plenus`,\n  hibernado:");
reemplazar('Preparar Envíos del Sistema',
  'Contanos y buscamos juntos cómo resolverlo.\\n\\nSi preferís que no te escribamos más, respondé BAJA.\\n\\nEl equipo de Plenus`,',
  'Contanos y buscamos juntos cómo resolverlo.\\n\\n[No quiero recibir más mensajes]\\n\\nEl equipo de Plenus`,');

// 11) 4.3 / 1.15: en consultar_turnos_paciente, un turno pasado que se reprogramó figura "reprogramado" (no "cancelado").
reemplazar('Tool: Consultar mis turnos',
  '&order=fecha_turno.desc&limit=10&select=fecha_turno,profesional_email,especialidad,estado`),',
  '&order=fecha_turno.desc&limit=10&select=*`),');
reemplazar('Tool: Consultar mis turnos',
  '      estado: ESTADO_PASADO[t.estado] || t.estado,',
  "      estado: t.estado === 'CANCELADO' && t.reprogramado_a ? 'reprogramado' : (ESTADO_PASADO[t.estado] || t.estado),");

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.24');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name, '| configs:', configs.length);
