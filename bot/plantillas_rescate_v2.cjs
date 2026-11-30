// Plantillas de rescate con botón de baja (Pedidos 25/11, 3.2). NO SE EJECUTA sin confirmación de Plenus:
// enviar a aprobación a Meta es una acción externa. Uso: node bot/plantillas_rescate_v2.cjs --enviar
// Lee el token del JSON del bot (carpeta Descargas); el token nunca se guarda en el repo.
const fs = require('fs');
const BOT = process.env.BOT_JSON || 'C:/Users/nicol/Downloads/Bot_Plenus_WhatsApp_v14_17.json';
const WABA = '1758755278760396';
const FIRMA = '\n\nEl equipo de Plenus';
const BOTON_BAJA = { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'No quiero recibir más mensajes' }] };

// Textos: tal cual figuran en los documentos de Plenus. El frío es el texto nuevo del 25/11 (con la opción de baja).
const PLANTILLAS = [
  { name: 'plenus_rescate_frio_v2', texto: 'Hola, {{1}}. Hace unos días te interesó consultar con nosotros y todavía no pudimos coordinar. ¿Qué te falta para dar el paso? Si es una duda, un horario o la cobertura, lo resolvemos por acá. Si preferís que no te escribamos más, respondé BAJA.' },
  { name: 'plenus_rescate_hibernado_v2', texto: 'Hola, {{1}}. Hace unas semanas nos mostraste interés en hacer una consulta en Plenus. ¿Pudiste resolver lo que te preocupaba? Si todavía no, queremos ayudarte. ¿Hay algo que esté frenando tu decisión, como la cobertura, los tiempos, miedos o dudas sobre la cirugía? Contanos y buscamos juntos cómo resolverlo. Si preferís que no te escribamos más, respondé BAJA.' },
];

if (!process.argv.includes('--enviar')) {
  for (const p of PLANTILLAS) console.log(`${p.name} (MARKETING, botón "No quiero recibir más mensajes"):\n${p.texto}${FIRMA}\n`);
  console.log('Vista previa. Para enviarlas a aprobación: node bot/plantillas_rescate_v2.cjs --enviar');
  process.exit(0);
}
const tok = JSON.parse(fs.readFileSync(BOT, 'utf8')).nodes.find((n) => n.name === '⚙️ Config (WhatsApp)').parameters.jsCode.match(/META_ACCESS_TOKEN'\)\s*\|\|\s*'([^']+)'/)[1];
(async () => {
  for (const p of PLANTILLAS) {
    const r = await fetch(`https://graph.facebook.com/v20.0/${WABA}/message_templates`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: p.name, language: 'es_AR', category: 'MARKETING', components: [{ type: 'BODY', text: p.texto + FIRMA, example: { body_text: [['Lucrecia']] } }, BOTON_BAJA] }),
    });
    console.log(p.name, r.status, (await r.text()).slice(0, 200));
  }
})();
