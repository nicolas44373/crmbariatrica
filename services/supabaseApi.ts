// src/services/supabaseApi.ts
import { supabase, supabaseSignUpClient } from './supabaseClient';
import { format, isToday } from 'date-fns';
import {
  PacienteFiliatorio,
  PacienteChat,
  HistoriaClinicaEstatica,
  EvolucionClinica,
  Turno,
  UserRole,
  PacienteCompleto,
  CirugiaTipo,
  Profesional,
  ConfiguracionGeneral,
  TurnoConPaciente,
  EstadoTurnoDia,
  TurnoDiario,
  EstudioRealizado,
  TipoEstudio,
  CirugiaInfo,
  NutricionInfo,
  PsicologiaInfo,
  TipoCirugiaBariatrica,
  ContactoCRM,
  ContactoTag,
  Priority,
  CrmHistoryEntry,
  Task,
  Folder,
  FolderNote,
  CrmSimpleProfessionals,
  MessageTemplate,
  ProspectoCanalOrigen,
  ProspectoEstadoSeguimiento,
  InformeClinico,
  TaskStatus,
  FolderTrackingStatus,
  ChecklistItemStatus,
  LostReason,
  WhatsAppConversacion,
  WhatsAppMensaje,
  WhatsAppTipoMensaje,
  ProspectoBot,
  PreReserva,
  TurnoSinConfirmar,
  ResumenPacienteWhatsApp,
  BloqueoCentro,
  VinculoWhatsApp,
} from '../types';
import { ETIQUETAS_FLUJO, TIPOS_ESTUDIO, normalizeString } from '../constants';
import {
  MOTIVO_BLOQUEO_DEFAULT, type TurnoBloqueado, agregarDiasBloqueados, fechaHoraArgentina, fechasEnRango, filtrarSlotsBloqueados, generarSlotsDelDia,
  isDiaBloqueado, quitarDiasBloqueados, reemplazarTurnosBloqueadosDelDia, validarTurnoNoBloqueado,
} from './agendaBloqueos';

// The DB enum prioridad_crm and the TS Priority enum both use Title Case ('Alta','Media','Normal').
// No conversion needed — pass values through directly.
const prioridadToDB   = (p: Priority): string => p as string;        // 'Alta' → 'Alta'
const prioridadFromDB = (p: string | undefined | null): Priority =>
  (p ?? Priority.NORMAL) as Priority;                                 // 'Alta' → Priority.ALTA

// SuperAdmin bypasses all role checks.
const canAdmin  = (r: UserRole) => r === UserRole.ADMINISTRATIVO || r === UserRole.SUPERADMIN;
const canMedico = (r: UserRole) => r === UserRole.MEDICO          || r === UserRole.SUPERADMIN;
const canAny    = (r: UserRole) => canAdmin(r) || canMedico(r);

async function fetchAll<T>(
  queryBuilder: any,
  batchSize: number = 1000
): Promise<T[]> {
  let allData: T[] = [];
  let from = 0;
  let to = batchSize - 1;
  let finished = false;

  while (!finished) {
    const { data, error } = await queryBuilder.range(from, to);
    if (error) throw error;
    if (!data || data.length === 0) {
      finished = true;
    } else {
      allData = allData.concat(data);
      if (data.length < batchSize) {
        finished = true;
      } else {
        from += batchSize;
        to += batchSize;
      }
    }
  }
  return allData;
}

// ─── INTERCEPTOR DE SESIÓN ────────────────────────────────────────────────────

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED' && !session) {
    window.location.href = '/';
  }
});

function handleSupabaseError(error: any): never {
  const msg = (error?.message ?? '').toLowerCase();
  const isAuthError =
    error?.status === 400 ||
    msg.includes('refresh token') ||
    msg.includes('jwt expired') ||
    msg.includes('invalid token') ||
    msg.includes('not found') && msg.includes('token');

  if (isAuthError) {
    supabase.auth.signOut();
    window.location.href = '/';
    throw new Error('Sesión expirada. Redirigiendo al login...');
  }

  throw error;
}

// ─── HELPERS DE MAPEO ─────────────────────────────────────────────────────────

function mapProfesional(row: any): Profesional {
  return {
    email: row.email,
    nombres: row.nombres,
    apellido: row.apellido,
    rol: row.rol as UserRole,
    activo: row.activo,
    especialidad: row.especialidad ?? '',
    matricula: row.matricula ?? '',
    telefono: row.telefono ?? '',
    modosAtencion: row.modos_atencion ?? undefined,
    config_turnos: row.config_turnos ?? null,
    iniciales: row.iniciales ?? '',
  };
}

function mapPaciente(row: any): PacienteFiliatorio {
  return {
    idPaciente: row.id_paciente,
    apellido: row.apellido,
    nombres: row.nombres,
    dni: row.dni,
    fechaNacimiento: row.fecha_nacimiento ?? '',
    direccion: row.direccion ?? '',
    obraSocial: row.obra_social ?? '',
    nroAfiliado: row.nro_afiliado ?? '',
    telefono: row.telefono ?? '',
    email: row.email ?? '',
    etiquetaPrincipalActiva: row.etiqueta_activa ?? 'NUEVO_INGRESO',
    cirujanoAsignado: row.cirujano_assigned_email ?? row.cirujano_asignado_email ?? '',
    nutricionistaAsignado: row.nutricionista_assigned_email ?? row.nutricionista_asignado_email ?? '',
    psicologoAsignado: row.psicologo_assigned_email ?? row.psicologo_asignado_email ?? '',
    fechaCirugia: row.fecha_cirugia ?? undefined,
    tipoCirugia: row.tipo_gestion_cirugia ?? undefined,
    fotoPerfil: row.foto_perfil ?? undefined,
    nroHc: row.nro_hc ?? undefined,
    sexo: row.sexo ?? '',
    ocupacion: row.ocupacion ?? '',
    localidad: row.localidad ?? '',
    cp: row.cp ?? '',
    telefono2: row.telefono_2 ?? '',
    modalidadCobertura: row.modalidad_cobertura ?? 'Obra Social',
    cgOperado: row.cg_operado ?? false,
    tiProfesionalEmail: row.ti_profesional_email ?? '',
    notasBot: row.notas_bot ?? '',
  };
}

function mapHistoria(row: any): HistoriaClinicaEstatica {
  return {
    idHistoria: row.id_historia,
    idPaciente: row.id_paciente,
    pesoInicial: row.peso_inicial ?? 0,
    talla: row.talla_cm ?? 0,
    imcInicial: row.imc_inicial ?? 0,
    comorbilidades: row.comorbilidades ?? [],
    antecedentesMedicos: row.antecedentes_medicos ?? '',
    medicacionCronica: row.medicacion_cronica ?? '',
    antecedentesQuirurgicos: row.antecedentes_quirurgicos ?? '',
    antecedentesNutricionales: row.antecedentes_nutricionales ?? '',
  };
}

function mapEvolucion(row: any): EvolucionClinica {
  return {
    idEvolucion: row.id_evolucion,
    idPaciente: row.id_paciente,
    fechaConsulta: row.fecha_consulta,
    emailProfesionalAutor: row.profesional_email,
    especialidad: row.especialidad ?? '',
    pesoActual: row.peso_actual ?? undefined,
    evolucionClinica: row.nota_clinica,
    notaConfidencial: row.nota_confidencial ?? '',
  };
}

function mapEstudio(row: any): EstudioRealizado {
  return {
    idEstudio: row.id_estudio,
    idPaciente: row.id_paciente,
    fecha: row.fecha_estudio,
    tipo: row.tipo_estudio as TipoEstudio,
    descripcion: row.descripcion ?? '',
    nombreArchivo: row.nombre_archivo_url ?? '',
    resultados: row.resultados ?? undefined,
    resultadoBiopsia: row.resultado_biopsia ?? undefined,
  };
}

function mapTurno(row: any): Turno {
  return {
    idTurno: row.id_turno,
    idPaciente: row.id_paciente,
    fechaTurno: row.fecha_turno,
    profesionalEmail: row.profesional_email,
    especialidad: row.especialidad ?? '',
    estado: row.estado as EstadoTurnoDia,
    creadoPorEmail: row.creado_por_email ?? '',
    valorCobrado: row.valor_cobrado ?? 0,
    metodoPago: row.metodo_pago ?? undefined,
    notaInterna: row.nota_interna ?? '',
    horaLlegada: row.hora_llegada ?? undefined,
    horaAtencion: row.hora_atencion ?? undefined,
    esVideoconsulta: row.es_videoconsulta ?? false,
    esSobreturno: row.es_sobreturno ?? false,
    reprogramadoA: row.reprogramado_a ?? null,
  };
}

function mapTurnoDiario(row: any): TurnoDiario {
  return {
    ...mapTurno(row),
    paciente: row.pacientes ? mapPaciente(row.pacientes) : ({} as PacienteFiliatorio),
  };
}

function mapCirugia(row: any): CirugiaInfo {
  return {
    idPaciente: row.id_paciente,
    tipoCirugia: row.tipo_cirugia as TipoCirugiaBariatrica ?? undefined,
    fechaProgramada: row.fecha_programada ?? undefined,
    fechaRealizada: row.fecha_realizada ?? undefined,
    notas: row.notas ?? '',
    nombreArchivoProtocolo: row.nombre_archivo_protocolo ?? '',
  };
}

function mapNutricion(row: any): NutricionInfo {
  return {
    idPaciente: row.id_paciente,
    perimetroCintura: row.perimetro_cintura ?? undefined,
    perimetroCuello: row.perimetro_cuello ?? undefined,
    composicionCorporal: row.composicion_corporal ?? '',
    habitosAlimentarios: row.habitos_alimentarios ?? '',
    habitosEjercicio: row.habitos_ejercicio ?? '',
  };
}

function mapPsicologia(row: any): PsicologiaInfo {
  return {
    idPaciente: row.id_paciente,
    psicologoEmailAutor: row.psicologo_email_autor,
    notasPrivadas: row.notas_privadas ?? '',
  };
}

function mapInforme(row: any): InformeClinico {
  return {
    idInforme: row.id_informe,
    idPaciente: row.id_paciente,
    fechaCreacion: row.fecha_creacion,
    fechaUltimaEdicion: row.fecha_ultima_edicion ?? row.fecha_creacion,
    emailProfesionalAutor: row.autor_email,
    tipoInforme: row.tipo_informe ?? 'Resumen Clínico',
    contenido: row.contenido,
  };
}

function mapFolder(row: any): Folder {
  let parsedNotes: FolderNote[] = [];
  if (row.notas) {
    try {
      const parsed = JSON.parse(row.notas);
      if (Array.isArray(parsed)) {
        parsedNotes = parsed;
      } else {
        parsedNotes = [{
          id: 'legacy-1',
          fecha: row.fecha_pedido || new Date().toISOString().split('T')[0],
          autor: 'Historial',
          texto: String(row.notas)
        }];
      }
    } catch (e) {
      parsedNotes = [{
        id: 'legacy-1',
        fecha: row.fecha_pedido || new Date().toISOString().split('T')[0],
        autor: 'Historial',
        texto: row.notas
      }];
    }
  }

  return {
    id: row.id_carpeta,
    patientId: row.id_paciente,
    trackingState: row.estado_tracking as FolderTrackingStatus,
    checklist: row.checklist ?? {
      consentimiento: ChecklistItemStatus.PENDIENTE,
      presupuesto: ChecklistItemStatus.PENDIENTE,
      informeCirujano: ChecklistItemStatus.PENDIENTE,
      informeNutricionista: ChecklistItemStatus.PENDIENTE,
      informePsicologo: ChecklistItemStatus.PENDIENTE,
    },
    requestDate: row.fecha_pedido ?? null,
    deliveredToPatientDate: row.fecha_entrega_paciente ?? null,
    submittedDate: row.fecha_presentacion_os ?? null,
    authorizedDate: row.fecha_autorizacion ?? null,
    driveLink: row.link_drive ?? '',
    notes: parsedNotes,
    surgeon: row.cirujano_nombre ?? '',
    nutritionist: row.nutricionista_nombre ?? '',
    psychologist: row.psicologo_nombre ?? '',
    scheduledSurgeryDate: row.fecha_cirugia_programada ?? null,
    scheduledSurgeryTime: row.hora_cirugia_programada ?? null,
  };
}

function mapTask(row: any): Task {
  return {
    id: row.id_tarea,
    patientId: row.id_paciente,
    patientName: row.pacientes
      ? `${row.pacientes.apellido}, ${row.pacientes.nombres}`
      : '',
    description: row.descripcion,
    dueDate: row.fecha_vencimiento,
    status: row.estado as TaskStatus,
    createdAt: row.created_at,
    completedAt: row.completed_at ?? null,
    assigneeEmail: row.asignado_a_email ?? undefined,
    creatorEmail: row.creado_por_email ?? undefined,
  };
}

function mapContacto(row: any): ContactoCRM {
  return {
    id: row.id_contacto,
    dni: row.dni ?? '',
    lastName: row.apellido ?? '',
    // Prospecto que todavía no dio sus datos: se muestra con el nombre de su perfil de WhatsApp.
    firstName: row.nombres ?? (row.apellido ? '' : row.nombre_contacto_wa ?? ''),
    phone: row.telefono ?? '',
    email: row.email ?? '',
    socialInsurance: row.obra_social ?? '',
    priority: prioridadFromDB(row.prioridad),
    startDate: row.fecha_ingreso ?? '',
    isPatient: row.is_patient ?? false,
    canalOrigen: (row.canal_origen as ProspectoCanalOrigen) ?? undefined,
    estadoSeguimiento: (row.estado_seguimiento as ProspectoEstadoSeguimiento) ?? undefined,
    lostReason: (row.motivo_perdida as LostReason) ?? null,
    lostTimestamp: row.fecha_perdida ?? null,
    tag: undefined,
    surgeryDate: null,
    surgeryType: null,
    folderId: null,
    lastConsultationDate: null,
    nextConsultation: null,
    modalidadCobertura: row.modalidad_cobertura ?? 'Obra Social',
    cgOperado: row.cg_operado ?? false,
    tiProfesionalEmail: row.ti_profesional_email ?? '',
    idTurnoPrereserva: row.id_turno_prereserva != null ? String(row.id_turno_prereserva) : null,
  };
}

function mapEtiquetaToTag(etiqueta: string): ContactoTag {
  const normalized = normalizeString(etiqueta);
  return (
    Object.values(ContactoTag).find(t => normalizeString(t) === normalized) ??
    ContactoTag.NUEVO_INGRESO
  );
}

// ─── QUERY HELPER ─────────────────────────────────────────────────────────────

const TURNO_WITH_PACIENTE = `
  *,
  pacientes(
    id_paciente, apellido, nombres, dni, obra_social, etiqueta_activa,
    fecha_nacimiento, telefono, email,
    cirujano_asignado_email, nutricionista_asignado_email,
    psicologo_asignado_email, fecha_cirugia, tipo_gestion_cirugia,
    nro_afiliado, direccion
  )
`;

// ─── PROFESIONALES ────────────────────────────────────────────────────────────

async function getProfesional(email: string): Promise<Profesional> {
  const { data, error } = await supabase
    .from('profesionales')
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (error) throw new Error('Profesional no encontrado');
  if (!data) throw new Error('Profesional no encontrado');
  return mapProfesional(data);
}

async function getProfesionales(): Promise<Profesional[]> {
  const { data, error } = await supabase
    .from('profesionales')
    .select('*')
    .eq('activo', true)
    .eq('rol', UserRole.MEDICO);
  if (error) handleSupabaseError(error);
  return (data ?? []).map(mapProfesional);
}

async function getProfesionalesAdmin(): Promise<Profesional[]> {
  const { data, error } = await supabase.from('profesionales').select('*');
  if (error) handleSupabaseError(error);
  return (data ?? []).map(mapProfesional);
}

async function updateProfesionalesAdmin(
  newProfesionales: Profesional[],
  userRole: UserRole
): Promise<Profesional[]> {
  if (!canAdmin(userRole)) throw new Error('Permiso denegado.');

  const upsertData = newProfesionales.map(p => ({
    email: p.email,
    nombres: p.nombres,
    apellido: p.apellido,
    rol: p.rol,
    activo: p.activo,
    especialidad: p.especialidad ?? null,
    matricula: p.matricula ?? null,
    telefono: p.telefono ?? null,
    modos_atencion: p.modosAtencion ?? null,
  }));

  const { data, error } = await supabase
    .from('profesionales')
    .upsert(upsertData, { onConflict: 'email' })
    .select();
  if (error) handleSupabaseError(error);
  return (data ?? []).map(mapProfesional);
}

// INSERT explícito — evita pisar registros existentes al crear uno nuevo
async function createProfesional(
  data: {
    email: string;
    nombres: string;
    apellido: string;
    rol: UserRole;
    especialidad: string;
    matricula: string;
    telefono: string;
    activo: boolean;
    config_turnos: object;
    iniciales?: string;
  },
  userRole: UserRole = UserRole.ADMINISTRATIVO
): Promise<Profesional> {
  if (!canAdmin(userRole)) throw new Error('Permiso denegado.');

  const { data: result, error } = await supabase
    .from('profesionales')
    .insert({
      email:         data.email.trim().toLowerCase(),
      nombres:       data.nombres,
      apellido:      data.apellido,
      rol:           data.rol,
      activo:        data.activo,
      especialidad:  data.especialidad  || null,
      matricula:     data.matricula     || null,
      telefono:      data.telefono      || null,
      config_turnos: data.config_turnos,
      iniciales:     data.iniciales     || null,
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('Ya existe un profesional con ese email.');
    }
    throw new Error(error.message);
  }

  return mapProfesional(result);
}

