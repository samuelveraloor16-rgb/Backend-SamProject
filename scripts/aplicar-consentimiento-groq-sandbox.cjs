'use strict';
// Solo DDL focal autorizado; identidad verificada antes y dentro de la transacción.
const fs=require('node:fs');
const path=require('node:path');
const {conectar,verificarDestino}=require('./asistente-local-sandbox.cjs');
const root=path.resolve(__dirname,'..');
async function main(){
  const {client}=await conectar();
  try {
    await client.query('BEGIN');
    await verificarDestino(client);
    const p=(await client.query(`SELECT to_regclass('public.consentimiento_groq') IS NOT NULL existe,
      EXISTS(SELECT 1 FROM pg_roles WHERE rolname='samapp_expo') rol,
      (SELECT count(*)::int FROM asistente_reservas_local) reservas`)).rows[0];
    if(p.existe || !p.rol) throw Error('PRECONDICION_NO_ACREDITADA');
    const backup=path.join(root,'.artifacts','consentimiento-groq-preflight.json');
    // Snapshot sin datos de usuario, credenciales ni contenidos de negocio; creación exclusiva.
    fs.writeFileSync(backup,JSON.stringify({identidadVerificada:true,tablaPrevia:false,reservas:p.reservas})+'\n',{flag:'wx',mode:0o600});
    const sql=fs.readFileSync(path.join(root,'prisma/migrations/20261208150000_consentimiento_groq/migration.sql'),'utf8');
    await client.query(sql);
    await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "consentimiento_groq" TO samapp_expo');
    const q=(await client.query(`SELECT (SELECT count(*)::int FROM consentimiento_groq) consentimientos,
      (SELECT count(*)::int FROM asistente_reservas_local) reservas,
      has_table_privilege('samapp_expo','consentimiento_groq','SELECT,INSERT,UPDATE,DELETE') permisos`)).rows[0];
    if(q.consentimientos!==0 || q.reservas!==p.reservas || !q.permisos) throw Error('POSTCONDICION_NO_ACREDITADA');
    await verificarDestino(client); await client.query('COMMIT');
    console.log(JSON.stringify({identidadVerificada:true,aplicada:true,consentimientos:0,reservas:q.reservas,permisos:true}));
  } catch(e) {try{await client.query('ROLLBACK');}catch{} throw e;}
  finally {await client.end();}
}
main().catch(()=>{console.error('MIGRACION_NO_ACREDITADA');process.exitCode=1;});
