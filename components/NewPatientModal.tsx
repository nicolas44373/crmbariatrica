import React, { useState, useContext, useEffect, useMemo } from 'react';
import { PacienteFiliatorio, UserRole, Profesional, ConfiguracionGeneral, Turno, DiaSemana, TurnoConPaciente, EstadoTurnoDia, BloqueoCentro } from '../types';
import { isDiaBloqueado, filtrarSlotsBloqueados, generarSlotsDelDia } from '../services/agendaBloqueos';
import { api } from '../services/mockApi';
import { AuthContext } from '../App';
import { format, addMinutes, getDay, endOfMonth, eachDayOfInterval, endOfWeek, isSameMonth, isToday, isSameDay, addMonths, isBefore, startOfMonth, startOfWeek, subMonths, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';

interface NewPatientModalProps {
    onClose: () => void;
    onSuccess: (newPatient: PacienteFiliatorio) => void;
    initialData?: Partial<Omit<PacienteFiliatorio, 'idPaciente'>>;
    prospectoId?: string;
    // Se llama apenas se crea la ficha (antes del paso de agendar turno en una conversión).
    onCreated?: (newPatient: PacienteFiliatorio) => void;
}

type NewPatientData = Omit<PacienteFiliatorio, 'idPaciente' | 'etiquetaPrincipalActiva' | 'fechaCirugia' | 'tipoCirugia'>;

const ChevronLeftIconSmall = () => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>);
const ChevronRightIconSmall = () => (<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>);
type AvailabilityStatus = 'disponible' | 'completo' | 'bloqueado' | 'pasado' | 'no-laboral';


