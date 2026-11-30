import React, { useState, useEffect, useCallback } from 'react';
import { Profesional, UserRole } from '../types';
import { api } from '../services/mockApi';

// ─── Types ────────────────────────────────────────────────────────────────────

interface HorarioBloque {
    id: string;
    dia: number;
    horaInicio: string;
    horaFin: string;
}

interface ConfigTurnos {
    horarios: HorarioBloque[];
    diasBloqueados: string[];
    horariosEspeciales: any[];
    duracionTurnoMinutos: number;
}

interface ProfesionalForm {
    email: string;
    nombres: string;
    apellido: string;
    rol: UserRole;
    especialidad: string;
    matricula: string;
    telefono: string;
    activo: boolean;
    config_turnos: ConfigTurnos;
    password?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DIAS = [
    { num: 1, label: 'Lunes',     short: 'Lun' },
    { num: 2, label: 'Martes',    short: 'Mar' },
    { num: 3, label: 'Miércoles', short: 'Mié' },
    { num: 4, label: 'Jueves',    short: 'Jue' },
    { num: 5, label: 'Viernes',   short: 'Vie' },
    { num: 6, label: 'Sábado',    short: 'Sáb' },
    { num: 0, label: 'Domingo',   short: 'Dom' },
];

const DURACIONES = [10, 15, 20, 30, 45, 60, 90];

const defaultConfig = (): ConfigTurnos => ({
    horarios: [],
    diasBloqueados: [],
    horariosEspeciales: [],
    duracionTurnoMinutos: 20,
});

const defaultForm = (): ProfesionalForm => ({
    email: '',
    nombres: '',
    apellido: '',
    rol: UserRole.MEDICO,
    especialidad: '',
    matricula: '',
    telefono: '',
    activo: true,
    config_turnos: defaultConfig(),
    password: '',
});

// ─── Icons ────────────────────────────────────────────────────────────────────

const PlusIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
    </svg>
);

const TrashIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.124-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.077-2.09.921-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
    </svg>
);

const PencilIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Z" />
    </svg>
);

const UserIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
    </svg>
);

const CalendarIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0h18" />
    </svg>
);

// ─── Delete Confirmation Dialog ───────────────────────────────────────────────

const DeleteConfirmDialog = ({
    prof,
    onConfirm,
    onCancel,
    isDeleting,
}: {
    prof: Profesional;
    onConfirm: () => void;
    onCancel: () => void;
    isDeleting: boolean;
}) => (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60]">
        <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md mx-4">
            <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                    <TrashIcon className="w-5 h-5 text-red-600" />
                </div>
                <div>
                    <h3 className="text-base font-bold text-slate-800">Eliminar profesional</h3>
                    <p className="text-sm text-slate-500">Esta acción no se puede deshacer.</p>
                </div>
            </div>
            <p className="text-sm text-slate-700 bg-slate-50 rounded-lg p-3 border mb-5">
                ¿Está seguro que desea eliminar a{' '}
                <span className="font-semibold">{prof.apellido}, {prof.nombres}</span>
                {' '}del sistema? Se perderán sus datos de configuración y horarios.
            </p>
            <div className="flex gap-3 justify-end">
                <button
                    onClick={onCancel}
                    disabled={isDeleting}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                >
                    Cancelar
                </button>
                <button
                    onClick={onConfirm}
                    disabled={isDeleting}
                    className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:bg-red-300 flex items-center gap-2"
                >
                    {isDeleting ? (
                        <>
                            <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                            </svg>
                            Eliminando...
                        </>
                    ) : (
                        <>
                            <TrashIcon className="w-4 h-4" />
                            Sí, eliminar
                        </>
                    )}
                </button>
            </div>
        </div>
    </div>
);

// ─── Schedule Builder Sub-component ──────────────────────────────────────────

