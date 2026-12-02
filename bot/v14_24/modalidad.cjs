// Bot v14.24 — Pedidos 1.16 (casos Lourdes, Milagros e Ybarra, 02/12/2026). Reemplaza lo hecho en la v14.21.
//  a) El tilde "Virtual" de un bloque SUMA la opción virtual: el horario sigue siendo presencial (antes quedaba "solo virtual").
//  b) Los horarios se ofrecen como PRESENCIALES; lo virtual solo si la persona lo pide (solo_virtual=true, y virtual=true al
//     agendar / pre-reservar / reprogramar). Primera consulta: como máximo 5 horarios, repartidos en los primeros días con cupo.
//  c) Un paciente NUEVO_INGRESO que nunca se atendió usa los bloques de primera vez (no la agenda de consultas siguientes).
//  d) Prompt v5.2 (= v5.1 con la modalidad corregida, máximo 5 horarios y preguntar para qué es el turno).
const fs = require('fs');
const path = require('path');

module.exports = function aplicarModalidad(wf) {
  const nodo = (nombre) => { const n = wf.nodes.find((x) => x.name === nombre); if (!n) throw new Error('No existe el nodo ' + nombre); return n; };
  const una = (txt, viejo, nuevo, donde) => {
    const veces = txt.split(viejo).length - 1;
    if (veces !== 1) throw new Error(`${donde}: el ancla aparece ${veces} veces: ${viejo.slice(0, 80)}`);
    return txt.replace(viejo, () => nuevo);
  };
  const enNodo = (nombre, viejo, nuevo) => { const n = nodo(nombre); n.parameters.jsCode = una(n.parameters.jsCode, viejo, nuevo, nombre); };

  // ── a) Helpers compartidos (están copiados en cada nodo de herramienta) ──
  const GLOBAL = [
    ['// Un bloque de agenda es virtual si tiene virtual=true o modalidad "virtual"/"videoconsulta" (lo marca el CRM).',
     '// v14.24 (1.16): un bloque con el tilde "Virtual" (virtual=true o modalidad "virtual"/"videoconsulta") ADMITE consulta\n// virtual además de la presencial: no la quita.'],
    ['  const libres = new Map(); // hora → esVirtual (si la misma hora está en un bloque presencial y uno virtual, gana presencial)',
     '  const libres = new Map(); // hora → admite consulta virtual (todas las horas admiten presencial)'],
    ['      if (!libres.has(h) || !virtual) libres.set(h, virtual);',
     '      libres.set(h, !!libres.get(h) || virtual);'],
    ['  const cierre = opts.primeraVez ? proximoCierreSecretaria() : null;',
     '  const cierre = opts.primeraVez && !opts.sinCierre ? proximoCierreSecretaria() : null;'],
    ['// "10:00, 10:30 (virtual), 11:00" para mostrarle a la IA\nconst fmtLibres = (d) => d.libres.map((h) => d.virtuales?.has(h) ? `${h} (virtual)` : h).join(\', \');',
     '// "10:00, 10:20, 10:40" para mostrarle a la IA (todos presenciales; d.virtuales = los que además admiten virtual)\nconst fmtLibres = (d) => d.libres.join(\', \');'],
  ];
  const conHelper = wf.nodes.filter((n) => (n.parameters.jsCode || '').includes('const bloqueVirtual ='));
  if (conHelper.length < 10) throw new Error('esperaba los helpers de agenda en las herramientas');
  for (const n of conHelper) for (const [v, nu] of GLOBAL) n.parameters.jsCode = una(n.parameters.jsCode, v, nu, n.name);

  // ── c) Paciente nuevo que nunca se atendió → bloques de primera vez ──
  const HELPER_PV =
    'const esVirtual = (d, hora) => !!d.virtuales?.has(hora); // el horario admite consulta virtual\n' +
    '// v14.24 (1.16): paciente NUEVO_INGRESO que nunca se atendió → su primera consulta usa los bloques de primera vez.\n' +
    'async function esPrimeraConsultaPaciente(idPac = null) {\n' +
    '  try {\n' +
    '    const id = idPac ?? EV.pacienteId ?? (await pacienteActual());\n' +
    '    if (id == null) return false;\n' +
    "    const p = (await sb('GET', `pacientes?id_paciente=eq.${enc(id)}&select=etiqueta_activa`))?.[0];\n" +
    "    if (String(p?.etiqueta_activa || '') !== 'NUEVO_INGRESO') return false;\n" +
    "    const at = await sb('GET', `turnos?id_paciente=eq.${enc(id)}&or=(estado.eq.ATENDIDO,estado.eq.EN_ESPERA,hora_llegada.not.is.null)&select=id_turno&limit=1`);\n" +
    '    return !(Array.isArray(at) && at.length);\n' +
    '  } catch (e) { return false; }\n' +
    '}\n' +
    "const siQuery = (k) => query[k] === true || String(query[k]).toLowerCase() === 'true';\n";
  for (const nm of ['Herramienta: Consultar disponibilidad', 'Herramienta: Próxima disponibilidad', 'Herramienta: Agendar turno', 'Herramienta: Pre-reservar primera consulta', 'Herramienta: Reprogramar turno']) {
    enNodo(nm, 'const esVirtual = (d, hora) => !!d.virtuales?.has(hora);\n', HELPER_PV);
  }

  // ── b) Consultar disponibilidad y Próxima disponibilidad (pacientes) ──
  const NOTA_MOD =
    "const NOTA_MOD = (MODO_VIRTUAL === 'solo'\n" +
    "  ? ' Son horarios que ADMITEN consulta VIRTUAL por videollamada de WhatsApp: al agendar usá virtual=true.'\n" +
    "  : ' Son turnos PRESENCIALES en el consultorio: ofrecé como máximo 5 y mencioná la consulta virtual solo si la persona la pide (en ese caso volvé a llamar con solo_virtual=true).')\n" +
    "  + (OPC_PV.primeraVez ? ' Es su PRIMERA CONSULTA (todavía no se atendió nunca): son los cupos de primera vez.' : '');\n";
  for (const nm of ['Herramienta: Consultar disponibilidad', 'Herramienta: Próxima disponibilidad']) {
    enNodo(nm, '// Las consultas virtuales se ofrecen SOLO si la persona las pide (o vive lejos): por defecto se ocultan.',
      '// v14.24 (1.16): todos los horarios son presenciales; con solo_virtual, solo los que además admiten consulta virtual.');
    enNodo(nm, "  return { ...d, libres: d.libres.filter((h) => (MODO_VIRTUAL === 'solo') === !!d.virtuales?.has(h)) };",
      "  return MODO_VIRTUAL === 'solo' ? { ...d, libres: d.libres.filter((h) => !!d.virtuales?.has(h)) } : d;");
    enNodo(nm, "No ofrezcas horarios de esta herramienta.';\n",
      "No ofrezcas horarios de esta herramienta.';\nconst OPC_PV = (await esPrimeraConsultaPaciente()) ? { primeraVez: true, sinCierre: true } : {};\n" + NOTA_MOD);
  }
  const CD = 'Herramienta: Consultar disponibilidad';
  enNodo(CD, '  const d = await libresFiltrados(r.prof, fecha);', '  const d = await libresFiltrados(r.prof, fecha, null, OPC_PV);');
  enNodo(CD, '      const x = await libresFiltrados(r.prof, f, porDia.get(f) || [], { bloqueos });', '      const x = await libresFiltrados(r.prof, f, porDia.get(f) || [], { bloqueos, ...OPC_PV });');
  enNodo(CD, 'atiende los días: ${diasQueAtiende(r.prof)}. Próximos días con lugar (decile qué días atiende y ofrecé SOLO estos horarios, tal cual; los marcados "(virtual)" son por videollamada de WhatsApp):\\n',
    'atiende los días: ${diasQueAtiende(r.prof, !!OPC_PV.primeraVez)}. Próximos días con lugar (decile qué días atiende y ofrecé SOLO estos horarios, tal cual).${NOTA_MOD}\\n');
  enNodo(CD, 'Ofrecé SOLO estos horarios, tal cual. Los marcados "(virtual)" son consultas por videollamada de WhatsApp.`;',
    'Ofrecé SOLO estos horarios, tal cual.${NOTA_MOD}`;');
  const PD = 'Herramienta: Próxima disponibilidad';
  enNodo(PD, '    const d = await libresFiltrados(prof, f, porDia.get(f) || [], { bloqueos });', '    const d = await libresFiltrados(prof, f, porDia.get(f) || [], { bloqueos, ...OPC_PV });');
  enNodo(PD, 'que atiende los días: ${diasQueAtiende(prof)}. Ofrecé SOLO estos horarios, tal cual; los marcados "(virtual)" son por videollamada de WhatsApp:\\n',
    'que atiende los días: ${diasQueAtiende(prof, !!OPC_PV.primeraVez)}. Ofrecé SOLO estos horarios, tal cual.${NOTA_MOD}\\n');

  // ── b) Agendar / Pre-reservar / Reprogramar: la modalidad la elige la persona (virtual=true), no el bloque ──
  const errNoVirtual = (hora, fecha) =>
    `  if (siQuery('virtual') && !esVirtual(d, ${hora})) return \`El horario \${${hora}} del \${diaSemana(${fecha})} \${fmtDMA(${fecha})} no admite consulta virtual con \${nombreProf(prof)}. Horarios de ese día que la admiten: \${d.libres.filter((h) => esVirtual(d, h)).join(', ') || 'ninguno'}. Si no le sirven, ofrecele el turno presencial.\`;\n`;
  enNodo('Herramienta: Agendar turno', '  const d = await horariosLibres(prof, fecha);',
    '  const d = await horariosLibres(prof, fecha, null, (await esPrimeraConsultaPaciente(id)) ? { primeraVez: true, sinCierre: true } : {});');
  enNodo('Herramienta: Agendar turno', '  const virtual = esVirtual(d, hora);\n', errNoVirtual('hora', 'fecha') + "  const virtual = siQuery('virtual'); // presencial salvo que la persona haya pedido virtual\n");
  enNodo('Herramienta: Pre-reservar primera consulta', '  const virtual = esVirtual(d, hora);\n', errNoVirtual('hora', 'fecha') + "  const virtual = siQuery('virtual'); // presencial salvo que la persona haya pedido virtual\n");
  enNodo('Herramienta: Reprogramar turno', '  const virtual = esVirtual(d, nuevaHora);\n',
    "  // Sin indicación, conserva la modalidad del turno anterior (si el nuevo horario la admite).\n" +
    "  const quiereVirtual = (query.virtual === undefined || query.virtual === null || query.virtual === '') ? !!t.es_videoconsulta : siQuery('virtual');\n" +
    '  const virtual = quiereVirtual && esVirtual(d, nuevaHora);\n');
  enNodo('Herramienta: Reprogramar turno', '&select=id_turno,fecha_turno,profesional_email,estado,duracion_min`);', '&select=id_turno,fecha_turno,profesional_email,estado,duracion_min,es_videoconsulta`);');
  const VIRT_PROP = { type: 'boolean', description: 'true SOLO si la persona pidió consulta VIRTUAL (videollamada de WhatsApp) y el horario la admite. Si no, omitilo: el turno es presencial.' };
  for (const nm of ['Herramienta: Agendar turno', 'Herramienta: Pre-reservar primera consulta', 'Herramienta: Reprogramar turno']) {
    const n = nodo(nm);
    const s = JSON.parse(n.parameters.inputSchema);
    s.properties.virtual = VIRT_PROP;
    n.parameters.inputSchema = JSON.stringify(s, null, 2);
  }

  // ── b) Disponibilidad primera consulta (prospectos): presencial por defecto y como máximo 5 horarios ──
  const P1 = 'Herramienta: Disponibilidad primera consulta';
  enNodo(P1, '// v14.21: la primera consulta puede ser presencial o virtual → por defecto se ofrecen las dos modalidades.\n// solo_virtual / solo_presencial cuando la persona prefiere una sola.',
    '// v14.24 (1.16): se ofrecen como PRESENCIALES (como máximo 5); con solo_virtual, solo los horarios que admiten virtual.');
  enNodo(P1, "  if (d.error || MODO_VIRTUAL === 'ambas') return d;\n  return { ...d, libres: d.libres.filter((h) => (MODO_VIRTUAL === 'solo') === !!d.virtuales?.has(h)) };",
    "  if (d.error || MODO_VIRTUAL !== 'solo') return d;\n  return { ...d, libres: d.libres.filter((h) => !!d.virtuales?.has(h)) };");
  const c1 = nodo(P1).parameters.jsCode;
  const iSel = c1.indexOf('  // Primeros MAX_DIAS días con cupo; con las dos modalidades');
  const finSel = '  const encontrados = sel.sort((a, b) => a.f.localeCompare(b.f)).map(({ f, d }) => `${diaSemana(f)} ${fmtDMA(f)} (${f}): ${fmtLibres(d)}`);\n';
  const jSel = c1.indexOf(finSel);
  if (iSel < 0 || jSel < 0) throw new Error(P1 + ': no encontré la selección de días de la v14.21');
  nodo(P1).parameters.jsCode = c1.slice(0, iSel) +
    '  // Primeros MAX_DIAS días con cupo y como máximo MAX_HORARIOS horarios, repartidos entre esos días.\n' +
    '  const MAX_HORARIOS = 5;\n' +
    '  const dias = [];\n' +
    '  for (let i = 0; i <= DIAS && dias.length < MAX_DIAS; i++) {\n' +
    '    const f = sumarDias(desde, i);\n' +
    '    const d = await libresFiltrados(prof, f, porDia.get(f) || [], { primeraVez: true, bloqueos });\n' +
    '    if (d.libres?.length) dias.push({ f, todos: d.libres, hs: [] });\n' +
    '  }\n' +
    '  for (let k = 0, total = 0; total < MAX_HORARIOS && dias.some((x) => x.todos.length > k); k++) {\n' +
    '    for (const x of dias) if (total < MAX_HORARIOS && x.todos[k]) { x.hs.push(x.todos[k]); total++; }\n' +
    '  }\n' +
    "  const encontrados = dias.filter((x) => x.hs.length).map(({ f, hs }) => `${diaSemana(f)} ${fmtDMA(f)} (${f}): ${hs.join(', ')}`);\n" +
    c1.slice(jSel + finSel.length);
  enNodo(P1, "  if (!encontrados.length && MODO_VIRTUAL === 'presencial') return `${notaEquipo}${nombreProf(prof)} no tiene cupos PRESENCIALES de primera vez en los próximos ${DIAS} días. Ofrecele la consulta virtual (volvé a llamar sin solo_presencial) o derivá a secretaría (etiqueta \"otro\").`;\n", '');
  enNodo(P1, "${MODO_VIRTUAL === 'ambas' ? 'Los marcados \"(virtual)\" son consultas VIRTUALES por videollamada de WhatsApp; los demás son PRESENCIALES en el consultorio. Ofrecé las dos modalidades y aclarale cuáles son virtuales' : MODO_VIRTUAL === 'solo' ? 'Son todos cupos VIRTUALES por videollamada de WhatsApp' : 'Son todos cupos PRESENCIALES en el consultorio'}",
    "${MODO_VIRTUAL === 'solo' ? 'Son horarios que admiten consulta VIRTUAL por videollamada de WhatsApp: al pre-reservar usá virtual=true' : 'Son consultas PRESENCIALES en el consultorio. No menciones la consulta virtual salvo que la persona la pida (en ese caso volvé a llamar con solo_virtual=true)'}");
  const T1 = nodo(P1);
  T1.parameters.description = una(T1.parameters.description,
    'Por defecto devuelve cupos PRESENCIALES y VIRTUALES (los virtuales marcados): ofrecé las dos modalidades. solo_presencial=true o solo_virtual=true solo si la persona prefiere una modalidad.',
    'Devuelve como máximo 5 horarios PRESENCIALES. solo_virtual=true SOLO si la persona pide consulta virtual (devuelve los horarios que la admiten).', 'descripción');
  const s1 = JSON.parse(T1.parameters.inputSchema);
  s1.properties.solo_virtual.description = 'true SOLO si la persona pide una consulta virtual/por videollamada: devuelve los horarios que la admiten. Si no, omitilo (se ofrecen presenciales).';
  delete s1.properties.solo_presencial;
  T1.parameters.inputSchema = JSON.stringify(s1, null, 2);

  // ── d) Prompt v5.2 ──
  const dir = path.join(__dirname, '..');
  let p = fs.readFileSync(path.join(dir, 'Plenus_Prompt_Bot_v5_1.txt'), 'utf8');
  p = una(p, 'Ajuste del 01/12/2026 (v5.1): la primera consulta puede ser presencial o virtual; se ofrecen las dos modalidades.\n',
    'Ajuste del 02/12/2026 (v5.2): los horarios se ofrecen como presenciales (lo virtual solo si la persona lo pide), como máximo 5, y si no está claro se pregunta para qué es el turno.\n', 'prompt encabezado');
  p = una(p, ' La primera consulta puede ser presencial o virtual: la herramienta devuelve los dos tipos de cupo y marca los virtuales con "(virtual)". Ofrecé ambos y aclarale cuáles son virtuales (por videollamada de WhatsApp). Si la persona prefiere una sola modalidad, volvé a llamar a la herramienta con solo_presencial o solo_virtual.',
    ' Ofrecé los horarios como presenciales y como máximo 5. No menciones la consulta virtual salvo que la persona la pida: en ese caso volvé a llamar a la herramienta con solo_virtual=true y, al pre-reservar, usá virtual=true.', 'prompt paso 4');
  p = una(p, ' En la primera consulta de un prospecto, en cambio, las virtuales se ofrecen siempre junto con las presenciales (ver PRIMERA CONSULTA, paso 4).',
    ' Por defecto los horarios se ofrecen como presenciales: lo virtual se menciona solo si la persona lo pide. Si la pide, llamá a la herramienta de disponibilidad con solo_virtual=true y, al agendar, reprogramar o pre-reservar, usá virtual=true.', 'prompt consultas virtuales');
  p = una(p, '- SIN TURNOS ANTES: si la persona pregunta',
    '- Si la persona pide un turno y no queda claro para qué es (con qué profesional o por qué motivo), preguntáselo antes de buscar horarios. Ofrecé como máximo 5 horarios. Un paciente que todavía no se atendió nunca tiene su primera consulta en los cupos de primera vez: la herramienta ya los devuelve.\n- SIN TURNOS ANTES: si la persona pregunta', 'prompt pacientes');
  p = una(p, 'agendar_nuevo_turno (profesional_busqueda, fecha, hora_inicio).', 'agendar_nuevo_turno (profesional_busqueda, fecha, hora_inicio; virtual=true solo si pidió consulta virtual).', 'prompt herramientas');
  fs.writeFileSync(path.join(dir, 'Plenus_Prompt_Bot_v5_2.txt'), p);
  const corte = p.indexOf('==============================\nNOTAS PARA NICOLÁS');
  if (corte < 0) throw new Error('prompt sin NOTAS');
  nodo('Agente de IA (ChatGPT)').parameters.options.systemMessage = '=' + p.slice(0, corte);
};
