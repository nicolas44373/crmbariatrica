// Bot v14.21 (pedido del 01/12/2026): la primera consulta puede ser presencial o virtual.
// - disponibilidad_primera_consulta ofrece las dos modalidades juntas (antes ocultaba las virtuales salvo pedido),
//   con al menos una opción de cada una cuando existen; solo_presencial / solo_virtual si la persona prefiere una.
// - Prompt v5.1 = v5 + tres ajustes sobre la modalidad de la primera consulta (bot/Plenus_Prompt_Bot_v5_1.txt).
// - Los días siguen siendo solo los bloques marcados "1.ª vez" (Dr. Mendoza: lunes presencial y martes virtual; nunca jueves).
// Uso: node bot/patch_v14_21.cjs  (lee v14_20 de Descargas, escribe v14_21 y el prompt v5.1)
const fs = require('fs');
const path = require('path');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_20.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_21.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const N = (nombre) => { const n = wf.nodes.find((x) => x.name === nombre); if (!n) throw new Error('No existe ' + nombre); return n; };
const una = (txt, viejo, nuevo, donde) => {
  const veces = txt.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${donde}: el ancla aparece ${veces} veces: ${viejo.slice(0, 60)}`);
  return txt.replace(viejo, () => nuevo);
};

// ── 1) Prompt v5.1 ──
const v5 = fs.readFileSync(path.join(__dirname, 'Plenus_Prompt_Bot_v5.txt'), 'utf8');
let v51 = v5;
v51 = una(v51, 'El resto del texto es igual al v4.\n',
  'El resto del texto es igual al v4.\nAjuste del 01/12/2026 (v5.1): la primera consulta puede ser presencial o virtual; se ofrecen las dos modalidades.\n', 'prompt encabezado');
v51 = una(v51, '4) Ofrecer horarios: llamá a disponibilidad_primera_consulta y ofrecé únicamente los horarios que devuelve (son cupos habilitados para el bot, posteriores al próximo horario de secretaría).',
  '4) Ofrecer horarios: llamá a disponibilidad_primera_consulta y ofrecé únicamente los horarios que devuelve (son cupos habilitados para el bot, posteriores al próximo horario de secretaría). La primera consulta puede ser presencial o virtual: la herramienta devuelve los dos tipos de cupo y marca los virtuales con "(virtual)". Ofrecé ambos y aclarale cuáles son virtuales (por videollamada de WhatsApp). Si la persona prefiere una sola modalidad, volvé a llamar a la herramienta con solo_presencial o solo_virtual.', 'prompt paso 4');
v51 = una(v51, 'Al crearla informale: día, hora, profesional, dirección, que es una pre-reserva',
  'Al crearla informale: día, hora, profesional, dirección (si es virtual, en lugar de la dirección explicale cómo funciona la consulta virtual; ver Consultas virtuales), que es una pre-reserva', 'prompt paso 5');
v51 = una(v51, 'y que después el profesional la llama por videollamada de WhatsApp.\n- Nunca des sobreturnos',
  'y que después el profesional la llama por videollamada de WhatsApp. En la primera consulta de un prospecto, en cambio, las virtuales se ofrecen siempre junto con las presenciales (ver PRIMERA CONSULTA, paso 4).\n- Nunca des sobreturnos', 'prompt consultas virtuales');
fs.writeFileSync(path.join(__dirname, 'Plenus_Prompt_Bot_v5_1.txt'), v51);
const corte = v51.indexOf('==============================\nNOTAS PARA NICOLÁS');
if (corte < 0) throw new Error('sin NOTAS');
N('Agente de IA (ChatGPT)').parameters.options.systemMessage = '=' + v51.slice(0, corte);

// ── 2) Herramienta disponibilidad_primera_consulta ──
const T = N('Herramienta: Disponibilidad primera consulta');
let c = T.parameters.jsCode;
c = una(c,
  "// Las consultas virtuales se ofrecen SOLO si la persona las pide (o vive lejos): por defecto se ocultan.\nconst MODO_VIRTUAL = (query.solo_virtual === true || String(query.solo_virtual).toLowerCase() === 'true') ? 'solo' : 'presencial';\nasync function libresFiltrados(...args) {\n  const d = await horariosLibres(...args);\n  if (d.error) return d;\n  return { ...d, libres: d.libres.filter((h) => (MODO_VIRTUAL === 'solo') === !!d.virtuales?.has(h)) };\n}",
  "// v14.21: la primera consulta puede ser presencial o virtual → por defecto se ofrecen las dos modalidades.\n// solo_virtual / solo_presencial cuando la persona prefiere una sola.\nconst siQ = (k) => query[k] === true || String(query[k]).toLowerCase() === 'true';\nconst MODO_VIRTUAL = siQ('solo_virtual') ? 'solo' : siQ('solo_presencial') ? 'presencial' : 'ambas';\nasync function libresFiltrados(...args) {\n  const d = await horariosLibres(...args);\n  if (d.error || MODO_VIRTUAL === 'ambas') return d;\n  return { ...d, libres: d.libres.filter((h) => (MODO_VIRTUAL === 'solo') === !!d.virtuales?.has(h)) };\n}",
  'herramienta modo');
c = una(c,
  "  const encontrados = [];\n  for (let i = 0; i <= DIAS && encontrados.length < MAX_DIAS; i++) {\n    const f = sumarDias(desde, i);\n    const d = await libresFiltrados(prof, f, porDia.get(f) || [], { primeraVez: true, bloqueos });\n    if (d.libres?.length) encontrados.push(`${diaSemana(f)} ${fmtDMA(f)} (${f}): ${fmtLibres(d)}`);\n  }\n",
  "  // Primeros MAX_DIAS días con cupo; con las dos modalidades, se asegura al menos un día de cada una si existe en la ventana.\n  const dias = [];\n  for (let i = 0; i <= DIAS; i++) {\n    const f = sumarDias(desde, i);\n    const d = await libresFiltrados(prof, f, porDia.get(f) || [], { primeraVez: true, bloqueos });\n    if (!d.libres?.length) continue;\n    const virt = d.libres.filter((h) => d.virtuales?.has(h)).length;\n    dias.push({ f, d, tieneVirtual: virt > 0, tienePresencial: virt < d.libres.length });\n  }\n  const sel = dias.slice(0, MAX_DIAS);\n  if (MODO_VIRTUAL === 'ambas') {\n    for (const tipo of ['tienePresencial', 'tieneVirtual']) {\n      if (!sel.some((x) => x[tipo])) { const extra = dias.find((x) => x[tipo]); if (extra) sel.push(extra); }\n    }\n  }\n  const encontrados = sel.sort((a, b) => a.f.localeCompare(b.f)).map(({ f, d }) => `${diaSemana(f)} ${fmtDMA(f)} (${f}): ${fmtLibres(d)}`);\n",
  'herramienta búsqueda');
c = una(c, "Los marcados \"(virtual)\" son por videollamada de WhatsApp:\\n${encontrados.join('\\n')}`;",
  "${MODO_VIRTUAL === 'ambas' ? 'Los marcados \"(virtual)\" son consultas VIRTUALES por videollamada de WhatsApp; los demás son PRESENCIALES en el consultorio. Ofrecé las dos modalidades y aclarale cuáles son virtuales' : MODO_VIRTUAL === 'solo' ? 'Son todos cupos VIRTUALES por videollamada de WhatsApp' : 'Son todos cupos PRESENCIALES en el consultorio'}:\\n${encontrados.join('\\n')}`;", 'herramienta salida');