const ScheduleBuilder = ({
    config,
    onChange,
}: {
    config: ConfigTurnos;
    onChange: (config: ConfigTurnos) => void;
}) => {
    const addBloque = (dia: number) => {
        const newBloque: HorarioBloque = {
            id: `bloque-${Date.now()}`,
            dia,
            horaInicio: '09:00',
            horaFin: '13:00',
        };
        onChange({ ...config, horarios: [...config.horarios, newBloque] });
    };

    const removeBloque = (id: string) => {
        onChange({ ...config, horarios: config.horarios.filter(h => h.id !== id) });
    };

    const updateBloque = (id: string, field: 'horaInicio' | 'horaFin', value: string) => {
        onChange({
            ...config,
            horarios: config.horarios.map(h => h.id === id ? { ...h, [field]: value } : h),
        });
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 bg-indigo-50 rounded-lg border border-indigo-100">
                <CalendarIcon />
                <label className="text-sm font-semibold text-indigo-800 whitespace-nowrap">
                    Duración por turno:
                </label>
                <div className="flex flex-wrap gap-2">
                    {DURACIONES.map(min => (
                        <button
                            key={min}
                            type="button"
                            onClick={() => onChange({ ...config, duracionTurnoMinutos: min })}
                            className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                                config.duracionTurnoMinutos === min
                                    ? 'bg-indigo-600 text-white shadow'
                                    : 'bg-white text-slate-600 border border-slate-300 hover:border-indigo-400'
                            }`}
                        >
                            {min} min
                        </button>
                    ))}
                </div>
            </div>

            <div className="space-y-3">
                {DIAS.map(dia => {
                    const bloques = config.horarios.filter(h => h.dia === dia.num);
                    const isActive = bloques.length > 0;

                    return (
                        <div
                            key={dia.num}
                            className={`rounded-lg border transition-colors ${
                                isActive ? 'border-green-300 bg-green-50' : 'border-slate-200 bg-slate-50'
                            }`}
                        >
                            <div className="flex items-center justify-between px-3 py-2">
                                <div className="flex items-center gap-2">
                                    <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-green-500' : 'bg-slate-300'}`} />
                                    <span className={`text-sm font-semibold w-24 ${isActive ? 'text-green-800' : 'text-slate-500'}`}>
                                        {dia.label}
                                    </span>
                                    {!isActive && <span className="text-xs text-slate-400">Sin turnos</span>}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => addBloque(dia.num)}
                                    className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-indigo-700 bg-indigo-100 rounded-md hover:bg-indigo-200 transition-colors"
                                >
                                    <PlusIcon />
                                    Agregar bloque
                                </button>
                            </div>

                            {bloques.length > 0 && (
                                <div className="px-3 pb-3 space-y-2">
                                    {bloques.map(bloque => (
                                        <div key={bloque.id} className="flex items-center gap-2 bg-white rounded-md p-2 border border-green-200 shadow-sm">
                                            <span className="text-xs text-slate-500 w-6">De</span>
                                            <input
                                                type="time"
                                                value={bloque.horaInicio}
                                                onChange={e => updateBloque(bloque.id, 'horaInicio', e.target.value)}
                                                className="rounded border-slate-300 text-sm py-1 px-2 focus:ring-indigo-500 focus:border-indigo-500"
                                            />
                                            <span className="text-xs text-slate-500">a</span>
                                            <input
                                                type="time"
                                                value={bloque.horaFin}
                                                onChange={e => updateBloque(bloque.id, 'horaFin', e.target.value)}
                                                className="rounded border-slate-300 text-sm py-1 px-2 focus:ring-indigo-500 focus:border-indigo-500"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => removeBloque(bloque.id)}
                                                className="ml-auto p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                            >
                                                <TrashIcon />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

// ─── Professional Form ────────────────────────────────────────────────────────

const ProfesionalFormPanel = ({
    initial,
    isNew,
    onSave,
    onCancel,
}: {
    key?: React.Key;
    initial: ProfesionalForm;
    isNew: boolean;
    onSave: (data: ProfesionalForm) => Promise<void>;
    onCancel: () => void;
}) => {
    const [form, setForm] = useState<ProfesionalForm>(initial);
    const [activeTab, setActiveTab] = useState<'datos' | 'horarios'>('datos');
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const set = (field: keyof ProfesionalForm, value: any) =>
        setForm(prev => ({ ...prev, [field]: value }));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.email || !form.nombres || !form.apellido) {
            setError('Email, Nombres y Apellido son requeridos.');
            return;
        }
        if (!form.email.includes('@')) {
            setError('Por favor ingrese un email válido.');
            return;
        }
        if (isNew && (!form.password || form.password.length < 8)) {
            setError('La contraseña inicial debe tener al menos 8 caracteres.');
            return;
        }
        setError(null);
        setIsSaving(true);
        try {
            await onSave(form);
        } catch (err: any) {
            setError(err.message || 'Ocurrió un error al guardar.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col h-full">
            <div className="border-b border-slate-200 px-6">
                <nav className="-mb-px flex gap-6">
                    {([
                        { id: 'datos',    label: 'Datos del Profesional' },
                        ...(form.rol === UserRole.MEDICO ? [{ id: 'horarios', label: 'Días y Horarios' }] : []),
                    ] as const).map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id as 'datos' | 'horarios')}
                            className={`py-3 text-sm font-medium border-b-2 transition-colors ${
                                activeTab === tab.id
                                    ? 'border-indigo-500 text-indigo-600'
                                    : 'border-transparent text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </nav>
            </div>

            <div className="flex-grow overflow-y-auto p-6">
                {activeTab === 'datos' && (
                    <div className="space-y-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">Apellido *</label>
                                <input
                                    type="text"
                                    value={form.apellido}
                                    onChange={e => set('apellido', e.target.value)}
                                    required
                                    className="w-full rounded-md border-slate-300 shadow-sm text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">Nombres *</label>
                                <input
                                    type="text"
                                    value={form.nombres}
                                    onChange={e => set('nombres', e.target.value)}
                                    required
                                    className="w-full rounded-md border-slate-300 shadow-sm text-sm"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">Email (se usa como ID de login) *</label>
                            <input
                                type="email"
                                value={form.email}
                                onChange={e => set('email', e.target.value)}
                                disabled={!isNew}
                                required
                                className={`w-full rounded-md border-slate-300 shadow-sm text-sm ${
                                    !isNew ? 'bg-slate-100 cursor-not-allowed' : ''
                                }`}
                            />
                            {!isNew && (
                                <p className="text-xs text-slate-400 mt-1">El email no puede modificarse.</p>
                            )}
                        </div>

                        {isNew && (
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">Contraseña inicial *</label>
                                <input
                                    type="password"
                                    value={form.password || ''}
                                    onChange={e => set('password', e.target.value)}
                                    required
                                    minLength={8}
                                    placeholder="Mínimo 8 caracteres"
                                    className="w-full rounded-md border-slate-300 shadow-sm text-sm"
                                />
                                <p className="text-xs text-slate-400 mt-1">El profesional usará esta contraseña para ingresar por primera vez. Podrá cambiarla luego.</p>
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">Rol</label>
                                <select
                                    value={form.rol}
                                    onChange={e => set('rol', e.target.value as UserRole)}
                                    className="w-full rounded-md border-slate-300 shadow-sm text-sm"
                                >
                                    <option value={UserRole.MEDICO}>Médico / Profesional</option>
                                    <option value={UserRole.ADMINISTRATIVO}>Administrativo</option>
                                </select>
                            </div>
                            {form.rol === UserRole.MEDICO && (
                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Especialidad</label>
                                    <input
                                        type="text"
                                        value={form.especialidad}
                                        onChange={e => set('especialidad', e.target.value)}
                                        placeholder="Ej: Cirugía Bariátrica"
                                        className="w-full rounded-md border-slate-300 shadow-sm text-sm"
                                    />
                                </div>
                            )}
                        </div>

                        {form.rol === UserRole.MEDICO && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Matrícula</label>
                                    <input
                                        type="text"
                                        value={form.matricula}
                                        onChange={e => set('matricula', e.target.value)}
                                        placeholder="Ej: MP-12345"
                                        className="w-full rounded-md border-slate-300 shadow-sm text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Teléfono</label>
                                    <input
                                        type="tel"
                                        value={form.telefono}
                                        onChange={e => set('telefono', e.target.value)}
                                        className="w-full rounded-md border-slate-300 shadow-sm text-sm"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border">
                            <label className="relative inline-flex items-center cursor-pointer">
                                <input
                                    type="checkbox"
                                    className="sr-only peer"
                                    checked={form.activo}
                                    onChange={e => set('activo', e.target.checked)}
                                />
                                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
                            </label>
                            <div>
                                <p className="text-sm font-semibold text-slate-700">
                                    Profesional {form.activo ? 'Activo' : 'Inactivo'}
                                </p>
                                <p className="text-xs text-slate-500">
                                    {form.activo
                                        ? 'Aparece en la agenda y puede recibir turnos.'
                                        : 'No aparece en la agenda ni recibe turnos.'}
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'horarios' && (
                    <div className="space-y-4">
                        <div className="p-3 bg-amber-50 border-l-4 border-amber-400 rounded-r-lg text-sm text-amber-800">
                            <p className="font-semibold">¿Cómo funciona?</p>
                            <p className="text-xs mt-1">
                                Activá los días de atención agregando bloques de horario. Podés tener múltiples bloques por día (ej: mañana y tarde). La duración de turno se aplica a todos los días.
                            </p>
                        </div>
                        <ScheduleBuilder
                            config={form.config_turnos}
                            onChange={newConfig => set('config_turnos', newConfig)}
                        />
                    </div>
                )}
            </div>

            {error && (
                <div className="px-6 py-2 bg-red-50 border-t border-red-200">
                    <p className="text-sm text-red-600">{error}</p>
                </div>
            )}
            <div className="px-6 py-4 bg-slate-50 border-t flex justify-between items-center">
                <div className="text-xs text-slate-400">
                    {form.rol === UserRole.MEDICO && (
                        form.config_turnos.horarios.length === 0
                            ? 'Sin días de atención configurados'
                            : `${[...new Set(form.config_turnos.horarios.map(h => h.dia))].length} día(s) activo(s) · ${form.config_turnos.duracionTurnoMinutos} min/turno`
                    )}
                </div>
                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={isSaving}
                        className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:bg-indigo-300 shadow-sm"
                    >
                        {isSaving ? 'Guardando...' : isNew ? 'Crear Profesional' : 'Guardar Cambios'}
                    </button>
                </div>
            </div>
        </form>
    );
};

// ─── Profesional Card ─────────────────────────────────────────────────────────

const ProfesionalCard = ({
    prof,
    isSelected,
    onSelect,
    onDelete,
}: {
    key?: React.Key;
    prof: Profesional;
    isSelected: boolean;
    onSelect: () => void;
    onDelete: (e: React.MouseEvent) => void;
}) => {
    const config = prof.config_turnos as ConfigTurnos | null;
    const diasActivos = config?.horarios
        ? [...new Set(config.horarios.map(h => h.dia))].length
        : 0;

    return (
        <div className={`w-full text-left rounded-lg border transition-all ${
            isSelected
                ? 'bg-indigo-50 border-indigo-300 shadow-sm'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
        }`}>
            <button onClick={onSelect} className="w-full text-left p-3">
                <div className="flex items-start gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                        prof.activo ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-400'
                    }`}>
                        <UserIcon />
                    </div>
                    <div className="min-w-0 flex-grow">
                        <p className={`font-semibold text-sm truncate ${isSelected ? 'text-indigo-900' : 'text-slate-800'}`}>
                            {prof.apellido}, {prof.nombres}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{prof.especialidad || prof.rol}</p>
                        <div className="flex items-center gap-2 mt-1">
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium ${
                                prof.activo ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                            }`}>
                                {prof.activo ? 'Activo' : 'Inactivo'}
                            </span>
                            {diasActivos > 0 && (
                                <span className="text-xs text-slate-400">
                                    {diasActivos} día{diasActivos !== 1 ? 's' : ''} · {config?.duracionTurnoMinutos}min
                                </span>
                            )}
                        </div>
                    </div>
                    <div className={`flex-shrink-0 text-slate-400 ${isSelected ? 'text-indigo-400' : ''}`}>
                        <PencilIcon />
                    </div>
                </div>
            </button>

            {/* Delete button — outside the main select button to avoid event bubbling */}
            <div className="px-3 pb-2 flex justify-end border-t border-slate-100 pt-1.5">
                <button
                    onClick={onDelete}
                    title="Eliminar profesional"
                    className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                >
                    <TrashIcon className="w-3.5 h-3.5" />
                    Eliminar
                </button>
            </div>
        </div>
    );
};

// ─── Helper functions ─────────────────────────────────────────────────────────

const parseConfigTurnos = (raw: any): ConfigTurnos => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultConfig();
    return {
        ...raw, // conserva claves que este formulario no edita (ej. turnosBloqueados, que también lee el bot)
        horarios: Array.isArray(raw.horarios) ? raw.horarios : [],
        diasBloqueados: Array.isArray(raw.diasBloqueados) ? raw.diasBloqueados : [],
        horariosEspeciales: Array.isArray(raw.horariosEspeciales) ? raw.horariosEspeciales : [],
        duracionTurnoMinutos: typeof raw.duracionTurnoMinutos === 'number' ? raw.duracionTurnoMinutos : 20,
    };
};

// ─── Main Modal ───────────────────────────────────────────────────────────────

interface GestionProfesionalesModalProps {
    onClose: () => void;
}

export default function GestionProfesionalesModal({ onClose }: GestionProfesionalesModalProps) {
    const [profesionales, setProfesionales] = useState<Profesional[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [profToDelete, setProfToDelete] = useState<Profesional | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    const fetchProfesionales = useCallback(async () => {
        setIsLoading(true);
        try {
            const data = await api.getProfesionalesAdmin();
            setProfesionales(data);
        } catch (err) {
            console.error('Error fetching profesionales', err);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchProfesionales();
    }, [fetchProfesionales]);

    const selectedProf = profesionales.find(p => p.email === selectedEmail) ?? null;

    const buildFormFromProf = (prof: Profesional): ProfesionalForm => ({
        email: prof.email,
        nombres: prof.nombres,
        apellido: prof.apellido,
        rol: prof.rol as UserRole,
        especialidad: prof.especialidad || '',
        matricula: (prof as any).matricula || '',
        telefono: prof.telefono || '',
        activo: prof.activo,
        config_turnos: parseConfigTurnos((prof as any).config_turnos),
    });

    const [saveMessage, setSaveMessage] = useState<string | null>(null);

    const handleSave = async (data: ProfesionalForm) => {
        const payload = { ...data, config_turnos: data.config_turnos };

        if (isCreating) {
            const result = await (api as any).createProfesionalWithAuth(payload, data.password || '');
            setSaveMessage(result.message);
            setTimeout(() => setSaveMessage(null), 6000);
        } else {
            await (api as any).updateProfesionalConfig(data.email, payload);
        }

        await fetchProfesionales();
        setIsCreating(false);
        setSelectedEmail(data.email);
    };

    const handleStartCreate = () => {
        setSelectedEmail(null);
        setIsCreating(true);
    };

    const handleCancel = () => {
        setIsCreating(false);
        setSelectedEmail(null);
    };

    const handleDeleteClick = (e: React.MouseEvent, prof: Profesional) => {
        e.stopPropagation();
        setDeleteError(null);
        setProfToDelete(prof);
    };

    const handleDeleteConfirm = async () => {
        if (!profToDelete) return;
        setIsDeleting(true);
        setDeleteError(null);
        try {
            await (api as any).deleteProfesional(profToDelete.email);
            // If the deleted prof was selected, clear the selection
            if (selectedEmail === profToDelete.email) {
                setSelectedEmail(null);
                setIsCreating(false);
            }
            setProfToDelete(null);
            await fetchProfesionales();
        } catch (err: any) {
            setDeleteError(err.message || 'No se pudo eliminar el profesional.');
            setIsDeleting(false);
        }
        setIsDeleting(false);
    };

    const showForm = isCreating || selectedEmail !== null;

    return (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-0 sm:p-4">
            <div
                className="bg-white rounded-xl shadow-2xl w-full max-w-5xl flex flex-col overflow-hidden h-full sm:h-[min(90vh,720px)]"
            >
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b bg-gradient-to-r from-slate-800 to-slate-700">
                    <div>
                        <h2 className="text-lg font-bold text-white">Gestión de Profesionales</h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                            Cree, edite y configure los horarios de su equipo
                        </p>
                    </div>
                    <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors text-2xl leading-none">
                        &times;
                    </button>
                </div>

                {/* Body */}
                <div className="flex flex-col md:flex-row flex-grow overflow-hidden">

                    {/* Left panel */}
                    <div className={`${showForm ? 'hidden md:flex' : 'flex'} w-full md:w-72 flex-shrink-0 md:border-r border-slate-200 flex-col bg-slate-50 overflow-hidden`}>
                        <div className="p-3 border-b border-slate-200">
                            <button
                                onClick={handleStartCreate}
                                className="w-full flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-md hover:bg-indigo-700 shadow-sm transition-colors"
                            >
                                <PlusIcon />
                                Nuevo Profesional
                            </button>
                        </div>

                        <div className="flex-grow overflow-y-auto p-3 space-y-2">
                            {isLoading ? (
                                <p className="text-xs text-center text-slate-400 pt-6">Cargando...</p>
                            ) : profesionales.length === 0 ? (
                                <p className="text-xs text-center text-slate-400 pt-6">No hay profesionales.</p>
                            ) : (
                                profesionales.map(prof => (
                                    <ProfesionalCard
                                        key={prof.email}
                                        prof={prof}
                                        isSelected={prof.email === selectedEmail}
                                        onSelect={() => { setIsCreating(false); setSelectedEmail(prof.email); }}
                                        onDelete={(e) => handleDeleteClick(e, prof)}
                                    />
                                ))
                            )}
                        </div>

                        <div className="p-3 border-t border-slate-200">
                            {deleteError && (
                                <p className="text-xs text-red-600 mb-2 text-center">{deleteError}</p>
                            )}
                            {saveMessage && (
                                <p className="text-xs text-green-700 bg-green-50 rounded p-2 mb-2">{saveMessage}</p>
                            )}
                            <p className="text-xs text-center text-slate-400">
                                {profesionales.length} profesional{profesionales.length !== 1 ? 'es' : ''} registrado{profesionales.length !== 1 ? 's' : ''}
                            </p>
                        </div>
                    </div>

                    {/* Right panel */}
                    <div className={`${showForm ? 'flex' : 'hidden md:flex'} flex-grow overflow-hidden flex-col`}>
                        {showForm ? (
                            <ProfesionalFormPanel
                                key={isCreating ? 'new' : selectedEmail!}
                                initial={
                                    isCreating
                                        ? defaultForm()
                                        : buildFormFromProf(selectedProf!)
                                }
                                isNew={isCreating}
                                onSave={handleSave}
                                onCancel={handleCancel}
                            />
                        ) : (
                            <div className="flex-grow flex flex-col items-center justify-center text-center p-8 text-slate-400">
                                <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mb-4">
                                    <UserIcon />
                                </div>
                                <p className="font-semibold text-slate-600">Seleccioná un profesional</p>
                                <p className="text-sm mt-1">
                                    Elegí uno de la lista para editar sus datos y horarios,
                                    o creá uno nuevo.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Delete confirmation dialog (rendered outside the modal box to avoid overflow clipping) */}
            {profToDelete && (
                <DeleteConfirmDialog
                    prof={profToDelete}
                    onConfirm={handleDeleteConfirm}
                    onCancel={() => { setProfToDelete(null); setDeleteError(null); }}
                    isDeleting={isDeleting}
                />
            )}
        </div>
    );
}