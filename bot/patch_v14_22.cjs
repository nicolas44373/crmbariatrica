// Bot v14.22: el aviso por la Línea 2 nunca se repite aunque el registro se corte.
// Qué pasó el 01/12 11 h: Meta envió los 100 avisos, pero "Registrar Envíos del Sistema" (3 llamadas a Supabase por ítem,
// una detrás de otra) se cortó después del ítem 40; los otros 60 quedaron sin marcar y al día siguiente se habrían repetido.
// - Preparar marca a los elegidos (pacientes.aviso_linea2_at) ANTES de enviar, en un solo PATCH por tanda.
// - Registrar procesa los ítems de a 10 en paralelo y un error en un ítem no frena a los demás.
// Uso: node bot/patch_v14_22.cjs  (lee v14_21 de Descargas, escribe v14_22)
const fs = require('fs');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_21.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_22.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));
const reemplazar = (nodo, viejo, nuevo) => {
  const n = wf.nodes.find((x) => x.name === nodo);
  if (!n) throw new Error('No existe el nodo ' + nodo);
  const c = n.parameters.jsCode;
  const veces = c.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${nodo}: el ancla aparece ${veces} veces`);
  n.parameters.jsCode = c.replace(viejo, () => nuevo);
};

// 1) Preparar: marca antes de enviar
reemplazar('Preparar Envíos del Sistema',
  '    resumen.avisoLinea2 = n;\n',
  '    // v14.22: se marcan ANTES de enviar (una sola vez por persona aunque después se corte el registro).\n' +
  "    const elegidos = salida.filter((s) => s.json.tipo === 'aviso_linea2').map((s) => s.json.idPaciente);\n" +
  '    const marcaAt = new Date().toISOString();\n' +
  '    for (let i = 0; i < elegidos.length; i += 100) {\n' +
  "      await sb('PATCH', `pacientes?id_paciente=in.(${elegidos.slice(i, i + 100).map(enc).join(',')})&aviso_linea2_at=is.null`, { body: { aviso_linea2_at: marcaAt } });\n" +
  '    }\n' +
  '    resumen.avisoLinea2 = n;\n');

// 2) Registrar: en paralelo (de a 10) y tolerante a errores por ítem
reemplazar('Registrar Envíos del Sistema',
  'for (let i = 0; i < entradas.length; i++) {\n  const it = entradas[i];\n  const prep = preparados[i]?.json;\n  if (!prep) continue;\n',
  '// v14.22: de a 10 en paralelo y un error en un ítem no frena a los demás (antes se cortaba con muchos envíos).\n' +
  'async function procesar(i) {\n  const it = entradas[i];\n  const prep = preparados[i]?.json;\n  if (!prep) return;\n');
reemplazar('Registrar Envíos del Sistema',
  "    resumen.fallidos.push({ tipo: prep.tipo, id: prep.idTurno ?? prep.idContacto, error: String(it.json?.error?.message ?? it.json?.error ?? 'desconocido').slice(0, 200) });\n    continue;\n  }",
  "    resumen.fallidos.push({ tipo: prep.tipo, id: prep.idTurno ?? prep.idContacto ?? prep.idPaciente, error: String(it.json?.error?.message ?? it.json?.error ?? 'desconocido').slice(0, 200) });\n    return;\n  }");
reemplazar('Registrar Envíos del Sistema',
  "  resumen.enviados++;\n}\nreturn [{ json: resumen }];",
  "  resumen.enviados++;\n}\nfor (let i = 0; i < entradas.length; i += 10) {\n" +
  "  await Promise.all(entradas.slice(i, i + 10).map((_, k) => procesar(i + k).catch((e) => {\n" +
  "    resumen.fallidos.push({ tipo: preparados[i + k]?.json?.tipo, id: preparados[i + k]?.json?.idPaciente ?? null, error: 'registro: ' + String(e?.message ?? e).slice(0, 150) });\n" +
  "  })));\n}\nreturn [{ json: resumen }];");

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.22');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name);
