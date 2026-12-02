// Pedidos 1.3 y 1.13: los mensajes automáticos nunca completan el nombre con "paciente".
import test from 'node:test';
import assert from 'node:assert/strict';
import { correr, wf } from './helpers.mjs';

test('1.3: ningún nodo completa el nombre de una plantilla con "paciente"', () => {
  for (const n of wf.nodes) {
    const c = n.parameters.jsCode || '';
    assert.doesNotMatch(c, /const nombre = [^\n]*\|\| 'paciente'/, n.name);
  }
});

test('1.3: recordatorio a un paciente sin nombre en la ficha → no se envía y queda tarea', async () => {
  const aprob = (o) => (o.method === 'GET' || !o.method) ? { data: [{ name: 'plenus_recordatorio_turno', status: 'APPROVED' }, { name: 'plenus_recordatorio_varios', status: 'APPROVED' }] } : {};
  const { salida, llamadas } = await correr('Preparar Recordatorios', {
    entrada: [{ id_turno: 't1', id_paciente: 'P1', fecha_turno: '2026-12-03T16:20:00-03:00', profesional_email: 'mjalascio@plenus.ar', estado: 'AGENDADO' }],
    db: (m, r) => (r.startsWith('pacientes?') ? [{ id_paciente: 'P1', nombres: '', apellido: '', telefono: '3815652974' }] : []),
    meta: aprob,
  });
  assert.equal(salida.length, 0);
  const tarea = llamadas.find((l) => l.ruta === 'tareas');
  assert.match(tarea.body.descripcion, /no tienen nombre en la ficha/);
});

test('1.3: avisar un turno de un paciente sin nombre → error al CRM, sin "Hola, paciente"', async () => {
  await assert.rejects(
    correr('Confirmar Turno', {
      nodos: { 'Webhook Confirmar Turno': { body: { id_turno: 't1' } } },
      entrada: { body: { id_turno: 't1' } },
      db: (m, r) => {
        if (r.startsWith('turnos?')) return [{ id_turno: 't1', estado: 'AGENDADO', fecha_turno: '2026-12-03T16:20:00-03:00', id_paciente: 'P1', profesional_email: 'mjalascio@plenus.ar', es_videoconsulta: false }];
        if (r.startsWith('pacientes?')) return [{ nombres: '', apellido: '', telefono: '3815652974' }];
        return [];
      },
    }),
    /no tiene nombre/,
  );
});

const armar = (body) => correr('Armar Mensaje', { nodos: { 'Normalizar Teléfono': { telefonoParaMeta: '543815652974', texto: body.texto }, 'Webhook Enviar Humano': { body } } });

test('1.13: plantilla sin variables (inicio sin nombre) → Meta recibe la plantilla sin componente body', async () => {
  const { salida } = await armar({ tipo: 'plantilla', plantilla: 'plenus_inicio_consulta_sin_nombre', parametros: [], texto: 'Hola. …' });
  const json = JSON.stringify(salida ?? '');
  assert.ok(json.includes('plenus_inicio_consulta_sin_nombre'), json.slice(0, 300));
  assert.ok(!json.includes('"type":"body"'), 'sin body');
});

test('1.13: con nombre, la plantilla de inicio lleva el nombre en el body', async () => {
  const { salida } = await armar({ tipo: 'plantilla', plantilla: 'plenus_inicio_consulta', parametros: ['Vane'], texto: 'Hola, Vane. …' });
  const json = JSON.stringify(salida);
  assert.ok(json.includes('"type":"body","parameters":[{"type":"text","text":"Vane"}]'), json.slice(0, 400));
});
