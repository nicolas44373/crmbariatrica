// Crea en Meta el recordatorio de turno virtual (Pedidos 1.14, texto aprobado el 02/12/2026).
// El recordatorio breve 2 h antes NO tiene versión virtual (decisión del 02/12: el día del turno escribe la secretaría).
// Uso: node bot/v14_24/crear_plantilla_virtual.cjs
const fs = require('fs');
const wf = JSON.parse(fs.readFileSync('C:/Users/nicol/Downloads/Bot_Plenus_WhatsApp_v14_24.json', 'utf8'));
const TOKEN = wf.nodes.find((n) => n.name === '⚙️ Config (Cron)').parameters.jsCode.match(/META_ACCESS_TOKEN'\)\s*\|\|\s*'([^']+)'/)[1];
const WABA = '1758755278760396';
const PIE = { type: 'FOOTER', text: 'El equipo de Plenus' };
const BOTON = { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirmo asistencia' }] };
const PLANTILLAS = [
  {
    name: 'plenus_recordatorio_virtual', category: 'UTILITY', language: 'es_AR',
    components: [
      { type: 'BODY', text: 'Hola, {{1}}. Mañana {{2}} a las {{3}} tenés tu consulta virtual con {{4}}. Ese horario está reservado especialmente para vos. La secretaría te va a escribir por acá antes de la consulta para coordinar la videollamada. Confirmanos tu asistencia tocando el botón 👇', example: { body_text: [['Milagros', 'martes 1 de diciembre', '20:00', 'el Dr. Juan Pablo Mendoza']] } },
      PIE, BOTON,
    ],
  },
];
(async () => {
  for (const p of PLANTILLAS) {
    const r = await fetch(`https://graph.facebook.com/v20.0/${WABA}/message_templates`, {
      method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(p),
    });
    console.log(p.name, r.status, await r.text());
  }
})();
