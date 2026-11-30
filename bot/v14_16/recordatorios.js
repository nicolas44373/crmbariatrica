// Un solo recordatorio por paciente y por día (Pedidos 19/11, punto 1.1): si tiene varios turnos ese día van todos en un
// mensaje con un solo botón "Confirmo asistencia", que confirma los turnos de ese mensaje (payload CONFIRMAR_DIA_<paciente>_<fecha>).
// Texto de las plantillas: punto 1.2. Se excluyen pre-reservas sin confirmar (las filtra el nodo Supabase) y turnos sin paciente.
const turnos = $input.all().map((i) => i.json).filter((t) => t.id_turno != null && t.id_paciente != null && t.estado !== 'PRE_RESERVA');
if (!turnos.length) return [];

const idsPac = [...new Set(turnos.map((t) => t.id_paciente))];
const emails = [...new Set(turnos.map((t) => t.profesional_email).filter(Boolean))];
const listaEmails = enc(emails.map((e) => `"${e}"`).join(','));
const [pacs, profs, vincs] = await Promise.all([
  sb('GET', `pacientes?id_paciente=in.(${idsPac.map(enc).join(',')})&select=id_paciente,nombres,apellido,telefono`),
  emails.length ? sb('GET', `profesionales?email=in.(${listaEmails})&select=email,nombres,apellido,especialidad`) : [],
  sb('GET', `whatsapp_vinculos?id_paciente=in.(${idsPac.map(enc).join(',')})&expira_at=is.null&select=id_paciente,telefono`),
]);
const pacPorId = new Map((pacs || []).map((p) => [String(p.id_paciente), p]));
const profPorEmail = new Map((profs || []).map((p) => [p.email, p]));
const vincPorId = new Map((vincs || []).map((v) => [String(v.id_paciente), v.telefono]));

// Mientras Meta no apruebe las plantillas nuevas, se usa la anterior (un recordatorio por turno, botón "Confirmo").
let nuevasAprobadas = false;
try {
  const r = await H.httpRequest({ method: 'GET', url: `https://graph.facebook.com/v20.0/1758755278760396/message_templates?fields=name,status&limit=100`, headers: { Authorization: `Bearer ${CFG.META_ACCESS_TOKEN}` }, json: true });
  const ok = new Set((r?.data || []).filter((t) => t.status === 'APPROVED').map((t) => t.name));
  nuevasAprobadas = ok.has(CFG.WA_TEMPLATE_RECORDATORIO) && ok.has(CFG.WA_TEMPLATE_RECORDATORIO_VARIOS);
} catch (e) { nuevasAprobadas = false; }

// Agrupar por paciente y día (con la plantilla anterior, cada turno va solo)
const grupos = new Map();
for (const t of turnos) {
  const k = nuevasAprobadas ? `${t.id_paciente}|${fechaAR(t.fecha_turno)}` : `${t.id_paciente}|${fechaAR(t.fecha_turno)}|${t.id_turno}`;
  if (!grupos.has(k)) grupos.set(k, []);
  grupos.get(k).push(t);
}
const enLista = (xs) => xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
const PIE = 'Confirmanos tu asistencia tocando el botón 👇\n\n[Confirmo asistencia]\n\nEl equipo de Plenus';

const salida = [];
const invalidos = [];
for (const [k, lista] of grupos) {
  lista.sort((a, b) => new Date(a.fecha_turno) - new Date(b.fecha_turno));
  const [idPaciente, fecha] = k.split('|');
  const p = pacPorId.get(String(idPaciente));
  const tel = p?.telefono || vincPorId.get(String(idPaciente)); // prioriza el teléfono registrado
  if (!p || !tel) continue;
  if (!nacional10(tel)) { invalidos.push(`${palabrasTitulo(p.nombres)} ${palabrasTitulo(p.apellido)} (${tel}, ${lista.map((t) => horaAR(t.fecha_turno)).join(' y ')})`.trim()); continue; }
  const nombre = primerNombre(p.nombres) || primerNombre(p.apellido) || 'paciente';
  const dia = fechaLarga(fecha);
  const prof = (t) => profPublico(t.profesional_email, profPorEmail.get(t.profesional_email));
  let plantilla, parametros, textoRegistro;
  let payloadBoton = `CONFIRMAR_DIA_${idPaciente}_${fecha}`;
  if (!nuevasAprobadas) {
    const hora = horaAR(lista[0].fecha_turno);
    plantilla = 'plenus_recordatorio_24h';
    parametros = [nombre, dia, hora, prof(lista[0])];
    payloadBoton = `CONFIRMAR_TURNO_${lista[0].id_turno}`;
    textoRegistro = `Hola, ${nombre}. Mañana, ${dia}, a las ${hora} tenés turno con ${prof(lista[0])} en Torre Vittalia, Santiago 157, Piso 9 "F".\n\nEse horario quedó reservado para vos y lo preparamos para atenderte. Te pedimos que nos confirmes tu asistencia.\n\n[Confirmo]\n\nSi te surgió un imprevisto, avisanos por acá con tiempo para reprogramar y darle ese lugar a otra persona.\n\nEl equipo de Plenus`;
  } else if (lista.length === 1) {
    const hora = horaAR(lista[0].fecha_turno);
    plantilla = CFG.WA_TEMPLATE_RECORDATORIO;
    parametros = [nombre, dia, hora, prof(lista[0])];
    textoRegistro = `Hola, ${nombre}. Mañana ${dia} a las ${hora} te espera ${prof(lista[0])} en Torre Vittalia, Santiago 157, Piso 9 “F”.\n\nEse horario está reservado especialmente para vos. ${PIE}`;
  } else {
    const turnosTxt = enLista(lista.map((t) => `a las ${horaAR(t.fecha_turno)} con ${prof(t)}`));
    plantilla = CFG.WA_TEMPLATE_RECORDATORIO_VARIOS;
    parametros = [nombre, dia, turnosTxt];
    textoRegistro = `Hola, ${nombre}. Mañana ${dia} te esperamos en Torre Vittalia, Santiago 157, Piso 9 “F”: ${turnosTxt}.\n\nEsos horarios están reservados especialmente para vos. ${PIE}`;
  }
  salida.push({
    json: {
      idTurno: lista[0].id_turno,
      idTurnos: lista.map((t) => t.id_turno),
      idPaciente,
      telefono: tel,
      telefonoMeta: aFormatoMeta(tel),
      textoRegistro,
      metaPayload: {
        messaging_product: 'whatsapp',
        to: aFormatoMeta(tel),
        type: 'template',
        template: {
          name: plantilla,
          language: { code: 'es_AR' },
          components: [
            { type: 'body', parameters: parametros.map((text) => ({ type: 'text', text })) },
            { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: payloadBoton }] },
          ],
        },
      },
    },
  });
}
if (invalidos.length) {
  try {
    await sb('POST', 'tareas', { body: { id_paciente: null, descripcion: `[Recordatorio NO enviado] Celular inválido en la ficha de ${invalidos.length} paciente(s) con turno mañana: ${invalidos.join('; ')}. Corregir el celular en la ficha y avisarles por teléfono.`.slice(0, 900), fecha_vencimiento: hoyAR(), estado: 'Pendiente', creado_por_email: 'bot@plenus.ar' } });
  } catch (e) { /* no crítico */ }
}