c = una(c, "if (!encontrados.length) return `${notaEquipo}No hay cupos de primera consulta disponibles",
  "if (!encontrados.length && MODO_VIRTUAL === 'presencial') return `${notaEquipo}${nombreProf(prof)} no tiene cupos PRESENCIALES de primera vez en los próximos ${DIAS} días. Ofrecele la consulta virtual (volvé a llamar sin solo_presencial) o derivá a secretaría (etiqueta \"otro\").`;\n  if (!encontrados.length) return `${notaEquipo}No hay cupos de primera consulta disponibles", 'herramienta sin presencial');
T.parameters.jsCode = c;
T.parameters.description = una(T.parameters.description,
  'solo_virtual=true únicamente si la persona pide consulta virtual o vive en otra provincia.',
  'Por defecto devuelve cupos PRESENCIALES y VIRTUALES (los virtuales marcados): ofrecé las dos modalidades. solo_presencial=true o solo_virtual=true solo si la persona prefiere una modalidad.', 'descripción');
const schema = JSON.parse(T.parameters.inputSchema);
schema.properties.solo_virtual.description = 'true SOLO si la persona prefiere una consulta virtual/por videollamada (o vive lejos de Tucumán): devuelve solo horarios virtuales. Si no, omitilo (se ofrecen presenciales y virtuales).';
schema.properties.solo_presencial = { type: 'boolean', description: 'true SOLO si la persona prefiere ir al consultorio (no quiere virtual): devuelve solo horarios presenciales. Si no, omitilo.' };
T.parameters.inputSchema = JSON.stringify(schema, null, 2);

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.21');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name);
