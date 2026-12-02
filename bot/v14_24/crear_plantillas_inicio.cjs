// Crea en Meta las dos versiones del mensaje de inicio (Pedidos 1.13, texto aprobado el 28/11/2026).
// Uso: node bot/v14_24/crear_plantillas_inicio.cjs   (lee el token del JSON del bot en Descargas; no lo imprime)
const fs = require('fs');
const wf = JSON.parse(fs.readFileSync('C:/Users/nicol/Downloads/Bot_Plenus_WhatsApp_v14_24.json', 'utf8'));
const TOKEN = wf.nodes.find((n) => n.name === '⚙️ Config (Cron)').parameters.jsCode.match(/META_ACCESS_TOKEN'\)\s*\|\|\s*'([^']+)'/)[1];
const WABA = '1758755278760396';
const PIE = { type: 'FOOTER', text: 'El equipo de Plenus' };
const PLANTILLAS = [
  {
    name: 'plenus_inicio_consulta', category: 'UTILITY', language: 'es_AR',
    components: [
      { type: 'BODY', text: 'Hola, {{1}}. Te escribimos desde Plenus para retomar tu consulta. Respondé este mensaje y seguimos por acá.', example: { body_text: [['Vanesa']] } },
      PIE,
    ],
  },
  {
    name: 'plenus_inicio_consulta_sin_nombre', category: 'UTILITY', language: 'es_AR',
    components: [
      { type: 'BODY', text: 'Hola. Te escribimos desde Plenus para retomar tu consulta. Respondé este mensaje y seguimos por acá.' },
      PIE,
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
