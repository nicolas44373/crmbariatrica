// ── 6) Seguimiento post bariátrico (Pedidos 25/11, 3.5-3.6) — lógica lista, SIN ENVÍO ──
// Calendario de referencia contado desde la FECHA REALIZADA de la cirugía, igual para manga y bypass. Los textos de los
// recordatorios todavía no existen: no se envía nada hasta que haya plantilla (WA_TEMPLATE_POSTBARIATRICO) y se encienda
// POSTBARIATRICO_ACTIVO. Como máximo un mensaje por mes por paciente, nunca si ya tiene turno con ese profesional, y solo
// operados desde POSTBARIATRICO_DESDE (los operados anteriores al bot van en tandas aparte, sin activar).
function calendarioControles(fechaRealizada) {
  const base = new Date(`${String(fechaRealizada).slice(0, 10)}T12:00:00Z`);
  const masDias = (n) => { const d = new Date(base); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const masMeses = (n) => { const d = new Date(base); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
  const c = [];
  // Cirujano: 10 días, 30 días, 3, 6 y 12 meses
  c.push({ quien: 'cirujano', fecha: masDias(10) }, { quien: 'cirujano', fecha: masDias(30) });
  [3, 6, 12].forEach((m) => c.push({ quien: 'cirujano', fecha: masMeses(m) }));
  // Nutricionista: 7 días, 15 días, 30 días, mensual hasta los 6 meses y cada 2 meses hasta el año
  c.push({ quien: 'nutricionista', fecha: masDias(7) }, { quien: 'nutricionista', fecha: masDias(15) }, { quien: 'nutricionista', fecha: masDias(30) });
  [2, 3, 4, 5, 6, 8, 10, 12].forEach((m) => c.push({ quien: 'nutricionista', fecha: masMeses(m) }));
  // Psicóloga: 7 días y luego mensual hasta el año
  c.push({ quien: 'psicologa', fecha: masDias(7) });
  for (let m = 1; m <= 12; m++) c.push({ quien: 'psicologa', fecha: masMeses(m) });
  // Laboratorio: 3 meses y luego cada 3 meses hasta el año. Ecografía: 6 meses. VEDA: solo a demanda (no se agenda).
  [3, 6, 9, 12].forEach((m) => c.push({ quien: 'laboratorio', fecha: masMeses(m) }));
  c.push({ quien: 'ecografia', fecha: masMeses(6) });
  // Después del año: al menos un control cada 6 meses con alguien del equipo (hasta 5 años de referencia)
  for (let m = 18; m <= 60; m += 6) c.push({ quien: 'equipo', fecha: masMeses(m) });
  return c.sort((a, b) => a.fecha.localeCompare(b.fecha));
}
// Control que corresponde recordar hoy: el primero vencido o del próximo mes que no tenga ya un turno con ese tipo de profesional.
function controlParaRecordar(fechaRealizada, hoy, tiposConTurnoFuturo = new Set()) {
  const limite = new Date(`${hoy}T12:00:00Z`); limite.setUTCDate(limite.getUTCDate() + 30);
  const lim = limite.toISOString().slice(0, 10);
  return calendarioControles(fechaRealizada).find((x) => x.fecha >= hoy && x.fecha <= lim && !tiposConTurnoFuturo.has(x.quien)) || null;
}
if (activo('POSTBARIATRICO_ACTIVO') && CFG.WA_TEMPLATE_POSTBARIATRICO) {
  resumen.notas.push('Seguimiento post bariátrico: falta definir los textos aprobados antes de enviar (no se envía nada).');
}
