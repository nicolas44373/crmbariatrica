// ── 3) Rescate de prospectos (Pedidos 25/11, 3.2) — APAGADO hasta que lo decida el Dr. Mendoza (RESCATE_ACTIVO='false') ──
// Escalera de 3 escalones: tibio (3 días), frío (15) e hibernado (60), contados desde el último mensaje del prospecto.
// Cada escalón se envía una sola vez por persona (máximo 3). Si el prospecto respondió después del último escalón y vuelve
// a quedar en silencio, recibe el escalón siguiente a los 3 días. Solo prospectos que ingresaron desde RESCATE_DESDE (la
// fecha de encendido): los acumulados van a una campaña aparte. Con el interruptor apagado no sale nada (ni tareas).
const ESCALONES = [
  { etapa: 'tibio', col: 'rescate_tibio_at', dias: 3, tpl: CFG.WA_TEMPLATE_RESCATE_TIBIO },
  { etapa: 'frio', col: 'rescate_frio_at', dias: 15, tpl: CFG.WA_TEMPLATE_RESCATE_FRIO },
  { etapa: 'hibernado', col: 'rescate_hibernado_at', dias: 60, tpl: CFG.WA_TEMPLATE_RESCATE_HIBERNADO },
];
function proximoEscalon(c, ahora) {
  const idx = ESCALONES.findIndex((e) => !c[e.col]);
  if (idx < 0 || !c.ultimo_mensaje_at) return null; // ya recibió los 3, o nunca escribió
  const enviados = ESCALONES.filter((e) => c[e.col]).map((e) => new Date(c[e.col]).getTime());
  const ultimoEnvio = enviados.length ? Math.max(...enviados) : null;
  const ultMsg = new Date(c.ultimo_mensaje_at).getTime();
  const respondioDespues = ultimoEnvio != null && ultMsg > ultimoEnvio;
  const umbral = respondioDespues ? 3 : ESCALONES[idx].dias;
  const dias = (ahora - ultMsg) / 86400000;
  return dias >= umbral ? ESCALONES[idx] : null;
}
if (esDiaHabil && activo('RESCATE_ACTIVO')) {
  if (!CFG.RESCATE_DESDE) {
    resumen.notas.push('RESCATE_ACTIVO=true pero falta RESCATE_DESDE (fecha de encendido): no se envía nada');
  } else {
    try {
      const lista = await sb('GET', `crm_contactos?is_patient=eq.false&no_contactar=eq.false&estado=not.in.(Descartado,Paciente,Pre-reserva)&fecha_ingreso=gte.${enc(CFG.RESCATE_DESDE)}&select=id_contacto,nombres,telefono,ultimo_mensaje_at,rescate_tibio_at,rescate_frio_at,rescate_hibernado_at`);
      for (const c of lista || []) {
        const E = proximoEscalon(c, ahoraMs);
        if (!E || !E.tpl || !c.telefono || !nacional10(c.telefono)) continue;
        const nombre = primerNombre(c.nombres);
        if (!nombre) continue; // la plantilla necesita el nombre; nunca se usa el del perfil de WhatsApp
        const act = await sb('GET', `turnos?id_contacto=eq.${enc(c.id_contacto)}&estado=neq.CANCELADO&fecha_turno=gte.${new Date().toISOString()}&select=id_turno&limit=1`);
        if (act?.length) continue; // tiene turno o pre-reserva
        salida.push({ json: {
          tipo: 'rescate', etapa: E.etapa, columna: E.col, idContacto: c.id_contacto, telefono: c.telefono,
          metaPayload: { ...plantilla1(E.tpl, nombre), to: aFormatoMeta(c.telefono) },
          textoRegistro: TEXTOS[E.etapa](nombre),
        } });
        resumen.rescates++;
      }
    } catch (e) { resumen.errorRescate = String(e?.message ?? e).slice(0, 200); }
  }
}
