// Crea en Meta el aviso de turno agendado con el texto del documento (Pedidos, sección 3: "Confirmación (presencial)" y
// "Confirmación (virtual)"). Reemplazan a plenus_confirmacion_turno / _virtual ("Te confirmamos…").
// Uso: node bot/v14_24/crear_plantillas_agendado.cjs
const fs = require('fs');
const wf = JSON.parse(fs.readFileSync('C:/Users/nicol/Downloads/Bot_Plenus_WhatsApp_v14_24.json', 'utf8'));
const TOKEN = wf.nodes.find((n) => n.name === '⚙️ Config (Cron)').parameters.jsCode.match(/META_ACCESS_TOKEN'\)\s*\|\|\s*'([^']+)'/)[1];
const WABA = '1758755278760396';
const PIE = { type: 'FOOTER', text: 'El equipo de Plenus' };
const PLANTILLAS = [
  {
    name: 'plenus_turno_agendado', category: 'UTILITY', language: 'es_AR',
    components: [
      { type: 'BODY', text: 'Hola, {{1}}. Tu turno en Plenus quedó agendado: {{2}}, el {{3}} a las {{4}}, en Torre Vittalia, Santiago 157, Piso 9 "F". Para la consulta, traé tu DNI, la credencial de tu obra social y los estudios que tengas. Si necesitás cambiar el turno, escribinos por acá.', example: { body_text: [['Lucrecia', 'la Dra. María José Alascio', 'jueves 3 de diciembre', '16:20']] } },
      PIE,
    ],
  },
  {
    name: 'plenus_turno_agendado_virtual', category: 'UTILITY', language: 'es_AR',
    components: [
      { type: 'BODY', text: 'Hola, {{1}}. Tu consulta virtual en Plenus quedó agendada: {{2}}, el {{3}} a las {{4}}. El día del turno, la secretaría se va a comunicar con vos por este medio para registrar tu consulta y, si corresponde, el pago. Después, {{5}} te llama por videollamada de WhatsApp. Si necesitás cambiarla, escribinos por acá.', example: { body_text: [['Milagros', 'el Dr. Juan Pablo Mendoza', 'martes 8 de diciembre', '19:00', 'el Dr. Juan Pablo Mendoza']] } },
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