async function createProfesionalWithAuth(
  data: {
    email: string;
    nombres: string;
    apellido: string;
    rol: UserRole;
    especialidad: string;
    matricula: string;
    telefono: string;
    activo: boolean;
    config_turnos: object;
    iniciales?: string;
  },
  password: string
): Promise<{ profesional: Profesional; authCreated: boolean; message: string }> {
  // 1. Create the auth account
  const { data: authData, error: authError } = await supabaseSignUpClient.auth.signUp({
    email: data.email.trim().toLowerCase(),
    password,
    options: { data: { nombre: `${data.nombres} ${data.apellido}` } },
  });

  let authCreated = false;
  let message = '';

  if (authError) {
    if (authError.message.includes('already registered')) {
      message = 'Cuenta de acceso ya existía — solo se actualizaron los datos del profesional.';
    } else {
      throw new Error(`Error al crear cuenta de acceso: ${authError.message}`);
    }
  } else {
    authCreated = true;
    message = authData.user?.identities?.length === 0
      ? 'Email ya registrado. Los datos del profesional fueron actualizados.'
      : 'Cuenta de acceso creada. Si el email requiere confirmación, el profesional recibirá un correo para activarla.';
  }

  // 2. Insert into profesionales table (upsert in case auth already existed)
  const { data: result, error: profError } = await supabase
    .from('profesionales')
    .upsert({
      email:         data.email.trim().toLowerCase(),
      nombres:       data.nombres,
      apellido:      data.apellido,
      rol:           data.rol,
      activo:        data.activo,
      especialidad:  data.especialidad  || null,
      matricula:     data.matricula     || null,
      telefono:      data.telefono      || null,
      config_turnos: data.config_turnos,
      iniciales:     data.iniciales     || null,
    }, { onConflict: 'email' })
    .select()
    .single();

  if (profError) throw new Error(profError.message);
  return { profesional: mapProfesional(result), authCreated, message };
}

// Mantener upsertProfesional por compatibilidad con código existente
async function upsertProfesional(
  data: {
    email: string;
    nombres: string;
    apellido: string;
    rol: UserRole;
    especialidad: string;
    matricula: string;
    telefono: string;
    activo: boolean;
    config_turnos: object;
  },
  userRole: UserRole = UserRole.ADMINISTRATIVO
): Promise<Profesional> {
  if (!canAdmin(userRole)) throw new Error('Permiso denegado.');

  const { data: result, error } = await supabase
    .from('profesionales')
    .upsert({
      email:         data.email,
      nombres:       data.nombres,
      apellido:      data.apellido,
      rol:           data.rol,
      activo:        data.activo,
      especialidad:  data.especialidad || null,
      matricula:     data.matricula    || null,
      telefono:      data.telefono     || null,
      config_turnos: data.config_turnos,
    }, { onConflict: 'email' })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapProfesional(result);
}

async function updateProfesionalConfig(
  email: string,
  data: {
    nombres?: string;
    apellido?: string;
    rol?: UserRole;
    especialidad?: string;
    matricula?: string;
    telefono?: string;
    activo?: boolean;
    config_turnos?: object;
    iniciales?: string;
  },
  userRole: UserRole = UserRole.ADMINISTRATIVO
): Promise<Profesional> {
  if (!canAdmin(userRole)) throw new Error('Permiso denegado.');

  const dbUpdates: any = {};
  if (data.nombres       !== undefined) dbUpdates.nombres       = data.nombres;
  if (data.apellido      !== undefined) dbUpdates.apellido      = data.apellido;
  if (data.rol           !== undefined) dbUpdates.rol           = data.rol;
  if (data.especialidad  !== undefined) dbUpdates.especialidad  = data.especialidad  || null;
  if (data.matricula     !== undefined) dbUpdates.matricula     = data.matricula     || null;
  if (data.telefono      !== undefined) dbUpdates.telefono      = data.telefono      || null;
  if (data.activo        !== undefined) dbUpdates.activo        = data.activo;
  if (data.config_turnos !== undefined) dbUpdates.config_turnos = data.config_turnos;
  if (data.iniciales     !== undefined) dbUpdates.iniciales     = data.iniciales     || null;

  const { data: result, error } = await supabase
    .from('profesionales')
    .update(dbUpdates)
    .eq('email', email)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapProfesional(result);
}

// Elimina un profesional. Lanza error descriptivo si tiene turnos futuros.
async function deleteProfesional(
  email: string,
  userRole: UserRole = UserRole.ADMINISTRATIVO
): Promise<void> {
  if (!canAdmin(userRole)) throw new Error('Permiso denegado.');

  // Verificar turnos futuros antes de borrar
  const ahora = new Date().toISOString();
  const { data: turnosFuturos } = await supabase
    .from('turnos')
    .select('id_turno')
    .eq('profesional_email', email)
    .gte('fecha_turno', ahora)
    .limit(1);

  if (turnosFuturos && turnosFuturos.length > 0) {
    throw new Error(
      'No se puede eliminar: el profesional tiene turnos futuros asignados. ' +
      'Reasígnelos o márquelo como Inactivo.'
    );
  }

  // 1. Eliminar configuración de turnos si existe
  await supabase
    .from('configuraciones_profesionales')
    .delete()
    .eq('profesional_email', email);

  // 2. Intentar eliminar el profesional
  const { error } = await supabase
    .from('profesionales')
    .delete()
    .eq('email', email);

  if (error) {
    if (error.code === '23503') { // Foreign key constraint violation
      throw new Error(
        'No se puede eliminar el profesional porque tiene historial clínico o turnos asociados. ' +
        'Por favor, desactívalo desmarcando la opción "Activo" en su ficha para que no aparezca en las agendas.'
      );
    }
    throw new Error(error.message);
  }
}

// ─── CONFIGURACIÓN ────────────────────────────────────────────────────────────

function getEtiquetasFlujo() {
  return Promise.resolve(ETIQUETAS_FLUJO);
}

async function getConfiguracionGeneral(_userRole: UserRole): Promise<ConfiguracionGeneral> {
  const [{ data: config }, { data: profs }] = await Promise.all([
    supabase.from('configuracion_sistema').select('*').eq('id', 1).single(),
    supabase.from('profesionales').select('*').eq('activo', true),
  ]);

  const configuracionesProfesionales = (profs ?? []).map((p: any) => ({
    profesionalEmail: p.email,
    duracionTurnoMinutos: p.config_turnos?.duracionTurnoMinutos ?? 20,
    horarios: p.config_turnos?.horarios ?? [],
    diasBloqueados: p.config_turnos?.diasBloqueados ?? [],
    horariosEspeciales: p.config_turnos?.horariosEspeciales ?? [],
    turnosBloqueados: p.config_turnos?.turnosBloqueados ?? [],
  }));

  return {
    configuracionesProfesionales,
    plantillaLaboratorio: config?.plantilla_laboratorio ?? [],
  };
}

async function updateConfiguracionGeneral(
  newConfig: ConfiguracionGeneral,
  userRole: UserRole
): Promise<ConfiguracionGeneral> {
  if (!canAdmin(userRole)) throw new Error('Permiso denegado.');

  await Promise.all(
    newConfig.configuracionesProfesionales.map(cp =>
      supabase.from('profesionales').update({
        config_turnos: {
          duracionTurnoMinutos: cp.duracionTurnoMinutos,
          horarios: cp.horarios,
          diasBloqueados: cp.diasBloqueados ?? [],
          horariosEspeciales: cp.horariosEspeciales ?? [],
          turnosBloqueados: cp.turnosBloqueados ?? [],
        },
      }).eq('email', cp.profesionalEmail)
    )
  );

  await supabase.from('configuracion_sistema').upsert(
    { id: 1, plantilla_laboratorio: newConfig.plantillaLaboratorio },
    { onConflict: 'id' }
  );

  return newConfig;
}

// ─── PACIENTES ────────────────────────────────────────────────────────────────

async function getPacientes(role: UserRole, profesionalEmail?: string): Promise<PacienteFiliatorio[]> {
  let query = supabase.from('pacientes').select('*').order('apellido');
  if (role === UserRole.MEDICO && profesionalEmail) {
    query = query.or(
      `cirujano_asignado_email.eq.${profesionalEmail},nutricionista_asignado_email.eq.${profesionalEmail},psicologo_asignado_email.eq.${profesionalEmail}`
    );
  }
  const data = await fetchAll<any>(query);
  return (data ?? []).map(mapPaciente);
}

async function getPacienteCompleto(
  idPaciente: string,
  currentUserEmail: string
): Promise<PacienteCompleto> {
  const user = await getProfesional(currentUserEmail).catch(() => null);

  const [
    { data: pacRow, error: errPac },
    { data: historiaRows },
    { data: evolucionRows },
    { data: turnoRows },
    { data: estudioRows },
    { data: informeRows },
    { data: cirugiaRow },
    { data: nutricionRow },
    { data: psicologiaRow },
    { data: carpetaRow },
  ] = await Promise.all([
    supabase.from('pacientes').select('*').eq('id_paciente', idPaciente).single(),
    supabase.from('historias_clinicas').select('*').eq('id_paciente', idPaciente).limit(1),
    supabase.from('evoluciones').select('*').eq('id_paciente', idPaciente).eq('is_deleted', false),
    supabase.from('turnos').select('*').eq('id_paciente', idPaciente),
    supabase.from('estudios').select('*').eq('id_paciente', idPaciente),
    supabase.from('informes').select('*').eq('id_paciente', idPaciente),
    supabase.from('cirugias').select('*').eq('id_paciente', idPaciente).maybeSingle(),
    supabase.from('nutricion_info').select('*').eq('id_paciente', idPaciente).maybeSingle(),
    supabase.from('psicologia_info').select('*').eq('id_paciente', idPaciente).maybeSingle(),
    supabase.from('carpetas_quirurgicas').select('*').eq('id_paciente', idPaciente).maybeSingle(),
  ]);

  if (errPac || !pacRow) throw new Error('Paciente no encontrado');

  const filiatorio = mapPaciente(pacRow);

  let historiaClinica: HistoriaClinicaEstatica =
    historiaRows && historiaRows.length > 0
      ? mapHistoria(historiaRows[0])
      : {
          idHistoria: `HC-NEW-${idPaciente}`,
          idPaciente,
          pesoInicial: 0,
          talla: 0,
          imcInicial: 0,
          comorbilidades: [],
          antecedentesMedicos: '',
          medicacionCronica: '',
          antecedentesQuirurgicos: '',
          antecedentesNutricionales: '',
        };

  let evoluciones = (evolucionRows ?? []).map(mapEvolucion);
  const turnos = (turnoRows ?? []).map(mapTurno);
  const estudios = (estudioRows ?? []).map(mapEstudio);
  const informes = (informeRows ?? []).map(mapInforme);
  const cirugia = cirugiaRow ? mapCirugia(cirugiaRow) : undefined;
  const nutricion = nutricionRow ? mapNutricion(nutricionRow) : undefined;
  let psicologia = psicologiaRow ? mapPsicologia(psicologiaRow) : undefined;
  const carpeta = carpetaRow ? mapFolder(carpetaRow) : undefined;

  // Control de acceso
  if (!user || user.rol === UserRole.MEDICO) {
    evoluciones = evoluciones.map(e => ({
      ...e,
      notaConfidencial:
        user && e.emailProfesionalAutor === currentUserEmail
          ? e.notaConfidencial
          : '*** NOTA CONFIDENCIAL RESTRINGIDA ***',
    }));
    if (psicologia && user && psicologia.psicologoEmailAutor !== currentUserEmail) {
      psicologia = { ...psicologia, notasPrivadas: '*** DATOS CONFIDENCIALES RESTRINGIDOS ***' };
    }
  } else if (user.rol === UserRole.ADMINISTRATIVO) {
    evoluciones = evoluciones.map(e => ({
      ...e,
      pesoActual: undefined,
      evolucionClinica: '*** DATOS CLÍNICOS RESTRINGIDOS ***',
      notaConfidencial: '*** DATOS CLÍNICOS RESTRINGIDOS ***',
    }));
    if (psicologia) {
      psicologia = { ...psicologia, notasPrivadas: '*** DATOS CONFIDENCIALES RESTRINGIDOS ***' };
    }
  }

  evoluciones.sort((a, b) => new Date(b.fechaConsulta).getTime() - new Date(a.fechaConsulta).getTime());
  turnos.sort((a, b) => new Date(b.fechaTurno).getTime() - new Date(a.fechaTurno).getTime());
  estudios.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  informes.sort((a, b) => new Date(b.fechaCreacion).getTime() - new Date(a.fechaCreacion).getTime());

  return { filiatorio, historiaClinica, evoluciones, turnos, estudios, informes, cirugia, nutricion, psicologia, carpeta };
}

async function createPaciente(
  pacienteData: Omit<PacienteFiliatorio, 'idPaciente' | 'etiquetaPrincipalActiva' | 'fechaCirugia' | 'tipoCirugia'>,
  userRole: UserRole,
  prospectoId?: string
): Promise<PacienteFiliatorio> {
  if (!canAny(userRole)) throw new Error('Permiso denegado para crear pacientes.');

  // El equipo (cirujano, nutricionista, psicóloga) lo asigna la secretaría a mano. Si no se eligió, queda vacío:
  // antes se completaba con el primer profesional activo de cada especialidad y eso generaba asignaciones al azar.
  const { data, error } = await supabase.from('pacientes').insert({
    apellido: pacienteData.apellido,
    nombres: pacienteData.nombres,
    dni: pacienteData.dni,
    fecha_nacimiento: pacienteData.fechaNacimiento || null,
    obra_social: pacienteData.obraSocial || null,
    nro_afiliado: pacienteData.nroAfiliado || null,
    telefono: pacienteData.telefono || null,
    email: pacienteData.email || null,
    direccion: pacienteData.direccion || null,
    etiqueta_activa: 'NUEVO_INGRESO',
    cirujano_asignado_email: pacienteData.cirujanoAsignado || null,
    nutricionista_asignado_email: pacienteData.nutricionistaAsignado || null,
    psicologo_asignado_email: pacienteData.psicologoAsignado || null,
    nro_hc: pacienteData.nroHc ?? null,
    sexo: pacienteData.sexo || null,
    ocupacion: pacienteData.ocupacion || null,
    localidad: pacienteData.localidad || null,
    cp: pacienteData.cp || null,
    telefono_2: pacienteData.telefono2 || null,
    modalidad_cobertura: pacienteData.modalidadCobertura || 'Obra Social',
    cg_operado: pacienteData.cgOperado ?? false,
    ti_profesional_email: pacienteData.tiProfesionalEmail || null,
  }).select().single();

  if (error) handleSupabaseError(error);

  let canalOrigen: string | null = null;
  let prioridad: string = prioridadToDB(Priority.NORMAL);
  let fechaIngreso: string = new Date().toISOString().split('T')[0];

  if (prospectoId) {
    const { data: oldProspect } = await supabase
      .from('crm_contactos')
      .select('canal_origen, prioridad, fecha_ingreso')
      .eq('id_contacto', prospectoId)
      .maybeSingle();

    await supabase
      .from('crm_contactos')
      .delete()
      .eq('id_contacto', prospectoId);

    canalOrigen  = oldProspect?.canal_origen  ?? null;
    prioridad    = oldProspect?.prioridad     ?? prioridadToDB(Priority.NORMAL);
    fechaIngreso = oldProspect?.fecha_ingreso ?? fechaIngreso;
  }

  await supabase.from('crm_contactos').insert({
    id_contacto:   data.id_paciente,
    is_patient:    true,
    canal_origen:  canalOrigen,
    prioridad,
    fecha_ingreso: fechaIngreso,
  });

  return mapPaciente(data);
}

async function deletePaciente(idPaciente: string, userRole: UserRole): Promise<void> {
  if (!canAny(userRole)) throw new Error('Permiso denegado.');

  await supabase.from('evoluciones').delete().eq('id_paciente', idPaciente);
  await supabase.from('turnos').delete().eq('id_paciente', idPaciente);
  await supabase.from('estudios').delete().eq('id_paciente', idPaciente);
  await supabase.from('informes').delete().eq('id_paciente', idPaciente);
  await supabase.from('cirugias').delete().eq('id_paciente', idPaciente);
  await supabase.from('nutricion_info').delete().eq('id_paciente', idPaciente);
  await supabase.from('psicologia_info').delete().eq('id_paciente', idPaciente);
  await supabase.from('carpetas_quirurgicas').delete().eq('id_paciente', idPaciente);
  await supabase.from('historias_clinicas').delete().eq('id_paciente', idPaciente);
  await supabase.from('crm_contactos').delete().eq('id_contacto', idPaciente);

  const { error } = await supabase.from('pacientes').delete().eq('id_paciente', idPaciente);
  if (error) {
    throw new Error(`Error al eliminar el paciente de la base de datos: ${error.message}`);
  }
}

async function updatePacienteFiliatorio(
  idPaciente: string,
  updates: Partial<PacienteFiliatorio>,
  userRole: UserRole
): Promise<PacienteFiliatorio> {
  if (!canAny(userRole))
    throw new Error('Permiso denegado para editar pacientes.');

  const dbUpdates: any = {};
  if (updates.apellido          !== undefined) dbUpdates.apellido                    = updates.apellido;
  if (updates.nombres           !== undefined) dbUpdates.nombres                     = updates.nombres;
  if (updates.dni               !== undefined) dbUpdates.dni                         = updates.dni;
  if (updates.fechaNacimiento   !== undefined) dbUpdates.fecha_nacimiento             = updates.fechaNacimiento || null;
  if (updates.direccion         !== undefined) dbUpdates.direccion                   = updates.direccion;
  if (updates.obraSocial        !== undefined) dbUpdates.obra_social                 = updates.obraSocial;
  if (updates.nroAfiliado       !== undefined) dbUpdates.nro_afiliado                = updates.nroAfiliado;
  if (updates.telefono          !== undefined) dbUpdates.telefono                    = updates.telefono;
  if (updates.email             !== undefined) dbUpdates.email                       = updates.email;
  // DESPUÉS — string vacío se convierte a NULL, que sí acepta la FK
  if (updates.cirujanoAsignado      !== undefined) dbUpdates.cirujano_asignado_email      = updates.cirujanoAsignado      || null;
  if (updates.nutricionistaAsignado !== undefined) dbUpdates.nutricionista_asignado_email = updates.nutricionistaAsignado || null;
  if (updates.psicologoAsignado     !== undefined) dbUpdates.psicologo_asignado_email     = updates.psicologoAsignado     || null;
  if (updates.fotoPerfil            !== undefined) dbUpdates.foto_perfil                 = updates.fotoPerfil            || null;
  if (updates.nroHc                 !== undefined) dbUpdates.nro_hc                      = updates.nroHc;
  if (updates.sexo                  !== undefined) dbUpdates.sexo                        = updates.sexo;
  if (updates.ocupacion             !== undefined) dbUpdates.ocupacion                   = updates.ocupacion;
  if (updates.localidad             !== undefined) dbUpdates.localidad                   = updates.localidad;
  if (updates.cp                    !== undefined) dbUpdates.cp                          = updates.cp;
  if (updates.telefono2             !== undefined) dbUpdates.telefono_2                  = updates.telefono2;
  if (updates.modalidadCobertura    !== undefined) dbUpdates.modalidad_cobertura          = updates.modalidadCobertura    || 'Obra Social';
  if (updates.cgOperado             !== undefined) dbUpdates.cg_operado                   = updates.cgOperado;
  if (updates.tiProfesionalEmail    !== undefined) dbUpdates.ti_profesional_email         = updates.tiProfesionalEmail    || null;

  const { data, error } = await supabase
    .from('pacientes').update(dbUpdates).eq('id_paciente', idPaciente).select().single();
  if (error) handleSupabaseError(error);
  return mapPaciente(data);
}

