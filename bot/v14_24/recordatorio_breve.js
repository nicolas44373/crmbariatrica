// ── v14.24: recordatorio breve 2 horas antes (Pedidos 1.1 y 1.2, texto aprobado el 24/11/2026) ──
// Corre cada 10 minutos. Para cada paciente con turnos hoy:
//   - su PRIMER turno del día empieza dentro de 30 a 125 minutos y sigue AGENDADO (no confirmó);
//   - ya se le pidió confirmación (recibió el recordatorio del día anterior);
//   - todavía no recibió el recordatorio breve (turnos.recordatorio_breve_at).
// Le manda UN mensaje con todos sus turnos de hoy y el mismo botón "Confirmo asistencia" (payload CONFIRMAR_DIA_…),
// y deja una tarea para la secretaría. Es de los mismos turnos: no cuenta como otro recordatorio pendiente
// (la confirmación escrita cuenta días con recordatorio_enviado_at, y esta marca es otra columna).
// Los turnos virtuales NO reciben el breve (decisión del 02/12/2026): ese día les escribe la secretaría para coordinar la videollamada.
const AHORA = Date.now();
const horaArNum = Number(new Date(AHORA).toLocaleString('en-GB', { timeZone: AR_TZ, hour: '2-digit', hourCycle: 'h23' }));
if (horaArNum < 7 || horaArNum > 21) return [];
if (String(CFG.RECORDATORIO_BREVE_ACTIVO ?? 'true') !== 'true') return [{ json: { omitido: 'RECORDATORIO_BREVE_ACTIVO apagado' } }];

// Solo se envía si Meta ya aprobó la plantilla (mientras tanto el nodo no hace nada).
let aprobadas = new Set();
try {
  const r = await H.httpRequest({ method: 'GET', url: `https://graph.facebook.com/v20.0/1758755278760396/message_templates?fields=name,status&limit=100`, headers: { Authorization: `Bearer ${CFG.META_ACCESS_TOKEN}` }, json: true });
  aprobadas = new Set((r?.data || []).filter((t) => t.status === 'APPROVED').map((t) => t.name));
} catch (e) { return [{ json: { omitido: 'no se pudo consultar las plantillas de Meta' } }]; }
const TPL_UNO = CFG.WA_TEMPLATE_RECORDATORIO_BREVE;
const TPL_VARIOS = CFG.WA_TEMPLATE_RECORDATORIO_BREVE_VARIOS;
if (!aprobadas.has(TPL_UNO)) return [{ json: { omitido: `plantilla ${TPL_UNO} sin aprobar` } }];

const hoy = hoyAR();
const turnos = await sb('GET', `turnos?id_paciente=not.is.null&estado=not.in.(CANCELADO,PRE_RESERVA)&fecha_turno=gte.${hoy}T00:00:00-03:00&fecha_turno=lte.${hoy}T23:59:59-03:00&order=fecha_turno.asc&select=id_turno,id_paciente,profesional_email,fecha_turno,estado,es_videoconsulta,recordatorio_enviado_at,recordatorio_breve_at`);
const porPaciente = new Map();
for (const t of turnos || []) {
  const k = String(t.id_paciente);
  if (!porPaciente.has(k)) porPaciente.set(k, []);
  porPaciente.get(k).push(t);
}

const elegidos = [];
const omitidosVirtual = [];
for (const [idPaciente, lista] of porPaciente) {
  lista.sort((a, b) => new Date(a.fecha_turno) - new Date(b.fecha_turno));
  const primero = lista[0];
  const minutos = (new Date(primero.fecha_turno).getTime() - AHORA) / 60000;
  if (minutos > 125 || minutos < 30) continue;
  if (primero.estado !== 'AGENDADO') continue;                      // ya confirmó, ya llegó o ya pasó
  if (lista.some((t) => t.estado === 'CONFIRMADO')) continue;        // confirmó el día con el botón
  if (lista.some((t) => t.recordatorio_breve_at)) continue;          // ya recibió el breve
  if (!lista.some((t) => t.recordatorio_enviado_at)) continue;       // nunca se le pidió confirmación
  const pendientes = lista.filter((t) => t.estado === 'AGENDADO');
  if (pendientes.some((t) => t.es_videoconsulta)) { omitidosVirtual.push(idPaciente); continue; } // virtual: lo coordina la secretaría
  elegidos.push({ idPaciente, turnos: pendientes });
}
if (!elegidos.length) return [{ json: { hoy, enviados: 0, omitidosVirtual: omitidosVirtual.length } }];

// Se marca ANTES de enviar: si la ejecución se corta, nunca se manda dos veces.
const idsMarcar = elegidos.flatMap((e) => e.turnos.map((t) => t.id_turno));
await sb('PATCH', `turnos?id_turno=in.(${idsMarcar.map(enc).join(',')})`, { body: { recordatorio_breve_at: new Date(AHORA).toISOString() }, prefer: 'return=minimal' });

const idsPac = elegidos.map((e) => e.idPaciente);
const emails = [...new Set(elegidos.flatMap((e) => e.turnos.map((t) => t.profesional_email)).filter(Boolean))];
const [pacs, profs, vincs] = await Promise.all([
  sb('GET', `pacientes?id_paciente=in.(${idsPac.map(enc).join(',')})&select=id_paciente,nombres,apellido,telefono`),
  emails.length ? sb('GET', `profesionales?email=in.(${enc(emails.map((e) => `"${e}"`).join(','))})&select=email,nombres,apellido`) : [],
  sb('GET', `whatsapp_vinculos?id_paciente=in.(${idsPac.map(enc).join(',')})&expira_at=is.null&select=id_paciente,telefono`),
]);
const pacPorId = new Map((pacs || []).map((p) => [String(p.id_paciente), p]));
const profPorEmail = new Map((profs || []).map((p) => [p.email, p]));
const vincPorId = new Map((vincs || []).map((v) => [String(v.id_paciente), v.telefono]));
const prof = (t) => profPublico(t.profesional_email, profPorEmail.get(t.profesional_email));
const enLista = (xs) => xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;