export default function NewPatientModal({ onClose, onSuccess, initialData = {}, prospectoId, onCreated }: NewPatientModalProps) {
    const authContext = useContext(AuthContext);
    const [step, setStep] = useState(1);
    const [newlyCreatedPatient, setNewlyCreatedPatient] = useState<PacienteFiliatorio | null>(null);

    const [formData, setFormData] = useState<NewPatientData>({
        apellido: '',
        nombres: '',
        dni: '',
        fechaNacimiento: '',
        direccion: '',
        obraSocial: '',
        nroAfiliado: '',
        telefono: '',
        email: '',
        cirujanoAsignado: '',
        nutricionistaAsignado: '',
        psicologoAsignado: '',
        modalidadCobertura: 'Obra Social',
        cgOperado: false,
        tiProfesionalEmail: '',
        fotoPerfil: '',
        ...initialData
    });
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [obrasSociales, setObrasSociales] = useState<string[]>([]);

    const user = authContext!.user!;
    const isConversion = !!prospectoId;

    // --- State for Step 2: Scheduling ---
    const [profesionales, setProfesionales] = useState<Profesional[]>([]);
    const [config, setConfig] = useState<ConfiguracionGeneral | null>(null);
    const [profesionalEmail, setProfesionalEmail] = useState('');
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [selectedTime, setSelectedTime] = useState<string | null>(null);
    const [allSlots, setAllSlots] = useState<Date[]>([]);
    const [bookedSlots, setBookedSlots] = useState<number[]>([]);
    const [isLoadingSlots, setIsLoadingSlots] = useState(false);
    const [currentMonth, setCurrentMonth] = useState(new Date());
    const [monthlyAvailability, setMonthlyAvailability] = useState<Record<string, AvailabilityStatus>>({});
    const [isLoadingCalendar, setIsLoadingCalendar] = useState(true);
    const [bloqueosCentro, setBloqueosCentro] = useState<BloqueoCentro[]>([]);

    const selectedProfesional = profesionales.find(p => p.email === profesionalEmail);
    const professionalConfig = config?.configuracionesProfesionales.find(h => h.profesionalEmail === profesionalEmail);


    useEffect(() => {
        // Load configurations and active professionals on mount
        Promise.all([
            api.getProfesionalesAdmin().then(data => data.filter(p => p.activo)),
            api.getConfiguracionGeneral(user.rol),
            api.getContactosCRM()
        ]).then(([profs, conf, crmData]) => {
            setProfesionales(profs);
            setConfig(conf);
            if (profs.length > 0) {
                setProfesionalEmail(profs[0].email);
            }
            // Populate and clean unique health insurances list
            const uniqueOS = Array.from(new Set(
                crmData
                    .filter((c: any) => c.isPatient && c.socialInsurance && c.socialInsurance !== 'N/A' && c.socialInsurance !== 'PARTICULAR' && c.socialInsurance.trim() !== '')
                    .map((c: any) => c.socialInsurance.trim())
            )).sort() as string[];
            setObrasSociales(uniqueOS);
        }).catch(err => {
            console.error(err);
            setError("No se pudo cargar la configuración del sistema.");
        });
    }, [user.rol]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmitStep1 = async (e: React.FormEvent) => {
        e.preventDefault();
        
        // FIX: Changed formData.phone to formData.telefono to match the NewPatientData type.
        if (!formData.apellido && !formData.telefono && !formData.email) {
            setError('Se requiere Apellido o al menos un método de contacto (teléfono o email).');
            return;
        }

        const cleanedData = {
            ...formData,
            cirujanoAsignado: formData.cirujanoAsignado || undefined,
            nutricionistaAsignado: formData.nutricionistaAsignado || undefined,
            psicologoAsignado: formData.psicologoAsignado || undefined,
            tiProfesionalEmail: formData.tiProfesionalEmail || undefined,
            obraSocial: formData.obraSocial || undefined,
            nroAfiliado: formData.nroAfiliado || undefined,
            email: formData.email || undefined,
            telefono: formData.telefono || undefined,
            direccion: formData.direccion || undefined,
            fotoPerfil: formData.fotoPerfil || undefined,
        };

        setIsSaving(true);
        setError(null);

        try {
            const newPatient = await api.createPaciente(cleanedData as any, user.rol, prospectoId);
            setNewlyCreatedPatient(newPatient);
            onCreated?.(newPatient);
            if (isConversion) {
                setStep(2); // Go to scheduling
            } else {
                onSuccess(newPatient); // Finish for direct creation
            }
        } catch (err: any) {
            setError(err.message || 'Ocurrió un error al guardar el paciente.');
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleSubmitStep2 = async () => {
        if (!newlyCreatedPatient || !selectedTime || !profesionalEmail || !selectedProfesional) {
            alert('Por favor, seleccione un horario para el turno.');
            return;
        }
        setIsSaving(true);
        try {
            await api.createTurno({
                idPaciente: newlyCreatedPatient.idPaciente,
                fechaTurno: new Date(selectedTime).toISOString(),
                profesionalEmail,
                especialidad: selectedProfesional.especialidad || 'Consulta',
                creadoPorEmail: user.email,
            }, user.rol);
            onSuccess(newlyCreatedPatient);
        } catch (err: any) {
            setError(err.message || 'Ocurrió un error al agendar el turno.');
        } finally {
            setIsSaving(false);
        }
    }

    const title = isConversion 
        ? (step === 1 ? "Paso 1/2: Convertir a Paciente" : `Paso 2/2: Agendar 1ra Consulta`) 
        : "Ingresar Nuevo Paciente";

    // --- Scheduling Logic (adapted from PatientDossier) ---
    // (A lot of this is copied and simplified from AgendarTurnoModal)
    // ... Calendar useEffects and handlers ...
    // Feriados y cierres del centro del mes (bloquean a todos los profesionales)
    useEffect(() => {
        if (step !== 2) return;
        api.getBloqueosCentroRango(format(startOfMonth(currentMonth), 'yyyy-MM-dd'), format(endOfMonth(currentMonth), 'yyyy-MM-dd'))
            .then(setBloqueosCentro).catch(() => setBloqueosCentro([]));
    }, [step, currentMonth]);

    useEffect(() => {
        if (step !== 2 || !professionalConfig) return;
        
        setIsLoadingCalendar(true);
        const start = startOfMonth(currentMonth);
        const end = endOfMonth(currentMonth);
        const daysInMonth = eachDayOfInterval({start, end});
        const newAvailability: Record<string, AvailabilityStatus> = {};
        const today = startOfDay(new Date());

        daysInMonth.forEach(day => {
            const dayKey = format(day, 'yyyy-MM-dd');
            if (isBefore(day, today)) {
                newAvailability[dayKey] = 'pasado'; return;
            }
            if (isDiaBloqueado(dayKey, professionalConfig, bloqueosCentro)) {
                newAvailability[dayKey] = 'bloqueado'; return;
            }
            const slotsDia = generarSlotsDelDia(dayKey, professionalConfig);
            if (slotsDia.length === 0) {
                 newAvailability[dayKey] = 'no-laboral'; return;
            }
            newAvailability[dayKey] = filtrarSlotsBloqueados(dayKey, slotsDia, professionalConfig, bloqueosCentro).length > 0 ? 'disponible' : 'bloqueado';
        });
        setMonthlyAvailability(newAvailability);
        setIsLoadingCalendar(false);

    }, [step, currentMonth, professionalConfig, bloqueosCentro]);

    useEffect(() => {
        const calculateSlots = async () => {
            if (step !== 2 || !professionalConfig || !selectedDate) return;
            setIsLoadingSlots(true);
            const dateStr = format(selectedDate, 'yyyy-MM-dd');
            try {
                const turnosDelDia = await api.getTurnosPorFechaYProfesional(dateStr, profesionalEmail);
                setBookedSlots(turnosDelDia.map(t => new Date(t.fechaTurno).getTime()));

                // Sin feriados / cierres / días ni horarios bloqueados del profesional
                const slots: Date[] = filtrarSlotsBloqueados(dateStr, generarSlotsDelDia(dateStr, professionalConfig), professionalConfig, bloqueosCentro)
                    .map(s => new Date(`${dateStr}T${s.horaInicio}:00`));
                setAllSlots(slots);

            } catch(e) { console.error(e); } 
            finally { setIsLoadingSlots(false); }
        };
        calculateSlots();
    }, [step, selectedDate, professionalConfig, profesionalEmail, bloqueosCentro]);

    const calendarDays = useMemo(() => {
        const monthStart = startOfMonth(currentMonth);
        return eachDayOfInterval({ start: startOfWeek(monthStart, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(monthStart), { weekStartsOn: 1 }) });
    }, [currentMonth]);


    const cirujanos = profesionales.filter(p => p.especialidad?.toLowerCase().includes('ciruj') || p.especialidad?.toLowerCase().includes('bariat'));
    const nutricionistas = profesionales.filter(p => p.especialidad?.toLowerCase().includes('nutri'));
    const psicologos = profesionales.filter(p => p.especialidad?.toLowerCase().includes('psic') || p.especialidad?.toLowerCase().includes('psiq'));

    const renderStep1 = () => (
        <form onSubmit={handleSubmitStep1}>
            <div className="p-6 border-b">
                <h2 className="text-xl font-bold text-slate-800">{title}</h2>
                <p className="text-sm text-slate-500">{isConversion ? "Complete los datos para crear el registro clínico." : "Complete los datos filiatorios."}</p>
            </div>
            <div className="p-6 flex-grow overflow-y-auto space-y-4 max-h-[60vh]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                     <div>
                        <label htmlFor="apellido" className="block text-sm font-medium text-slate-700">Apellido</label>
                        <input type="text" name="apellido" id="apellido" value={formData.apellido} onChange={handleChange} required className="mt-1 block w-full rounded-md border-slate-300"/>
                    </div>
                    <div>
                        <label htmlFor="nombres" className="block text-sm font-medium text-slate-700">Nombres</label>
                        <input type="text" name="nombres" id="nombres" value={formData.nombres} onChange={handleChange} required className="mt-1 block w-full rounded-md border-slate-300" />
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                     <div>
                        <label htmlFor="dni" className="block text-sm font-medium text-slate-700">DNI</label>
                        <input type="text" name="dni" id="dni" value={formData.dni} onChange={handleChange} required className="mt-1 block w-full rounded-md border-slate-300" />
                    </div>
                    <div>
                        <label htmlFor="fechaNacimiento" className="block text-sm font-medium text-slate-700">Fecha de Nacimiento</label>
                        <input type="date" name="fechaNacimiento" id="fechaNacimiento" value={formData.fechaNacimiento} onChange={handleChange} className="mt-1 block w-full rounded-md border-slate-300" />
                    </div>
                </div>
                 <div>
                    <label htmlFor="direccion" className="block text-sm font-medium text-slate-700">Dirección</label>
                    <input type="text" name="direccion" id="direccion" value={formData.direccion || ''} onChange={handleChange} className="mt-1 block w-full rounded-md border-slate-300" />
                </div>
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label htmlFor="modalidadCobertura" className="block text-sm font-medium text-slate-700">Modalidad de Cobertura</label>
                        <select
                            name="modalidadCobertura"
                            id="modalidadCobertura"
                            value={formData.modalidadCobertura || 'Obra Social'}
                            onChange={handleChange}
                            className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                        >
                            <option value="Obra Social">Obra Social</option>
                            <option value="Prepaga">Prepaga</option>
                            <option value="Particular">Particular</option>
                        </select>
                    </div>
                    <div>
                        <label htmlFor="obraSocial" className="block text-sm font-medium text-slate-700">Obra Social / Prepaga</label>
                        <input 
                            type="text" 
                            name="obraSocial" 
                            id="obraSocial" 
                            list="new-obras-sociales-list"
                            value={formData.obraSocial || ''} 
                            onChange={handleChange} 
                            className="mt-1 block w-full rounded-md border-slate-300" 
                        />
                        <datalist id="new-obras-sociales-list">
                            {obrasSociales.map(os => (
                                <option key={os} value={os} />
                            ))}
                        </datalist>
                    </div>
                    <div>
                        <label htmlFor="nroAfiliado" className="block text-sm font-medium text-slate-700">Nro de Afiliado</label>
                        <input 
                            type="text" 
                            name="nroAfiliado" 
                            id="nroAfiliado" 
                            value={formData.nroAfiliado || ''} 
                            onChange={handleChange} 
                            className="mt-1 block w-full rounded-md border-slate-300" 
                        />
                    </div>
                </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="telefono" className="block text-sm font-medium text-slate-700">Teléfono</label>
                        <input type="tel" name="telefono" id="telefono" value={formData.telefono} onChange={handleChange} className="mt-1 block w-full rounded-md border-slate-300" />
                    </div>
                    <div>
                        <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email</label>
                        <input type="email" name="email" id="email" value={formData.email} onChange={handleChange} className="mt-1 block w-full rounded-md border-slate-300" />
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label htmlFor="cirujanoAsignado" className="block text-sm font-medium text-slate-700">Cirujano Asignado</label>
                        <select
                            name="cirujanoAsignado"
                            id="cirujanoAsignado"
                            value={formData.cirujanoAsignado || ''}
                            onChange={handleChange}
                            className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm bg-white"
                        >
                            <option value="">No asignado</option>
                            {cirujanos.map(p => (
                                <option key={p.email} value={p.email}>{p.apellido}, {p.nombres}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="nutricionistaAsignado" className="block text-sm font-medium text-slate-700">Nutricionista Asignado</label>
                        <select
                            name="nutricionistaAsignado"
                            id="nutricionistaAsignado"
                            value={formData.nutricionistaAsignado || ''}
                            onChange={handleChange}
                            className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm bg-white"
                        >
                            <option value="">No asignado</option>
                            {nutricionistas.map(p => (
                                <option key={p.email} value={p.email}>{p.apellido}, {p.nombres}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="psicologoAsignado" className="block text-sm font-medium text-slate-700">Psicólogo Asignado</label>
                        <select
                            name="psicologoAsignado"
                            id="psicologoAsignado"
                            value={formData.psicologoAsignado || ''}
                            onChange={handleChange}
                            className="mt-1 block w-full rounded-md border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm bg-white"
                        >
                            <option value="">No asignado</option>
                            {psicologos.map(p => (
                                <option key={p.email} value={p.email}>{p.apellido}, {p.nombres}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="flex items-end gap-4">
                    <div className="flex-grow">
                        <label htmlFor="fotoPerfil" className="block text-sm font-medium text-slate-700">Foto de Perfil (URL)</label>
                        <input type="url" name="fotoPerfil" id="fotoPerfil" value={formData.fotoPerfil || ''} onChange={handleChange} placeholder="https://..." className="mt-1 block w-full rounded-md border-slate-300" />
                    </div>
                    {formData.fotoPerfil && (
                        <img src={formData.fotoPerfil} alt="preview" className="w-12 h-12 rounded-full object-cover border border-slate-200 flex-shrink-0" />
                    )}
                </div>

                {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
            <div className="p-4 bg-slate-50 border-t flex justify-end space-x-3">
                <button type="button" onClick={onClose} disabled={isSaving} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-md">Cancelar</button>
                <button type="submit" disabled={isSaving} className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-md">
                    {isSaving ? 'Guardando...' : (isConversion ? 'Guardar y Agendar Turno' : 'Guardar Paciente')}
                </button>
            </div>
        </form>
    );

    const renderStep2 = () => (
         <>
            <div className="p-6 border-b">
                <h2 className="text-xl font-bold text-slate-800">{title} para {newlyCreatedPatient?.nombres} {newlyCreatedPatient?.apellido}</h2>
            </div>
             <div className="p-6 flex-grow overflow-y-auto space-y-4">
                <select value={profesionalEmail} onChange={e => setProfesionalEmail(e.target.value)} className="w-full rounded-md border-slate-300">
                    {profesionales.map(p => <option key={p.email} value={p.email}>{p.nombres} {p.apellido} - {p.especialidad}</option>)}
                </select>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Calendar */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                             <button type="button" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-1 rounded-full hover:bg-slate-100"><ChevronLeftIconSmall /></button>
                             <h3 className="font-semibold text-slate-700 capitalize">{format(currentMonth, 'LLLL yyyy', { locale: es })}</h3>
                             <button type="button" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-1 rounded-full hover:bg-slate-100"><ChevronRightIconSmall /></button>
                         </div>
                         <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-500 mb-2">
                            {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map(d => <div key={d}>{d}</div>)}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                            {calendarDays.map(day => {
                                const dayKey = format(day, 'yyyy-MM-dd');
                                const status = monthlyAvailability[dayKey];
                                const isSel = selectedDate && isSameDay(day, selectedDate);
                                return <button type="button" key={dayKey} onClick={() => status === 'disponible' && setSelectedDate(day)} disabled={status !== 'disponible'}
                                    className={`h-8 w-8 rounded-full text-sm ${isSel ? 'bg-indigo-600 text-white' : status === 'disponible' ? 'bg-green-100' : 'bg-slate-100 text-slate-400'}`}>
                                    {format(day, 'd')}
                                </button>
                            })}
                        </div>
                    </div>
                    {/* Slots */}
                     <div>
                        <h3 className="font-semibold text-slate-700">Horarios</h3>
                        <div className="grid grid-cols-4 gap-2 mt-2 max-h-48 overflow-y-auto">
                            {isLoadingSlots ? <p>Cargando...</p> : allSlots.map(slot => {
                                const isBooked = bookedSlots.includes(slot.getTime());
                                return <button key={slot.toISOString()} type="button" onClick={() => !isBooked && setSelectedTime(slot.toISOString())} disabled={isBooked}
                                    className={`p-2 text-sm rounded-md ${selectedTime === slot.toISOString() ? 'bg-indigo-600 text-white' : isBooked ? 'bg-red-200 text-red-500 line-through' : 'bg-slate-100 hover:bg-slate-200'}`}>
                                    {format(slot, 'HH:mm')}
                                </button>
                            })}
                        </div>
                    </div>
                </div>
             </div>
             <div className="p-4 bg-slate-50 border-t flex justify-end space-x-3">
                <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-md">Cancelar</button>
                <button type="button" onClick={handleSubmitStep2} disabled={!selectedTime || isSaving} className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md">
                   {isSaving ? 'Agendando...' : 'Confirmar Turno y Finalizar'}
                </button>
            </div>
         </>
    );

    return (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 transition-opacity duration-300">
            <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl m-4 max-h-[90vh] transform transition-all duration-300 scale-95 opacity-0 animate-fadeInScale flex flex-col">
                {step === 1 ? renderStep1() : renderStep2()}
            </div>
            <style>{`
                @keyframes fadeInScale { 0% { transform: scale(0.95); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
                .animate-fadeInScale { animation: fadeInScale 0.3s forwards; }
            `}</style>
        </div>
    );
}
