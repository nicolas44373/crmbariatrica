import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AuthContext } from '../App';
import { api } from '../services/supabaseApi';
import { BloqueoCentro, Profesional, UserRole } from '../types';
import {
    MOTIVO_BLOQUEO_DEFAULT, fechaHoraArgentina, fechasEnRango, generarSlotsDelDia, motivoDiaBloqueado,
    slotsBloqueadosDelDia, turnoAfectadoPorBloqueo,
} from '../services/agendaBloqueos';

// Bloqueo de agenda: días o rangos (un profesional o todo el centro), horarios sueltos de un día y
// listado de bloqueos vigentes para quitarlos. Los turnos ya dados NO se cancelan: se listan para reprogramarlos.

type Tab = 'dias' | 'horarios' | 'vigentes';
const TODOS = '__todos__';
const MAX_DIAS_RANGO = 366;

interface TurnoAfectado {
    idTurno: string;
    fechaTurno: string;
    profesionalEmail: string;
    estado: string;
    paciente: string;
    telefono: string | null;
}

const hoyAR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
const fmtFecha = (f: string) => f.slice(0, 10).split('-').reverse().join('/');
const nombreProf = (p?: Profesional | null) => p ? `${p.nombres} ${p.apellido}`.trim() : '';

// Agrupa fechas consecutivas en rangos [desde, hasta].
function agruparConsecutivas(fechas: string[]): string[][] {
    const orden = [...new Set(fechas)].sort();
    const grupos: string[][] = [];
    for (const f of orden) {
        const ult = grupos[grupos.length - 1];
        const sig = ult ? fechasEnRango(ult[ult.length - 1], f) : [];
        if (ult && sig.length === 2) ult.push(f);
        else grupos.push([f]);
    }
    return grupos;
}

const fmtRango = (g: string[]) => g.length === 1 ? fmtFecha(g[0]) : `${fmtFecha(g[0])} al ${fmtFecha(g[g.length - 1])} (${g.length} días)`;
// Días sueltos o rangos: "02/01 al 06/01 (5 días), 12/01" — total al final.
const fmtSeleccion = (fechas: string[]) => {
    const grupos = agruparConsecutivas(fechas);
    if (grupos.length === 1) return fmtRango(grupos[0]);
    return `${grupos.map(g => g.length === 1 ? fmtFecha(g[0]) : `${fmtFecha(g[0])} al ${fmtFecha(g[g.length - 1])}`).join(', ')} (${fechas.length} días)`;
};

