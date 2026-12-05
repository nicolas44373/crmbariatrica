// Pedidos 1.16 (02/12/2026, reemplaza lo de la v14.21): el tilde "Virtual" SUMA la opción virtual (el martes acepta
// presencial y virtual), los horarios se ofrecen como presenciales (máximo 5) y lo virtual solo si la persona lo pide.
// Un paciente NUEVO_INGRESO que nunca se atendió usa los bloques de primera vez (no los jueves).
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, v5Prompt } from './helpers.mjs';

// Configuración real del Dr. Mendoza al 02/12/2026
const MENDOZA = { email: 'jpmendoza@plenus.ar', nombres: 'Juan Pablo', apellido: 'MENDOZA', especialidad: 'Cirujano', config_turnos: { duracionTurnoMinutos: 20,
  horarios: [
    { dia: 1, horaInicio: '10:40', horaFin: '13:40', virtual: false, primeraVezBot: true },
    { dia: 2, horaInicio: '17:40', horaFin: '20:40', virtual: true, primeraVezBot: true },
    { dia: 4, horaInicio: '17:40', horaFin: '20:40', virtual: false, primeraVezBot: false },
  ], diasBloqueados: ['2026-12-07'] } };
const prospecto = { id_contacto: 'c1', nombres: 'Ana', apellido: 'X', dni: '30111222', fecha_nacimiento: '1990-01-01', obra_social: 'Subsidio', nro_afiliado: null, estado: 'Interesado' };
const EVP = { from: '549381', pacienteId: null, prospectoId: 'c1', tipoContacto: 'prospecto' };
const AHORA = '2026-12-01T13:00:00Z'; // martes 10 h AR (la secretaría cierra hoy a las 21)
const LUNES = ['10:40', '11:00', '11:20', '11:40', '12:00', '12:20', '12:40', '13:00', '13:20'];
// Lunes 14/12 al 04/01 completos; el 11/01 queda libre solo 13:20 (como la agenda real)
const ocupados = ['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04'].flatMap((f) => LUNES.map((h) => ({ fecha_turno: `${f}T${h}:00-03:00`, duracion_min: 20 })))
  .concat(LUNES.filter((h) => h !== '13:20').map((h) => ({ fecha_turno: `2027-01-11T${h}:00-03:00`, duracion_min: 20 })));
const db = (extra = {}) => (m, r, o) => {
  if (r.startsWith('crm_contactos?id_contacto')) return [prospecto];
  if (r.startsWith('profesionales')) return [MENDOZA];
  if (r.startsWith('turnos?profesional_email')) return ocupados;
  if (r.startsWith('pacientes?id_paciente=eq.P-NUEVO&select=etiqueta_activa')) return [{ etiqueta_activa: extra.etiqueta ?? 'NUEVO_INGRESO' }];
  if (r.startsWith('turnos?id_paciente=eq.P-NUEVO&or=')) return extra.atendido ? [{ id_turno: 'x' }] : [];
  if (r.startsWith('pacientes?id_paciente=eq.P-NUEVO&select=nutricionista')) return [{}];
  if (r.startsWith('rpc/')) return { ok: true, id_turno: 'T-NUEVO' };
  if (m === 'POST' && r === 'turnos') return [{ ...o.body, id_turno: 'T-NUEVO' }];
  return [];
};
const disponibilidad = (query = {}) => correr('Herramienta: Disponibilidad primera consulta', { nodos: { 'Evaluar Paciente': EVP }, db: db(), query, ahora: AHORA }).then((x) => String(x.salida));
const horas = (s) => (s.match(/\b\d\d:\d\d\b/g) || []);

test('1.16: primera consulta → como máximo 5 horarios, todos PRESENCIALES, sin "(virtual)"; el martes cuenta como presencial', async () => {
  const s = await disponibilidad();
  assert.ok(horas(s).length <= 5 && horas(s).length >= 1, s);
  assert.match(s, /martes 08\/12\/2026 \(2026-12-08\): 17:40/);
  assert.doesNotMatch(s, /\(virtual\)/);
  assert.match(s, /Son consultas PRESENCIALES/);
  assert.match(s, /No aclares la modalidad; nombrá la consulta virtual solo si la persona la pide o cuenta que vive lejos/);
});

test('1.16: los 5 horarios se reparten entre los primeros días con cupo', async () => {
  const s = await disponibilidad();
  const dias = s.split('\n').filter((l) => /\(\d{4}-\d\d-\d\d\):/.test(l));
  assert.ok(dias.length >= 2, 'más de un día');
});

