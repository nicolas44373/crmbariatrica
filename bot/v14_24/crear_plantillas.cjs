// Crea en Meta las plantillas del recordatorio breve 2 h antes (texto aprobado el 24/11/2026, Pedidos 1.2).
// Categoría UTILITY, es_AR, botón "Confirmo asistencia" (mismo payload que el recordatorio del día anterior).
// Uso: node bot/v14_24/crear_plantillas.cjs   (lee el token del JSON del bot en Descargas; no lo imprime)
const fs = require('fs');
const wf = JSON.parse(fs.readFileSync('C:/Users/nicol/Downloads/Bot_Plenus_WhatsApp_v14_24.json', 'utf8'));
const TOKEN = wf.nodes.find((n) => n.name === '⚙️ Config (Cron)').parameters.jsCode.match(/META_ACCESS_TOKEN'\)\s*\|\|\s*'([^']+)'/)[1];
const WABA = '1758755278760396';
const PIE = { type: 'FOOTER', text: 'El equipo de Plenus' };
const BOTON = { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirmo asistencia' }] };
const PLANTILLAS = [
  {
    name: 'plenus_recordatorio_breve', category: 'UTILITY', language: 'es_AR',
    components: [
      { type: 'BODY', text: 'Hola, {{1}}. Te esperamos hoy a las {{2}} con {{3}} en Torre Vittalia, Santiago 157, Piso 9 “F”. Confirmanos tu asistencia tocando el botón 👇', example: { body_text: [['Lucrecia', '16:20', 'la Dra. María José Alascio']] } },
      PIE, BOTON,
    ],
  },
  {
    name: 'plenus_recordatorio_breve_varios', category: 'UTILITY', language: 'es_AR',
    components: [
      { type: 'BODY', text: 'Hola, {{1}}. Te esperamos hoy en Torre Vittalia, Santiago 157, Piso 9 “F”: {{2}}. Confirmanos tu asistencia tocando el botón 👇', example: { body_text: [['Lucrecia', 'a las 16:20 con la Dra. María José Alascio y a las 17:00 con la Lic. Paula Sosa López']] } },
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
