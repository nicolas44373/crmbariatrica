// Lógica pura de bloqueos de agenda (sin Supabase ni import.meta: se testea con `npm test`).
//
// Un día/horario no admite turnos (ni sobreturnos) si:
//  a) hay un cierre del centro activo en bloqueos_centro (origen null, 'api', 'manual'...; 'anulado' = se atiende igual),
//  b) el día está en config_turnos.diasBloqueados del profesional,
//  c) el horario está en config_turnos.turnosBloqueados del profesional ({ fecha, hora, motivo? }).
// Las horas son de Argentina (UTC-3, sin horario de verano).

export interface BloqueoCentroLike {
    fecha: string; // YYYY-MM-DD
    motivo?: string | null;
    origen?: string | null;
}

export interface TurnoBloqueado {
    fecha: string; // YYYY-MM-DD
    hora: string;  // HH:MM (inicio del turno)
    motivo?: string;
}

export interface BloqueHorarioLike {
    dia: number | string; // 0 = domingo … 6 = sábado
    horaInicio: string;
    horaFin: string;
}

export interface ConfigTurnosLike {
    horarios?: BloqueHorarioLike[];
    duracionTurnoMinutos?: number;
    diasBloqueados?: string[];
    horariosEspeciales?: { fecha: string; horaInicio: string; horaFin: string }[];
    turnosBloqueados?: TurnoBloqueado[];
}

export interface SlotDelDia {
    horaInicio: string;
    horaFin: string;
}

export const ORIGEN_ANULADO = 'anulado';
export const MOTIVO_BLOQUEO_DEFAULT = 'Agenda bloqueada';
const DURACION_DEFAULT = 30;
const OFFSET_ARGENTINA_MS = -3 * 3600 * 1000;

const soloFecha = (f: string) => String(f).slice(0, 10);

const aMinutos = (hhmm: string): number => {
    const [h, m] = String(hhmm).split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
};

