// Bot v14.19: aceptar una pre-reserva deja el turno AGENDADO, no CONFIRMADO.
// Flujo de estados acordado: el bot toma el turno → PRE_RESERVA; la secretaría la acepta → AGENDADO;
// el paciente confirma con el botón del recordatorio del día anterior → CONFIRMADO.
// La RPC confirmar_prereserva_bot (base de datos) lo pasaba a CONFIRMADO: el nodo lo vuelve a AGENDADO enseguida.
// Uso: node bot/patch_v14_19.cjs  (lee v14_18 de Descargas, escribe v14_19)
const fs = require('fs');
const DIR = 'C:/Users/nicol/Downloads/';
const IN = DIR + 'Bot_Plenus_WhatsApp_v14_18.json';
const OUT = DIR + 'Bot_Plenus_WhatsApp_v14_19.json';
const wf = JSON.parse(fs.readFileSync(IN, 'utf8'));

const reemplazar = (nodo, viejo, nuevo) => {
  const n = wf.nodes.find((x) => x.name === nodo);
  if (!n) throw new Error('No existe el nodo ' + nodo);
  const c = n.parameters.jsCode;
  const veces = c.split(viejo).length - 1;
  if (veces !== 1) throw new Error(`${nodo}: el ancla aparece ${veces} veces`);
  n.parameters.jsCode = c.replace(viejo, () => nuevo);
};

reemplazar('Confirmar Turno',
  "  if (!r?.ok) throw new Error(r?.error || 'La RPC confirmar_prereserva_bot no devolvió ok');\n",
  "  if (!r?.ok) throw new Error(r?.error || 'La RPC confirmar_prereserva_bot no devolvió ok');\n" +
  "  // v14.19: la secretaría aceptó la pre-reserva → AGENDADO. CONFIRMADO lo pone solo el paciente con el botón del recordatorio.\n" +
  "  await sb('PATCH', `turnos?id_turno=eq.${enc(b.id_turno)}&estado=eq.CONFIRMADO`, { body: { estado: 'AGENDADO' }, prefer: 'return=minimal' });\n");
reemplazar('Confirmar Turno',
  '//  - Si el turno es una PRE_RESERVA: la RPC confirmar_prereserva_bot convierte el prospecto en paciente y confirma el turno.',
  '//  - Si el turno es una PRE_RESERVA: la RPC confirmar_prereserva_bot convierte el prospecto en paciente y el turno queda AGENDADO.');
reemplazar('Confirmar Turno',
  '  // RPC atómica: convierte el prospecto en paciente (si no existe por DNI), asocia el turno y lo pasa a CONFIRMADO.',
  '  // RPC atómica: convierte el prospecto en paciente (si no existe por DNI) y asocia el turno (la RPC lo deja CONFIRMADO; abajo se corrige).');

wf.name = (wf.name || '').replace(/v14[._]\d+/, 'v14.19');
fs.writeFileSync(OUT, JSON.stringify(wf, null, 2));
console.log('OK ->', OUT, '|', wf.name);