async function updatePacienteTag(
  idPaciente: string,
  newTag: string,
  userRole: UserRole
): Promise<PacienteFiliatorio> {
  if (!canAny(userRole))
    throw new Error('Permiso denegado para cambiar etiqueta.');

  const { data, error } = await supabase
    .from('pacientes').update({ etiqueta_activa: newTag }).eq('id_paciente', idPaciente).select().single();
  if (error) handleSupabaseError(error);
  return mapPaciente(data);
}

async function definirCirugia(
  idPaciente: string,
  tipo: CirugiaTipo,
  fecha: string,
  userRole: UserRole
): Promise<PacienteFiliatorio> {
  if (!canAny(userRole))
    throw new Error('Permiso denegado.');

  const { data, error } = await supabase.from('pacientes').update({
    tipo_gestion_cirugia: tipo,
    fecha_cirugia: fecha,
    etiqueta_activa: 'PERIOPERATORIO',
  }).eq('id_paciente', idPaciente).select().single();
  if (error) handleSupabaseError(error);
  return mapPaciente(data);
}

// ─── TURNOS ───────────────────────────────────────────────────────────────────

async function getTurnosPorFechaYProfesional(
  fecha: string,
  profesionalEmail: string
): Promise<Turno[]> {
  const inicio = new Date(fecha.replace(/-/g, '/')); inicio.setHours(0, 0, 0, 0);
  const fin    = new Date(fecha.replace(/-/g, '/')); fin.setHours(23, 59, 59, 999);

  const { data, error } = await supabase
    .from('turnos')
    .select('*')
    .eq('profesional_email', profesionalEmail)
    .gte('fecha_turno', inicio.toISOString())
    .lte('fecha_turno', fin.toISOString());
  if (error) handleSupabaseError(error);
  return (data ?? []).map(mapTurno);
}

async function getTurnosParaProfesional(profesionalEmail: string): Promise<TurnoConPaciente[]> {
  const { data, error } = await supabase
    .from('turnos')
    .select(TURNO_WITH_PACIENTE)
    .eq('profesional_email', profesionalEmail)
    .order('fecha_turno');
  if (error) handleSupabaseError(error);
  return (data ?? [])
    .filter((r: any) => r.pacientes)
    .map((r: any) => ({ ...mapTurno(r), paciente: mapPaciente(r.pacientes) }));
}

async function getTurnosDiariosParaProfesional(profesionalEmail: string): Promise<TurnoDiario[]> {
  const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
  const fin    = new Date(); fin.setHours(23, 59, 59, 999);

  const { data, error } = await supabase
    .from('turnos')
    .select(TURNO_WITH_PACIENTE)
    .eq('profesional_email', profesionalEmail)
    .gte('fecha_turno', inicio.toISOString())
    .lte('fecha_turno', fin.toISOString());
  if (error) handleSupabaseError(error);
  return (data ?? []).filter((r: any) => r.pacientes).map(mapTurnoDiario)
    .sort((a, b) => new Date(a.fechaTurno).getTime() - new Date(b.fechaTurno).getTime());
}

async function getTurnosDiariosTodosProfesionales(fecha: Date): Promise<TurnoDiario[]> {
  const inicio = new Date(fecha); inicio.setHours(0, 0, 0, 0);
  const fin    = new Date(fecha); fin.setHours(23, 59, 59, 999);

  const { data, error } = await supabase
    .from('turnos')
    .select(TURNO_WITH_PACIENTE)
    .gte('fecha_turno', inicio.toISOString())
    .lte('fecha_turno', fin.toISOString())
    .order('fecha_turno');
  if (error) handleSupabaseError(error);
  return (data ?? []).filter((r: any) => r.pacientes).map(mapTurnoDiario);
}

// Rechaza (con mensaje en castellano) un turno en un día cerrado del centro, un día bloqueado del profesional
// o un horario bloqueado (config_turnos.turnosBloqueados). Aplica también a sobreturnos.
async function validarTurnoContraBloqueos(profesionalEmail: string, fechaTurnoIso: string): Promise<void> {
  const { fecha } = fechaHoraArgentina(fechaTurnoIso);
  const [{ data: prof, error: errProf }, bloqueos] = await Promise.all([
    supabase.from('profesionales').select('config_turnos').eq('email', profesionalEmail).maybeSingle(),
    getBloqueosCentroRango(fecha, fecha),
  ]);
  if (errProf) handleSupabaseError(errProf);
  validarTurnoNoBloqueado(fechaTurnoIso, prof?.config_turnos ?? null, bloqueos);
}

async function createTurno(
  turnoData: Omit<Turno, 'idTurno' | 'estado'>,
  userRole: UserRole
): Promise<Turno> {
  if (!canAny(userRole))
    throw new Error('Permiso denegado para crear turnos.');

  await validarTurnoContraBloqueos(turnoData.profesionalEmail, turnoData.fechaTurno);

  if (!turnoData.esSobreturno) {
    // Un turno cancelado (o reprogramado) no ocupa el horario.
    const { data: existing } = await supabase
      .from('turnos')
      .select('id_turno')
      .eq('profesional_email', turnoData.profesionalEmail)
      .eq('fecha_turno', turnoData.fechaTurno)
      .eq('es_sobreturno', false)
      .neq('estado', EstadoTurnoDia.CANCELADO)
      .limit(1);
    if (existing && existing.length > 0)
      throw new Error('El horario seleccionado ya no está disponible. Por favor, elija otro o marque como sobreturno.');
  }

  const { data, error } = await supabase.from('turnos').insert({
    id_paciente:        turnoData.idPaciente,
    fecha_turno:        turnoData.fechaTurno,
    profesional_email:  turnoData.profesionalEmail,
    especialidad:       turnoData.especialidad ?? null,
    estado:             EstadoTurnoDia.AGENDADO,
    creado_por_email:   turnoData.creadoPorEmail,
    nota_interna:       turnoData.notaInterna ?? null,
    es_videoconsulta:   turnoData.esVideoconsulta ?? false,
    es_sobreturno:      turnoData.esSobreturno ?? false,
  }).select().single();

  if (error) handleSupabaseError(error);
  return mapTurno(data);
}

// Reprogramar (Pedidos 1.15, regla D4.6): si cambia el día, la hora o el profesional, el turno anterior queda en el
// historial como "Reprogramado" (CANCELADO + reprogramado_a = turno nuevo, así libera su horario) y el nuevo nace AGENDADO.
// Si solo cambian la nota o las marcas (virtual / sobreturno), se edita el mismo turno.
type DatosReprogramacion = Pick<Turno, 'fechaTurno' | 'profesionalEmail' | 'especialidad' | 'notaInterna' | 'esVideoconsulta' | 'esSobreturno'>;
async function reprogramarTurno(idTurno: string, nuevo: DatosReprogramacion, emailUsuario: string): Promise<Turno> {
  const { data: viejo, error } = await supabase.from('turnos').select('*').eq('id_turno', idTurno).single();
  if (error) handleSupabaseError(error);
  const mismoHorario = new Date(nuevo.fechaTurno).getTime() === new Date(viejo.fecha_turno).getTime()
    && nuevo.profesionalEmail === viejo.profesional_email;
  const activo = [EstadoTurnoDia.AGENDADO, EstadoTurnoDia.CONFIRMADO, EstadoTurnoDia.PRE_RESERVA].includes(viejo.estado);
  if (mismoHorario || !activo) return updateDetallesTurno(idTurno, nuevo);

  await validarTurnoContraBloqueos(nuevo.profesionalEmail, nuevo.fechaTurno);
  // 1) El anterior se cancela primero para liberar su horario (por si el nuevo es contiguo o el mismo día).
  const { error: e1 } = await supabase.from('turnos').update({ estado: EstadoTurnoDia.CANCELADO }).eq('id_turno', idTurno);
  if (e1) handleSupabaseError(e1);
  const restaurar = () => supabase.from('turnos').update({ estado: viejo.estado }).eq('id_turno', idTurno);
  try {
    if (!nuevo.esSobreturno) {
      const { data: ocupado } = await supabase.from('turnos').select('id_turno')
        .eq('profesional_email', nuevo.profesionalEmail).eq('fecha_turno', nuevo.fechaTurno)
        .eq('es_sobreturno', false).neq('estado', EstadoTurnoDia.CANCELADO).limit(1);
      if (ocupado && ocupado.length > 0) throw new Error('El horario seleccionado ya no está disponible. Por favor, elija otro o marque como sobreturno.');
    }
    // 2) El nuevo nace AGENDADO, con los datos del anterior.
    const { data: creado, error: e2 } = await supabase.from('turnos').insert({
      id_paciente:       viejo.id_paciente,
      id_contacto:       viejo.id_contacto ?? null,
      fecha_turno:       nuevo.fechaTurno,
      profesional_email: nuevo.profesionalEmail,
      especialidad:      nuevo.especialidad ?? viejo.especialidad ?? null,
      estado:            EstadoTurnoDia.AGENDADO,
      creado_por_email:  emailUsuario,
      nota_interna:      nuevo.notaInterna ?? viejo.nota_interna ?? null,
      es_videoconsulta:  nuevo.esVideoconsulta ?? false,
      es_sobreturno:     nuevo.esSobreturno ?? false,
      duracion_min:      viejo.duracion_min ?? null,
      es_primera_vez:    viejo.es_primera_vez ?? null,
      origen:            viejo.origen ?? null,
      motivo_consulta:   viejo.motivo_consulta ?? null,
    }).select().single();
    if (e2) throw new Error(e2.message);
    // 3) Enlace: en el historial el anterior se ve como "Reprogramado".
    const { error: e3 } = await supabase.from('turnos').update({ reprogramado_a: creado.id_turno }).eq('id_turno', idTurno);
    if (e3) console.error('No se pudo enlazar el turno reprogramado:', e3.message);
    return mapTurno(creado);
  } catch (e: any) {
    await restaurar();
    throw e instanceof Error ? e : new Error(String(e));
  }
}

