'use strict';
// SELECT-only. Credenciales/IDs se mantienen exclusivamente en memoria del adaptador.
const { conectar, verificarDestino } = require('./asistente-local-sandbox.cjs');
const fs = require('node:fs');
const path = require('node:path');
async function verificar() {
  const report = JSON.parse(fs.readFileSync(path.join(__dirname, '../.artifacts/groq-ensayo/ultimo-resultado.json'), 'utf8'));
  const { client } = await conectar();
  try {
    await client.query('BEGIN READ ONLY'); await verificarDestino(client);
    const rows = (await client.query(`SELECT id,"usuarioId","diaUTC"::text dia,"creadaEn",estado,tokens,"inputReal","outputReal"
      FROM asistente_reservas_local ORDER BY "creadaEn"`)).rows;
    const matches = rows.filter(r => r.estado === report.liquidacion.estado && Number(r.tokens) === report.reservaMaxima &&
      Number(r.inputReal) === report.input && Number(r.outputReal) === report.output);
    const selected = matches.length === 1 ? matches[0] : null;
    const safe = r => ({ diaUTC:r.dia, creadaEn:r.creadaEn, estado:r.estado, reservados:Number(r.tokens),
      input:r.inputReal === null ? null:Number(r.inputReal), output:r.outputReal === null ? null:Number(r.outputReal) });
    let balances = null; let ventanaOriginal = null;
    if(selected) {
      const b = (await client.query(`SELECT
        (SELECT consumidas FROM cuotas_asistente_diarias WHERE "usuarioId"=$1 AND "diaUTC"=$2::date) consultas,
        (SELECT tokens FROM asistente_tokens_dia_local WHERE ambito='USUARIO' AND clave=$1 AND "diaUTC"=$2::date) usuario,
        (SELECT tokens FROM asistente_tokens_dia_local WHERE ambito='GLOBAL' AND clave='*' AND "diaUTC"=$2::date) global`,[selected.usuarioId,selected.dia])).rows[0];
      balances={ consultas:b.consultas, cargadosUsuario:b.usuario===null?null:Number(b.usuario), cargadosGlobal:b.global===null?null:Number(b.global),
        saldoTokensUsuario:b.usuario===null?null:20000-Number(b.usuario), saldoTokensGlobal:b.global===null?null:150000-Number(b.global) };
      const w=(await client.query(`WITH ancla AS (SELECT "creadaEn" t FROM asistente_reservas_local WHERE id=$1::uuid) SELECT
        count(*) FILTER(WHERE r."creadaEn">a.t-interval '75 seconds')::int reservasMinuto,
        COALESCE(sum(tokens) FILTER(WHERE r."creadaEn">a.t-interval '75 seconds'),0)::text tokensMinuto,
        count(*) FILTER(WHERE r."creadaEn">a.t-interval '24 hours 15 seconds')::int reservasDia,
        COALESCE(sum(tokens) FILTER(WHERE r."creadaEn">a.t-interval '24 hours 15 seconds'),0)::text tokensDia
        FROM asistente_reservas_local r CROSS JOIN ancla a WHERE r."creadaEn"<=a.t`,[selected.id])).rows[0];
      ventanaOriginal={tipo:'RECONSTRUCCION_FILAS_PRESENTES_NO_SNAPSHOT_HISTORICO',...w};
    }
    const windows = (await client.query(`SELECT count(*) FILTER(WHERE "creadaEn">clock_timestamp()-interval '75 seconds')::int minuto,
      COALESCE(sum(tokens) FILTER(WHERE "creadaEn">clock_timestamp()-interval '75 seconds'),0)::text tokensMinuto,
      count(*) FILTER(WHERE "creadaEn">clock_timestamp()-interval '24 hours 15 seconds')::int dia,
      COALESCE(sum(tokens) FILTER(WHERE "creadaEn">clock_timestamp()-interval '24 hours 15 seconds'),0)::text tokensDia
      FROM asistente_reservas_local`)).rows[0];
    await client.query('ROLLBACK');
    return { identidadVerificada:true, soloLectura:true, filas:rows.length, coincidencias:matches.length,
      vinculacion:selected?'COINCIDENCIA_UNICA_IMPORTES_NO_ID_EN_REPORTE':'NO_VERIFICABLE',
      intentoReportado:selected?safe(selected):null, saldosDiaOriginal:balances, ventanaOriginal, ventanas:windows,
      anteriores:selected?rows.filter(r=>r.creadaEn<selected.creadaEn).map(safe):rows.map(safe),
      antesHistorico:'NO_HAY_SNAPSHOT_SQL_ANTES', refundVerificado:selected?Number(selected.tokens)-Number(selected.inputReal)-Number(selected.outputReal):null };
  } finally { await client.end(); }
}
module.exports={verificar};
if(require.main===module) verificar().then(r=>console.log(JSON.stringify(r,null,2))).catch(()=>{console.error('LECTURA_LEDGER_NO_ACREDITADA');process.exitCode=1;});