const aHHMM = (min: number): string =>
    `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Normaliza 'H:MM' / 'HH:MM:SS' a 'HH:MM'. */
export function normalizarHora(hora: string): string {
    return aHHMM(aMinutos(hora));
}

/** Día de la semana (0 = domingo) de una fecha 'YYYY-MM-DD', independiente de la zona horaria. */
export function diaSemana(fecha: string): number {
    return new Date(`${soloFecha(fecha)}T12:00:00Z`).getUTCDay();
}

/** Fecha y hora en Argentina de un timestamp ISO (ej. '2026-11-23T13:00:00.000Z' → 2026-11-23 / 10:00). */
export function fechaHoraArgentina(iso: string): { fecha: string; hora: string } {
    const d = new Date(new Date(iso).getTime() + OFFSET_ARGENTINA_MS).toISOString();
    return { fecha: d.slice(0, 10), hora: d.slice(11, 16) };
}

/** Todas las fechas entre desde y hasta, inclusive (YYYY-MM-DD). Si vienen invertidas, las ordena. */
export function fechasEnRango(desde: string, hasta: string): string[] {
    let a = soloFecha(desde), b = soloFecha(hasta);
    if (!a || !b) return [];
    if (a > b) [a, b] = [b, a];
    const out: string[] = [];
    const d = new Date(`${a}T12:00:00Z`);
    const fin = new Date(`${b}T12:00:00Z`).getTime();
    while (d.getTime() <= fin && out.length < 3660) {
        out.push(d.toISOString().slice(0, 10));
        d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
}

// ─── Centro ──────────────────────────────────────────────────────────────────

/** Un cierre del centro bloquea salvo que sea un feriado marcado "Se atiende igual" (origen 'anulado'). */
export function bloqueoCentroActivo(b: BloqueoCentroLike): boolean {
    return b.origen == null || b.origen !== ORIGEN_ANULADO;
}

export function bloqueoCentroDelDia(fecha: string, bloqueos: BloqueoCentroLike[] = []): BloqueoCentroLike | null {
    const f = soloFecha(fecha);
    return bloqueos.find(b => soloFecha(b.fecha) === f && bloqueoCentroActivo(b)) ?? null;
}

export function esDiaBloqueadoCentro(fecha: string, bloqueos: BloqueoCentroLike[] = []): boolean {
    return bloqueoCentroDelDia(fecha, bloqueos) !== null;
}

// ─── Profesional ─────────────────────────────────────────────────────────────

export function esDiaBloqueadoProfesional(fecha: string, config?: ConfigTurnosLike | null): boolean {
    const f = soloFecha(fecha);
    return (config?.diasBloqueados ?? []).some(d => soloFecha(d) === f);
}

/** Día cerrado para el profesional: cierre del centro activo o día bloqueado propio. */
export function isDiaBloqueado(fecha: string, config: ConfigTurnosLike | null | undefined, bloqueosCentro: BloqueoCentroLike[] = []): boolean {
    return esDiaBloqueadoCentro(fecha, bloqueosCentro) || esDiaBloqueadoProfesional(fecha, config);
}

/** Texto para mostrar por qué el día está cerrado, o null si no lo está. */
export function motivoDiaBloqueado(fecha: string, config: ConfigTurnosLike | null | undefined, bloqueosCentro: BloqueoCentroLike[] = []): string | null {
    const c = bloqueoCentroDelDia(fecha, bloqueosCentro);
    if (c) return c.origen === 'api' ? `feriado${c.motivo ? ` (${c.motivo})` : ''}` : `centro cerrado${c.motivo ? ` (${c.motivo})` : ''}`;
    if (esDiaBloqueadoProfesional(fecha, config)) return 'agenda del profesional bloqueada';
    return null;
}

/** Bloques de atención de esa fecha: horarios especiales de la fecha si hay, si no los semanales de ese día. */
export function bloquesDelDia(fecha: string, config?: ConfigTurnosLike | null): { horaInicio: string; horaFin: string }[] {
    const f = soloFecha(fecha);
    const especiales = (config?.horariosEspeciales ?? []).filter(h => soloFecha(h.fecha) === f);
    if (especiales.length > 0) return especiales.map(h => ({ horaInicio: h.horaInicio, horaFin: h.horaFin }));
    const dia = diaSemana(f);
    return (config?.horarios ?? [])
        .filter(h => Number(h.dia) === dia)
        .map(h => ({ horaInicio: h.horaInicio, horaFin: h.horaFin }));
}

export function duracionTurno(config?: ConfigTurnosLike | null): number {
    const d = Number(config?.duracionTurnoMinutos);
    return d > 0 ? d : DURACION_DEFAULT;
}

/** Todos los turnos (inicio/fin) que genera la agenda de ese día, sin mirar bloqueos ni ocupación. */
export function generarSlotsDelDia(fecha: string, config?: ConfigTurnosLike | null): SlotDelDia[] {
    const dur = duracionTurno(config);
    const vistos = new Set<string>();
    const slots: SlotDelDia[] = [];
    for (const b of bloquesDelDia(fecha, config)) {
        const fin = aMinutos(b.horaFin);
        for (let t = aMinutos(b.horaInicio); t + dur <= fin; t += dur) {
            const hi = aHHMM(t);
            if (vistos.has(hi)) continue;
            vistos.add(hi);
            slots.push({ horaInicio: hi, horaFin: aHHMM(t + dur) });
        }
    }
    return slots.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
}

/** Horas (HH:MM) bloqueadas puntualmente para esa fecha. */
export function slotsBloqueadosDelDia(fecha: string, config?: ConfigTurnosLike | null): string[] {
    const f = soloFecha(fecha);
    return [...new Set((config?.turnosBloqueados ?? [])
        .filter(t => soloFecha(t.fecha) === f)
        .map(t => normalizarHora(t.hora)))].sort();
}

/** Un horario está bloqueado si cae dentro de un turno bloqueado (desde su inicio hasta inicio + duración). */
export function esSlotBloqueado(fecha: string, hora: string, config?: ConfigTurnosLike | null): boolean {
    const t = aMinutos(hora);
    const dur = duracionTurno(config);
    return slotsBloqueadosDelDia(fecha, config).some(h => {
        const ini = aMinutos(h);
        return t >= ini && t < ini + dur;
    });
}

/** Saca de la lista los horarios bloqueados; si el día entero está cerrado devuelve []. */
export function filtrarSlotsBloqueados<T extends { horaInicio: string }>(
    fecha: string, slots: T[], config: ConfigTurnosLike | null | undefined, bloqueosCentro: BloqueoCentroLike[] = [],
): T[] {
    if (isDiaBloqueado(fecha, config, bloqueosCentro)) return [];
    return slots.filter(s => !esSlotBloqueado(fecha, s.horaInicio, config));
}

/** Motivo (en castellano) por el que no se puede dar un turno en ese momento, o null si se puede. */
export function motivoRechazoTurno(
    fechaTurnoIso: string, config: ConfigTurnosLike | null | undefined, bloqueosCentro: BloqueoCentroLike[] = [],
): string | null {
    const { fecha, hora } = fechaHoraArgentina(fechaTurnoIso);
    const fechaTxt = fecha.split('-').reverse().join('/');
    const motivoDia = motivoDiaBloqueado(fecha, config, bloqueosCentro);
    if (motivoDia) return `No se pueden dar turnos el ${fechaTxt}: ${motivoDia}.`;
    if (esSlotBloqueado(fecha, hora, config)) return `El horario ${hora} del ${fechaTxt} está bloqueado en la agenda del profesional.`;
    return null;
}

/** Lanza un Error con el motivo si el turno cae en un día u horario bloqueado (aplica también a sobreturnos). */
export function validarTurnoNoBloqueado(
    fechaTurnoIso: string, config: ConfigTurnosLike | null | undefined, bloqueosCentro: BloqueoCentroLike[] = [],
): void {
    const motivo = motivoRechazoTurno(fechaTurnoIso, config, bloqueosCentro);
    if (motivo) throw new Error(motivo);
}

// ─── Edición de la config ────────────────────────────────────────────────────

export function agregarDiasBloqueados(actuales: string[] = [], fechas: string[]): string[] {
    return [...new Set([...actuales.map(soloFecha), ...fechas.map(soloFecha)])].sort();
}

export function quitarDiasBloqueados(actuales: string[] = [], fechas: string[]): string[] {
    const fuera = new Set(fechas.map(soloFecha));
    return actuales.filter(d => !fuera.has(soloFecha(d)));
}

/** Reemplaza los horarios bloqueados de una fecha por `horas` (vacío = desbloquea todos los de esa fecha). */
export function reemplazarTurnosBloqueadosDelDia(
    actuales: TurnoBloqueado[] = [], fecha: string, horas: string[], motivo?: string,
): TurnoBloqueado[] {
    const f = soloFecha(fecha);
    const previos = new Map(actuales.filter(t => soloFecha(t.fecha) === f).map(t => [normalizarHora(t.hora), t]));
    const otros = actuales.filter(t => soloFecha(t.fecha) !== f);
    const nuevos: TurnoBloqueado[] = [...new Set(horas.map(normalizarHora))].sort().map(hora => {
        const previo = previos.get(hora);
        const m = motivo?.trim() || previo?.motivo;
        return m ? { fecha: f, hora, motivo: m } : { fecha: f, hora };
    });
    return [...otros, ...nuevos].sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

/** Si el turno (ISO) cae en las fechas dadas y, si se pasan horas, en alguno de esos horarios bloqueados. */
export function turnoAfectadoPorBloqueo(
    fechaTurnoIso: string, fechas: string[], horas?: string[], config?: ConfigTurnosLike | null,
): boolean {
    const { fecha, hora } = fechaHoraArgentina(fechaTurnoIso);
    if (!fechas.map(soloFecha).includes(fecha)) return false;
    if (!horas) return true;
    return esSlotBloqueado(fecha, hora, { ...(config ?? {}), turnosBloqueados: horas.map(h => ({ fecha, hora: h })) });
}