async function updateDetallesTurno(
  turnoId: string,
  updates: Partial<Turno>,
  user?: any
): Promise<Turno> {
  const { data: current } = await supabase
    .from('turnos').select('estado, hora_llegada, hora_atencion, fecha_turno, profesional_email').eq('id_turno', turnoId).single();

  // Reprogramar (cambio de fecha/hora o de profesional) a un día u horario bloqueado no está permitido.
  if (current && (updates.fechaTurno !== undefined || updates.profesionalEmail !== undefined)) {
    const nuevaFecha = updates.fechaTurno ?? current.fecha_turno;
    const nuevoProf  = updates.profesionalEmail ?? current.profesional_email;
    const cambio = new Date(nuevaFecha).getTime() !== new Date(current.fecha_turno).getTime()
      || nuevoProf !== current.profesional_email;
    if (cambio && nuevaFecha && nuevoProf) await validarTurnoContraBloqueos(nuevoProf, nuevaFecha);
  }

  const dbUpdates: any = {};
  if (updates.estado          !== undefined) dbUpdates.estado           = updates.estado;
  if (updates.valorCobrado    !== undefined) dbUpdates.valor_cobrado    = updates.valorCobrado;
  if (updates.metodoPago      !== undefined) dbUpdates.metodo_pago      = updates.metodoPago;
  if (updates.notaInterna     !== undefined) dbUpdates.nota_interna     = updates.notaInterna;
  if (updates.horaLlegada     !== undefined) dbUpdates.hora_llegada     = updates.horaLlegada;
  if (updates.horaAtencion    !== undefined) dbUpdates.hora_atencion    = updates.horaAtencion;
  if (updates.fechaTurno      !== undefined) dbUpdates.fecha_turno      = updates.fechaTurno;
  if (updates.esSobreturno    !== undefined) dbUpdates.es_sobreturno    = updates.esSobreturno;
  if (updates.esVideoconsulta !== undefined) dbUpdates.es_videoconsulta = updates.esVideoconsulta;
  if (updates.profesionalEmail!== undefined) dbUpdates.profesional_email = updates.profesionalEmail;
  if (updates.especialidad    !== undefined) dbUpdates.especialidad     = updates.especialidad;

  if (updates.estado && current) {
    if (updates.estado === EstadoTurnoDia.EN_ESPERA && !current.hora_llegada)
      dbUpdates.hora_llegada = new Date().toISOString();
    if (updates.estado === EstadoTurnoDia.ATENDIDO && !current.hora_atencion)
      dbUpdates.hora_atencion = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from('turnos').update(dbUpdates).eq('id_turno', turnoId).select().single();
  if (error) handleSupabaseError(error);
  return mapTurno(data);
}

async function simulateDailyTrigger(): Promise<{ message: string; changes: number }> {
  // Turnos de días anteriores sin llegada registrada → AUSENTE (mismo criterio que el bot a las 7 h).
  const hoyAR = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  const { error: errAus } = await supabase
    .from('turnos')
    .update({ estado: EstadoTurnoDia.AUSENTE })
    .in('estado', [EstadoTurnoDia.AGENDADO, EstadoTurnoDia.CONFIRMADO])
    .is('hora_llegada', null)
    .lt('fecha_turno', `${hoyAR}T00:00:00-03:00`);
  if (errAus) handleSupabaseError(errAus);

  // El pase de PERIOPERATORIO a POSBARIATRICO ya no se hace por fecha: solo al guardar la fecha realizada
  // de la cirugía (updateCirugia).
  return { message: 'Proceso diario completado.', changes: 0 };
}

// ─── EVOLUCIONES ──────────────────────────────────────────────────────────────

async function createEvolucion(
  evolucionData: Omit<EvolucionClinica, 'idEvolucion'>,
  userRole: UserRole
): Promise<EvolucionClinica> {
  if (!canMedico(userRole)) throw new Error('Permiso denegado para crear evoluciones.');

  const { data, error } = await supabase.from('evoluciones').insert({
    id_paciente:        evolucionData.idPaciente,
    profesional_email:  evolucionData.emailProfesionalAutor,
    especialidad:       evolucionData.especialidad ?? null,
    peso_actual:        evolucionData.pesoActual ?? null,
    nota_clinica:       evolucionData.evolucionClinica,
    nota_confidencial:  evolucionData.notaConfidencial ?? null,
    fecha_consulta:     evolucionData.fechaConsulta,
  }).select().single();

  if (error) handleSupabaseError(error);
  return mapEvolucion(data);
}

async function updateEvolucion(
  idEvolucion: string,
  updates: Partial<Pick<EvolucionClinica, 'pesoActual' | 'evolucionClinica' | 'notaConfidencial'>>,
  user: Profesional
): Promise<EvolucionClinica> {
  if (!canMedico(user.rol)) throw new Error('Permiso denegado para editar evoluciones.');

  const { data: original, error: errGet } = await supabase
    .from('evoluciones').select('*').eq('id_evolucion', idEvolucion).single();
  if (errGet || !original) throw new Error('Evolución no encontrada.');
  if (original.profesional_email !== user.email)
    throw new Error('No puede editar una evolución de otro profesional.');
  if (!isToday(new Date(original.fecha_consulta)))
    throw new Error('Solo puede editar evoluciones creadas el día de hoy.');

  const dbUpdates: any = {};
  if (updates.pesoActual        !== undefined) dbUpdates.peso_actual       = updates.pesoActual;
  if (updates.evolucionClinica  !== undefined) dbUpdates.nota_clinica      = updates.evolucionClinica;
  if (updates.notaConfidencial  !== undefined) dbUpdates.nota_confidencial = updates.notaConfidencial;

  const { data, error } = await supabase
    .from('evoluciones').update(dbUpdates).eq('id_evolucion', idEvolucion).select().single();
  if (error) handleSupabaseError(error);
  return mapEvolucion(data);
}

// ─── HISTORIA CLÍNICA ─────────────────────────────────────────────────────────

async function updateHistoriaClinica(
  idPaciente: string,
  updates: Partial<Omit<HistoriaClinicaEstatica, 'idHistoria' | 'idPaciente' | 'imcInicial'>>,
  userRole: UserRole
): Promise<HistoriaClinicaEstatica> {
  if (!canMedico(userRole)) throw new Error('Permiso denegado para actualizar la historia clínica.');

  const { data: existing } = await supabase
    .from('historias_clinicas').select('*').eq('id_paciente', idPaciente).maybeSingle();

  const pesoBase = updates.pesoInicial ?? existing?.peso_inicial ?? 0;
  const tallaBase = updates.talla ?? existing?.talla_cm ?? 0;
  const tallaM = tallaBase / 100;
  const imc = tallaM > 0 ? parseFloat((pesoBase / (tallaM * tallaM)).toFixed(1)) : 0;

  const dbData: any = { id_paciente: idPaciente, imc_inicial: imc };
  if (updates.pesoInicial              !== undefined) dbData.peso_inicial             = updates.pesoInicial;
  if (updates.talla                    !== undefined) dbData.talla_cm                 = updates.talla;
  if (updates.comorbilidades           !== undefined) dbData.comorbilidades            = updates.comorbilidades;
  if (updates.antecedentesMedicos      !== undefined) dbData.antecedentes_medicos      = updates.antecedentesMedicos;
  if (updates.medicacionCronica        !== undefined) dbData.medicacion_cronica        = updates.medicacionCronica;
  if (updates.antecedentesQuirurgicos  !== undefined) dbData.antecedentes_quirurgicos  = updates.antecedentesQuirurgicos;
  if (updates.antecedentesNutricionales !== undefined) dbData.antecedentes_nutricionales = updates.antecedentesNutricionales;

  const { data, error } = await supabase
    .from('historias_clinicas')
    .upsert(dbData, { onConflict: 'id_paciente' })
    .select().single();
  if (error) handleSupabaseError(error);
  return mapHistoria(data);
}

// ─── ESTUDIOS ─────────────────────────────────────────────────────────────────

async function createEstudio(
  estudioData: Omit<EstudioRealizado, 'idEstudio'>,
  user: Profesional
): Promise<EstudioRealizado> {
  if (!canMedico(user.rol)) throw new Error('Permiso denegado para crear estudios.');

  const { data, error } = await supabase.from('estudios').insert({
    id_paciente:         estudioData.idPaciente,
    fecha_estudio:       estudioData.fecha,
    tipo_estudio:        estudioData.tipo,
    descripcion:         estudioData.descripcion ?? null,
    nombre_archivo_url:  estudioData.nombreArchivo ?? null,
    resultados:          estudioData.resultados ?? null,
    resultado_biopsia:   estudioData.resultadoBiopsia ?? null,
  }).select().single();
  if (error) handleSupabaseError(error);

  // Evolución automática
  const tipoLabel = TIPOS_ESTUDIO.find((t: any) => t.value === estudioData.tipo)?.label || estudioData.tipo;
  const hoy = new Date();
  const inicioDia = new Date(hoy); inicioDia.setHours(0, 0, 0, 0);
  const finDia    = new Date(hoy); finDia.setHours(23, 59, 59, 999);

  const { data: existingEvo } = await supabase
    .from('evoluciones')
    .select('id_evolucion, nota_clinica')
    .eq('id_paciente', estudioData.idPaciente)
    .eq('profesional_email', user.email)
    .gte('fecha_consulta', inicioDia.toISOString())
    .lte('fecha_consulta', finDia.toISOString())
    .maybeSingle();

  if (existingEvo) {
    await supabase.from('evoluciones').update({
      nota_clinica: existingEvo.nota_clinica + `\n- Se registra resultado de: ${tipoLabel}.`,
    }).eq('id_evolucion', existingEvo.id_evolucion);
  } else {
    await supabase.from('evoluciones').insert({
      id_paciente:       estudioData.idPaciente,
      profesional_email: user.email,
      especialidad:      user.especialidad ?? 'Médico',
      nota_clinica:      `Se registra resultado de: ${tipoLabel}.`,
      nota_confidencial: null,
    });
  }

  return mapEstudio(data);
}

async function updateEstudio(
  idEstudio: string,
  updates: Partial<EstudioRealizado>,
  userRole: UserRole
): Promise<EstudioRealizado> {
  if (!canMedico(userRole)) throw new Error('Permiso denegado para actualizar estudios.');

  const dbUpdates: any = {};
  if (updates.fecha            !== undefined) dbUpdates.fecha_estudio       = updates.fecha;
  if (updates.tipo             !== undefined) dbUpdates.tipo_estudio         = updates.tipo;
  if (updates.descripcion      !== undefined) dbUpdates.descripcion          = updates.descripcion;
  if (updates.nombreArchivo    !== undefined) dbUpdates.nombre_archivo_url   = updates.nombreArchivo;
  if (updates.resultados       !== undefined) dbUpdates.resultados           = updates.resultados;
  if (updates.resultadoBiopsia !== undefined) dbUpdates.resultado_biopsia    = updates.resultadoBiopsia;

  const { data, error } = await supabase
    .from('estudios').update(dbUpdates).eq('id_estudio', idEstudio).select().single();
  if (error) handleSupabaseError(error);
  return mapEstudio(data);
}

async function deleteEstudio(idEstudio: string, userRole: UserRole): Promise<void> {
  if (!canMedico(userRole)) throw new Error('Permiso denegado para eliminar estudios.');

  const { error } = await supabase.from('estudios').delete().eq('id_estudio', idEstudio);
  if (error) handleSupabaseError(error);
}

// ─── CIRUGÍA, NUTRICIÓN, PSICOLOGÍA ──────────────────────────────────────────

async function updateCirugiaInfo(
  idPaciente: string,
  updates: Partial<CirugiaInfo>,
  user: Profesional
): Promise<CirugiaInfo> {
  if (!canMedico(user.rol)) throw new Error('Permiso denegado.');

  const dbData: any = { id_paciente: idPaciente };
  if (updates.tipoCirugia            !== undefined) dbData.tipo_cirugia              = updates.tipoCirugia;
  if (updates.fechaProgramada        !== undefined) dbData.fecha_programada          = updates.fechaProgramada;
  if (updates.fechaRealizada         !== undefined) dbData.fecha_realizada           = updates.fechaRealizada;
  if (updates.notas                  !== undefined) dbData.notas                     = updates.notas;
  if (updates.nombreArchivoProtocolo !== undefined) dbData.nombre_archivo_protocolo  = updates.nombreArchivoProtocolo;

  const { data, error } = await supabase
    .from('cirugias').upsert(dbData, { onConflict: 'id_paciente' }).select().single();
  if (error) handleSupabaseError(error);

  if (updates.fechaProgramada) {
    await supabase.from('pacientes').update({
      fecha_cirugia: updates.fechaProgramada, etiqueta_activa: 'PERIOPERATORIO',
    }).eq('id_paciente', idPaciente);
  }
  if (updates.fechaRealizada) {
    await supabase.from('pacientes').update({ etiqueta_activa: 'POSBARIATRICO', cg_operado: true }).eq('id_paciente', idPaciente);
  }

  return mapCirugia(data);
}

async function updateNutricionInfo(
  idPaciente: string,
  updates: Partial<NutricionInfo>,
  user: Profesional
): Promise<NutricionInfo> {
  if (!canMedico(user.rol)) throw new Error('Permiso denegado.');

  const dbData: any = { id_paciente: idPaciente };
  if (updates.perimetroCintura    !== undefined) dbData.perimetro_cintura    = updates.perimetroCintura;
  if (updates.perimetroCuello     !== undefined) dbData.perimetro_cuello     = updates.perimetroCuello;
  if (updates.composicionCorporal !== undefined) dbData.composicion_corporal = updates.composicionCorporal;
  if (updates.habitosAlimentarios !== undefined) dbData.habitos_alimentarios = updates.habitosAlimentarios;
  if (updates.habitosEjercicio    !== undefined) dbData.habitos_ejercicio    = updates.habitosEjercicio;

  const { data, error } = await supabase
    .from('nutricion_info').upsert(dbData, { onConflict: 'id_paciente' }).select().single();
  if (error) handleSupabaseError(error);
  return mapNutricion(data);
}

async function updatePsicologiaInfo(
  idPaciente: string,
  updates: Partial<PsicologiaInfo>,
  user: Profesional
): Promise<PsicologiaInfo> {
  if (!canMedico(user.rol) && !user.especialidad?.toLowerCase().includes('psic')) {
    throw new Error('Solo un psicólogo puede editar estas notas.');
  }

  const { data: existing } = await supabase
    .from('psicologia_info').select('psicologo_email_autor').eq('id_paciente', idPaciente).maybeSingle();
  if (existing && existing.psicologo_email_autor !== user.email && user.rol !== UserRole.SUPERADMIN)
    throw new Error('No puede editar las notas de otro psicólogo.');

  const { data, error } = await supabase.from('psicologia_info').upsert({
    id_paciente:          idPaciente,
    psicologo_email_autor: user.email,
    notas_privadas:       updates.notasPrivadas ?? '',
  }, { onConflict: 'id_paciente' }).select().single();
  if (error) handleSupabaseError(error);
  return mapPsicologia(data);
}

// ─── INFORMES ─────────────────────────────────────────────────────────────────

async function guardarInforme(
  informeData: Omit<InformeClinico, 'idInforme' | 'fechaCreacion' | 'fechaUltimaEdicion'> & { idInforme?: string }
): Promise<InformeClinico> {
  if (informeData.idInforme) {
    const { data, error } = await supabase.from('informes').update({
      contenido:            informeData.contenido,
      tipo_informe:         informeData.tipoInforme,
      fecha_ultima_edicion: new Date().toISOString(),
    }).eq('id_informe', informeData.idInforme).select().single();
    if (error) handleSupabaseError(error);
    return mapInforme(data);
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase.from('informes').insert({
    id_paciente:          informeData.idPaciente,
    autor_email:          informeData.emailProfesionalAutor,
    tipo_informe:         informeData.tipoInforme ?? 'Resumen Clínico',
    contenido:            informeData.contenido,
    fecha_creacion:       now,
    fecha_ultima_edicion: now,
  }).select().single();
  if (error) handleSupabaseError(error);
  return mapInforme(data);
}

// ─── CRM ──────────────────────────────────────────────────────────────────────

async function getContactosCRM(): Promise<ContactoCRM[]> {
  const [
    contactos,
    pacientes,
    evoluciones,
    turnos,
    cirugias,
    carpetas,
    { data: profs },
  ] = await Promise.all([
    fetchAll<any>(supabase.from('crm_contactos').select('*')),
    fetchAll<any>(supabase.from('pacientes').select('id_paciente, nro_hc, dni, apellido, nombres, telefono, email, obra_social, etiqueta_activa, created_at, fecha_cirugia, modalidad_cobertura, cg_operado, ti_profesional_email')),
    fetchAll<any>(supabase.from('evoluciones').select('id_paciente, fecha_consulta').eq('is_deleted', false)),
    fetchAll<any>(supabase.from('turnos').select('id_paciente, fecha_turno, profesional_email').gt('fecha_turno', new Date().toISOString())),
    fetchAll<any>(supabase.from('cirugias').select('id_paciente, fecha_realizada, fecha_programada, tipo_cirugia')),
    fetchAll<any>(supabase.from('carpetas_quirurgicas').select('id_paciente, id_carpeta')),
    supabase.from('profesionales').select('email, nombres, apellido'),
  ]);

  const profMap: Record<string, string> = {};
  (profs ?? []).forEach((p: any) => { profMap[p.email] = `${p.nombres} ${p.apellido}`; });

  const pacMap: Record<string, any> = {};
  (pacientes ?? []).forEach((p: any) => { pacMap[p.id_paciente] = p; });

  const crmMap: Record<string, any> = {};
  (contactos ?? []).forEach((c: any) => { crmMap[c.id_contacto] = c; });

  const carpetaMap: Record<string, string> = {};
  (carpetas ?? []).forEach((c: any) => { carpetaMap[c.id_paciente] = c.id_carpeta; });

  // Pre-group records by patient ID for O(1) map lookups
  const evolucionesMap: Record<string, any[]> = {};
  (evoluciones ?? []).forEach((e: any) => {
    if (!evolucionesMap[e.id_paciente]) {
      evolucionesMap[e.id_paciente] = [];
    }
    evolucionesMap[e.id_paciente].push(e);
  });

  const turnosMap: Record<string, any[]> = {};
  (turnos ?? []).forEach((t: any) => {
    if (!turnosMap[t.id_paciente]) {
      turnosMap[t.id_paciente] = [];
    }
    turnosMap[t.id_paciente].push(t);
  });

  const cirugiaMap: Record<string, any> = {};
  (cirugias ?? []).forEach((c: any) => {
    cirugiaMap[c.id_paciente] = c;
  });

  const result: ContactoCRM[] = [];

  for (const pac of (pacientes ?? [])) {
    const crm = crmMap[pac.id_paciente] ?? {};
    const patientEvos = evolucionesMap[pac.id_paciente] ?? [];
    const lastEvo = patientEvos.length > 0
      ? [...patientEvos].sort((a: any, b: any) => new Date(b.fecha_consulta).getTime() - new Date(a.fecha_consulta).getTime())[0]
      : null;

    const patientTurnos = turnosMap[pac.id_paciente] ?? [];
    const nextTurno = patientTurnos.length > 0
      ? [...patientTurnos].sort((a: any, b: any) => new Date(a.fecha_turno).getTime() - new Date(b.fecha_turno).getTime())[0]
      : null;

    const cirugia = cirugiaMap[pac.id_paciente];

    let priority: Priority = prioridadFromDB(crm.prioridad);
    if (priority === Priority.NORMAL) {
      if (['DEFINIR_CIRUGIA', 'PERIOPERATORIO'].includes(pac.etiqueta_activa)) priority = Priority.ALTA;
      else if (pac.etiqueta_activa === 'PREBARIATRICO_AVANZADO') priority = Priority.MEDIA;
    }

    result.push({
      id: pac.id_paciente,
      nroHc: pac.nro_hc ?? undefined,
      dni: pac.dni ?? '',
      lastName: pac.apellido ?? '',
      firstName: pac.nombres ?? '',
      phone: pac.telefono ?? '',
      email: pac.email ?? '',
      socialInsurance: pac.obra_social ?? '',
      tag: mapEtiquetaToTag(pac.etiqueta_activa),
      priority,
      startDate: crm.fecha_ingreso ?? pac.created_at?.split('T')[0] ?? '',
      isPatient: true,
      canalOrigen: crm.canal_origen ?? undefined,
      estadoSeguimiento: crm.estado_seguimiento ?? undefined,
      lostReason: crm.lostReason ?? crm.motivo_perdida ?? null,
      lostTimestamp: crm.lostTimestamp ?? crm.fecha_perdida ?? null,
      surgeryDate: pac.fecha_cirugia ?? cirugia?.fecha_realizada ?? cirugia?.fecha_programada ?? null,
      surgeryType: cirugia?.tipo_cirugia ?? null,
      folderId: carpetaMap[pac.id_paciente] ?? null,
      lastConsultationDate: lastEvo ? lastEvo.fecha_consulta.split('T')[0] : null,
      nextConsultation: nextTurno ? {
        date: nextTurno.fecha_turno.split('T')[0],
        time: format(new Date(nextTurno.fecha_turno), 'HH:mm'),
        professional: profMap[nextTurno.profesional_email] ?? nextTurno.profesional_email,
      } : null,
      modalidadCobertura: pac.modalidad_cobertura ?? crm.modalidad_cobertura ?? 'Obra Social',
      cgOperado: pac.cg_operado ?? false,
      tiProfesionalEmail: pac.ti_profesional_email ?? '',
    });
  }

  for (const c of (contactos ?? [])) {
    if (c.is_patient || pacMap[c.id_contacto]) continue;
    result.push(mapContacto(c));
  }

  return result.sort((a, b) => (a.lastName > b.lastName ? 1 : -1));
}

async function updateContactoCRM(id: string, updates: Partial<ContactoCRM>): Promise<Partial<ContactoCRM>> {
  const dbUpdates: any = {};
  if (updates.priority          !== undefined) dbUpdates.prioridad         = prioridadToDB(updates.priority);
  if (updates.estadoSeguimiento !== undefined) dbUpdates.estado_seguimiento = updates.estadoSeguimiento;
  if (updates.lostReason        !== undefined) dbUpdates.motivo_perdida    = updates.lostReason;
  if (updates.lostTimestamp     !== undefined) dbUpdates.fecha_perdida     = updates.lostTimestamp;
  if (updates.modalidadCobertura!== undefined) dbUpdates.modalidad_cobertura= updates.modalidadCobertura;

  // Simple UPDATE — only touch the columns that changed
  const { error } = await supabase
    .from('crm_contactos')
    .update(dbUpdates)
    .eq('id_contacto', id);

  if (error) {
    console.error('[CRM] update error:', error);
    throw new Error(error.message);
  }

  return updates;
}

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function createProspecto(
  prospectoData: Pick<ContactoCRM, 'firstName' | 'lastName' | 'phone' | 'email' | 'canalOrigen'>
): Promise<Partial<ContactoCRM>> {
  const newId = generateUUID();
  const today = new Date().toISOString().split('T')[0];
  const { error } = await supabase.from('crm_contactos').insert({
    id_contacto:        newId,
    nombres:            prospectoData.firstName,
    apellido:           prospectoData.lastName,
    telefono:           prospectoData.phone,
    email:              prospectoData.email,
    canal_origen:       prospectoData.canalOrigen ?? null,
    is_patient:         false,
    estado_seguimiento: ProspectoEstadoSeguimiento.NUEVO,
    prioridad:          prioridadToDB(Priority.NORMAL),
    fecha_ingreso:      today,
  });
  if (error) handleSupabaseError(error);
  return { id: newId, ...prospectoData, isPatient: false };
}


async function getCrmHistory(): Promise<CrmHistoryEntry[]> {
  const entries: CrmHistoryEntry[] = [];

  // 1. Contact registrations
  const { data: contacts } = await supabase
    .from('crm_contactos')
    .select('id_contacto, fecha_ingreso')
    .order('fecha_ingreso', { ascending: false })
    .limit(100);

  const contactIds = (contacts ?? []).map((c: any) => c.id_contacto).filter(Boolean);
  let pacMap: Record<string, { apellido: string; nombres: string }> = {};

  if (contactIds.length > 0) {
    const { data: pacs } = await supabase
      .from('pacientes')
      .select('id_paciente, apellido, nombres')
      .in('id_paciente', contactIds);

    (pacs ?? []).forEach((p: any) => {
      pacMap[p.id_paciente] = { apellido: p.apellido ?? '', nombres: p.nombres ?? '' };
    });
  }

  (contacts ?? []).forEach((row: any, i: number) => {
    const pacInfo = pacMap[row.id_contacto];
    const nombre = pacInfo
      ? `${pacInfo.apellido ?? ''}, ${pacInfo.nombres ?? ''}`
      : row.id_contacto;
    entries.push({
      id: `reg-${i}`,
      patientId: row.id_contacto,
      patientName: nombre,
      actionType: 'Registro de contacto',
      note: '',
      date: row.fecha_ingreso ? new Date(row.fecha_ingreso).toISOString() : new Date().toISOString(),
      author: '',
    });
  });

  // 2. Task history (completed tasks)
  const { data: tareas } = await supabase
    .from('tareas')
    .select('id_tarea, id_paciente, descripcion, estado, created_at, completed_at, asignado_a_email, pacientes(apellido, nombres)')
    .order('created_at', { ascending: false })
    .limit(200);

  (tareas ?? []).forEach((row: any, i: number) => {
    const nombre = row.pacientes
      ? `${row.pacientes.apellido ?? ''}, ${row.pacientes.nombres ?? ''}`
      : row.id_paciente;

    entries.push({
      id: `tarea-creada-${i}`,
      patientId: row.id_paciente,
      patientName: nombre,
      actionType: 'Tarea creada',
      note: row.descripcion ?? '',
      date: row.created_at ?? new Date().toISOString(),
      author: row.asignado_a_email ?? '',
    });

    if (row.completed_at && row.estado === TaskStatus.HECHO) {
      entries.push({
        id: `tarea-completada-${i}`,
        patientId: row.id_paciente,
        patientName: nombre,
        actionType: 'Tarea completada',
        note: row.descripcion ?? '',
        date: row.completed_at,
        author: row.asignado_a_email ?? '',
      });
    }

    if (row.estado === TaskStatus.POSPUESTO) {
      entries.push({
        id: `tarea-pospuesta-${i}`,
        patientId: row.id_paciente,
        patientName: nombre,
        actionType: 'Tarea pospuesta',
        note: row.descripcion ?? '',
        date: row.created_at ?? new Date().toISOString(),
        author: row.asignado_a_email ?? '',
      });
    }
  });

  // Sort all entries descending by date
  entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return entries;
}

// ─── TAREAS ───────────────────────────────────────────────────────────────────

async function getTasks(): Promise<Task[]> {
  const query = supabase.from('tareas').select('*, pacientes(apellido, nombres)').order('fecha_vencimiento');
  const data = await fetchAll<any>(query);
  return (data ?? []).map(mapTask);
}

async function getTasksForUser(email: string): Promise<Task[]> {
  const query = supabase
    .from('tareas').select('*, pacientes(apellido, nombres)')
    .eq('asignado_a_email', email).eq('estado', TaskStatus.PENDIENTE).order('fecha_vencimiento');
  const data = await fetchAll<any>(query);
  return (data ?? []).map(mapTask);
}

async function addTask(task: Task): Promise<Task> {
  const { data, error } = await supabase.from('tareas').insert({
    id_paciente:       task.patientId,
    descripcion:       task.description,
    fecha_vencimiento: task.dueDate,
    estado:            task.status,
    asignado_a_email:  task.assigneeEmail ?? null,
    creado_por_email:  task.creatorEmail  ?? null,
  }).select('*, pacientes(apellido, nombres)').single();
  if (error) handleSupabaseError(error);
  return mapTask(data);
}

async function createTask(
  taskData: Omit<Task, 'id' | 'createdAt' | 'completedAt' | 'status'>
): Promise<Task> {
  const { data, error } = await supabase.from('tareas').insert({
    id_paciente:       taskData.patientId,
    descripcion:       taskData.description,
    fecha_vencimiento: taskData.dueDate,
    estado:            TaskStatus.PENDIENTE,
    asignado_a_email:  taskData.assigneeEmail ?? null,
    creado_por_email:  taskData.creatorEmail  ?? null,
  }).select('*, pacientes(apellido, nombres)').single();
  if (error) handleSupabaseError(error);
  return mapTask(data);
}

async function updateTask(id: string, updates: Partial<Task>): Promise<Task> {
  const dbUpdates: any = {};
  if (updates.status      !== undefined) dbUpdates.estado            = updates.status;
  if (updates.completedAt !== undefined) dbUpdates.completed_at      = updates.completedAt;
  if (updates.description !== undefined) dbUpdates.descripcion       = updates.description;
  if (updates.dueDate     !== undefined) dbUpdates.fecha_vencimiento = updates.dueDate;

  const { data, error } = await supabase
    .from('tareas').update(dbUpdates).eq('id_tarea', id)
    .select('*, pacientes(apellido, nombres)').single();
  if (error) handleSupabaseError(error);
  return mapTask(data);
}

// ─── CARPETAS ─────────────────────────────────────────────────────────────────

async function getFolders(): Promise<Folder[]> {
  const { data, error } = await supabase.from('carpetas_quirurgicas').select('*');
  if (error) handleSupabaseError(error);
  return (data ?? []).map(mapFolder);
}

// Helper: check if a string is a valid UUID
function isValidUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

async function updateFolder(folder: Folder): Promise<Folder> {
  // 1. Fetch current folder to see previous state (to avoid duplicate history entries)
  let oldState: string | null = null;
  if (folder.id && isValidUUID(folder.id)) {
    const { data: existing } = await supabase
      .from('carpetas_quirurgicas')
      .select('estado_tracking')
      .eq('id_paciente', folder.patientId)
      .maybeSingle();
    oldState = existing?.estado_tracking || null;
  }

  // Build the payload — only include id_carpeta if it's already a real UUID.
  // When creating a new folder the frontend sets a temporary string like
  // "folder-P-007"; omitting it lets Supabase generate a proper UUID.
  const payload: Record<string, any> = {
    id_paciente:              folder.patientId,
    estado_tracking:          folder.trackingState,
    checklist:                folder.checklist,
    fecha_pedido:             folder.requestDate,
    fecha_entrega_paciente:   folder.deliveredToPatientDate,
    fecha_presentacion_os:    folder.submittedDate,
    fecha_autorizacion:       folder.authorizedDate,
    link_drive:               folder.driveLink,
    notas:                    JSON.stringify(folder.notes),
    cirujano_nombre:          folder.surgeon,
    nutricionista_nombre:     folder.nutritionist,
    psicologo_nombre:         folder.psychologist,
    fecha_cirugia_programada: folder.scheduledSurgeryDate,
    hora_cirugia_programada:  folder.scheduledSurgeryTime,
  };

  if (folder.id && isValidUUID(folder.id)) {
    payload.id_carpeta = folder.id;
  }

  const { data, error } = await supabase
    .from('carpetas_quirurgicas')
    .upsert(payload, { onConflict: 'id_paciente' })
    .select()
    .single();
  if (error) handleSupabaseError(error);

  // Trigger: if a folder is updated to FolderTrackingStatus.AUTORIZADA and it wasn't authorized before:
  if (folder.trackingState === FolderTrackingStatus.AUTORIZADA && oldState !== FolderTrackingStatus.AUTORIZADA) {
    // a. Update patient's tag to 'DEFINIR_CIRUGIA'
    await supabase
      .from('pacientes')
      .update({ etiqueta_activa: 'DEFINIR_CIRUGIA' })
      .eq('id_paciente', folder.patientId);

    // b. Insert system note into 'evoluciones'
    const currentUser = await getCurrentUser();
    const authorEmail = currentUser?.email ?? 'sistema@plenus.com';
    const authorSpecialty = currentUser?.especialidad ?? 'Coordinación';

    await supabase.from('evoluciones').insert({
      id_paciente:        folder.patientId,
      profesional_email:  authorEmail,
      especialidad:       authorSpecialty,
      nota_clinica:       'Automático - Carpeta autorizada',
      fecha_consulta:     new Date().toISOString(),
    });
  }

  return mapFolder(data);
}

// ─── CONFIGURACIÓN CRM ────────────────────────────────────────────────────────

async function getCrmSimpleProfessionals(): Promise<CrmSimpleProfessionals> {
  const { data, error } = await supabase
    .from('profesionales').select('email, nombres, apellido, especialidad').eq('activo', true);
  if (error) handleSupabaseError(error);

  const surgeons: string[]     = [];
  const nutritionists: string[] = [];
  const psychologists: string[] = [];
  const todos: { nombre: string; email: string }[] = [];

  (data ?? []).forEach((p: any) => {
    const name = `${p.nombres} ${p.apellido}`;
    const esp  = (p.especialidad ?? '').toLowerCase();
    todos.push({ nombre: name, email: p.email });
    if (esp.includes('cirug') || esp.includes('ciruj') || esp.includes('bariat')) surgeons.push(name);
    else if (esp.includes('nutri')) nutritionists.push(name);
    else if (esp.includes('psic') || esp.includes('psiq'))  psychologists.push(name);
  });

  return { surgeons, nutritionists, psychologists, todos };
}

async function updateCrmSimpleProfessionals(p: CrmSimpleProfessionals): Promise<CrmSimpleProfessionals> {
  return p;
}

async function getMessageTemplates(): Promise<MessageTemplate[]> {
  const { data } = await supabase
    .from('configuracion_sistema').select('plantillas_mensajes').eq('id', 1).maybeSingle();
  return (data as any)?.plantillas_mensajes ?? [];
}

async function updateMessageTemplates(t: MessageTemplate[]): Promise<MessageTemplate[]> {
  await supabase.from('configuracion_sistema')
    .upsert({ id: 1, plantillas_mensajes: t } as any, { onConflict: 'id' });
  return t;
}

// ─── IA ───────────────────────────────────────────────────────────────────────

async function generateWhatsAppMessage(patient: ContactoCRM, goal: string): Promise<string> {
  try {
    return `Hola ${patient.firstName}, te escribimos para: ${goal}. Quedamos a tu disposición. Saludos, el equipo de Plenus.`;
  } catch (error) {
    return `Hola ${patient.firstName}, te escribimos para: ${goal}. Quedamos a tu disposición.`;
  }
}

// ─── AUTH ─────────────────────────────────────────────────────────────────────

async function signIn(email: string, password: string): Promise<Profesional> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error('Email o contraseña incorrectos.');

  const { data: prof, error: profError } = await supabase
    .from('profesionales')
    .select('*')
    .eq('email', data.user.email)
    .single();

  if (profError || !prof) throw new Error('Usuario no encontrado en el sistema. Contacte al administrador.');
  if (!prof.activo) throw new Error('Tu cuenta está inactiva. Contacte al administrador.');

  return mapProfesional(prof);
}

async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

async function getCurrentUser(): Promise<Profesional | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user?.email) return null;

  const { data: prof } = await supabase
    .from('profesionales')
    .select('*')
    .eq('email', session.user.email)
    .single();

  return prof ? mapProfesional(prof) : null;
}

