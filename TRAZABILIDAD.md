# Trazabilidad — Pedidos de Plenus del 25/11/2026

Fuentes: `Plenus_Prompt_Bot_v5.txt` (v5; copia idéntica en `bot/`) y `Plenus_Respuestas_a_Nicolas_25-11-2026.pdf` (R).
Fase 0: 30/11/2026. Fase 1 y verificación: 30/11/2026.

Dónde está cada parte:
- **CRM**: este repo.
- **Bot**: workflow de n8n `Bot_Plenus_WhatsApp_v14_17.json`, en Descargas. Contiene claves, así que no está en el repo. Se genera con `node bot/patch_v14_17.cjs`, a partir de la 14.16 y de los fragmentos de `bot/v14_17/`.
- **Tests**: `npm test`, que corre `tests/agendaBloqueos.test.ts` (11) y `tests/bot/bot.test.mjs` (33). Resultado: **44/44 en verde**. `npx tsc --noEmit` y `vite build` también terminan bien.

Commits (locales, **sin subir**: subir a main publica en Vercel y requiere tu OK): `012a481` (bot), `3a3dcdf` (A1), `8f4f03f` (agenda del CRM).

| ID | Requisito (cita) | Estado | Cambio / evidencia |
|---|---|---|---|
| A1 | "Cargá este prompt completo: reemplaza al v4" | **hecho** | El agente de la v14.17 tiene el v5 byte a byte hasta antes de "NOTAS PARA NICOLÁS" (con el prefijo `=` de n8n). `bot/patch_v14_17.cjs` (sección A1). Test "A1" compara el sha256; `cmp` contra el original de Descargas: idéntico. `.gitattributes` evita que cambien los fines de línea |
| A2 | Sin referencias activas al v4 | **hecho** | Test "A2": el prompt cargado no contiene "VERSIÓN 4" ni la sección de reglas vieja |
| B1 | [SISTEMA] con identificación, nombre de la ficha, circuito, etiqueta, equipo asignado y "operado (fecha realizada)" | **hecho** | `Evaluar Paciente` lee `cirugias.fecha_programada/fecha_realizada`. En `Armar Contexto`, operado = `!!fecha_realizada` y Perioperatorio = etiqueta o fecha programada futura. Tests "B1" (3 casos). Nota: con el v5, `cg_operado` o la etiqueta Posbariátrico sin fecha realizada **ya no cuentan como operado** |
| B2 | Otros datos que el v5 da por supuestos | **hecho** (salvo E1) | Ya se proveen: secretaría abierta, presentación 24 h, respuesta a un mensaje automático, historial, tipo de mensaje (B5), sticker como saludo. "Número distinto": lo devuelve `buscar_paciente_por_dni`. Recordatorios pendientes: lo resuelve `confirmar_turnos`. Falta solo lo del recordatorio breve (E1, pendiente) |
| B3 | Historial 7 días / 30 mensajes | **hecho** (sin cambios) | v14.15, `Armar Contexto` |
| B4 | Agrupar mensajes seguidos, espera configurable | **hecho** | Nodos nuevos `Esperar mensajes seguidos` (Wait, `AGRUPAR_SEGUNDOS`=8) y `Agrupar mensajes seguidos` (`bot/v14_17/agrupar_lote.js`). Tests "B4" |
| B5 | El bot recibe el tipo de cada mensaje | **hecho** | El lote trae tipo por mensaje (texto, imagen, PDF, documento, video, audio, sticker) y [SISTEMA] los lista (`bot/v14_17/contexto_extra.js`). Test "B5" |
| B6 | Todos los archivos se siguen guardando | **hecho** (sin cambios) | El guardado del adjunto corre antes del agrupado; en noviembre todos los archivos tienen su archivo guardado |
| B7 | `confirmar_turnos` | **hecho** | Existe desde v14.15/16. El ajuste por el recordatorio breve queda con E1 |
| B8 | `anotar_en_ficha` | **hecho** | v14.15; columna `pacientes.notas_bot`; CRM "Notas del bot" (commit f75c66a) |
| B9 | Sin número de afiliado; siguen los 4 datos | **hecho** | Tests "B9" corren la disponibilidad y la pre-reserva con un prospecto sin afiliado: dan cupos y crean la pre-reserva |
| B10 | Herramientas y etiquetas | **hecho / diferencia reportada** | Están las 15 del prompt. Las etiquetas de derivación coinciden exactamente. Hay una herramienta extra, `horarios_de_atencion`: la mencionan las reglas complementarias (opción B) |
| B11 | PDF 6: no lo envía el sistema | **hecho** (no existe) | Solo el botón manual "Enviar indicaciones (PDF)" del CRM, con la plantilla genérica (APROBADA) |
| C1 | Feriados: ni el bot ni la secretaría dan turnos | **hecho** | **Causa**: el CRM no leía `bloqueos_centro`. Ahora `createTurno` y `updateDetallesTurno` validan (`services/supabaseApi.ts` ~1085, ~1119) con `services/agendaBloqueos.ts`, también para sobreturnos. Calendarios: `AgendaProfesional.tsx`, `NewPatientModal.tsx`, `getSlotsDisponibles`. Tests: `tests/agendaBloqueos.test.ts` y "C1 (bot)" |
| C2 | Desbloquear un feriado puntual | **hecho** | Un feriado con origen `anulado` no bloquea, ni en el CRM ni en el bot. Pantalla "Bloquear agenda" → pestaña "Bloqueos vigentes" → "Se atiende igual" / "Volver a cerrar". Tests "anulado" y "C2 (bot)" |
| C3 | Coexistencia de las dos líneas | **bloqueado** (no se hace por decisión de Plenus; informe entregado) | Las dos líneas están hoy en `CLOUD_API` (`is_on_biz_app false`). El informe está en el reporte de la fase 0 |
| C4 | = B4 | **hecho** | ver B4 |
| D1 | Bloquear por rango en un paso | **hecho** | `components/BloquearAgendaModal.tsx`, pestaña "Días / rango". Test: rango 02 al 16/01 = 15 días |
| D2 | "Todos los profesionales" | **hecho** | Escribe en `bloqueos_centro` con origen `manual` y el motivo. No pisa los feriados automáticos |
| D3 | Solo días completos | **hecho** | Ese tipo de bloqueo es por día completo |
| D4 | En el rango, ni bot ni secretaría dan turnos | **hecho** | Igual que C1 (CRM) más `diasBloqueados` en el bot (ya existía) |
| D5 | Turnos ya dados: no se cancelan; lista de afectados | **hecho** | Antes y después de confirmar muestra "Turnos a reprogramar a mano" (paciente, fecha, hora, profesional, teléfono). No cancela nada |
| D6 | Pueden bloquear todos los usuarios | **hecho, con pregunta** | Secretarias (SuperAdmin): cualquier profesional o todo el centro. Profesionales (Médico): solo su agenda. **El Dr. Mendoza tiene rol Médico**, así que hoy solo puede bloquear su propia agenda (ver pregunta 1 del reporte). No se probó si la base deja que un Médico guarde su propia configuración |
| D7 | Bloquear turnos sueltos de un día | **hecho** | Pestaña "Horarios de un día": guarda `config_turnos.turnosBloqueados [{fecha, hora, motivo}]`. Lo respetan el CRM (`getSlotsDisponibles`, `createTurno`) y el bot (nodos con `horariosLibres`). Tests "D7 (bot)" y en agendaBloqueos |
| E1 | Recordatorio breve 2 h antes + alerta a la secretaria | **pendiente** (por decisión de Plenus del 30/11) | Faltan el texto de la plantilla y la forma de la alerta |
| E2 | Sin la tarea de las 15 h | **hecho** | Nodo `Cron diario 15 hs (turnos sin confirmar)` desactivado. Test "E2". La pestaña "Sin confirmar" queda igual |
| E3 | 120 días desde el último turno asistido | **hecho** (envío **apagado**) | Cuenta turnos ATENDIDO y evoluciones (decisión del 30/11). Tests "E3" (119 sí, con turno futuro no). Interruptor `ESTANCAMIENTO_ACTIVO=false`: encenderlo es mandar mensajes y requiere tu OK. La plantilla está aprobada, pero **Meta la pasó a MARKETING** |
| E4 | Más de 120 días: sin aviso ni tandas | **hecho** | Test "E4" (121 días no recibe). No existe ninguna tanda para no operados |
| E5 | Un solo aviso; 7 días → "sin_respuesta" | **hecho** | Tests "E5" (no hay segundo mensaje; derivación "Sin respuesta…") |
| E6 | Sin NO2 a los 37 días ni reset a 45 | **no aplica** | Nunca estuvo en el código (búsqueda sin resultados) |
| E7 | Programada → Perioperatorio; realizada → Posbariátrico | **hecho** | `updateCirugia` ya lo hacía (supabaseApi.ts ~1339-1346). Se quitó de `simulateDailyTrigger` el paso por fecha programada |
| E8 | Calendario de controles desde la fecha realizada | **hecho** | `calendarioControles()` en `bot/v14_17/postbariatrico.js`, dentro de `Preparar Envíos del Sistema`. Test "E8" con las fechas de cada profesional |
| E9 | Máximo uno por mes; sin textos: lógica lista y sin envío | **hecho** (sin envío) | `controlParaRecordar()`. `POSTBARIATRICO_ACTIVO=false` y `WA_TEMPLATE_POSTBARIATRICO=null`. Test "E9/G6". El envío real se arma cuando lleguen los textos |
| F1 | Rescate apagado | **hecho** | `RESCATE_ACTIVO='false'` en los 8 nodos de configuración. Test "G1". Con el interruptor apagado tampoco se crean tareas (test "F1/G1") |
| F2 | Días desde el último mensaje del prospecto | **hecho** | `bot/v14_17/rescate.js`: usa `ultimo_mensaje_at` |
| F3 | Escalera; cada escalón una vez; máximo 3; si responde y vuelve a quedar en silencio, el siguiente a los 3 días | **hecho** | `proximoEscalon()`. Test "F3" (tibio a los 3 días; frío 3 días después de responder; sin responder espera los 15; con los 3 enviados, nada más) |
| F4 | Al encenderse, solo prospectos nuevos | **hecho** | `RESCATE_DESDE` (fecha de encendido); sin fecha no envía. Test "F4" |
| F5 | Plantilla del frío con baja, texto exacto | **preparada, sin enviar** | `bot/plantillas_rescate_v2.cjs` (vista previa sin `--enviar`). Requiere tu OK para mandarla a aprobación |
| F6 | Tibio e hibernado no cambian | **hecho** | Aprobadas tal cual |
| F7 | Botón "No quiero recibir más mensajes" | **hecho** (código) / plantillas preparadas | La baja automática acepta el botón (test "F7"). Las plantillas v2 con el botón están en el mismo script, sin enviar |
| G1 | Rescate apagado | **verificado** | Tests "G1" y "F1/G1" |
| G2 | Campaña prospectos acumulados | **verificado: no existe** | — |
| G3 | Campaña no operados >120 días | **verificado: no existe** | Test "E4" |
| G4 | Campaña contactos que no contestaron | **verificado: no existe** | Solo el filtro y el CSV del CRM, sin envío |
| G5 | Instagram/Facebook a la Línea 2 | **verificado: no se avanzó** | — |
| G6 | Tandas de operados anteriores | **verificado: apagado** | `POSTBARIATRICO_DESDE` vacío y envío apagado (test "E9/G6") |
| G7 | PDF 6 automático a 48 h | **verificado: no existe** | — |
| H1 | ¿Botón de baja en las plantillas de rescate? | **respondida: sí** | Botón de respuesta rápida en la plantilla; llega como texto y dispara la baja (F7). Requiere volver a aprobar el frío y el hibernado |
| H2 | ¿Posbariátrico con fecha programada o realizada? | **respondida: realizada** | supabaseApi.ts ~1344; la otra vía se quitó (E7) |
| H3 | ¿Usuarios de Andrea y Noelia? | **hecho** | Creados el 30/11 como SuperAdmin, con la cuenta confirmada y sin correo enviado: valucasg51@gmail.com y noecajal81@gmail.com |
| H4 | Coexistencia | **respondida** | Informe de la fase 0 |
| H5 | ¿Agrupar mensajes? | **respondida: sí, hecho** | B4 |
| H6 | ¿Turnos sueltos? | **respondida: no existía; hecho** | D7 |
| H7 | ¿"Quién tomó" funciona para todos? | **respondida** | Guarda el usuario logueado (`tomarConversacionWhatsApp`). Ahora que cada secretaria tiene su usuario, se distinguen |
| X1 | v5: varios archivos, una respuesta y una derivación; no repetir | **hecho** | `bot/v14_17/atajos_lote.js`. Tests "X1" (3 archivos, 1 archivo, no repite) |
| X2 | v5: audios | **hecho** | Respuesta fija; al tercer audio deriva "otro" con el motivo "envió audio; no puede escribir". Si escribe que no puede, lo resuelve el agente con el prompt. Tests "X2" |
| X3 | v5: stickers | **hecho** | Primer mensaje: el agente saluda. En medio de la charla: no responde ni deriva. Tests "X3" |
| X4 | Aviso a 23 pacientes del 23/11 (pedido del 22/11) | **bloqueado** | No se envió por falta de conexión. Por tu instrucción del 30/11 ("no mandes nada"), no se reenvía |

Relectura del 30/11: repasé los dos documentos línea por línea (R secciones 1 a 7; v5 completo y sus notas). Cada requisito tiene su fila; no quedó ninguno afuera.
