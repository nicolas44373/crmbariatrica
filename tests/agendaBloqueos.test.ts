/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ConfigTurnosLike, BloqueoCentroLike } from '../services/agendaBloqueos.ts';
import {
    bloqueoCentroActivo, esDiaBloqueadoCentro, isDiaBloqueado, fechasEnRango,
    generarSlotsDelDia, slotsBloqueadosDelDia, filtrarSlotsBloqueados, validarTurnoNoBloqueado, motivoRechazoTurno,
    agregarDiasBloqueados, quitarDiasBloqueados, reemplazarTurnosBloqueadosDelDia, fechaHoraArgentina, diaSemana,
    turnoAfectadoPorBloqueo,
} from '../services/agendaBloqueos.ts';

// Lunes 9 a 11, turnos de 20 min.
const config = (extra: Partial<ConfigTurnosLike> = {}): ConfigTurnosLike => ({
    duracionTurnoMinutos: 20,
    horarios: [{ dia: 1, horaInicio: '09:00', horaFin: '11:00' }],
    diasBloqueados: [],
    horariosEspeciales: [],
    turnosBloqueados: [],
    ...extra,
});

const FERIADO = '2026-11-23'; // lunes, feriado nacional
const LUNES_NORMAL = '2026-11-30';
const iso = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-03:00`).toISOString();

test('un feriado (origen api) bloquea el día para cualquier profesional', () => {
    const bloqueos: BloqueoCentroLike[] = [{ fecha: FERIADO, motivo: 'Feriado nacional', origen: 'api' }];
    assert.equal(esDiaBloqueadoCentro(FERIADO, bloqueos), true);
    assert.equal(isDiaBloqueado(FERIADO, config(), bloqueos), true);
    assert.equal(isDiaBloqueado(FERIADO, config({ horarios: [{ dia: 1, horaInicio: '14:00', horaFin: '18:00' }] }), bloqueos), true);
    assert.equal(isDiaBloqueado(FERIADO, null, bloqueos), true);
    assert.deepEqual(filtrarSlotsBloqueados(FERIADO, generarSlotsDelDia(FERIADO, config()), config(), bloqueos), []);
    assert.equal(isDiaBloqueado(LUNES_NORMAL, config(), bloqueos), false);
});

test('el mismo feriado con origen anulado ("Se atiende igual") no bloquea', () => {
    const bloqueos: BloqueoCentroLike[] = [{ fecha: FERIADO, motivo: 'Feriado nacional', origen: 'anulado' }];
    assert.equal(bloqueoCentroActivo(bloqueos[0]), false);
    assert.equal(isDiaBloqueado(FERIADO, config(), bloqueos), false);
    assert.equal(filtrarSlotsBloqueados(FERIADO, generarSlotsDelDia(FERIADO, config()), config(), bloqueos).length, 6);
});

test('un cierre manual del centro (manual o sin origen) bloquea', () => {
    assert.equal(isDiaBloqueado(LUNES_NORMAL, config(), [{ fecha: LUNES_NORMAL, motivo: 'Agenda bloqueada', origen: 'manual' }]), true);
    assert.equal(isDiaBloqueado(LUNES_NORMAL, config(), [{ fecha: LUNES_NORMAL, motivo: null, origen: null }]), true);
});

test('diasBloqueados de un profesional bloquea solo a ese profesional', () => {
    const a = config({ diasBloqueados: [LUNES_NORMAL] });
    const b = config();
    assert.equal(isDiaBloqueado(LUNES_NORMAL, a, []), true);
    assert.equal(isDiaBloqueado(LUNES_NORMAL, b, []), false);
});

test('un rango produce todas las fechas inclusive (2 al 16 de enero = 15 días)', () => {
    const r = fechasEnRango('2026-01-02', '2026-01-16');
    assert.equal(r.length, 15);
    assert.equal(r[0], '2026-01-02');
    assert.equal(r[14], '2026-01-16');
    assert.deepEqual(fechasEnRango('2026-01-05', '2026-01-05'), ['2026-01-05']);
    assert.deepEqual(fechasEnRango('2026-02-27', '2026-03-02'), ['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
    const dias = agregarDiasBloqueados(['2026-01-10'], r);
    assert.equal(dias.length, 15);
    assert.deepEqual(quitarDiasBloqueados(dias, r), []);
});

test('los horarios bloqueados se sacan de los turnos del día', () => {
    const c = config({ turnosBloqueados: [{ fecha: LUNES_NORMAL, hora: '09:20', motivo: 'Cirugía' }, { fecha: LUNES_NORMAL, hora: '10:40' }] });
    const todos = generarSlotsDelDia(LUNES_NORMAL, c);
    assert.deepEqual(todos.map(s => s.horaInicio), ['09:00', '09:20', '09:40', '10:00', '10:20', '10:40']);
    assert.deepEqual(slotsBloqueadosDelDia(LUNES_NORMAL, c), ['09:20', '10:40']);
    assert.deepEqual(filtrarSlotsBloqueados(LUNES_NORMAL, todos, c, []).map(s => s.horaInicio), ['09:00', '09:40', '10:00', '10:20']);
    // Otro lunes no se ve afectado
    assert.equal(filtrarSlotsBloqueados('2026-12-07', generarSlotsDelDia('2026-12-07', c), c, []).length, 6);
});

test('horariosEspeciales reemplaza el horario semanal de esa fecha', () => {
    const c = config({ horariosEspeciales: [{ fecha: LUNES_NORMAL, horaInicio: '15:00', horaFin: '16:00' }] });
    assert.deepEqual(generarSlotsDelDia(LUNES_NORMAL, c).map(s => s.horaInicio), ['15:00', '15:20', '15:40']);
});

test('validación tipo createTurno: rechaza día u horario bloqueado y permite uno normal', () => {
    const feriado: BloqueoCentroLike[] = [{ fecha: FERIADO, motivo: 'Feriado nacional', origen: 'api' }];
    assert.throws(() => validarTurnoNoBloqueado(iso(FERIADO, '10:00'), config(), feriado), /No se pueden dar turnos el 23\/11\/2026: feriado/);
    assert.throws(() => validarTurnoNoBloqueado(iso(LUNES_NORMAL, '10:00'), config({ diasBloqueados: [LUNES_NORMAL] }), []), /bloqueada/);
    const c = config({ turnosBloqueados: [{ fecha: LUNES_NORMAL, hora: '09:20' }] });
    assert.throws(() => validarTurnoNoBloqueado(iso(LUNES_NORMAL, '09:20'), c, []), /09:20 .* está bloqueado/);
    // Un sobreturno a las 09:30 cae dentro del turno bloqueado de 09:20
    assert.throws(() => validarTurnoNoBloqueado(iso(LUNES_NORMAL, '09:30'), c, []));
    assert.doesNotThrow(() => validarTurnoNoBloqueado(iso(LUNES_NORMAL, '09:40'), c, []));
    assert.equal(motivoRechazoTurno(iso(LUNES_NORMAL, '10:00'), config(), []), null);
    // Feriado anulado: se puede
    assert.doesNotThrow(() => validarTurnoNoBloqueado(iso(FERIADO, '10:00'), config(), [{ fecha: FERIADO, origen: 'anulado' }]));
});

test('fechas y horas en Argentina (UTC-3)', () => {
    assert.deepEqual(fechaHoraArgentina('2026-11-24T02:30:00.000Z'), { fecha: '2026-11-23', hora: '23:30' });
    assert.equal(diaSemana(FERIADO), 1);
});

test('reemplazar horarios bloqueados de un día mantiene la forma {fecha, hora, motivo}', () => {
    const otros = [{ fecha: '2026-12-01', hora: '10:00' }];
    const r = reemplazarTurnosBloqueadosDelDia(otros, LUNES_NORMAL, ['9:20', '09:00'], 'Reunión');
    assert.deepEqual(r, [
        { fecha: LUNES_NORMAL, hora: '09:00', motivo: 'Reunión' },
        { fecha: LUNES_NORMAL, hora: '09:20', motivo: 'Reunión' },
        { fecha: '2026-12-01', hora: '10:00' },
    ]);
    assert.deepEqual(reemplazarTurnosBloqueadosDelDia(r, LUNES_NORMAL, []), otros);
});

test('turnos afectados por un bloqueo de horarios', () => {
    assert.equal(turnoAfectadoPorBloqueo(iso(LUNES_NORMAL, '09:20'), [LUNES_NORMAL], ['09:20'], config()), true);
    assert.equal(turnoAfectadoPorBloqueo(iso(LUNES_NORMAL, '09:40'), [LUNES_NORMAL], ['09:20'], config()), false);
    assert.equal(turnoAfectadoPorBloqueo(iso(LUNES_NORMAL, '09:40'), [LUNES_NORMAL]), true);
    assert.equal(turnoAfectadoPorBloqueo(iso('2026-12-01', '09:40'), [LUNES_NORMAL]), false);
});