const DIAS_CORTOS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// Calendario para elegir varios días: click marca/desmarca un día; Shift+click marca todos los días entre el último
// marcado y ese. Muestra en gris los días ya bloqueados para ese profesional y en ámbar los feriados/cierres del centro.
export function CalendarioSeleccion({ seleccion, onCambio, hoy, estadoDia }: {
    seleccion: Set<string>;
    onCambio: (s: Set<string>) => void;
    hoy: string;
    estadoDia: (fecha: string) => { bloqueado?: string | null; noAtiende?: boolean };
}) {
    const [mes, setMes] = useState(() => hoy.slice(0, 7)); // 'YYYY-MM'
    const [ultimo, setUltimo] = useState<string | null>(null);
    const [anio, m] = mes.split('-').map(Number);
    const primero = new Date(Date.UTC(anio, m - 1, 1));
    const offset = (primero.getUTCDay() + 6) % 7; // semana empieza el lunes
    const diasMes = new Date(Date.UTC(anio, m, 0)).getUTCDate();
    const celdas: (string | null)[] = [...Array(offset).fill(null),
        ...Array.from({ length: diasMes }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)];
    const moverMes = (d: number) => { const x = new Date(Date.UTC(anio, m - 1 + d, 1)); setMes(x.toISOString().slice(0, 7)); };

    const click = (f: string, shift: boolean) => {
        const n = new Set(seleccion);
        if (shift && ultimo) {
            const [a, b] = ultimo < f ? [ultimo, f] : [f, ultimo];
            fechasEnRango(a, b).filter(x => x >= hoy).forEach(x => n.add(x));
        } else if (n.has(f)) n.delete(f);
        else n.add(f);
        setUltimo(f);
        onCambio(n);
    };

    return (
        <div className="border border-slate-200 rounded-xl p-3 select-none">
            <div className="flex items-center justify-between mb-2">
                <button onClick={() => moverMes(-1)} disabled={mes <= hoy.slice(0, 7)} className="px-2 py-1 rounded hover:bg-slate-100 disabled:opacity-30">‹</button>
                <span className="text-sm font-semibold text-slate-700">{MESES[m - 1]} {anio}</span>
                <button onClick={() => moverMes(1)} className="px-2 py-1 rounded hover:bg-slate-100">›</button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
                {DIAS_CORTOS.map(d => <div key={d} className="text-[11px] font-semibold text-slate-400 py-1">{d}</div>)}
                {celdas.map((f, i) => {
                    if (!f) return <div key={`v${i}`} />;
                    const pasado = f < hoy;
                    const sel = seleccion.has(f);
                    const { bloqueado, noAtiende } = estadoDia(f);
                    const cls = pasado ? 'text-slate-300 cursor-not-allowed'
                        : sel ? 'bg-red-600 text-white font-semibold'
                        : bloqueado ? 'bg-slate-200 text-slate-500 line-through'
                        : noAtiende ? 'text-slate-400 hover:bg-slate-100'
                        : 'text-slate-700 hover:bg-red-50';
                    return (
                        <button key={f} disabled={pasado} onClick={e => click(f, e.shiftKey)}
                            title={bloqueado ? `Ya bloqueado: ${bloqueado}` : noAtiende ? 'El profesional no atiende ese día' : ''}
                            className={`py-1.5 rounded-lg text-sm transition-colors ${cls}`}>
                            {Number(f.slice(8))}
                        </button>
                    );
                })}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-500">
                <span><span className="inline-block w-3 h-3 rounded bg-red-600 align-middle mr-1" />Seleccionado</span>
                <span><span className="inline-block w-3 h-3 rounded bg-slate-200 align-middle mr-1" />Ya bloqueado</span>
                <span>Shift + click: marca todos los días intermedios</span>
            </div>
        </div>
    );
}

