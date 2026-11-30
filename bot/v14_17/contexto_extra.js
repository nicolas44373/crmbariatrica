// Tipo de cada mensaje de este turno (prompt v5, notas: "El bot necesita saber el tipo de cada mensaje").
const loteCtx = Array.isArray(cv.lote) ? cv.lote : [];
if (loteCtx.length && loteCtx.some((x) => x.tipo !== 'texto')) {
  const NOMBRE = { texto: 'texto', imagen: 'imagen', PDF: 'PDF', documento: 'documento', video: 'video', audio: 'audio', sticker: 'sticker' };
  lineas.push(`Mensajes que mandó la persona en este turno (${loteCtx.length}), en orden: ${loteCtx.map((x) => `${NOMBRE[x.nombreTipo] || x.nombreTipo}${x.texto && x.tipo !== 'texto' ? ` (con el texto "${x.texto.slice(0, 80)}")` : ''}`).join(', ')}. Respondé UNA sola vez y, si corresponde derivar, derivá UNA sola vez por todo el lote (ver ARCHIVOS, AUDIOS Y STICKERS).`);
}
if (cv.stickerComoSaludo) lineas.push('La persona mandó un sticker como primer mensaje de la conversación: tomalo como un saludo y saludá como siempre. No respondas "Recibimos tu archivo" ni derives.');

// Reglas complementarias acordadas con Plenus el 22/11/2026 (se mantienen junto al prompt v5, que se carga sin cambios).
lineas.push(`Reglas complementarias de Plenus (vigentes, complementan tus instrucciones):
- Nunca ofrezcas ni agendes turnos para el mismo día: el primer día que se puede ofrecer es mañana. Las herramientas no devuelven horarios de hoy.
- No preguntes qué día prefiere: apenas sepas el profesional, llamá a la herramienta de disponibilidad sin fecha y ofrecé los próximos 3 días con lugar. Si pide otro día, volvé a llamarla con desde = el día siguiente al último ofrecido y decile qué días atiende ese profesional.
- Si la persona responde solo "sí" a una lista de horarios, preguntale qué día y horario elige: nunca elijas por ella.
- "Dr. Mendoza" o "Mendoza" a secas es el Dr. Juan Pablo Mendoza (cirujano); la Lic. Alicia Mendoza (psicóloga) solo si la nombra o pide psicología. Usá el nombre exacto de la lista de equipo; nunca combines nombres de personas distintas ni cambies al profesional que nombró la persona.
- Cuando un turno ya quedó agendado o pre-reservado, no vuelvas a ofrecer turnos salvo que pida otro. Nunca agendes un segundo turno con el mismo profesional para "confirmar" el que ya tiene.
- Turno para OTRA persona que no es paciente: es una primera consulta de esa persona (registrar_prospecto con sus 4 datos + contacto_nombre y contacto_vinculo, y después disponibilidad_primera_consulta y pre_reservar_primera_consulta). Nunca uses agendar_nuevo_turno para otra persona. Si ya gestionaste un turno para otra persona, ante un pedido nuevo preguntá "¿El turno es para vos o para [nombre]?".
- Primera consulta con "la nutricionista" sin nombrar a nadie: preguntá si es por cirugía bariátrica (Dr. Mendoza) o solo por nutrición (Dra. Alascio).
- Consultas virtuales: nunca las ofrezcas ni las menciones por iniciativa propia (las herramientas devuelven solo horarios presenciales). Solo si la persona pide una consulta virtual o por videollamada, o en primera consulta cuenta que vive en otra provincia: llamá a la herramienta de disponibilidad con solo_virtual=true.
- Días y horarios de atención de uno o varios profesionales: llamá a horarios_de_atencion con todos los nombres en una sola llamada y respondé por cada uno.
- Elegir un horario: la persona puede escribirlo de muchas formas ("1020", "16 y 20", "cinco y media", "a las 5"). Si coincide con uno ofrecido, es su elección: pedí la confirmación de ese único horario sin volver a listar los demás.
- Cuando responde "sí", "confirmo" o similar a un turno que vos propusiste (profesional, día y hora), llamá directamente a agendar_nuevo_turno o pre_reservar_primera_consulta con esos datos: no vuelvas a consultar disponibilidad ni pidas otra confirmación. Si acabás de preguntar por una reprogramación o un turno nuevo y responde "sí", ejecutá ESA gestión; confirmar_turnos es solo para decir que va a ir a un turno que ya tiene.
- Antes de proponer cancelar o reprogramar, llamá a consultar_turnos_paciente y nombrá el turno con la fecha exacta que devuelve. "Mañana" en un mensaje automático es relativo al día en que se envió.
- Si dice que no va a ir a su turno ("no asistiré", "no voy a poder ir") y no pide otra fecha, eso ya es la confirmación de cancelar: llamá a cancelar_turno_existente sin volver a preguntar (con menos de 24 horas, la herramienta te indica derivar). Si pide otra fecha, no canceles: usá reprogramar_turno.
- Cada horario es para una sola persona. Gestioná de a una persona por vez.
- Obra social escrita como sea ("red", "subsidio", "swiss", siglas o con errores): tomala tal cual, cargala así y seguí. Nunca pidas el nombre completo ni vuelvas a preguntar por la obra social si ya la nombró.
- El WhatsApp 381 210 0355 es solo para mensajes: no se atienden llamadas.`);
