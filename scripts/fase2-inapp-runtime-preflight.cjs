'use strict';
// Solo lectura. No carga Nest, no inicia timers, no descifra IA ni toca preferencias.
const { conectar } = require('./asistente-local-sandbox.cjs');
const assert = require('node:assert/strict');
async function main() {
  const { client } = await conectar();
  try {
    await client.query('BEGIN READ ONLY');
    const required = {
      tareas: ['id', 'responsableId', 'estado', 'fechaLimite', 'proyectoId'],
      proyectos: ['id', 'espacioId', 'archivado', 'eliminadoEn'],
      membresias: ['espacioId', 'usuarioId'],
      identidades_aviso: ['digest'],
      notificaciones: ['id', 'usuarioId', 'tipo', 'titulo', 'cuerpo', 'tareaId', 'comentarioId'],
    };
    const rows = (await client.query(`SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1)`, [Object.keys(required)])).rows;
    for (const [table, columns] of Object.entries(required)) for (const column of columns) {
      assert.ok(rows.some(r => r.table_name === table && r.column_name === column), 'Columna requerida ausente');
    }
    const constraints = (await client.query(`SELECT pg_get_constraintdef(c.oid) def FROM pg_constraint c JOIN pg_class t ON c.conrelid=t.oid WHERE t.relname='identidades_aviso' AND c.contype IN ('p','u')`)).rows;
    assert.ok(constraints.some(r => r.def === 'PRIMARY KEY (digest)'));
    await client.query('ROLLBACK');
    console.log(JSON.stringify({ pass: true, sqlReadOnly: true, tables: Object.keys(required), identityUnique: true, schemaChanges: 0, dataWrites: 0 }));
  } finally { await client.end(); }
}
main().catch(() => { console.error('RF21_COMPATIBILIDAD_NO_ACREDITADA'); process.exitCode = 1; });
