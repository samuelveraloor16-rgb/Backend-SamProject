'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Client}=require('pg');
const root=path.resolve(__dirname,'..'), sandbox=path.join(root,'.expo-go-sandbox-b679e217');
const file=path.join(root,'prisma/migrations/20261207160000_capacidades_operacion_v2/migration.sql');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const old=['plataforma:resumen:leer','plataforma:usuarios:leer-mascarado','plataforma:espacios:leer-estructura','plataforma:proyectos:leer-estructura','plataforma:salud:leer'];
const nuevas=['plataforma:usuarios:leer-directorio-v2','plataforma:espacios:leer-directorio-v2','plataforma:proyectos:leer-metricas-v2','plataforma:resumen:leer-indicadores-v2','plataforma:salud:leer-v2','plataforma:sesion:leer-identificador-v2','plataforma:sesion:renovar-inactividad'];
const consulta="SELECT pg_get_constraintdef(oid) def,convalidated FROM pg_constraint WHERE conrelid='public.capacidades_operador_mvp'::regclass AND conname='capacidades_operador_mvp_capacidad_check' AND contype='c'";
async function main(){
  const mode=process.argv[2];if(process.argv.length!==3||!['--check','--apply'].includes(mode))throw Error('ARGUMENTOS');
  const c=JSON.parse(fs.readFileSync(path.join(sandbox,'private/credentials.json'),'utf8'));
  if(c.host!=='127.0.0.1'||c.port!==55432)throw Error('CONFIG_DISTINTA');
  const db=new Client({host:c.host,port:c.port,database:'samproject_expo',user:c.bootstrap.user,password:c.bootstrap.password,connectionTimeoutMillis:5000});
  try{
    await db.connect();await db.query(mode==='--apply'?'BEGIN':'BEGIN READ ONLY');
    const d=(await db.query("SELECT host(inet_server_addr()) host,inet_server_port() port,current_database() db,(SELECT oid::int FROM pg_database WHERE datname=current_database()) oid,(SELECT system_identifier::text FROM pg_control_system()) system_identifier,current_setting('data_directory') data_directory")).rows[0];
    if(d.host!=='127.0.0.1'||d.port!==55432||d.db!=='samproject_expo'||d.oid!==24577||d.system_identifier!=='7714437010241724400'||path.resolve(d.data_directory)!==path.join(sandbox,'postgres-data'))throw Error('IDENTIDAD_DISTINTA');
    if(mode==='--apply') await db.query('LOCK TABLE public.capacidades_operador_mvp IN ACCESS EXCLUSIVE MODE');
    const rows=(await db.query(consulta)).rows;if(rows.length!==1||!rows[0].convalidated)throw Error('CATALOGO_DISTINTO');
    // Comprueba estructura canónica además de los literales: no admite OR TRUE u otro CHECK permisivo.
    const values=[...rows[0].def.matchAll(/'([^']+)'::text/g)].map(m=>m[1]);
    const canonical=xs=>`CHECK ((capacidad = ANY (ARRAY[${xs.map(x=>`'${x}'::text`).join(', ')}])))`;
    if(rows[0].def!==canonical(values))throw Error('ESTRUCTURA_CHECK_DISTINTA');
    const eq=xs=>JSON.stringify([...values].sort())===JSON.stringify([...xs].sort());
    const aplicada=eq([...old,...nuevas]); if(!aplicada&&!eq(old))throw Error('CAPACIDADES_DISTINTAS');
    const antes=(await db.query('SELECT * FROM capacidades_operador_mvp ORDER BY id')).rows;
    const sql=fs.readFileSync(file,'utf8');
    if(sha(sql)!=='253b2ed04f5f7496d327bcc759130c1392a8d9a562bda942eebe771a56b21f5f')throw Error('SQL_NO_REVISADO');
    if(mode==='--apply'&&!aplicada)await db.query(sql);
    const despues=(await db.query('SELECT * FROM capacidades_operador_mvp ORDER BY id')).rows;
    if(JSON.stringify(antes)!==JSON.stringify(despues))throw Error('GRANTS_CAMBIARON');
    const final=(await db.query(consulta)).rows[0];
    if(mode==='--apply'&&(!final.convalidated||final.def!==canonical([...old,...nuevas])))throw Error('VALIDACION_FALLO');
    await db.query('COMMIT');
    const informe={fecha:new Date().toISOString(),destino:d,sqlSha256:sha(sql),estado:mode==='--check'?'VERIFICADO':aplicada?'NO_OP_VERIFICADO':'APLICADA',grantsSinCambios:true,antes:rows[0],despues:final};
    fs.writeFileSync(path.join(sandbox,'capacidades-v2-'+(mode==='--check'?'check':'apply')+'.json'),JSON.stringify(informe,null,2));console.log(JSON.stringify(informe));
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
}
main().catch(e=>{console.error(/^[A-Z_]+$/.test(e.message)?e.message:'ERROR_SANEADO');process.exitCode=1;});
