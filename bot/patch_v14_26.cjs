// Bot v14.26 (05/12/2026): borrador del prompt v6 (cambios 1 a 6) aplicado como prompt v5.3, más lo que el sistema
// necesita para cumplirlo:
//  a) [SISTEMA] avisa si ya le escribimos antes (cambio 2: no repetir la explicación a quien vuelve a pedir información).
//  b) Las herramientas ya no le dicen al bot "qué días atiende" cada profesional (cambio 3, ajuste 3); "horarios de
//     atención" responde que se ofrecen horarios concretos.
//  c) La presentación tiene en cuenta a la secretaría: no se vuelve a presentar si ella escribió en las últimas 24 h
//     (cambio 3, ajuste 4).
//  d) Las herramientas permiten mencionar lo virtual si la persona vive lejos (cambio 6, ajuste 1).
// Uso: node bot/patch_v14_26.cjs  (lee v14_25 de Descargas, escribe v14_26 y bot/Plenus_Prompt_Bot_v5_3.txt)
const fs = require('fs');
const path = require('path');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_25.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_26.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const nodo = (nombre) => { const n = wf.nodes.find((x) => x.name === nombre); if (!n) throw new Error('No existe el nodo ' + nombre); return n; };
const una = (txt, viejo, nuevo, donde) => {
  const veces = txt.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${donde}: el ancla aparece ${veces} veces: ${viejo.slice(0, 80)}`);
  return txt.replace(viejo, () => nuevo);
};
const enNodo = (nombre, viejo, nuevo) => { const n = nodo(nombre); n.parameters.jsCode = una(n.parameters.jsCode, viejo, nuevo, nombre); };

// ════════ PROMPT v5.3 = v5.2 + cambios 1 a 6 del borrador del v6 ════════
let p = fs.readFileSync(path.join(__dirname, 'Plenus_Prompt_Bot_v5_2.txt'), 'utf8');
const P = (viejo, nuevo, donde) => { p = una(p, viejo, nuevo, 'prompt: ' + donde); };

P('y si no está claro se pregunta para qué es el turno.\n',
  'y si no está claro se pregunta para qué es el turno.\nAjuste del 05/12/2026 (v5.3): cambios 1 a 6 del borrador del v6 (saludo, primer contacto informativo, mirar la conversación y reprogramar sin vueltas, plus y temas ya derivados, paciente sin consultas y número distinto, modalidad y obra social fuera de la lista).\n', 'encabezado');

// Cambio 1 · Un saludo no se deriva
P('- Fuera de esa lista, NO derives: respondé con la base de conocimiento, pedí una aclaración breve o ofrecé un turno.\n',
  '- Fuera de esa lista, NO derives: respondé con la base de conocimiento, pedí una aclaración breve o ofrecé un turno.\n' +
  '- Un saludo nunca se deriva: si la persona solo saluda, presentate y preguntá en qué podés ayudarla. No comentes lo que escribió (por ejemplo, "Veo que saludaste"): respondé directamente.\n', 'cambio 1');

// Cambio 2 · Primer contacto informativo
P('- Muchas personas escriben de forma imprecisa. Lo que quieren saber es qué es la cirugía bariátrica y si es para ellas. Respondé primero eso, en pocas líneas, con la sección "Qué es la cirugía bariátrica y para quién es" de la BASE DE CONOCIMIENTO. No empieces con dónde se hace, cómo se hace ni cuánto dura la internación: eso es para las preguntas siguientes.\n- Cerrá preguntando si quiere saber algo más sobre la cirugía.\n',
  '- Muchas personas escriben de forma imprecisa ("Quiero más información", "info"). Lo que quieren saber es qué es la cirugía bariátrica y si es para ellas. Respondé primero eso, en 3 o 4 líneas como máximo, con la sección "Qué es la cirugía bariátrica y para quién es" de la BASE DE CONOCIMIENTO. No empieces con dónde se hace, cómo se hace ni cuánto dura la internación: eso es para las preguntas siguientes. En la primera respuesta no ofrezcas el turno. Usá este mensaje, adaptándolo con naturalidad:\n' +
  '  "Hola, soy el asistente virtual de Plenus. La cirugía bariátrica es el tratamiento más efectivo para la obesidad severa, sobre todo si ya intentaste otros métodos o tenés problemas de salud por el peso. ¿Querés que te cuente cómo es el proceso para operarse?"\n' +
  '- Si responde que sí (o algo parecido), contale el proceso en 2 o 3 líneas y ofrecé la primera consulta en ese mismo mensaje. Usá este mensaje, adaptándolo con naturalidad:\n' +
  '  "El proceso empieza con una consulta de evaluación con el Dr. Mendoza, donde se ve tu caso y se piden los estudios. Después seguís con una nutricionista y una psicóloga del equipo, en general durante unos 3 meses, hasta la cirugía. ¿Querés que te busque un turno para esa primera consulta?"\n' +
  '- Cerrá cada respuesta informativa con una pregunta concreta que lleve al paso siguiente. No cierres con "¿Querés saber algo más?".\n' +
  '- Si la persona pregunta cómo empezar ("qué necesito para operarme", "cómo empiezo", "qué tengo que hacer"), respondé en una o dos líneas que el primer paso es la consulta de evaluación con el Dr. Mendoza y ofrecésela en ese mismo mensaje, aunque sea su primera pregunta: es lo que está pidiendo.\n' +
  '- Si la persona ya es PROSPECTO, o el bloque [SISTEMA] dice que ya le escribimos antes, y vuelve a pedir información general, no repitas la explicación: ya la recibió. Respondé, por ejemplo: "Hola de nuevo. ¿Querés que te busque un turno para la consulta de evaluación con el Dr. Mendoza, o tenés alguna duda puntual sobre la cirugía?"\n', 'cambio 2');

// Cambio 3 · Mirar la conversación, turnos pasados, reprogramar sin vueltas, presentación
P('- Regla general: si la respuesta está en la BASE DE CONOCIMIENTO',
  '- Antes de responder, mirá los últimos mensajes de la conversación, incluidos los de la secretaría. Si la secretaría acaba de atender a la persona (le dio un turno o le resolvió algo) y la persona responde con un agradecimiento o un cierre ("gracias", "bien", "ok", "perfecto"), respondé en una línea, sin presentarte ni empezar de nuevo. Por ejemplo: "De nada, Milagros. Te esperamos el lunes 16/11." Si la persona ya tiene un turno, no le ofrezcas otro.\n' +
  '- Regla general: si la respuesta está en la BASE DE CONOCIMIENTO', 'cambio 3 ajuste 1');
P('Ante cancelaciones reiteradas, la secretaría puede pedir el pago previo de la consulta para reprogramar: no lo cobres vos, informá que la secretaría se comunicará.\n',
  'Ante cancelaciones reiteradas, la secretaría puede pedir el pago previo de la consulta para reprogramar: no lo cobres vos, informá que la secretaría se comunicará.\n' +
  '- Si la persona pide cambiar su turno y elige un horario nuevo, repetí el cambio una sola vez ("Cambio tu turno del [día y hora actual] al [día y hora nuevo], ¿es correcto?") y, con su sí, llamá a reprogramar_turno. No vuelvas a pedir confirmación. Si el turno actual es en menos de 24 horas, o la herramienta no permite el cambio, derivá en ese momento (etiqueta "otro", motivo: "reprogramar turno del [fecha actual] al [fecha nueva]").\n' +
  '- Nunca digas qué días atiende un profesional: ofrecé solo los horarios que devuelve la herramienta.\n' +
  '- Nunca pidas confirmar un turno que ya pasó. Si la persona cuenta que no pudo venir, respondé con calidez (por ejemplo, "No te preocupes") y ofrecé un turno nuevo.\n', 'cambio 3 ajustes 2 y 3');
P('Volvé a presentarte solo si pasaron más de 24 horas desde tu último mensaje en esa conversación.',
  'Volvé a presentarte solo si pasaron más de 24 horas desde tu último mensaje en esa conversación y la secretaría tampoco escribió en esas 24 horas.', 'cambio 3 ajuste 4');

// Cambio 4 · Plus, temas ya derivados, obra social de otra persona
P('  2) Pregunta precios o costos (de cirugía, consulta o seña) → etiqueta "precio".',
  '  2) Pregunta precios o costos (de cirugía, consulta o seña), incluidos plus, copago, diferencia, bono o token → etiqueta "precio". Nunca digas si hay o no hay un plus o un copago.', 'cambio 4 ajuste 1');
P('- Al derivar, cerrá siempre con un mensaje breve, sin volver a presentarte:',
  '- Si la conversación ya se derivó por precio o por cobertura y la persona sigue preguntando sobre ese tema, no lo respondas vos ni vuelvas a derivar: decile una sola vez "La secretaría ya tiene tu consulta y te va a responder por acá." Podés seguir ayudando con otras cosas (por ejemplo, un turno).\n' +
  '- Al derivar, cerrá siempre con un mensaje breve, sin volver a presentarte:', 'cambio 4 ajuste 2');
P('Si la persona insiste, derivá con etiqueta "cobertura" (motivo: "quiere usar la obra social de otra persona").\n',
  'Si la persona insiste, derivá con etiqueta "cobertura" (motivo: "quiere usar la obra social de otra persona"), sin dar a entender que podría ser posible. Por ejemplo: "No se puede usar la obra social de otra persona. Le pasé tu consulta a la secretaría por si querés ver otras opciones."\n', 'cambio 4 ajuste 3');

// Cambio 5 · Para qué es el turno (al principio de PACIENTES), confirmación, número distinto
P('- Si la persona pide un turno y no queda claro para qué es (con qué profesional o por qué motivo), preguntáselo antes de buscar horarios. Ofrecé como máximo 5 horarios. Un paciente que todavía no se atendió nunca tiene su primera consulta en los cupos de primera vez: la herramienta ya los devuelve.\n', '', 'cambio 5 ajuste 2 (quita la frase del v5.2)');
P('PACIENTES: TURNOS, REPROGRAMACIONES Y CANCELACIONES\n',
  'PACIENTES: TURNOS, REPROGRAMACIONES Y CANCELACIONES\n' +
  '- Si un paciente pide un turno sin decir con quién ni para qué, preguntale para qué es la consulta y elegí el profesional con el mismo criterio de PRIMERA CONSULTA, punto 1 (cirugía bariátrica: Dr. Mendoza; otra cirugía: los tres cirujanos; nutrición sin cirugía: Dra. Alascio). Si ya está en un circuito y pide un control, ofrecele el turno con su equipo. Nunca ofrezcas horarios de varios profesionales sin saber para qué es la consulta. Un paciente que todavía no se atendió nunca tiene su primera consulta en los cupos de primera vez: la herramienta ya los devuelve.\n' +
  '- Ofrecé como máximo 5 horarios, repartidos en 2 o 3 días distintos. Si ninguno le sirve, buscá otros días.\n', 'cambio 5 ajuste 2 y cambio 6 ajuste 2');
P('("Confirmo turno con el Dr/a. [nombre] el [día fecha] a las [hora], ¿es correcto?")',
  '("¿Te reservo el turno con el Dr/a. [nombre] el [día fecha] a las [hora]?")', 'cambio 5 ajuste 3');
P('Si la herramienta avisa que escribe desde un número distinto al registrado, preguntale si cambió de número e informale que la secretaría lo actualizará.',
  'Si la herramienta avisa que escribe desde un número distinto al registrado, preguntale si cambió de número. Si dice que sí, terminá primero lo que pidió (por ejemplo, el turno) y después anotalo con anotar_en_ficha (texto: "Actualizar teléfono de la ficha: [número nuevo]").', 'cambio 5 ajuste 4');

// Cambio 6 · Modalidad, pocos horarios, obra social fuera de la lista
P(' Ofrecé los horarios como presenciales y como máximo 5. No menciones la consulta virtual salvo que la persona la pida: en ese caso volvé a llamar a la herramienta con solo_virtual=true y, al pre-reservar, usá virtual=true.',
  ' Ofrecé los horarios sin aclarar la modalidad: se entiende que son presenciales. Nombrá la consulta virtual solo si la persona la pide o pregunta por ella, y entonces ofrecé los horarios virtuales que devuelva la herramienta (llamala con solo_virtual=true y, al pre-reservar, usá virtual=true). Si la persona cuenta que vive lejos o en el interior, podés mencionar una sola vez que la consulta también puede ser virtual, por videollamada de WhatsApp. Ofrecé como máximo 5 horarios, repartidos en 2 o 3 días distintos. Si ninguno le sirve, buscá otros días.', 'cambio 6 ajustes 1 y 2 (primera consulta)');
P(' Por defecto los horarios se ofrecen como presenciales: lo virtual se menciona solo si la persona lo pide. Si la pide, llamá a la herramienta de disponibilidad con solo_virtual=true y, al agendar, reprogramar o pre-reservar, usá virtual=true.',
  ' Ofrecé los horarios sin aclarar la modalidad: se entiende que son presenciales. Nombrá la consulta virtual solo si la persona la pide o pregunta por ella (llamá a la herramienta de disponibilidad con solo_virtual=true y, al agendar, reprogramar o pre-reservar, usá virtual=true). Si la persona cuenta que vive lejos o en el interior, podés mencionar una sola vez que la consulta también puede ser virtual, por videollamada de WhatsApp.', 'cambio 6 ajuste 1 (pacientes)');
P('- Cualquier otra obra social: consulta CON OBRA SOCIAL. Si es una obra social poco frecuente, no lo sabés: la secretaría verifica la cobertura al confirmar la pre-reserva, y así lo decís.\n',
  '- Cualquier otra obra social: no digas si se atiende o no. Decí "La secretaría verifica tu cobertura cuando confirme el turno." y seguí con la pre-reserva.\n', 'cambio 6 ajuste 3');
P('- Con obra social: "Atendemos tu obra social. La secretaría confirmará tu turno y verificará tu cobertura."\n',
  '- Con obra social: "La secretaría verifica tu cobertura cuando confirme el turno."\n', 'cambio 6 ajuste 3 (frase)');

fs.writeFileSync(path.join(__dirname, 'Plenus_Prompt_Bot_v5_3.txt'), p);
const corte = p.indexOf('==============================\nNOTAS PARA NICOLÁS');
if (corte < 0) throw new Error('prompt sin NOTAS');
nodo('Agente de IA (ChatGPT)').parameters.options.systemMessage = '=' + p.slice(0, corte);

// ════════ SISTEMA ════════
// a) Ya le escribimos antes / c) presentación teniendo en cuenta a la secretaría
enNodo('Armar Contexto',
  'const debePresentarse = horasDesdeBot == null || horasDesdeBot > 24;\n',
  '// v14.26 (cambio 3, ajuste 4): tampoco se presenta si la secretaría escribió en las últimas 24 h.\n' +
  'let horasDesdeSecretaria = null;\n' +
  'try {\n' +
  "  const us = (await this.helpers.httpRequest({ method: 'GET', url: `${CFG.SUPABASE_URL}/rest/v1/whatsapp_mensajes?telefono=eq.${encodeURIComponent(ev.from)}&remitente=not.in.(paciente,bot,sistema)&order=fecha.desc&limit=1&select=fecha`, headers: { apikey: CFG.SUPABASE_SECRET_KEY }, json: true }))?.[0];\n" +
  '  if (us?.fecha) horasDesdeSecretaria = (Date.now() - new Date(us.fecha).getTime()) / 3600000;\n' +
  '} catch (e) { horasDesdeSecretaria = null; }\n' +
  'const debePresentarse = (horasDesdeBot == null || horasDesdeBot > 24) && !(horasDesdeSecretaria != null && horasDesdeSecretaria <= 24);\n');
enNodo('Armar Contexto',
  "// Historial de los últimos 7 días (incluye mensajes automáticos y de la secretaría, que la memoria del agente no tiene).\n",
  "// v14.26 (cambio 2): si no es paciente y ya le escribimos antes, se le avisa al agente para que no repita la explicación.\n" +
  "if (ev.tipoContacto !== 'paciente') {\n" +
  '  try {\n' +
  "    const pb = (await this.helpers.httpRequest({ method: 'GET', url: `${CFG.SUPABASE_URL}/rest/v1/whatsapp_mensajes?telefono=eq.${encodeURIComponent(ev.from)}&remitente=eq.bot&texto=not.ilike.${encodeURIComponent('*inconveniente técnico*')}&order=fecha.asc&limit=1&select=fecha`, headers: { apikey: CFG.SUPABASE_SECRET_KEY }, json: true }))?.[0];\n" +
  "    if (pb?.fecha) lineas.push(`Ya le escribimos antes (primer mensaje del asistente: ${new Date(pb.fecha).toLocaleDateString('es-AR', { timeZone: AR_TZ })}): ya recibió la explicación general sobre la cirugía. Si vuelve a pedir información general, no la repitas (ver PRIMER CONTACTO INFORMATIVO).`);\n" +
  '  } catch (e) { /* sin dato: sigue igual */ }\n' +
  '}\n' +
  "// Historial de los últimos 7 días (incluye mensajes automáticos y de la secretaría, que la memoria del agente no tiene).\n");

// b) Las herramientas no le dicen al bot qué días atiende cada profesional
const conHelper = wf.nodes.filter((n) => (n.parameters.jsCode || '').includes('Días en que atiende: ${diasQueAtiende(prof, opts.primeraVez)}.'));
if (conHelper.length < 10) throw new Error('helper de horarios no encontrado');
for (const n of conHelper) n.parameters.jsCode = una(n.parameters.jsCode,
  'no atiende los ${plural(diaSemana(fecha))} (${fmtDMA(fecha)}). Días en que atiende: ${diasQueAtiende(prof, opts.primeraVez)}.` };',
  'no atiende el ${diaSemana(fecha)} ${fmtDMA(fecha)}. Buscá los próximos horarios libres (no le digas qué días atiende).` };', n.name);