test('1.16: nunca ofrece jueves ni días bloqueados para primera consulta', async () => {
  const s = await disponibilidad();
  assert.doesNotMatch(s, /jueves/i);
  assert.doesNotMatch(s, /07\/12/);
});

test('1.16: solo_virtual → solo horarios que admiten virtual (martes)', async () => {
  const v = await disponibilidad({ solo_virtual: true });
  assert.match(v, /martes 08\/12\/2026/);
  assert.doesNotMatch(v, /lunes/);
  assert.match(v, /admiten consulta VIRTUAL/);
});

test('1.16: pre-reservar un martes sin pedir virtual → PRESENCIAL (con dirección); con virtual=true → virtual', async () => {
  const pre = (query) => correr('Herramienta: Pre-reservar primera consulta', { nodos: { 'Evaluar Paciente': EVP }, db: db(), query, ahora: AHORA });
  const p = await pre({ fecha: '2026-12-08', hora_inicio: '18:00' });
  assert.match(String(p.salida), /^Pre-reserva creada: martes 08\/12\/2026 a las 18:00 con .*Torre Vittalia/);
  assert.ok(!p.llamadas.some((l) => l.body?.es_videoconsulta === true), 'no marca virtual');
  const v = await pre({ fecha: '2026-12-08', hora_inicio: '18:00', virtual: true });
  assert.match(String(v.salida), /consulta VIRTUAL/);
});

const EVN = { from: '549386', pacienteId: 'P-NUEVO', tipoContacto: 'paciente' };
const proxima = (extra) => correr('Herramienta: Próxima disponibilidad', { nodos: { 'Evaluar Paciente': EVN }, db: db(extra), query: { profesional_busqueda: 'Mendoza' }, ahora: AHORA }).then((x) => String(x.salida));

test('1.16 (caso Lourdes): paciente NUEVO_INGRESO sin consultas atendidas → cupos de primera vez (lunes/martes), nunca jueves', async () => {
  const s = await proxima({});
  assert.match(s, /PRIMERA CONSULTA/);
  assert.match(s, /martes 08\/12\/2026/);
  assert.doesNotMatch(s, /jueves/);
});

test('1.16: paciente que ya se atendió → agenda de consultas siguientes (incluye jueves)', async () => {
  const s = await proxima({ atendido: true });
  assert.doesNotMatch(s, /PRIMERA CONSULTA/);
  assert.match(s, /jueves/);
});

test('1.16: paciente con otra etiqueta → agenda normal aunque no tenga turnos atendidos (migrados)', async () => {
  const s = await proxima({ etiqueta: 'PREBARIATRICO_INICIAL' });
  assert.match(s, /jueves/);
});

test('1.16: agendar en un bloque con tilde "Virtual" sin pedir virtual → turno PRESENCIAL', async () => {
  const { salida, llamadas } = await correr('Herramienta: Agendar turno', { nodos: { 'Evaluar Paciente': EVN }, db: db({ atendido: true }), query: { profesional_busqueda: 'Mendoza', fecha: '2026-12-08', hora_inicio: '18:00' }, ahora: AHORA });
  assert.match(String(salida), /^Turno agendado correctamente/);
  assert.doesNotMatch(String(salida), /VIRTUAL/);
  assert.ok(!llamadas.some((l) => l.body?.es_videoconsulta === true));
});

test('1.16: pedir virtual en un horario que no la admite (jueves) → no agenda y ofrece los que la admiten', async () => {
  const { salida } = await correr('Herramienta: Agendar turno', { nodos: { 'Evaluar Paciente': EVN }, db: db({ atendido: true }), query: { profesional_busqueda: 'Mendoza', fecha: '2026-12-10', hora_inicio: '17:40', virtual: true }, ahora: AHORA });
  assert.match(String(salida), /no admite consulta virtual/);
});

test('1.16 / v6 cambio 6: prompt con modalidad sin aclarar, máximo 5 y preguntar para qué es', () => {
  const p = v5Prompt();
  assert.ok(p.includes('Ajuste del 05/12/2026 (v5.3)'));
  assert.match(p, /Ofrecé los horarios sin aclarar la modalidad: se entiende que son presenciales/);
  assert.match(p, /Ofrecé como máximo 5 horarios, repartidos en 2 o 3 días distintos/);
  assert.match(p, /Si un paciente pide un turno sin decir con quién ni para qué, preguntale para qué es la consulta/);
  assert.doesNotMatch(p, /las virtuales se ofrecen siempre junto con las presenciales/);
  assert.doesNotMatch(p, /marca los virtuales con "\(virtual\)"/);
});