// Línea por la que la persona escribió por última vez (sin dato: línea 1)
const lineaPorTel = new Map();
try {
  const tels = elegidos.map((e) => pacPorId.get(e.idPaciente)?.telefono || vincPorId.get(e.idPaciente)).filter((t) => nacional10(t)).map(aWaId);
  if (tels.length) {
    const r = await sb('GET', `whatsapp_conversaciones?telefono=in.(${[...new Set(tels)].join(',')})&select=telefono,linea`);
    for (const x of r || []) if ([CFG.WA_PHONE_NUMBER_ID, CFG.WA_PHONE_NUMBER_ID_2].includes(x.linea)) lineaPorTel.set(x.telefono, x.linea);
  }
} catch (e) { /* todo por la línea 1 */ }

const resultado = [];
for (const e of elegidos) {
  const p = pacPorId.get(e.idPaciente);
  const tel = p?.telefono || vincPorId.get(e.idPaciente);
  const nombrePac = `${palabrasTitulo(p?.apellido)}, ${palabrasTitulo(p?.nombres)}`.replace(/^, |, $/g, '') || 'Paciente';
  const detalle = e.turnos.map((t) => `${horaAR(t.fecha_turno)} con ${prof(t)}`).join(' y ');
  if (!tel || !nacional10(tel)) {
    await crearTarea(e.idPaciente, `[Sin confirmar hoy] ${nombrePac} no confirmó su turno de hoy (${detalle}) y no tiene un celular válido en la ficha: no se le pudo enviar el recordatorio breve.`);
    resultado.push({ idPaciente: e.idPaciente, ok: false, error: 'celular inválido' });
    continue;
  }
  const nombre = primerNombre(p?.nombres) || primerNombre(p?.apellido);
  if (!nombre) { // la plantilla lleva el nombre y nunca se completa con "paciente" (1.3)
    await crearTarea(e.idPaciente, `[Sin confirmar hoy] Paciente sin nombre en la ficha no confirmó su turno de hoy (${detalle}): no se le envió el recordatorio breve.`);
    resultado.push({ idPaciente: e.idPaciente, ok: false, error: 'sin nombre' });
    continue;
  }
  const saludo = `Hola, ${nombre}.`;
  const PIE = 'Confirmanos tu asistencia tocando el botón 👇\n\n[Confirmo asistencia]\n\nEl equipo de Plenus';
  let plantilla, parametros, textoRegistro;
  if (e.turnos.length === 1 || !aprobadas.has(TPL_VARIOS)) {
    const t = e.turnos[0];
    plantilla = TPL_UNO;
    parametros = [nombre, horaAR(t.fecha_turno), prof(t)];
    textoRegistro = `${saludo} Te esperamos hoy a las ${horaAR(t.fecha_turno)} con ${prof(t)} en Torre Vittalia, Santiago 157, Piso 9 “F”. ${PIE}`;
  } else {
    const turnosTxt = enLista(e.turnos.map((t) => `a las ${horaAR(t.fecha_turno)} con ${prof(t)}`));
    plantilla = TPL_VARIOS;
    parametros = [nombre, turnosTxt];
    textoRegistro = `${saludo} Te esperamos hoy en Torre Vittalia, Santiago 157, Piso 9 “F”: ${turnosTxt}. ${PIE}`;
  }
  const linea = lineaPorTel.get(aWaId(tel)) || CFG.WA_PHONE_NUMBER_ID;
  let msgId = null, error = null;
  try {
    const r = await H.httpRequest({
      method: 'POST',
      url: `https://graph.facebook.com/v20.0/${linea}/messages`,
      headers: { Authorization: `Bearer ${CFG.META_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: {
        messaging_product: 'whatsapp', to: aFormatoMeta(tel), type: 'template',
        template: {
          name: plantilla, language: { code: 'es_AR' },
          components: [
            { type: 'body', parameters: parametros.map((text) => ({ type: 'text', text })) },
            { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: `CONFIRMAR_DIA_${e.idPaciente}_${hoy}` }] },
          ],
        },
      },
      json: true,
    });
    msgId = r?.messages?.[0]?.id ?? null;
  } catch (err) { error = String(err?.message ?? err).slice(0, 200); }
  if (msgId) await registrarMensajeSistema(tel, textoRegistro, msgId, e.idPaciente);
  await crearTarea(e.idPaciente, msgId
    ? `[Sin confirmar hoy] ${nombrePac} no confirmó su turno de hoy (${detalle}). Se le envió el recordatorio breve por WhatsApp 2 horas antes.`
    : `[Sin confirmar hoy] ${nombrePac} no confirmó su turno de hoy (${detalle}) y NO se pudo enviar el recordatorio breve (${error || 'sin respuesta de WhatsApp'}). Si hace falta, llamarlo.`);
  resultado.push({ idPaciente: e.idPaciente, ok: !!msgId, plantilla, error });
}
return [{ json: { hoy, enviados: resultado.filter((r) => r.ok).length, fallidos: resultado.filter((r) => !r.ok).length, omitidosVirtual: omitidosVirtual.length, resultado } }];