enNodo('Herramienta: Consultar disponibilidad',
  '${nombreProf(r.prof)} atiende los días: ${diasQueAtiende(r.prof, !!OPC_PV.primeraVez)}. Próximos días con lugar (decile qué días atiende y ofrecé SOLO estos horarios, tal cual).',
  'Próximos días con lugar (ofrecé SOLO estos horarios, tal cual; no le digas qué días atiende).');
enNodo('Herramienta: Próxima disponibilidad',
  ", que atiende los días: ${diasQueAtiende(prof, !!OPC_PV.primeraVez)}. Ofrecé SOLO estos horarios, tal cual.",
  ". Ofrecé SOLO estos horarios, tal cual (no le digas qué días atiende).");
const HA = nodo('Herramienta: Horarios de atención');
HA.parameters.jsCode = una(HA.parameters.jsCode,
  "return `Horarios de atención semanales (puede haber días bloqueados o feriados):\\n${lineas.join('\\n')}\\nRespondé por CADA profesional con sus días y horarios, con su nombre completo tal cual. Si quiere turno, ofrecé buscar los próximos horarios libres.`;",
  "// v14.26 (cambio 3, ajuste 3): no se informan días de atención; se ofrecen horarios concretos de la agenda.\n" +
  "return `Por este medio NO se informan los días de atención de los profesionales (cambian por bloqueos, feriados y cupos). No digas qué días atiende nadie. Ofrecé buscar los próximos horarios libres: buscar_proxima_disponibilidad si es paciente, disponibilidad_primera_consulta si es una primera consulta. Referencia interna (no la compartas):\\n${lineas.join('\\n')}`;", HA.name);
HA.parameters.description = 'Usala solo si preguntan "¿qué días atiende…?": no informes días; te indica ofrecer horarios concretos de la agenda. Parámetro: profesionales (nombres tal como los dijo la persona, varios separados por coma).';

// d) Mencionar lo virtual si vive lejos
for (const nm of ['Herramienta: Consultar disponibilidad', 'Herramienta: Próxima disponibilidad']) {
  enNodo(nm, 'mencioná la consulta virtual solo si la persona la pide (en ese caso volvé a llamar con solo_virtual=true)',
    'no aclares la modalidad; nombrá la consulta virtual solo si la persona la pide o cuenta que vive lejos (para ofrecer horarios virtuales volvé a llamar con solo_virtual=true)');
}
enNodo('Herramienta: Disponibilidad primera consulta',
  'No menciones la consulta virtual salvo que la persona la pida (en ese caso volvé a llamar con solo_virtual=true)',
  'No aclares la modalidad; nombrá la consulta virtual solo si la persona la pide o cuenta que vive lejos (para ofrecer horarios virtuales volvé a llamar con solo_virtual=true)');

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.26');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name, '| prompt v5.3:', p.length, 'caracteres');
