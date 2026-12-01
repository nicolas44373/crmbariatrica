// ── 7) Aviso por la Línea 2 (pedido del 01/12/2026) ──
// A quién: pacientes que vinieron a consulta (turno ATENDIDO) o se operaron (fecha realizada) en los últimos 12 meses
// y con los que NUNCA hubo un mensaje de WhatsApp (ni de ellos ni nuestro, por ninguna línea).
// Una sola vez por persona, hasta AVISO_L2_POR_DIA por día (los de visita más reciente primero), siempre por la Línea 2.
// Quedan afuera: turno próximo (le llega el recordatorio), celular inválido, celular de un profesional, pedido de baja,
// y un celular que ya recibió el aviso por otro paciente. Si el envío falla, igual queda marcado (pacientes.aviso_linea2_at)
// para no reintentar todos los días.
if (activo('AVISO_L2_ACTIVO')) {
  try {
    const MAX = Number(CFG.AVISO_L2_POR_DIA || 100);
    const todo = async (q) => {
      let out = [];
      for (let off = 0; ; off += 1000) {
        const r = await sb('GET', `${q}&limit=1000&offset=${off}`);
        if (!Array.isArray(r)) return out;
        out = out.concat(r);
        if (r.length < 1000) return out;
      }
    };
    // Sin la columna de marca no se envía: los que fallan se reintentarían todos los días.
    await sb('GET', 'pacientes?select=aviso_linea2_at&limit=1');
    const ahoraISO = new Date(ahoraMs).toISOString();
    const desdeISO = new Date(ahoraMs - 365 * 86400000).toISOString();
    const [pacs, atendidos, futuros, cirus, msgs, convs, vincs, profs, bajas] = await Promise.all([
      todo('pacientes?aviso_linea2_at=is.null&select=id_paciente,nombres,telefono,telefono_2&order=id_paciente.asc'),
      todo(`turnos?estado=eq.ATENDIDO&id_paciente=not.is.null&fecha_turno=gte.${enc(desdeISO)}&fecha_turno=lte.${enc(ahoraISO)}&select=id_paciente,fecha_turno&order=id_turno.asc`),
      todo(`turnos?estado=neq.CANCELADO&id_paciente=not.is.null&fecha_turno=gte.${enc(ahoraISO)}&select=id_paciente&order=id_turno.asc`),
      todo(`cirugias?fecha_realizada=gte.${desdeISO.slice(0, 10)}&select=id_paciente,fecha_realizada&order=id_paciente.asc`),
      todo('whatsapp_mensajes?select=telefono&order=id_mensaje.asc'),
      todo('whatsapp_conversaciones?select=telefono,id_paciente&order=telefono.asc'),
      todo('whatsapp_vinculos?select=telefono,id_paciente&order=telefono.asc'),
      todo('profesionales?select=telefono&order=email.asc'),
      todo('crm_contactos?no_contactar=eq.true&select=telefono&order=id_contacto.asc'),
    ]);
    const conMensajes = new Set(msgs.map((m) => nacional10(m.telefono)).filter(Boolean));
    // Un chat vinculado a la ficha desde otro número (familiar) cuenta solo si tiene mensajes.
    const pacConMensajes = new Set([...convs, ...vincs].filter((x) => x.id_paciente != null && conMensajes.has(nacional10(x.telefono))).map((x) => String(x.id_paciente)));
    const telExcluido = new Set([...profs, ...bajas].map((x) => nacional10(x.telefono)).filter(Boolean));
    const ultimaVisita = new Map();
    const marcar = (id, ms) => { if (id != null) ultimaVisita.set(String(id), Math.max(ultimaVisita.get(String(id)) || 0, ms)); };
    for (const t of atendidos) marcar(t.id_paciente, new Date(t.fecha_turno).getTime());
    for (const c of cirus) marcar(c.id_paciente, new Date(`${String(c.fecha_realizada).slice(0, 10)}T12:00:00Z`).getTime());
    const conFuturo = new Set(futuros.map((t) => String(t.id_paciente)));
    const vistos = new Set();
    let elegibles = 0, n = 0;
    const orden = pacs.filter((p) => ultimaVisita.has(String(p.id_paciente)))
      .sort((a, b) => ultimaVisita.get(String(b.id_paciente)) - ultimaVisita.get(String(a.id_paciente)));
    for (const p of orden) {
      const id = String(p.id_paciente);
      if (conFuturo.has(id) || pacConMensajes.has(id)) continue;
      const tel = nacional10(p.telefono) ? p.telefono : nacional10(p.telefono_2) ? p.telefono_2 : null;
      if (!tel) continue;
      const k = nacional10(tel);
      if (conMensajes.has(k) || telExcluido.has(k) || vistos.has(k)) continue;
      const nombre = primerNombre(p.nombres);
      if (!nombre) continue;
      vistos.add(k);
      elegibles++;
      if (n >= MAX) continue;
      salida.push({ json: {
        tipo: 'aviso_linea2', idPaciente: p.id_paciente, telefono: tel, forzarLinea: CFG.WA_PHONE_NUMBER_ID_2 || null,
        metaPayload: { ...plantilla1(CFG.WA_TEMPLATE_AVISO_L2 || 'plenus_aviso_whatsapp', nombre), to: aFormatoMeta(tel) },
        textoRegistro: `Hola, ${nombre}. Te escribimos de Plenus – Cirugía Bariátrica. Actualizamos nuestro WhatsApp y algunos mensajes de los últimos días pudieron no llegarnos. Si nos escribiste y no tuviste respuesta, respondé este mensaje con tu consulta y te ayudamos.\n\nEl equipo de Plenus`,
      } });
      n++;
    }
    resumen.avisoLinea2 = n;
    resumen.avisoLinea2Pendientes = elegibles - n;
  } catch (e) { resumen.errorAvisoLinea2 = String(e?.message ?? e).slice(0, 200); }
}

