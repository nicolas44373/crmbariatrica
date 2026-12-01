// v14.21: la primera consulta se ofrece presencial (lunes) y virtual (martes); nunca en bloques sin "1.ª vez" (jueves).
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, v5Prompt } from './helpers.mjs';

// Configuración real del Dr. Mendoza al 01/12/2026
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
const db = (m, r) => {
  if (r.startsWith('crm_contactos?id_contacto')) return [prospecto];
  if (r.startsWith('profesionales')) return [MENDOZA];
  if (r.startsWith('turnos?profesional_email')) return ocupados;
  return [];
};
const disponibilidad = (query = {}) => correr('Herramienta: Disponibilidad primera consulta', { nodos: { 'Evaluar Paciente': EVP }, db, query, ahora: AHORA }).then((x) => String(x.salida));

test('v14.21: por defecto ofrece martes virtuales Y el lunes presencial, aunque el lunes esté lejos', async () => {
  const s = await disponibilidad();
  assert.match(s, /martes 08\/12\/2026 \(2026-12-08\): 17:40 \(virtual\)/);
  assert.match(s, /lunes 11\/01\/2027 \(2027-01-11\): 13:20(?! \(virtual\))/, 'incluye el primer lunes presencial');
  assert.match(s, /PRESENCIALES/);
});

test('v14.21: nunca ofrece jueves ni días bloqueados para primera consulta', async () => {
  const s = await disponibilidad();
  assert.doesNotMatch(s, /jueves/i);
  assert.doesNotMatch(s, /07\/12/);
});

test('v14.21: solo_presencial → solo lunes; solo_virtual → solo martes', async () => {
  const p = await disponibilidad({ solo_presencial: true });
  assert.match(p, /lunes 11\/01\/2027/);
  assert.match(p, /Son todos cupos PRESENCIALES/);
  assert.doesNotMatch(p, /\d\d:\d\d \(virtual\)/);
  const v = await disponibilidad({ solo_virtual: true });
  assert.match(v, /martes 08\/12\/2026/);
  assert.doesNotMatch(v, /lunes/);
});

test('v14.21: prompt v5.1 cargado con los ajustes de modalidad', () => {
  const p = v5Prompt();
  assert.match(p, /Ajuste del 01\/12\/2026 \(v5\.1\)/);
  assert.match(p, /La primera consulta puede ser presencial o virtual: la herramienta devuelve los dos tipos de cupo/);
  assert.match(p, /si es virtual, en lugar de la dirección explicale cómo funciona la consulta virtual/);
  assert.match(p, /las virtuales se ofrecen siempre junto con las presenciales/);
});