async function inviteUsuario(
  profesionalData: Omit<Profesional, 'activo'>,
  userRole: UserRole
): Promise<void> {
  if (!canAdmin(userRole)) throw new Error('Permiso denegado.');

  const { error: insertError } = await supabase.from('profesionales').insert({
    email:        profesionalData.email,
    nombres:      profesionalData.nombres,
    apellido:     profesionalData.apellido,
    rol:          profesionalData.rol,
    activo:       true,
    especialidad: profesionalData.especialidad ?? null,
    matricula:    profesionalData.matricula    ?? null,
    telefono:     profesionalData.telefono     ?? null,
  });
  if (insertError) throw new Error('Error al crear el perfil: ' + insertError.message);
}

// ─── ESTADÍSTICAS ─────────────────────────────────────────────────────────────

export interface EstadisticasGenerales {
  pacientesPorEtapa: Record<string, number>;
  pacientesPorObraSocial: Record<string, number>;
  turnosPorEstado: Record<string, number>;
  turnosPorProfesional: { profesional: string; atendidos: number; cancelados: number; ausentes: number }[];
  totalPacientes: number;
  totalProspectos: number;
  nuevosUltimos30dias: number;
}

async function getEstadisticas(): Promise<any> {
  const [
    pacientes,
    turnos,
    crm,
    { data: profs },
    cirugias,
    carpetas,
  ] = await Promise.all([
    fetchAll<any>(supabase.from('pacientes').select('id_paciente, etiqueta_activa, obra_social, created_at, fecha_cirugia, cirujano_asignado_email, nutricionista_asignado_email, psicologo_asignado_email, nombres, apellido')),
    fetchAll<any>(supabase.from('turnos').select('id_paciente, estado, profesional_email, fecha_turno, especialidad, valor_cobrado, metodo_pago, creado_por_email')),
    fetchAll<any>(supabase.from('crm_contactos').select('id_contacto, is_patient, fecha_ingreso, estado_seguimiento, canal_origen')),
    supabase.from('profesionales').select('email, nombres, apellido, activo, especialidad'),
    fetchAll<any>(supabase.from('cirugias').select('id_paciente, fecha_realizada, fecha_programada, tipo_cirugia')),
    fetchAll<any>(supabase.from('carpetas_quirurgicas').select('id_paciente, estado_tracking, fecha_pedido, fecha_entrega_paciente, fecha_presentacion_os, fecha_autorizacion')),
  ]);

  let historialEtiquetas: any[] = [];
  try {
    const { data, error } = await supabase.from('historial_etiquetas').select('id_paciente, etiqueta, fecha_cambio');
    if (!error && data) {
      historialEtiquetas = data;
    }
  } catch (err) {
    console.warn("historial_etiquetas table not found, falling back to simulated transitions.", err);
  }

  const profMap: Record<string, string> = {};
  (profs ?? []).forEach((p: any) => { profMap[p.email] = `${p.apellido}, ${p.nombres}`; });

  const pacientesPorEtapa: Record<string, number> = {};
  const pacientesPorObraSocial: Record<string, number> = {};
  let totalPacientes = 0;

  (pacientes ?? []).forEach((p: any) => {
    const etapa = p.etiqueta_activa ?? 'Sin etiqueta';
    pacientesPorEtapa[etapa] = (pacientesPorEtapa[etapa] ?? 0) + 1;
    const os = p.obra_social ?? 'Sin obra social';
    pacientesPorObraSocial[os] = (pacientesPorObraSocial[os] ?? 0) + 1;
    totalPacientes++;
  });

  const turnosPorEstado: Record<string, number> = {};
  const profStats: Record<string, { atendidos: number; cancelados: number; ausentes: number }> = {};

  (turnos ?? []).forEach((t: any) => {
    turnosPorEstado[t.estado] = (turnosPorEstado[t.estado] ?? 0) + 1;
    const email = t.profesional_email;
    if (!profStats[email]) profStats[email] = { atendidos: 0, cancelados: 0, ausentes: 0 };
    if (t.estado === EstadoTurnoDia.ATENDIDO) profStats[email].atendidos++;
    if (t.estado === EstadoTurnoDia.CANCELADO) profStats[email].cancelados++;
    if (t.estado === EstadoTurnoDia.AUSENTE) profStats[email].ausentes++;
  });

  const turnosPorProfesional = Object.entries(profStats).map(([email, s]) => ({
    profesional: profMap[email] ?? email,
    ...s,
  })).sort((a, b) => b.atendidos - a.atendidos);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const totalProspectos = (crm ?? []).filter((c: any) => !c.is_patient).length;
  const nuevosUltimos30dias = (crm ?? []).filter((c: any) => c.fecha_ingreso && new Date(c.fecha_ingreso) >= thirtyDaysAgo).length;

  return {
    pacientesPorEtapa,
    pacientesPorObraSocial,
    turnosPorEstado,
    turnosPorProfesional,
    totalPacientes,
    totalProspectos,
    nuevosUltimos30dias,
    rawTurnos: turnos,
    rawCrm: crm,
    rawPacientes: pacientes,
    rawProfesionales: profs ?? [],
    rawCirugias: cirugias,
    rawCarpetas: carpetas,
    historialEtiquetas,
  };
}

interface SlotDisponible {
  horaInicio: string;
  horaFin: string;
  disponible: boolean;
}

async function getDiasDisponiblesEnMes(
  profesionalEmail: string,
  year: number,
  month: number
): Promise<Set<string>> {
  const desde = format(new Date(year, month, 1), 'yyyy-MM-dd');
  const hasta = format(new Date(year, month + 1, 0), 'yyyy-MM-dd');
  const [prof, bloqueosCentro] = await Promise.all([
    getProfesional(profesionalEmail),
    getBloqueosCentroRango(desde, hasta),
  ]);
  const config = prof.config_turnos;
  const diasConSlots = new Set<string>();
  if (!config) return diasConSlots;

  // Días con agenda (semanal u horario especial) que no estén cerrados (feriado / cierre del centro / día bloqueado)
  // y a los que les quede al menos un horario sin bloquear.
  for (const dateStr of fechasEnRango(desde, hasta)) {
    if (isDiaBloqueado(dateStr, config, bloqueosCentro)) continue;
    if (filtrarSlotsBloqueados(dateStr, generarSlotsDelDia(dateStr, config), config, bloqueosCentro).length > 0)
      diasConSlots.add(dateStr);
  }

  return diasConSlots;
}

async function getSlotsDisponibles(
  profesionalEmail: string,
  date: Date
): Promise<SlotDisponible[]> {
  const dateStr = format(date, 'yyyy-MM-dd');
  const [prof, bloqueosCentro] = await Promise.all([
    getProfesional(profesionalEmail),
    getBloqueosCentroRango(dateStr, dateStr),
  ]);
  const config = prof.config_turnos;
  if (!config) return [];

  // Feriados, cierres del centro, días y horarios bloqueados del profesional no se ofrecen.
  const slotsDelDia = filtrarSlotsBloqueados(dateStr, generarSlotsDelDia(dateStr, config), config, bloqueosCentro);
  if (slotsDelDia.length === 0) return [];

  const inicio = new Date(date);
  inicio.setHours(0, 0, 0, 0);
  const fin = new Date(date);
  fin.setHours(23, 59, 59, 999);

  const { data: turnos, error } = await supabase
    .from('turnos')
    .select('*')
    .eq('profesional_email', profesionalEmail)
    .neq('estado', 'CANCELADO')
    .gte('fecha_turno', inicio.toISOString())
    .lte('fecha_turno', fin.toISOString());

  if (error) handleSupabaseError(error);

  const bookedTimes = new Set<string>();
  (turnos ?? []).forEach((t: any) => {
    const tDate = new Date(t.fecha_turno);
    const hh = String(tDate.getHours()).padStart(2, '0');
    const mm = String(tDate.getMinutes()).padStart(2, '0');
    bookedTimes.add(`${hh}:${mm}`);
  });

  return slotsDelDia.map(s => ({ ...s, disponible: !bookedTimes.has(s.horaInicio) }));
}

// ─── BACKUP ───────────────────────────────────────────────────────────────────

async function exportBackup(): Promise<object> {
  const [
    pacientes,
    turnos,
    crm,
    profesionales,
    evoluciones,
    informes,
    tareas,
    carpetas,
  ] = await Promise.all([
    fetchAll<any>(supabase.from('pacientes').select('*')),
    fetchAll<any>(supabase.from('turnos').select('*')),
    fetchAll<any>(supabase.from('crm_contactos').select('*')),
    fetchAll<any>(supabase.from('profesionales').select('*')),
    fetchAll<any>(supabase.from('evoluciones').select('*')),
    fetchAll<any>(supabase.from('informes').select('*')),
    fetchAll<any>(supabase.from('tareas').select('*')),
    fetchAll<any>(supabase.from('carpetas_quirurgicas').select('*')),
  ]);

  return {
    exportDate: new Date().toISOString(),
    version: '1.0',
    data: { pacientes, turnos, crm_contactos: crm, profesionales, evoluciones, informes, tareas, carpetas_quirurgicas: carpetas },
  };
}

// URLs firmadas de larga duración (10 años): funcionan tanto si el bucket
// 'estudios' es público como si es privado, a diferencia de getPublicUrl(),
// que devuelve un link roto cuando el bucket no está marcado como público.
const SIGNED_URL_EXPIRY_SECONDS = 60 * 60 * 24 * 365 * 10;