function ListaTurnosAfectados({ turnos, equipo, titulo }: { turnos: TurnoAfectado[]; equipo: Profesional[]; titulo: string }) {
    if (turnos.length === 0) return <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">No hay turnos dados en lo que se bloquea.</p>;
    return (
        <div className="border border-amber-200 bg-amber-50/60 rounded-lg">
            <p className="px-3 py-2 text-sm font-semibold text-amber-800 border-b border-amber-200">{titulo} ({turnos.length})</p>
            <ul className="divide-y divide-amber-100 max-h-56 overflow-y-auto">
                {turnos.map(t => {
                    const { fecha, hora } = fechaHoraArgentina(t.fechaTurno);
                    const prof = equipo.find(p => p.email === t.profesionalEmail);
                    return (
                        <li key={t.idTurno} className="px-3 py-1.5 text-sm flex flex-wrap gap-x-3 gap-y-0.5 items-baseline">
                            <span className="font-medium text-slate-800">{t.paciente}</span>
                            <span className="text-slate-600">{fmtFecha(fecha)} {hora}</span>
                            <span className="text-slate-500">{nombreProf(prof) || t.profesionalEmail}</span>
                            {t.telefono
                                ? <a href={`tel:${t.telefono.replace(/[^\d+]/g, '')}`} className="text-sky-700 hover:underline">{t.telefono}</a>
                                : <span className="text-slate-400">sin teléfono</span>}
                            <span className="text-[10px] font-semibold uppercase text-slate-400">{t.estado}</span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export default function BloquearAgendaModal({ onClose, onCambio, profesionalInicial }: { onClose: () => void; onCambio?: () => void; profesionalInicial?: string }) {
    const user = useContext(AuthContext)!.user!;
    const esAdmin = user.rol === UserRole.SUPERADMIN || user.rol === UserRole.ADMINISTRATIVO;
    const hoy = hoyAR();

    const [tab, setTab] = useState<Tab>('dias');
    const [equipo, setEquipo] = useState<Profesional[]>([]);
    const [bloqueosCentro, setBloqueosCentro] = useState<BloqueoCentro[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const [guardando, setGuardando] = useState(false);

    // Profesionales con agenda. Un médico solo puede bloquear la suya.
    const cargar = useCallback(async () => {
        try {
            const [profs, bloqueos] = await Promise.all([api.getProfesionalesAdmin(), api.getBloqueosCentro()]);
            setEquipo(profs.filter(p => p.activo && ((p.config_turnos?.horarios ?? []).length > 0 || p.rol === UserRole.MEDICO)));
            setBloqueosCentro(bloqueos);
        } catch (e: any) { setError(e?.message ?? 'No se pudieron cargar los datos.'); }
    }, []);
    useEffect(() => { cargar(); }, [cargar]);

    const elegibles = useMemo(() => esAdmin ? equipo : equipo.filter(p => p.email === user.email), [equipo, esAdmin, user.email]);
    const profPorDefecto = esAdmin ? (profesionalInicial ?? '') : user.email;
    const despuesDeGuardar = async (msg: string) => { setAviso(msg); await cargar(); onCambio?.(); };

    // ─── Días / rango ────────────────────────────────────────────────────────
    const [profRango, setProfRango] = useState(profPorDefecto);
    const [desde, setDesde] = useState('');
    const [hasta, setHasta] = useState('');
    const [seleccion, setSeleccion] = useState<Set<string>>(new Set()); // días elegidos en el calendario (o por rango)
    const [motivo, setMotivo] = useState('');
    const [afectadosRango, setAfectadosRango] = useState<TurnoAfectado[] | null>(null);
    const [bloqueadoRango, setBloqueadoRango] = useState(false);

    const fechasRango = useMemo(() => [...seleccion].sort(), [seleccion]);
    const esTodos = profRango === TODOS;
    const configRango = useMemo(() => equipo.find(p => p.email === profRango)?.config_turnos ?? null, [equipo, profRango]);
    const cambiarSeleccion = (s: Set<string>) => { setSeleccion(s); setBloqueadoRango(false); setAviso(null); };
    // "Desde / Hasta" agrega ese rango a los días marcados en el calendario.
    const agregarRango = () => {
        if (!desde) return;
        const n = new Set(seleccion);
        fechasEnRango(desde, hasta || desde).filter(f => f >= hoy).forEach(f => n.add(f));
        cambiarSeleccion(n); setDesde(''); setHasta('');
    };
    const estadoDia = useCallback((f: string) => {
        const bloqueado = profRango && !esTodos ? motivoDiaBloqueado(f, configRango, bloqueosCentro) : motivoDiaBloqueado(f, null, bloqueosCentro);
        const horarios = (configRango?.horarios ?? []) as { dia: number }[];
        const noAtiende = !!profRango && !esTodos && horarios.length > 0 && !horarios.some(h => Number(h.dia) === new Date(`${f}T12:00:00Z`).getUTCDay());
        return { bloqueado, noAtiende };
    }, [profRango, esTodos, configRango, bloqueosCentro]);

    useEffect(() => {
        setAfectadosRango(null);
        if (!profRango || fechasRango.length === 0 || fechasRango.length > MAX_DIAS_RANGO) return;
        let vivo = true;
        const elegidos = new Set(fechasRango);
        api.getTurnosEnRango(fechasRango[0], fechasRango[fechasRango.length - 1], esTodos ? null : profRango)
            .then(t => { if (vivo) setAfectadosRango(t.filter(x => elegidos.has(fechaHoraArgentina(x.fechaTurno).fecha))); })
            .catch(e => { if (vivo) setError(e?.message ?? 'No se pudieron buscar los turnos de esos días.'); });
        return () => { vivo = false; };
    }, [profRango, fechasRango, esTodos]);

    const confirmarRango = async () => {
        if (!profRango || fechasRango.length === 0) return;
        if (fechasRango.length > MAX_DIAS_RANGO) { setError(`No se pueden bloquear más de ${MAX_DIAS_RANGO} días juntos.`); return; }
        const quien = esTodos ? 'todos los profesionales (centro cerrado)' : nombreProf(equipo.find(p => p.email === profRango));
        const n = afectadosRango?.length ?? 0;
        if (!window.confirm(`¿Bloquear ${fmtSeleccion(fechasRango)} para ${quien}?${n ? `\n\nHay ${n} turno(s) dados que NO se cancelan: vas a tener que reprogramarlos a mano.` : ''}`)) return;
        setGuardando(true); setError(null); setAviso(null);
        try {
            if (esTodos) {
                const r = await api.bloquearCentroFechas(fechasRango, motivo.trim() || MOTIVO_BLOQUEO_DEFAULT);
                await despuesDeGuardar(`Centro cerrado: ${r.bloqueadas} día(s) bloqueado(s)${r.feriados ? ` · ${r.feriados} ya era(n) feriado y se dejó como estaba` : ''}.`);
            } else {
                await api.setDiasBloqueadosProfesional(profRango, fechasRango, true);
                await despuesDeGuardar(`Agenda bloqueada: ${fmtSeleccion(fechasRango)}.`);
            }
            setBloqueadoRango(true);
        } catch (e: any) { setError(e?.message ?? 'No se pudo bloquear.'); }
        finally { setGuardando(false); }
    };

    // ─── Horarios de un día ──────────────────────────────────────────────────
    const [profSlot, setProfSlot] = useState(profPorDefecto);
    const [fechaSlot, setFechaSlot] = useState('');
    const [motivoSlot, setMotivoSlot] = useState('');
    const [horasSel, setHorasSel] = useState<Set<string>>(new Set());
    const [turnosDia, setTurnosDia] = useState<TurnoAfectado[]>([]);
    const [guardadoSlot, setGuardadoSlot] = useState(false);

    const configSlot = useMemo(() => equipo.find(p => p.email === profSlot)?.config_turnos ?? null, [equipo, profSlot]);
    const slotsDia = useMemo(() => fechaSlot && configSlot ? generarSlotsDelDia(fechaSlot, configSlot) : [], [fechaSlot, configSlot]);
    const motivoCierreDia = useMemo(() => fechaSlot && profSlot ? motivoDiaBloqueado(fechaSlot, configSlot, bloqueosCentro) : null, [fechaSlot, profSlot, configSlot, bloqueosCentro]);

    useEffect(() => {
        setHorasSel(new Set(fechaSlot && configSlot ? slotsBloqueadosDelDia(fechaSlot, configSlot) : []));
    }, [fechaSlot, configSlot]);
    useEffect(() => { setGuardadoSlot(false); }, [fechaSlot, profSlot]);

    useEffect(() => {
        setTurnosDia([]);
        if (!profSlot || !fechaSlot) return;
        let vivo = true;
        api.getTurnosEnRango(fechaSlot, fechaSlot, profSlot)
            .then(t => { if (vivo) setTurnosDia(t); })
            .catch(e => { if (vivo) setError(e?.message ?? 'No se pudieron buscar los turnos del día.'); });
        return () => { vivo = false; };
    }, [profSlot, fechaSlot]);

    const afectadosSlot = useMemo(
        () => fechaSlot ? turnosDia.filter(t => turnoAfectadoPorBloqueo(t.fechaTurno, [fechaSlot], [...horasSel], configSlot)) : [],
        [turnosDia, fechaSlot, horasSel, configSlot],
    );

    const toggleHora = (h: string) => {
        setGuardadoSlot(false);
        setHorasSel(prev => { const n = new Set(prev); n.has(h) ? n.delete(h) : n.add(h); return n; });
    };

    const guardarSlots = async () => {
        if (!profSlot || !fechaSlot) return;
        setGuardando(true); setError(null); setAviso(null);
        try {
            await api.setTurnosBloqueadosDia(profSlot, fechaSlot, [...horasSel], motivoSlot.trim() || undefined);
            setGuardadoSlot(true);
            await despuesDeGuardar(horasSel.size
                ? `Horarios bloqueados el ${fmtFecha(fechaSlot)}: ${[...horasSel].sort().join(', ')}.`
                : `Se desbloquearon los horarios del ${fmtFecha(fechaSlot)}.`);
        } catch (e: any) { setError(e?.message ?? 'No se pudieron guardar los horarios.'); }
        finally { setGuardando(false); }
    };

    // ─── Bloqueos vigentes ───────────────────────────────────────────────────
    const gruposCentro = useMemo(() => {
        // Feriados automáticos y anulados van de a uno; los cierres manuales consecutivos con el mismo motivo se agrupan.
        const grupos: { fechas: string[]; motivo: string | null; origen: string | null }[] = [];
        for (const b of bloqueosCentro) {
            const ult = grupos[grupos.length - 1];
            const manual = b.origen !== 'api' && b.origen !== 'anulado';
            if (ult && manual && ult.origen === b.origen && ult.motivo === b.motivo
                && fechasEnRango(ult.fechas[ult.fechas.length - 1], b.fecha).length === 2) ult.fechas.push(b.fecha);
            else grupos.push({ fechas: [b.fecha], motivo: b.motivo, origen: b.origen });
        }
        return grupos;
    }, [bloqueosCentro]);

    const diasPorProf = useMemo(() => elegibles.flatMap(p =>
        agruparConsecutivas(((p.config_turnos?.diasBloqueados ?? []) as string[]).map(d => d.slice(0, 10)).filter(d => d >= hoy))
            .map(g => ({ prof: p, fechas: g }))),
        [elegibles, hoy]);

    const horariosPorProf = useMemo(() => elegibles.flatMap(p => {
        const porFecha = new Map<string, string[]>();
        ((p.config_turnos?.turnosBloqueados ?? []) as { fecha: string; hora: string }[])
            .filter(t => t.fecha >= hoy)
            .forEach(t => porFecha.set(t.fecha, [...(porFecha.get(t.fecha) ?? []), t.hora]));
        return [...porFecha.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, horas]) => ({ prof: p, fecha, horas: horas.sort() }));
    }), [elegibles, hoy]);

    const ejecutar = async (accion: () => Promise<void>, msg: string) => {
        setGuardando(true); setError(null); setAviso(null);
        try { await accion(); await despuesDeGuardar(msg); }
        catch (e: any) { setError(e?.message ?? 'No se pudo guardar.'); }
        finally { setGuardando(false); }
    };

    const quitarCentro = (g: { fechas: string[]; motivo: string | null; origen: string | null }) => {
        if (g.origen === 'api' && !window.confirm(`¿Se atiende el ${fmtFecha(g.fechas[0])} (${g.motivo || 'feriado'})? Se van a poder dar turnos ese día y el bot también los va a ofrecer.`)) return;
        ejecutar(() => api.desbloquearCentroFechas(g.fechas), g.origen === 'api' ? `El ${fmtFecha(g.fechas[0])} se atiende igual.` : `Se quitó el cierre: ${fmtRango(g.fechas)}.`);
    };

    // ─── Render ──────────────────────────────────────────────────────────────
    const inputCls = 'text-sm rounded-lg border border-slate-300 px-2.5 py-1.5';
    const tabCls = (t: Tab) => `px-3 py-1.5 text-sm font-medium rounded-md ${tab === t ? 'bg-white shadow-sm text-slate-800' : 'text-slate-600 hover:text-slate-800'}`;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50" onClick={onClose}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl m-4 flex flex-col max-h-[90vh]" onClick={e => e.stopPropagation()}>
                <div className="p-5 border-b bg-slate-50 rounded-t-2xl flex items-start justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-bold text-slate-800">Bloquear agenda</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            En lo bloqueado no se pueden dar turnos ni sobreturnos (ni desde el CRM ni desde el bot). Los turnos ya dados no se cancelan: se listan para que los reprogrames.
                        </p>
                    </div>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-2xl font-bold leading-none">&times;</button>
                </div>

                <div className="px-5 pt-4">
                    <div className="inline-flex gap-1 rounded-lg bg-slate-100 p-1">
                        <button className={tabCls('dias')} onClick={() => setTab('dias')}>Días / rango</button>
                        <button className={tabCls('horarios')} onClick={() => setTab('horarios')}>Horarios de un día</button>
                        <button className={tabCls('vigentes')} onClick={() => setTab('vigentes')}>Bloqueos vigentes</button>
                    </div>
                </div>

                <div className="p-5 flex-grow overflow-y-auto space-y-4">
                    {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
                    {aviso && <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{aviso}</p>}

                    {tab === 'dias' && (
                        <div className="space-y-4">
                            <p className="text-sm text-slate-500">Bloquea días completos. Marcá en el calendario todos los días que quieras (Shift + click para marcar un tramo) o cargá un rango con Desde/Hasta, y bloqueá todo junto.</p>
                            <label className="block text-sm text-slate-700">Profesional
                                <select value={profRango} onChange={e => { setProfRango(e.target.value); setBloqueadoRango(false); }} className={`${inputCls} w-full mt-1`} disabled={!esAdmin}>
                                    {esAdmin && <option value="">Elegí un profesional…</option>}
                                    {esAdmin && <option value={TODOS}>Todos los profesionales (cierra el centro)</option>}
                                    {elegibles.map(p => <option key={p.email} value={p.email}>{nombreProf(p)}</option>)}
                                </select>
                            </label>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                                <CalendarioSeleccion seleccion={seleccion} onCambio={cambiarSeleccion} hoy={hoy} estadoDia={estadoDia} />
                                <div className="space-y-3">
                                    <div className="flex items-end gap-2">
                                        <label className="text-sm text-slate-700 flex-1">Desde
                                            <input type="date" value={desde} min={hoy} onChange={e => setDesde(e.target.value)} className={`${inputCls} w-full mt-1`} />
                                        </label>
                                        <label className="text-sm text-slate-700 flex-1">Hasta
                                            <input type="date" value={hasta} min={desde || hoy} onChange={e => setHasta(e.target.value)} className={`${inputCls} w-full mt-1`} />
                                        </label>
                                        <button onClick={agregarRango} disabled={!desde} className="text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-lg px-3 py-1.5">Agregar</button>
                                    </div>
                                    {esTodos && (
                                        <label className="block text-sm text-slate-700">Motivo
                                            <input type="text" value={motivo} onChange={e => setMotivo(e.target.value)} placeholder={MOTIVO_BLOQUEO_DEFAULT} className={`${inputCls} w-full mt-1`} />
                                        </label>
                                    )}
                                    {fechasRango.length > 0 ? (
                                        <div className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                                            <p>Días marcados: <span className="font-semibold">{fmtSeleccion(fechasRango)}</span>{esTodos && ' · para todos los profesionales'}</p>
                                            {fechasRango.length > MAX_DIAS_RANGO && <p className="text-red-600">El máximo es {MAX_DIAS_RANGO} días.</p>}
                                            <button onClick={() => cambiarSeleccion(new Set())} className="text-xs text-sky-700 hover:underline mt-1">Limpiar selección</button>
                                        </div>
                                    ) : <p className="text-sm text-slate-400">Todavía no marcaste ningún día.</p>}
                                </div>
                            </div>
                            {afectadosRango && (
                                <ListaTurnosAfectados turnos={afectadosRango} equipo={equipo}
                                    titulo={bloqueadoRango ? 'Turnos a reprogramar a mano' : 'Turnos ya dados en esos días (no se cancelan)'} />
                            )}
                            <div className="flex justify-end">
                                <button onClick={confirmarRango} disabled={guardando || !profRango || fechasRango.length === 0 || fechasRango.length > MAX_DIAS_RANGO || bloqueadoRango}
                                    className="text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 px-4 py-2 rounded-lg">
                                    {guardando ? 'Guardando…' : bloqueadoRango ? 'Bloqueado ✓' : fechasRango.length > 1 ? `Bloquear ${fechasRango.length} días` : 'Bloquear'}
                                </button>
                            </div>
                        </div>
                    )}

                    {tab === 'horarios' && (
                        <div className="space-y-4">
                            <p className="text-sm text-slate-500">Elegí el profesional y el día, y marcá los horarios que no se dan.</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <label className="text-sm text-slate-700">Profesional
                                    <select value={profSlot} onChange={e => setProfSlot(e.target.value)} className={`${inputCls} w-full mt-1`} disabled={!esAdmin}>
                                        {esAdmin && <option value="">Elegí un profesional…</option>}
                                        {elegibles.map(p => <option key={p.email} value={p.email}>{nombreProf(p)}</option>)}
                                    </select>
                                </label>
                                <label className="text-sm text-slate-700">Día
                                    <input type="date" value={fechaSlot} min={hoy} onChange={e => setFechaSlot(e.target.value)} className={`${inputCls} w-full mt-1`} />
                                </label>
                                <label className="text-sm text-slate-700 sm:col-span-2">Motivo (opcional)
                                    <input type="text" value={motivoSlot} onChange={e => setMotivoSlot(e.target.value)} placeholder="Ej: cirugía, reunión" className={`${inputCls} w-full mt-1`} />
                                </label>
                            </div>
                            {profSlot && fechaSlot && (
                                <>
                                    {motivoCierreDia && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Ese día ya está cerrado entero: {motivoCierreDia}.</p>}
                                    {slotsDia.length === 0
                                        ? <p className="text-sm text-slate-400">El profesional no tiene horarios de atención ese día.</p>
                                        : (
                                            <div>
                                                <div className="flex items-center justify-between mb-2">
                                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Horarios ({horasSel.size} bloqueado{horasSel.size === 1 ? '' : 's'})</p>
                                                    <div className="flex gap-3 text-xs">
                                                        <button onClick={() => { setGuardadoSlot(false); setHorasSel(new Set(slotsDia.map(s => s.horaInicio))); }} className="text-sky-700 hover:underline">Bloquear todos</button>
                                                        <button onClick={() => { setGuardadoSlot(false); setHorasSel(new Set()); }} className="text-sky-700 hover:underline">Ninguno</button>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                                    {slotsDia.map(s => {
                                                        const on = horasSel.has(s.horaInicio);
                                                        return (
                                                            <button key={s.horaInicio} onClick={() => toggleHora(s.horaInicio)}
                                                                className={`py-1.5 rounded-lg text-sm font-semibold border transition-colors ${on ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'}`}
                                                                title={on ? 'Bloqueado (click para liberar)' : 'Libre (click para bloquear)'}>
                                                                {s.horaInicio}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    <ListaTurnosAfectados turnos={afectadosSlot} equipo={equipo}
                                        titulo={guardadoSlot ? 'Turnos a reprogramar a mano' : 'Turnos ya dados en los horarios marcados (no se cancelan)'} />
                                    <div className="flex justify-end">
                                        <button onClick={guardarSlots} disabled={guardando || slotsDia.length === 0}
                                            className="text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 px-4 py-2 rounded-lg">
                                            {guardando ? 'Guardando…' : 'Guardar horarios bloqueados'}
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {tab === 'vigentes' && (
                        <div className="space-y-5">
                            <section>
                                <h3 className="font-semibold text-slate-800 text-sm mb-1">Centro cerrado y feriados (todos los profesionales)</h3>
                                {!esAdmin && <p className="text-xs text-slate-400 mb-1">Solo secretaría puede cambiar estos cierres.</p>}
                                <ul className="divide-y divide-slate-100">
                                    {gruposCentro.length === 0 && <li className="text-sm text-slate-400 py-2">No hay cierres próximos.</li>}
                                    {gruposCentro.map(g => {
                                        const anulado = g.origen === 'anulado';
                                        return (
                                            <li key={g.fechas[0]} className="flex items-center justify-between py-2 gap-3">
                                                <div className={`min-w-0 text-sm ${anulado ? 'opacity-60' : ''}`}>
                                                    <span className={`font-medium text-slate-700 ${anulado ? 'line-through' : ''}`}>{fmtRango(g.fechas)}</span>
                                                    <span className="text-slate-500"> · {g.motivo || 'Sin motivo'}</span>
                                                    {g.origen === 'api' && <span className="ml-2 text-[10px] font-semibold bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">feriado</span>}
                                                    {anulado && <span className="ml-2 text-[10px] font-semibold bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">se atiende</span>}
                                                </div>
                                                {esAdmin && (anulado
                                                    ? <button disabled={guardando} onClick={() => ejecutar(() => api.restaurarFeriado(g.fechas[0]), `El ${fmtFecha(g.fechas[0])} vuelve a estar cerrado por feriado.`)} className="text-xs text-sky-700 hover:underline flex-shrink-0 disabled:opacity-50">Volver a cerrar</button>
                                                    : <button disabled={guardando} onClick={() => quitarCentro(g)} className="text-xs text-red-600 hover:underline flex-shrink-0 disabled:opacity-50">{g.origen === 'api' ? 'Se atiende igual' : 'Quitar'}</button>)}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>

                            <section>
                                <h3 className="font-semibold text-slate-800 text-sm mb-1">Días bloqueados por profesional</h3>
                                <ul className="divide-y divide-slate-100">
                                    {diasPorProf.length === 0 && <li className="text-sm text-slate-400 py-2">No hay días bloqueados próximos.</li>}
                                    {diasPorProf.map(d => (
                                        <li key={`${d.prof.email}:${d.fechas[0]}`} className="flex items-center justify-between py-2 gap-3">
                                            <span className="text-sm text-slate-700"><span className="font-medium">{fmtRango(d.fechas)}</span> · {nombreProf(d.prof)}</span>
                                            <button disabled={guardando} onClick={() => ejecutar(() => api.setDiasBloqueadosProfesional(d.prof.email, d.fechas, false), `Se desbloqueó ${fmtRango(d.fechas)} de ${nombreProf(d.prof)}.`)}
                                                className="text-xs text-red-600 hover:underline flex-shrink-0 disabled:opacity-50">Quitar</button>
                                        </li>
                                    ))}
                                </ul>
                            </section>

                            <section>
                                <h3 className="font-semibold text-slate-800 text-sm mb-1">Horarios bloqueados</h3>
                                <ul className="divide-y divide-slate-100">
                                    {horariosPorProf.length === 0 && <li className="text-sm text-slate-400 py-2">No hay horarios bloqueados próximos.</li>}
                                    {horariosPorProf.map(h => (
                                        <li key={`${h.prof.email}:${h.fecha}`} className="flex items-center justify-between py-2 gap-3">
                                            <span className="text-sm text-slate-700"><span className="font-medium">{fmtFecha(h.fecha)}</span> {h.horas.join(', ')} · {nombreProf(h.prof)}</span>
                                            <div className="flex gap-3 flex-shrink-0">
                                                <button onClick={() => { setProfSlot(h.prof.email); setFechaSlot(h.fecha); setTab('horarios'); }} className="text-xs text-sky-700 hover:underline">Editar</button>
                                                <button disabled={guardando} onClick={() => ejecutar(() => api.setTurnosBloqueadosDia(h.prof.email, h.fecha, []), `Se desbloquearon los horarios del ${fmtFecha(h.fecha)} de ${nombreProf(h.prof)}.`)}
                                                    className="text-xs text-red-600 hover:underline disabled:opacity-50">Quitar</button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        </div>
                    )}
                </div>

                <div className="p-4 border-t bg-slate-50 rounded-b-2xl flex justify-end">
                    <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-200 rounded-lg">Cerrar</button>
                </div>
            </div>
        </div>
    );
}