async function uploadEstudioFile(idPaciente: string, file: File, carpeta: string = ''): Promise<string> {
  const fileName = `${Date.now()}_${file.name}`;
  const filePath = carpeta ? `${idPaciente}/${carpeta}/${fileName}` : `${idPaciente}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from('estudios')
    .upload(filePath, file);

  if (uploadError) throw uploadError;

  const { data, error: signError } = await supabase.storage
    .from('estudios')
    .createSignedUrl(filePath, SIGNED_URL_EXPIRY_SECONDS);

  if (signError) throw signError;

  return data.signedUrl;
}

// ─── WHATSAPP INBOX ──────────────────────────────────────────────────────────

// Valor por defecto para que el CRM publicado funcione aunque el hosting no tenga la variable (la URL no es secreta).
const N8N_WHATSAPP_SEND_URL = (import.meta.env.VITE_N8N_WHATSAPP_SEND_URL as string | undefined)
  || 'https://juanpmendoza.app.n8n.cloud/webhook/whatsapp-enviar-humano';
const N8N_WHATSAPP_CONFIRM_URL = (import.meta.env.VITE_N8N_WHATSAPP_CONFIRM_URL as string | undefined)
  ?? N8N_WHATSAPP_SEND_URL?.replace('whatsapp-enviar-humano', 'whatsapp-confirmar-prereserva');
// Si en n8n se define CRM_WEBHOOK_SECRET, los webhooks del CRM exigen este header.
const N8N_CRM_SECRET = import.meta.env.VITE_N8N_CRM_SECRET as string | undefined;

function headersN8n(): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(N8N_CRM_SECRET ? { 'x-crm-secret': N8N_CRM_SECRET } : {}) };
}

async function postN8n(url: string, body: unknown): Promise<any> {
  const resp = await fetch(url, { method: 'POST', headers: headersN8n(), body: JSON.stringify(body) });
  const json = await resp.json().catch(() => null);
  if (!resp.ok || json?.ok === false) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('n8n rechazó el pedido por autenticación: revisá VITE_N8N_CRM_SECRET en el .env.');
    }
    throw new Error(json?.error || `n8n respondió con error (HTTP ${resp.status}).`);
  }
  return json;
}

function mapWhatsAppConversacion(row: any): WhatsAppConversacion {
  return {
    telefono: row.telefono,
    idPaciente: row.id_paciente ?? null,
    nombreContacto: row.nombre_contacto ?? null,
    ultimoMensaje: row.ultimo_mensaje ?? null,
    ultimoMensajeFecha: row.ultimo_mensaje_fecha ?? null,
    modo: (row.modo ?? 'bot') as 'bot' | 'humano',
    estado: (row.estado ?? 'abierta') as 'abierta' | 'atendida',
    atendidoPorEmail: row.atendido_por_email ?? null,
    derivado: row.derivado ?? false,
    derivadoMotivo: row.derivado_motivo ?? null,
    ultimaLectura: row.ultima_lectura ?? null,
    asignadoAEmail: row.asignado_a_email ?? null,
    canal: (row.canal ?? 'whatsapp') as 'whatsapp' | 'instagram',
    tipoContacto: (row.tipo_contacto ?? (row.id_paciente ? 'paciente' : 'desconocido')) as WhatsAppConversacion['tipoContacto'],
    idContacto: row.id_contacto != null ? String(row.id_contacto) : null,
    intentosVerificacion: Number(row.intentos_verificacion) || 0,
    intentosAgenda: Number(row.intentos_agenda) || 0,
    ultimoMensajeSistemaAt: row.ultimo_mensaje_sistema_at ?? null,
    ultimoMensajePacienteAt: row.ultimo_mensaje_paciente_at ?? null,
    linea: row.linea ?? null,
  };
}

// Números de WhatsApp conectados al bot (phone_number_id de Meta → nombre de la línea).
export const WHATSAPP_LINEAS: Record<string, { corto: string; numero: string }> = {
  '1455326170992909': { corto: 'Línea 1', numero: '381 208-8705' },
  '1469697102892058': { corto: 'Línea 2', numero: '381 210-0355' },
};
export const WHATSAPP_LINEA_2 = '1469697102892058';

function mapWhatsAppMensaje(row: any): WhatsAppMensaje {
  return {
    idMensaje: row.id_mensaje,
    telefono: row.telefono,
    remitente: row.remitente,
    texto: row.texto ?? '',
    fecha: row.fecha,
    tipo: (row.tipo ?? 'texto') as WhatsAppTipoMensaje,
    mediaPath: row.media_path ?? null,
    mediaUrl: null,
    mediaMime: row.media_mime ?? null,
    mediaNombre: row.media_nombre ?? null,
  };
}

const WHATSAPP_MEDIA_BUCKET = 'whatsapp-media';
const WHATSAPP_MEDIA_URL_TTL_S = 60 * 60;
// Cache de URLs firmadas: el polling recarga los mensajes cada pocos segundos y,
// sin cache, cada recarga cambiaría la URL y las imágenes parpadearían.
const signedMediaCache = new Map<string, { url: string; expira: number }>();

async function resolverUrlsMedia(paths: string[]): Promise<void> {
  const ahora = Date.now();
  const faltantes = paths.filter(p => {
    const c = signedMediaCache.get(p);
    return !c || c.expira - ahora < 5 * 60 * 1000;
  });
  if (faltantes.length === 0) return;
  const { data, error } = await supabase.storage
    .from(WHATSAPP_MEDIA_BUCKET)
    .createSignedUrls(faltantes, WHATSAPP_MEDIA_URL_TTL_S);
  if (error || !data) return;
  data.forEach(d => {
    if (d.path && d.signedUrl) {
      signedMediaCache.set(d.path, { url: d.signedUrl, expira: ahora + WHATSAPP_MEDIA_URL_TTL_S * 1000 });
    }
  });
}

function tipoDesdeMime(mime: string): WhatsAppTipoMensaje {
  if (mime.startsWith('image/')) return 'imagen';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'documento';
}

// Solo las columnas que usa la bandeja (sin los textos largos de los mensajes automáticos) y TODAS las filas
// (antes '*' bajaba ~1 MB cada 5 s y cortaba en 1000 conversaciones).
const COLS_CONVERSACION_WA = 'telefono,id_paciente,nombre_contacto,ultimo_mensaje,ultimo_mensaje_fecha,modo,estado,atendido_por_email,derivado,derivado_motivo,ultima_lectura,asignado_a_email,canal,tipo_contacto,id_contacto,intentos_verificacion,intentos_agenda,ultimo_mensaje_sistema_at,ultimo_mensaje_paciente_at,linea';
// Si la base tiene la columna actualizado_at (sql/whatsapp_bandeja_rapida.sql), la bandeja puede pedir solo lo que cambió.
let conversacionesIncrementales: boolean | null = null;
const maxActualizado = (filas: any[]): string | null =>
  filas.reduce<string | null>((m, r) => (r.actualizado_at && (!m || r.actualizado_at > m) ? r.actualizado_at : m), null);

async function getWhatsAppConversaciones(): Promise<WhatsAppConversacion[]> {
  return (await getWhatsAppConversacionesCompletas()).convs;
}

// Carga completa. `hasta` = marca para pedir después solo los cambios (null si la base no lo permite todavía).
async function getWhatsAppConversacionesCompletas(): Promise<{ convs: WhatsAppConversacion[]; hasta: string | null }> {
  const consulta = (cols: string) => fetchAll<any>(supabase
    .from('whatsapp_conversaciones')
    .select(cols)
    .order('ultimo_mensaje_fecha', { ascending: false, nullsFirst: false })
    .order('telefono'));
  if (conversacionesIncrementales !== false) {
    try {
      const filas = await consulta(`${COLS_CONVERSACION_WA},actualizado_at`);
      conversacionesIncrementales = true;
      return { convs: filas.map(mapWhatsAppConversacion), hasta: maxActualizado(filas) };
    } catch (e: any) {
      if (e?.code !== '42703' && !/actualizado_at/.test(String(e?.message ?? ''))) handleSupabaseError(e);
      conversacionesIncrementales = false; // columna todavía no creada: carga completa como antes
    }
  }
  const filas = await consulta(COLS_CONVERSACION_WA);
  return { convs: filas.map(mapWhatsAppConversacion), hasta: null };
}

// Solo las conversaciones que cambiaron después de `desde` (con 2 s de margen por relojes).
async function getWhatsAppConversacionesCambiadas(desde: string): Promise<{ convs: WhatsAppConversacion[]; hasta: string }> {
  const margen = new Date(new Date(desde).getTime() - 2000).toISOString();
  const { data, error } = await supabase
    .from('whatsapp_conversaciones')
    .select(`${COLS_CONVERSACION_WA},actualizado_at`)
    .gt('actualizado_at', margen)
    .limit(1000);
  if (error) handleSupabaseError(error);
  const filas = data ?? [];
  return { convs: filas.map(mapWhatsAppConversacion), hasta: maxActualizado(filas) ?? desde };
}

// Conversaciones derivadas a secretaría que todavía no fueron marcadas como atendidas.
// Se usa para el badge de pendientes y las notificaciones del navegador.
async function getWhatsAppPendientes(): Promise<WhatsAppConversacion[]> {
  const { data, error } = await supabase
    .from('whatsapp_conversaciones')
    .select(COLS_CONVERSACION_WA)
    .eq('derivado', true)
    .neq('estado', 'atendida')
    .order('ultimo_mensaje_fecha', { ascending: false, nullsFirst: false });
  if (error) handleSupabaseError(error);
  return (data ?? []).map(mapWhatsAppConversacion);
}

async function getWhatsAppMensajes(telefono: string): Promise<WhatsAppMensaje[]> {
  const { data, error } = await supabase
    .from('whatsapp_mensajes')
    .select('*')
    .eq('telefono', telefono)
    .order('fecha', { ascending: true });
  if (error) handleSupabaseError(error);
  const mensajes = (data ?? []).map(mapWhatsAppMensaje);
  const paths = mensajes.map(m => m.mediaPath).filter((p): p is string => !!p);
  if (paths.length > 0) {
    await resolverUrlsMedia(paths);
    mensajes.forEach(m => {
      if (m.mediaPath) m.mediaUrl = signedMediaCache.get(m.mediaPath)?.url ?? null;
    });
  }
  return mensajes;
}

async function enviarMensajeWhatsApp(
  telefono: string,
  texto: string,
  emailSecretaria: string,
  archivo?: File,
): Promise<void> {
  if (!N8N_WHATSAPP_SEND_URL) {
    throw new Error('Falta configurar la variable de entorno VITE_N8N_WHATSAPP_SEND_URL con la URL del webhook de n8n.');
  }

  const body: Record<string, any> = { telefono, texto, email_secretaria: emailSecretaria, tipo: 'texto' };

  if (archivo) {
    const nombreSeguro = archivo.name.replace(/[^\w.\-]+/g, '_');
    const path = `${telefono}/${Date.now()}_${nombreSeguro}`;
    const { error: upErr } = await supabase.storage
      .from(WHATSAPP_MEDIA_BUCKET)
      .upload(path, archivo, { contentType: archivo.type || undefined });
    if (upErr) throw new Error(`No se pudo subir el archivo: ${upErr.message}`);
    // Meta descarga el archivo desde esta URL en el momento del envío.
    const { data: signed, error: signErr } = await supabase.storage
      .from(WHATSAPP_MEDIA_BUCKET)
      .createSignedUrl(path, WHATSAPP_MEDIA_URL_TTL_S);
    if (signErr || !signed) throw new Error('No se pudo generar el enlace del archivo.');

    Object.assign(body, {
      tipo: tipoDesdeMime(archivo.type || ''),
      media_path: path,
      media_url: signed.signedUrl,
      media_mime: archivo.type || 'application/octet-stream',
      media_nombre: archivo.name,
    });
  }

  try {
    await postN8n(N8N_WHATSAPP_SEND_URL, body);
  } catch (e: any) {
    throw new Error(`No se pudo enviar el mensaje: ${e.message}`);
  }
}

// ─── Iniciar chat con un paciente ────────────────────────────────────────────

// Mensaje de inicio (fuera de la ventana de 24 h), Pedidos 1.13: dos versiones según haya nombre en la ficha.
// Nunca se completa con "paciente" ni con el nombre del perfil de WhatsApp (1.3).
export const PLANTILLA_INICIO_CHAT = 'plenus_inicio_consulta';                       // {{1}} = nombre
export const PLANTILLA_INICIO_CHAT_SIN_NOMBRE = 'plenus_inicio_consulta_sin_nombre'; // sin variables
const PLANTILLA_INICIO_CHAT_ANTERIOR = 'plenus_inicio_secretaria';                   // solo mientras Meta no apruebe la nueva
export const textoPlantillaInicio = (nombre: string) => (nombre.trim()
  ? `Hola, ${nombre.trim()}. Te escribimos desde Plenus para retomar tu consulta. Respondé este mensaje y seguimos por acá.\n\nEl equipo de Plenus`
  : 'Hola. Te escribimos desde Plenus para retomar tu consulta. Respondé este mensaje y seguimos por acá.\n\nEl equipo de Plenus');
const textoPlantillaInicioAnterior = (nombre: string) =>
  `Hola, ${nombre}. Te escribimos desde la secretaría de Plenus por tu atención en el centro. Respondé este mensaje para continuar la conversación.\n\nEl equipo de Plenus`;
const plantillaSinAprobar = (msg: string) => /132001|does not exist in the translation/i.test(msg);

// Envío de indicaciones (Pedidos 19/11, sección 3): plantilla aprobada con un PDF en el encabezado. La usa la secretaría a mano.
export const PLANTILLA_INDICACIONES = 'plenus_envio_indicaciones';
export const textoPlantillaIndicaciones = (nombre: string) =>
  `Hola, ${nombre}, te enviamos las indicaciones del equipo de Plenus para esta etapa 👇 Guardalas para tenerlas siempre a mano. Si tenés alguna duda, respondé este mensaje.\n\nEl equipo de Plenus`;

async function enviarIndicacionesPdfWhatsApp(telefono: string, nombre: string, emailSecretaria: string, pdf: File): Promise<void> {
  const nombreSeguro = nombre.trim();
  // La plantilla lleva el nombre y nunca se completa con "paciente" (Pedidos 1.3)
  if (!nombreSeguro) throw new Error('La ficha no tiene nombre: completalo antes de enviar las indicaciones.');
  const path = `${telefono}/${Date.now()}_${pdf.name.replace(/[^\w.\-]+/g, '_')}`;
  const { error: upErr } = await supabase.storage.from(WHATSAPP_MEDIA_BUCKET).upload(path, pdf, { contentType: 'application/pdf' });
  if (upErr) throw new Error(`No se pudo subir el PDF: ${upErr.message}`);
  const { data: signed, error: signErr } = await supabase.storage.from(WHATSAPP_MEDIA_BUCKET).createSignedUrl(path, WHATSAPP_MEDIA_URL_TTL_S);
  if (signErr || !signed) throw new Error('No se pudo generar el enlace del PDF.');
  try {
    await postN8n(N8N_WHATSAPP_SEND_URL, {
      telefono,
      tipo: 'plantilla',
      plantilla: PLANTILLA_INDICACIONES,
      parametros: [nombreSeguro],
      texto: textoPlantillaIndicaciones(nombreSeguro),
      email_secretaria: emailSecretaria,
      media_url: signed.signedUrl,
      media_path: path,
      media_mime: 'application/pdf',
      media_nombre: pdf.name,
    });
  } catch (e: any) {
    const msg = String(e?.message ?? '');
    if (/132001|does not exist in the translation/i.test(msg)) throw new Error('La plantilla de indicaciones todavía no está aprobada por WhatsApp.');
    throw new Error(`No se pudieron enviar las indicaciones: ${msg}`);
  }
}

// Celular argentino → wa_id de Meta (549 + área + número, 10 dígitos nacionales). Misma lógica que el bot de n8n.
const AREAS_3 = new Set(['220', '221', '223', '230', '236', '237', '249', '260', '261', '263', '264', '266', '280', '291', '294', '297', '298', '299', '341', '342', '343', '345', '348', '351', '353', '358', '362', '364', '370', '376', '379', '380', '381', '383', '385', '387', '388']);
export function telefonoAWaId(tel: string | null | undefined): string | null {
  // Ficha con dos números ("3816661354 / 3816662005"): se usa el primero que sea un celular válido.
  const partes = String(tel ?? '').split(/\s*[\/,;|]\s*|\s+[yo]\s+|\s+-\s+/i).filter(Boolean);
  if (partes.length > 1) {
    for (const p of partes) { const w = telefonoAWaId(p); if (w) return w; }
    return null;
  }
  let d = String(tel ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('549')) d = d.slice(3);
  else if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) {
    const corte = d.startsWith('11') ? 2 : AREAS_3.has(d.slice(0, 3)) ? 3 : 4;
    if (d.slice(corte).startsWith('15')) d = d.slice(0, corte) + d.slice(corte + 2);
  }
  return d.length === 10 ? `549${d}` : null;
}

// Busca pacientes por nombre, apellido, DNI o teléfono (mínimo 3 caracteres).
async function buscarPacientesParaChat(q: string): Promise<PacienteChat[]> {
  const limpio = q.trim().replace(/[,()*%\\]/g, ' ').replace(/\s+/g, ' ');
  if (limpio.length < 3) return [];
  const digitos = limpio.replace(/\D/g, '');
  const palabras = limpio.split(' ').filter(p => p.length >= 2 && !/^\d+$/.test(p));
  let query = supabase.from('pacientes').select('id_paciente,nombres,apellido,dni,telefono').limit(15);
  if (digitos.length >= 3 && palabras.length === 0) {
    query = query.or(`dni.ilike.%${digitos}%,telefono.ilike.%${digitos}%`);
  } else {
    // Cada palabra tiene que aparecer en el nombre o en el apellido ("rosanna ledesma", "ledesma ros").
    palabras.forEach(p => { query = query.or(`nombres.ilike.%${p}%,apellido.ilike.%${p}%`); });
  }
  const { data, error } = await query.order('apellido');
  if (error) handleSupabaseError(error);
  return (data ?? []).map((p: any) => ({
    idPaciente: String(p.id_paciente),
    nombres: p.nombres ?? '',
    apellido: p.apellido ?? '',
    dni: p.dni ?? '',
    telefono: p.telefono ?? null,
    waId: telefonoAWaId(p.telefono),
  }));
}

// Crea (o asocia) la conversación de un paciente para poder escribirle desde el CRM. Devuelve el teléfono de la conversación.
async function iniciarConversacionWhatsApp(p: PacienteChat): Promise<string> {
  if (!p.waId) throw new Error('El paciente no tiene un celular válido cargado en su ficha.');
  const { data: existente, error: errSel } = await supabase
    .from('whatsapp_conversaciones').select('telefono,id_paciente').eq('telefono', p.waId).maybeSingle();
  if (errSel) handleSupabaseError(errSel);
  if (existente) {
    if (!existente.id_paciente) {
      const { error } = await supabase.from('whatsapp_conversaciones')
        .update({ id_paciente: p.idPaciente, tipo_contacto: 'paciente' }).eq('telefono', p.waId);
      if (error) handleSupabaseError(error);
    }
    return p.waId;
  }
  const { error } = await supabase.from('whatsapp_conversaciones').insert({
    telefono: p.waId,
    id_paciente: p.idPaciente,
    tipo_contacto: 'paciente',
    nombre_contacto: `${p.nombres} ${p.apellido}`.trim() || null,
    modo: 'humano',
    estado: 'abierta',
  });
  if (error) handleSupabaseError(error);
  return p.waId;
}

// Destino para abrir un chat del inbox desde otra pantalla (ficha, listado de prospectos…).
export interface DestinoChatWhatsApp {
  telefono: string | null | undefined;
  idPaciente?: string | null;
  idContacto?: string | null; // prospecto (crm_contactos)
  nombres?: string;
  apellido?: string;
}

// Deja lista la conversación del inbox para ese teléfono (la crea si no existe) y devuelve su teléfono.
// Las conversaciones nuevas no tienen línea: salen por la línea 1.
async function prepararConversacionWhatsApp(d: DestinoChatWhatsApp): Promise<string> {
  const waId = telefonoAWaId(d.telefono);
  if (!waId) throw new Error('El teléfono cargado no es un celular válido para WhatsApp: corregilo para poder escribirle.');
  if (d.idPaciente) {
    return iniciarConversacionWhatsApp({
      idPaciente: d.idPaciente, nombres: d.nombres ?? '', apellido: d.apellido ?? '', dni: '', telefono: d.telefono ?? null, waId,
    });
  }
  const { data: existente, error: errSel } = await supabase
    .from('whatsapp_conversaciones').select('telefono,id_paciente,id_contacto').eq('telefono', waId).maybeSingle();
  if (errSel) handleSupabaseError(errSel);
  if (existente) {
    if (d.idContacto && !existente.id_paciente && !existente.id_contacto) {
      const { error } = await supabase.from('whatsapp_conversaciones')
        .update({ id_contacto: d.idContacto, tipo_contacto: 'prospecto' }).eq('telefono', waId);
      if (error) handleSupabaseError(error);
    }
    return waId;
  }
  const { error } = await supabase.from('whatsapp_conversaciones').insert({
    telefono: waId,
    id_contacto: d.idContacto ?? null,
    tipo_contacto: d.idContacto ? 'prospecto' : 'desconocido',
    nombre_contacto: `${d.nombres ?? ''} ${d.apellido ?? ''}`.trim() || null,
    modo: 'humano',
    estado: 'abierta',
  });
  if (error) handleSupabaseError(error);
  return waId;
}

// Nombres de ficha (pacientes) y de prospecto (crm_contactos) para mostrar los chats del inbox.
async function getNombresContactosWhatsApp(
  idsPacientes: string[],
  idsContactos: string[],
): Promise<{ pacientes: Record<string, { nombres: string; apellido: string }>; contactos: Record<string, { nombres: string; apellido: string }> }> {
  const res = { pacientes: {} as Record<string, { nombres: string; apellido: string }>, contactos: {} as Record<string, { nombres: string; apellido: string }> };
  const lotes = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, i * 150 + 150));
  await Promise.all([
    ...lotes(idsPacientes).map(async ids => {
      const { data, error } = await supabase.from('pacientes').select('id_paciente,nombres,apellido').in('id_paciente', ids);
      if (error) handleSupabaseError(error);
      (data ?? []).forEach((p: any) => { res.pacientes[String(p.id_paciente)] = { nombres: p.nombres ?? '', apellido: p.apellido ?? '' }; });
    }),
    ...lotes(idsContactos).map(async ids => {
      const { data, error } = await supabase.from('crm_contactos').select('id_contacto,nombres,apellido').in('id_contacto', ids);
      if (error) handleSupabaseError(error);
      (data ?? []).forEach((c: any) => { res.contactos[String(c.id_contacto)] = { nombres: c.nombres ?? '', apellido: c.apellido ?? '' }; });
    }),
  ]);
  return res;
}

// Primer mensaje que escribió cada contacto (para exportar los que no contestaron).
async function getPrimerosMensajesWhatsApp(telefonos: string[]): Promise<Record<string, { texto: string; fecha: string; tipo: string }>> {
  const res: Record<string, { texto: string; fecha: string; tipo: string }> = {};
  for (let i = 0; i < telefonos.length; i += 100) {
    const filas = await fetchAll<any>(supabase.from('whatsapp_mensajes')
      .select('telefono,texto,fecha,tipo')
      .eq('remitente', 'paciente')
      .in('telefono', telefonos.slice(i, i + 100))
      .order('fecha', { ascending: true }));
    filas.forEach(m => { if (!res[m.telefono]) res[m.telefono] = { texto: m.texto ?? '', fecha: m.fecha, tipo: m.tipo ?? 'texto' }; });
  }
  return res;
}

// Último mensaje de cada conversación (columna del listado de prospectos).
async function getUltimosMensajesWhatsApp(): Promise<{ telefono: string; idContacto: string | null; ultimoMensaje: string | null; ultimoMensajeFecha: string | null }[]> {
  const filas = await fetchAll<any>(supabase.from('whatsapp_conversaciones').select('telefono,id_contacto,ultimo_mensaje,ultimo_mensaje_fecha'));
  return filas.map(r => ({
    telefono: r.telefono,
    idContacto: r.id_contacto != null ? String(r.id_contacto) : null,
    ultimoMensaje: r.ultimo_mensaje ?? null,
    ultimoMensajeFecha: r.ultimo_mensaje_fecha ?? null,
  }));
}

// Tras convertir un prospecto desde el chat: la conversación pasa a la ficha nueva.
async function vincularConversacionWhatsAppPaciente(telefono: string, idPaciente: string): Promise<void> {
  const { error } = await supabase.from('whatsapp_conversaciones')
    .update({ id_paciente: idPaciente, tipo_contacto: 'paciente', id_contacto: null }).eq('telefono', telefono);
  if (error) handleSupabaseError(error);
}

// Primer mensaje a un paciente fuera de la ventana de 24 h: va por plantilla aprobada (n8n la envía y la registra).
async function enviarPlantillaInicioWhatsApp(telefono: string, nombre: string, emailSecretaria: string): Promise<void> {
  const n = nombre.trim();
  const enviar = (plantilla: string, parametros: string[], texto: string) =>
    postN8n(N8N_WHATSAPP_SEND_URL, { telefono, tipo: 'plantilla', plantilla, parametros, texto, email_secretaria: emailSecretaria });
  try {
    await (n
      ? enviar(PLANTILLA_INICIO_CHAT, [n], textoPlantillaInicio(n))
      : enviar(PLANTILLA_INICIO_CHAT_SIN_NOMBRE, [], textoPlantillaInicio('')));
  } catch (e: any) {
    const msg = String(e?.message ?? '');
    // 132001: la plantilla todavía no está aprobada por Meta (o no existe en es_AR)
    if (plantillaSinAprobar(msg)) {
      // Mientras Meta aprueba la nueva, con nombre se usa la anterior (ya aprobada). Sin nombre no hay alternativa.
      if (n) {
        try { await enviar(PLANTILLA_INICIO_CHAT_ANTERIOR, [n], textoPlantillaInicioAnterior(n)); return; }
        catch (e2: any) { if (!plantillaSinAprobar(String(e2?.message ?? ''))) throw new Error(`No se pudo enviar el mensaje de inicio: ${e2?.message ?? ''}`); }
      }
      throw new Error(n
        ? 'El mensaje de inicio todavía no está aprobado por WhatsApp. Cuando Meta lo apruebe vas a poder usarlo; mientras tanto, comunicate por teléfono.'
        : 'El mensaje de inicio sin nombre todavía no está aprobado por WhatsApp. Si sabés el nombre, cargalo en la ficha; si no, comunicate por teléfono.');
    }
    throw new Error(`No se pudo enviar el mensaje de inicio: ${msg}`);
  }
}

// ─── Bot v4: prospectos, pre-reservas, cupos y cierres del centro ────────────

const PROSPECTO_BOT_COLS_BASE = 'id_contacto,nombres,apellido,dni,fecha_nacimiento,obra_social,nro_afiliado,estado,motivo_consulta,contacto_nombre,contacto_vinculo,telefono,id_turno_prereserva,ultimo_mensaje_at,estado_previo,estado_cambiado_at';
// Columnas de la migración v9 (BAJA y rescate). Si todavía no se corrió, se cae a las básicas.
const PROSPECTO_BOT_COLS = `${PROSPECTO_BOT_COLS_BASE},no_contactar,rescate_tibio_at,rescate_frio_at,rescate_hibernado_at`;

async function selectProspectos(aplicarFiltro: (q: any) => any): Promise<any[]> {
  const r = await aplicarFiltro(supabase.from('crm_contactos').select(PROSPECTO_BOT_COLS));
  if (!r.error) return r.data ?? [];
  if (r.error.code !== '42703') handleSupabaseError(r.error);
  const r2 = await aplicarFiltro(supabase.from('crm_contactos').select(PROSPECTO_BOT_COLS_BASE));
  if (r2.error) handleSupabaseError(r2.error);
  return r2.data ?? [];
}

function mapProspectoBot(row: any): ProspectoBot {
  return {
    idContacto: String(row.id_contacto),
    nombres: row.nombres ?? null,
    apellido: row.apellido ?? null,
    dni: row.dni ?? null,
    fechaNacimiento: row.fecha_nacimiento ?? null,
    obraSocial: row.obra_social ?? null,
    nroAfiliado: row.nro_afiliado ?? null,
    estado: row.estado ?? null,
    motivo: row.motivo_consulta ?? null,
    contactoNombre: row.contacto_nombre ?? null,
    contactoVinculo: row.contacto_vinculo ?? null,
    telefono: row.telefono ?? null,
    idTurnoPrereserva: row.id_turno_prereserva != null ? String(row.id_turno_prereserva) : null,
    ultimoMensajeAt: row.ultimo_mensaje_at ?? null,
    noContactar: row.no_contactar === true,
    estadoPrevio: row.estado_previo ?? null,
    estadoCambiadoAt: row.estado_cambiado_at ?? null,
    rescateTibioAt: row.rescate_tibio_at ?? null,
    rescateFrioAt: row.rescate_frio_at ?? null,
    rescateHibernadoAt: row.rescate_hibernado_at ?? null,
  };
}

async function getProspectoBot(idContacto: string): Promise<ProspectoBot | null> {
  const filas = await selectProspectos(q => q.eq('id_contacto', idContacto).limit(1));
  return filas[0] ? mapProspectoBot(filas[0]) : null;
}

// BAJA desde el CRM (el bot y los rescates dejan de escribirle) o reactivación de un prospecto descartado.
async function setNoContactarProspecto(idContacto: string, noContactar: boolean): Promise<void> {
  const ahora = new Date().toISOString();
  const updates = noContactar
    ? { no_contactar: true, estado: 'Descartado', estado_previo: null, estado_cambiado_at: ahora }
    : { no_contactar: false, estado: 'Contactado', estado_previo: null, estado_cambiado_at: ahora, ultimo_mensaje_at: ahora };
  const { error } = await supabase.from('crm_contactos').update(updates).eq('id_contacto', idContacto);
  if (error) handleSupabaseError(error);
}

async function getVinculoWhatsApp(telefono: string): Promise<VinculoWhatsApp | null> {
  const { data, error } = await supabase
    .from('whatsapp_vinculos')
    .select('id_paciente,contacto_nombre,contacto_vinculo,expira_at')
    .eq('telefono', telefono)
    .maybeSingle();
  if (error) handleSupabaseError(error);
  if (!data) return null;
  return {
    idPaciente: String(data.id_paciente),
    contactoNombre: data.contacto_nombre ?? null,
    contactoVinculo: data.contacto_vinculo ?? null,
    expiraAt: data.expira_at ?? null,
  };
}

// Destraba al bot: vuelve a permitir la verificación por DNI y a ofrecer horarios.
async function reiniciarIntentosBotWhatsApp(telefono: string): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_conversaciones')
    .update({ intentos_verificacion: 0, intentos_verificacion_at: null, intentos_agenda: 0 })
    .eq('telefono', telefono);
  if (error) handleSupabaseError(error);
}

// n8n le manda al paciente la plantilla con los datos del turno (presencial o virtual).
// Estados: PRE_RESERVA (bot) → AGENDADO (secretaría) → CONFIRMADO solo cuando confirma el paciente
// (botón del recordatorio o confirmación escrita al bot). Por eso avisar NO confirma, y no hay marca manual
// de CONFIRMADO en el CRM (Pedidos 1.1).
async function confirmarTurnoYAvisarWhatsApp(idTurno: string, emailSecretaria: string): Promise<void> {
  if (!N8N_WHATSAPP_CONFIRM_URL) {
    throw new Error('Falta configurar VITE_N8N_WHATSAPP_CONFIRM_URL (webhook whatsapp-confirmar-prereserva de n8n).');
  }
  await postN8n(N8N_WHATSAPP_CONFIRM_URL, { id_turno: idTurno, email_secretaria: emailSecretaria });
}

async function getResumenPacienteWhatsApp(idPaciente: string): Promise<ResumenPacienteWhatsApp | null> {
  const [{ data: p, error }, { data: turnos }, { data: historial }] = await Promise.all([
    supabase.from('pacientes').select('id_paciente,nombres,apellido,dni,obra_social,etiqueta_activa').eq('id_paciente', idPaciente).maybeSingle(),
    supabase.from('turnos').select('id_turno,fecha_turno,profesional_email,estado,es_videoconsulta,recordatorio_enviado_at')
      .eq('id_paciente', idPaciente).neq('estado', 'CANCELADO')
      .gte('fecha_turno', new Date().toISOString()).order('fecha_turno').limit(5),
    // Antecedentes (Pedidos 2.8): ausentes y reprogramados del historial de turnos.
    supabase.from('turnos').select('*').eq('id_paciente', idPaciente).in('estado', [EstadoTurnoDia.AUSENTE, EstadoTurnoDia.CANCELADO]),
  ]);
  const hist = (historial ?? []) as any[];
  if (error) handleSupabaseError(error);
  if (!p) return null;
  return {
    idPaciente: p.id_paciente,
    nombres: p.nombres ?? '',
    apellido: p.apellido ?? '',
    dni: p.dni ?? '',
    obraSocial: p.obra_social ?? '',
    etiqueta: p.etiqueta_activa ?? '',
    ausentes: hist.filter(t => t.estado === EstadoTurnoDia.AUSENTE).length,
    reprogramados: hist.filter(t => t.estado === EstadoTurnoDia.CANCELADO && t.reprogramado_a).length,
    proximosTurnos: (turnos ?? []).map((t: any) => ({
      idTurno: String(t.id_turno),
      fechaTurno: t.fecha_turno,
      profesionalEmail: t.profesional_email,
      estado: t.estado,
      virtual: t.es_videoconsulta === true,
      recordatorioEnviado: !!t.recordatorio_enviado_at,
    })),
  };
}

async function getPreReservas(): Promise<PreReserva[]> {
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await supabase
    .from('turnos')
    .select('id_turno,fecha_turno,profesional_email,id_contacto,aviso_prereserva_at,es_videoconsulta')
    .eq('estado', EstadoTurnoDia.PRE_RESERVA)
    .gte('fecha_turno', desde)
    .order('fecha_turno');
  if (error) handleSupabaseError(error);
  const filas = data ?? [];
  const ids = [...new Set(filas.map((t: any) => t.id_contacto).filter((x: any) => x != null))];
  const prospectos = new Map<string, ProspectoBot>();
  if (ids.length) {
    const cs = await selectProspectos(q => q.in('id_contacto', ids));
    cs.forEach((c: any) => prospectos.set(String(c.id_contacto), mapProspectoBot(c)));
  }
  return filas.map((t: any) => ({
    idTurno: String(t.id_turno),
    fechaTurno: t.fecha_turno,
    profesionalEmail: t.profesional_email,
    idContacto: t.id_contacto != null ? String(t.id_contacto) : null,
    prospecto: t.id_contacto != null ? prospectos.get(String(t.id_contacto)) ?? null : null,
    avisoEnviado: !!t.aviso_prereserva_at,
    virtual: t.es_videoconsulta === true,
  }));
}

// Turnos AGENDADOS del próximo día de atención (mañana; el viernes cubre sábado a lunes) que el paciente no confirmó.
// Misma ventana que el control de las 15 hs del bot en n8n.
async function getTurnosSinConfirmar(): Promise<TurnoSinConfirmar[]> {
  const sumarDias = (f: string, n: number) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const esFinDeSemana = (f: string) => [0, 6].includes(new Date(`${f}T12:00:00Z`).getUTCDay());
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  const desde = sumarDias(hoy, 1);
  let hasta = desde;
  while (esFinDeSemana(hasta)) hasta = sumarDias(hasta, 1);

  const { data, error } = await supabase
    .from('turnos')
    .select('id_turno,fecha_turno,profesional_email,id_paciente,es_videoconsulta,recordatorio_enviado_at')
    .eq('estado', EstadoTurnoDia.AGENDADO)
    .not('id_paciente', 'is', null)
    .gte('fecha_turno', `${desde}T00:00:00-03:00`)
    .lte('fecha_turno', `${hasta}T23:59:59-03:00`)
    .order('fecha_turno');
  if (error) handleSupabaseError(error);
  const filas = data ?? [];
  const ids = [...new Set(filas.map((t: any) => t.id_paciente))];
  const pacientes = new Map<string, { nombre: string; telefono: string | null }>();
  if (ids.length) {
    const { data: ps, error: e2 } = await supabase.from('pacientes').select('id_paciente,nombres,apellido,telefono').in('id_paciente', ids);
    if (e2) handleSupabaseError(e2);
    (ps ?? []).forEach((p: any) => pacientes.set(String(p.id_paciente), { nombre: `${p.apellido ?? ''}, ${p.nombres ?? ''}`.replace(/^, |, $/g, ''), telefono: p.telefono ?? null }));
  }
  return filas.map((t: any) => ({
    idTurno: String(t.id_turno),
    fechaTurno: t.fecha_turno,
    profesionalEmail: t.profesional_email,
    idPaciente: String(t.id_paciente),
    paciente: pacientes.get(String(t.id_paciente))?.nombre || 'Paciente',
    telefono: pacientes.get(String(t.id_paciente))?.telefono ?? null,
    virtual: t.es_videoconsulta === true,
    recordatorioEnviado: !!t.recordatorio_enviado_at,
  }));
}

// La secretaría confirma: n8n convierte el prospecto en paciente y le manda la plantilla de confirmación.
async function confirmarPreReserva(idTurno: string, emailSecretaria: string): Promise<void> {
  if (!N8N_WHATSAPP_CONFIRM_URL) {
    throw new Error('Falta configurar VITE_N8N_WHATSAPP_CONFIRM_URL (webhook whatsapp-confirmar-prereserva de n8n).');
  }
  await postN8n(N8N_WHATSAPP_CONFIRM_URL, { id_turno: idTurno, email_secretaria: emailSecretaria });
}

// Rechazo: libera el horario y devuelve el prospecto a "Interesado" para que pueda elegir otro.
async function rechazarPreReserva(idTurno: string, idContacto: string | null): Promise<void> {
  const { error } = await supabase
    .from('turnos')
    .update({ estado: EstadoTurnoDia.CANCELADO })
    .eq('id_turno', idTurno)
    .eq('estado', EstadoTurnoDia.PRE_RESERVA);
  if (error) handleSupabaseError(error);
  if (idContacto) {
    await supabase.from('crm_contactos')
      .update({ estado: 'Interesado', id_turno_prereserva: null })
      .eq('id_contacto', idContacto);
    // El bot dejó la conversación marcada como "Pre-reserva pendiente": ya no corresponde.
    await supabase.from('whatsapp_conversaciones')
      .update({ derivado: false, derivado_motivo: null })
      .eq('id_contacto', idContacto)
      .like('derivado_motivo', 'Pre-reserva%');
  }
}

async function getBloqueosCentro(): Promise<BloqueoCentro[]> {
  const hoy = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('bloqueos_centro')
    .select('fecha,motivo,origen')
    .gte('fecha', hoy)
    .order('fecha');
  if (error) handleSupabaseError(error);
  return (data ?? []).map((b: any) => ({ fecha: String(b.fecha).slice(0, 10), motivo: b.motivo ?? null, origen: b.origen ?? null }));
}

// Todas las filas de bloqueos_centro entre dos fechas (incluye 'anulado': el filtro de activos lo hace agendaBloqueos).
async function getBloqueosCentroRango(desde: string, hasta: string): Promise<BloqueoCentro[]> {
  const { data, error } = await supabase
    .from('bloqueos_centro')
    .select('fecha,motivo,origen')
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha');
  if (error) handleSupabaseError(error);
  return (data ?? []).map((b: any) => ({ fecha: String(b.fecha).slice(0, 10), motivo: b.motivo ?? null, origen: b.origen ?? null }));
}

async function agregarBloqueoCentro(fecha: string, motivo: string): Promise<void> {
  const { error } = await supabase
    .from('bloqueos_centro')
    .upsert({ fecha, motivo: motivo || 'Centro cerrado', origen: 'manual' }, { onConflict: 'fecha' });
  if (error) handleSupabaseError(error);
}

// Un feriado cargado automáticamente no se borra (el bot lo volvería a cargar a la mañana siguiente): se marca como
// anulado y el bot ofrece turnos ese día. Los cierres manuales sí se borran.
async function eliminarBloqueoCentro(fecha: string, origen?: string | null): Promise<void> {
  const { error } = origen === 'api'
    ? await supabase.from('bloqueos_centro').update({ origen: 'anulado' }).eq('fecha', fecha)
    : await supabase.from('bloqueos_centro').delete().eq('fecha', fecha);
  if (error) handleSupabaseError(error);
}

async function restaurarFeriado(fecha: string): Promise<void> {
  const { error } = await supabase.from('bloqueos_centro').update({ origen: 'api' }).eq('fecha', fecha);
  if (error) handleSupabaseError(error);
}

// Bloquea o desbloquea un día puntual de un profesional (config_turnos.diasBloqueados, YYYY-MM-DD).
// Es lo mismo que "Días bloqueados" en Configuración → Horarios; el bot no ofrece turnos ese día.
async function setDiaBloqueadoProfesional(profesionalEmail: string, fecha: string, bloquear: boolean): Promise<void> {
  await setDiasBloqueadosProfesional(profesionalEmail, [fecha], bloquear);
}

// Lee config_turnos del profesional, aplica el cambio y lo guarda conservando el resto de las claves.
async function modificarConfigTurnos(profesionalEmail: string, cambiar: (config: any) => any): Promise<void> {
  const { data, error } = await supabase
    .from('profesionales').select('config_turnos').eq('email', profesionalEmail).single();
  if (error) handleSupabaseError(error);
  const config = data?.config_turnos ?? {};
  const { error: upErr } = await supabase
    .from('profesionales').update({ config_turnos: { ...config, ...cambiar(config) } }).eq('email', profesionalEmail);
  if (upErr) handleSupabaseError(upErr);
}

// Bloquea o desbloquea varios días completos de un profesional de una vez (ej. un rango de vacaciones).
async function setDiasBloqueadosProfesional(profesionalEmail: string, fechas: string[], bloquear: boolean): Promise<void> {
  await modificarConfigTurnos(profesionalEmail, config => ({
    diasBloqueados: bloquear
      ? agregarDiasBloqueados(config.diasBloqueados ?? [], fechas)
      : quitarDiasBloqueados(config.diasBloqueados ?? [], fechas),
  }));
}

// Reemplaza los horarios bloqueados de un día del profesional (config_turnos.turnosBloqueados: {fecha, hora, motivo}).
// `horas` vacío desbloquea todos los horarios de esa fecha. El bot lee el mismo campo.
async function setTurnosBloqueadosDia(profesionalEmail: string, fecha: string, horas: string[], motivo?: string): Promise<void> {
  await modificarConfigTurnos(profesionalEmail, config => ({
    turnosBloqueados: reemplazarTurnosBloqueadosDelDia(config.turnosBloqueados ?? [], fecha, horas, motivo) as TurnoBloqueado[],
  }));
}

// Cierra el centro (todos los profesionales) en esas fechas. Un feriado automático ('api') no se pisa; si estaba
// marcado "Se atiende igual" ('anulado') se vuelve a cerrar como feriado. El resto queda como cierre 'manual'.
async function bloquearCentroFechas(fechas: string[], motivo: string): Promise<{ bloqueadas: number; feriados: number }> {
  if (fechas.length === 0) return { bloqueadas: 0, feriados: 0 };
  const { data, error } = await supabase
    .from('bloqueos_centro').select('fecha,origen').in('fecha', fechas);
  if (error) handleSupabaseError(error);
  const existentes = new Map((data ?? []).map((b: any) => [String(b.fecha).slice(0, 10), b.origen as string | null]));
  const feriados = fechas.filter(f => existentes.get(f) === 'api');
  const anulados = fechas.filter(f => existentes.get(f) === 'anulado');
  const nuevas = fechas.filter(f => existentes.get(f) !== 'api' && existentes.get(f) !== 'anulado');
  if (anulados.length) {
    const { error: e1 } = await supabase.from('bloqueos_centro').update({ origen: 'api' }).in('fecha', anulados);
    if (e1) handleSupabaseError(e1);
  }
  if (nuevas.length) {
    const filas = nuevas.map(fecha => ({ fecha, motivo: motivo.trim() || MOTIVO_BLOQUEO_DEFAULT, origen: 'manual' }));
    const { error: e2 } = await supabase.from('bloqueos_centro').upsert(filas, { onConflict: 'fecha' });
    if (e2) handleSupabaseError(e2);
  }
  return { bloqueadas: nuevas.length + anulados.length, feriados: feriados.length };
}

// Quita cierres del centro en esas fechas: los manuales se borran y los feriados automáticos quedan "Se atiende igual".
async function desbloquearCentroFechas(fechas: string[]): Promise<void> {
  if (fechas.length === 0) return;
  const { error: e1 } = await supabase.from('bloqueos_centro').update({ origen: 'anulado' }).in('fecha', fechas).eq('origen', 'api');
  if (e1) handleSupabaseError(e1);
  const { error: e2 } = await supabase.from('bloqueos_centro').delete().in('fecha', fechas).neq('origen', 'anulado');
  if (e2) handleSupabaseError(e2);
  const { error: e3 } = await supabase.from('bloqueos_centro').delete().in('fecha', fechas).is('origen', null);
  if (e3) handleSupabaseError(e3);
}

export interface TurnoAfectadoBloqueo {
  idTurno: string;
  fechaTurno: string;
  profesionalEmail: string;
  estado: string;
  paciente: string;  // "Apellido, Nombre"
  telefono: string | null;
}

// Turnos no cancelados entre dos fechas (inclusive, hora Argentina), opcionalmente de un profesional:
// los que quedan dentro de un bloqueo y hay que reprogramar a mano (no se cancelan solos).
async function getTurnosEnRango(desde: string, hasta: string, profesionalEmail?: string | null): Promise<TurnoAfectadoBloqueo[]> {
  let q = supabase
    .from('turnos')
    .select('id_turno,fecha_turno,profesional_email,estado,id_paciente,id_contacto,pacientes(apellido,nombres,telefono)')
    .neq('estado', EstadoTurnoDia.CANCELADO)
    .gte('fecha_turno', `${desde}T00:00:00-03:00`)
    .lte('fecha_turno', `${hasta}T23:59:59-03:00`)
    .order('fecha_turno');
  if (profesionalEmail) q = q.eq('profesional_email', profesionalEmail);
  const { data, error } = await q;
  if (error) handleSupabaseError(error);
  const filas = data ?? [];
  const idsContacto = [...new Set(filas.filter((t: any) => !t.pacientes && t.id_contacto != null).map((t: any) => t.id_contacto))];
  const prospectos = new Map<string, ProspectoBot>();
  if (idsContacto.length) {
    const cs = await selectProspectos(qq => qq.in('id_contacto', idsContacto));
    cs.forEach((c: any) => prospectos.set(String(c.id_contacto), mapProspectoBot(c)));
  }
  return filas.map((t: any) => {
    const p = Array.isArray(t.pacientes) ? t.pacientes[0] : t.pacientes;
    const pr = t.id_contacto != null ? prospectos.get(String(t.id_contacto)) : undefined;
    const ape = p?.apellido ?? pr?.apellido ?? '';
    const nom = p?.nombres ?? pr?.nombres ?? '';
    return {
      idTurno: String(t.id_turno),
      fechaTurno: t.fecha_turno,
      profesionalEmail: t.profesional_email,
      estado: t.estado,
      paciente: [ape, nom].filter(Boolean).join(', ') || pr?.contactoNombre || 'Sin nombre',
      telefono: p?.telefono ?? pr?.telefono ?? null,
    };
  });
}

// Marca qué bloques horarios ofrece el bot como cupo de primera consulta (config_turnos.horarios[].primeraVezBot).
async function setCupoPrimeraVezBot(profesionalEmail: string, bloqueId: string, habilitado: boolean): Promise<void> {
  const { data, error } = await supabase
    .from('profesionales').select('config_turnos').eq('email', profesionalEmail).single();
  if (error) handleSupabaseError(error);
  const config = data?.config_turnos ?? {};
  const horarios = (config.horarios ?? []).map((h: any) => h.id === bloqueId ? { ...h, primeraVezBot: habilitado } : h);
  const { error: upErr } = await supabase
    .from('profesionales').update({ config_turnos: { ...config, horarios } }).eq('email', profesionalEmail);
  if (upErr) handleSupabaseError(upErr);
}

// Marca un bloque como consulta virtual (videollamada de WhatsApp): el bot ofrece esos horarios como "(virtual)".
async function setBloqueVirtualBot(profesionalEmail: string, bloqueId: string, virtual: boolean): Promise<void> {
  const { data, error } = await supabase
    .from('profesionales').select('config_turnos').eq('email', profesionalEmail).single();
  if (error) handleSupabaseError(error);
  const config = data?.config_turnos ?? {};
  const horarios = (config.horarios ?? []).map((h: any) => h.id === bloqueId ? { ...h, virtual } : h);
  const { error: upErr } = await supabase
    .from('profesionales').update({ config_turnos: { ...config, horarios } }).eq('email', profesionalEmail);
  if (upErr) handleSupabaseError(upErr);
}

// Toma la conversación. Si ya la está atendiendo otra persona (modo humano a su nombre), NO la pisa:
// devuelve { tomadaPor } para que la pantalla avise y pregunte. Con forzar=true la toma igual.
// El chequeo va en la misma actualización (condición en el WHERE), así dos secretarias que tocan "Tomar"
// a la vez no se pisan: la segunda recibe quién la tomó.
async function tomarConversacionWhatsApp(
  telefono: string,
  emailSecretaria: string,
  forzar = false,
): Promise<{ ok: boolean; tomadaPor?: string }> {
  let q = supabase
    .from('whatsapp_conversaciones')
    .update({ modo: 'humano', atendido_por_email: emailSecretaria })
    .eq('telefono', telefono);
  if (!forzar) q = q.or(`modo.eq.bot,atendido_por_email.is.null,atendido_por_email.eq.${emailSecretaria}`);
  const { data, error } = await q.select('telefono');
  if (error) handleSupabaseError(error);
  if (data && data.length > 0) return { ok: true };
  const { data: actual } = await supabase.from('whatsapp_conversaciones').select('atendido_por_email').eq('telefono', telefono).maybeSingle();
  return { ok: false, tomadaPor: actual?.atendido_por_email ?? undefined };
}

async function asignarConversacionWhatsApp(
  telefono: string,
  emailAsignado: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_conversaciones')
    .update({ asignado_a_email: emailAsignado })
    .eq('telefono', telefono);
  if (error) handleSupabaseError(error);
}

// Nombre con el que se ve el chat. Vacío = se muestra el teléfono hasta que el contacto vuelva a escribir.
async function setNombreContactoWhatsApp(telefono: string, nombre: string): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_conversaciones')
    .update({ nombre_contacto: nombre.trim().slice(0, 80) || null })
    .eq('telefono', telefono);
  if (error) handleSupabaseError(error);
}

async function marcarConversacionWhatsAppLeida(telefono: string): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_conversaciones')
    .update({ ultima_lectura: new Date().toISOString() })
    .eq('telefono', telefono);
  if (error) handleSupabaseError(error);
}

async function marcarConversacionWhatsAppAtendida(
  telefono: string,
  devolverAlBot: boolean,
): Promise<void> {
  const updates: any = { estado: 'atendida', derivado: false };
  // Al volver al bot se reinicia el contador de fallos de agenda; si no, sigue sin ofrecer horarios.
  if (devolverAlBot) { updates.modo = 'bot'; updates.intentos_agenda = 0; }
  const { error } = await supabase
    .from('whatsapp_conversaciones')
    .update(updates)
    .eq('telefono', telefono);
  if (error) handleSupabaseError(error);
}

// ─── EXPORT ───────────────────────────────────────────────────────────────────

export const api = {
  // Auth
  signIn,
  signOut,
  getCurrentUser,
  inviteUsuario,
  // Profesionales
  getProfesional,
  getProfesionales,
  getProfesionalesAdmin,
  updateProfesionalesAdmin,
  createProfesional,
  createProfesionalWithAuth,
  upsertProfesional,
  updateProfesionalConfig,
  deleteProfesional,
  // Configuración
  getEtiquetasFlujo,
  getConfiguracionGeneral,
  updateConfiguracionGeneral,
  // Pacientes
  getPacientes,
  getPacienteCompleto,
  createPaciente,
  deletePaciente,
  updatePacienteFiliatorio,
  updatePacienteTag,
  definirCirugia,
  simulateDailyTrigger,
  // Turnos
  getTurnosPorFechaYProfesional,
  getTurnosParaProfesional,
  getTurnosDiariosParaProfesional,
  getTurnosDiariosTodosProfesionales,
  createTurno,
  updateDetallesTurno,
  reprogramarTurno,
  getDiasDisponiblesEnMes,
  getSlotsDisponibles,
  // Bloqueos de agenda
  getBloqueosCentroRango,
  bloquearCentroFechas,
  desbloquearCentroFechas,
  setDiasBloqueadosProfesional,
  setTurnosBloqueadosDia,
  getTurnosEnRango,
  // Evoluciones
  createEvolucion,
  updateEvolucion,
  // Historia clínica
  updateHistoriaClinica,
  // Estudios
  createEstudio,
  updateEstudio,
  deleteEstudio,
  // Módulos clínicos
  updateCirugiaInfo,
  updateNutricionInfo,
  updatePsicologiaInfo,
  // Informes
  guardarInforme,
  // CRM
  getContactosCRM,
  updateContactoCRM,
  createProspecto,
  getCrmHistory,
  // Tareas
  getTasks,
  getTasksForUser,
  addTask,
  createTask,
  updateTask,
  // Carpetas
  getFolders,
  updateFolder,
  // Configuración CRM
  getCrmSimpleProfessionals,
  updateCrmSimpleProfessionals,
  getMessageTemplates,
  updateMessageTemplates,
  // IA
  generateWhatsAppMessage,
  // Estadísticas
  getEstadisticas,
  // Backup
  exportBackup,
  // Storage
  uploadEstudioFile,
  // WhatsApp Inbox
  getWhatsAppConversaciones,
  getWhatsAppConversacionesCompletas,
  getWhatsAppConversacionesCambiadas,
  getWhatsAppPendientes,
  getWhatsAppMensajes,
  enviarMensajeWhatsApp,
  buscarPacientesParaChat,
  iniciarConversacionWhatsApp,
  prepararConversacionWhatsApp,
  getNombresContactosWhatsApp,
  getPrimerosMensajesWhatsApp,
  getUltimosMensajesWhatsApp,
  vincularConversacionWhatsAppPaciente,
  enviarPlantillaInicioWhatsApp,
  enviarIndicacionesPdfWhatsApp,
  tomarConversacionWhatsApp,
  marcarConversacionWhatsAppAtendida,
  asignarConversacionWhatsApp,
  setNombreContactoWhatsApp,
  marcarConversacionWhatsAppLeida,
  getProspectoBot,
  getResumenPacienteWhatsApp,
  getPreReservas,
  getTurnosSinConfirmar,
  confirmarPreReserva,
  rechazarPreReserva,
  getBloqueosCentro,
  agregarBloqueoCentro,
  eliminarBloqueoCentro,
  restaurarFeriado,
  setDiaBloqueadoProfesional,
  setCupoPrimeraVezBot,
  setBloqueVirtualBot,
  setNoContactarProspecto,
  getVinculoWhatsApp,
  reiniciarIntentosBotWhatsApp,
  confirmarTurnoYAvisarWhatsApp,
};