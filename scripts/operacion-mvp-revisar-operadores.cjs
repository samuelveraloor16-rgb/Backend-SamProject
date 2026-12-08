// Mantenimiento focal autorizado: solamente cuentas QA acreditadas por grants Y diario.
const fs=require('node:fs');
const base='../.artifacts/operacion-mvp-dist/operacion-mvp/';
const {PrismaOperacionService}=require(base+'infraestructura/prisma-operacion.service');
const {AdministracionOperacion}=require(base+'aplicacion/administracion-operacion');
const {cargarConfiguracionOperacion}=require(base+'infraestructura/configuracion');
const {cargarClavesOperacion}=require(base+'infraestructura/claves');
const {hmac256Hex}=require(base+'infraestructura/criptografia');
(async()=>{
  const db=new PrismaOperacionService();
  try{
    await db.onModuleInit();
    const k=cargarClavesOperacion(cargarConfiguracionOperacion().directorioClaves);
    const filas=await db.prisma.operadorGlobalMvp.findMany({where:{revocadoEn:null},select:{id:true,identificador:true,activo:true,creadoEn:true,capacidades:{select:{autorizacionReferencia:true}},_count:{select:{sesiones:{where:{revocadaEn:null}}}}}});
    const candidatos=[];
    for(const op of filas){
      const nombre=/^qa-bloque([12])-[a-f0-9-]{36}$/.exec(op.identificador);
      if(!nombre || !op.capacidades.length || !op.capacidades.every(g=>g.autorizacionReferencia===`QA-BLOQUE${nombre[1]}-AUTORIZADO`))continue;
      const auditado=await db.prisma.auditoriaOperacionMvp.count({where:{evento:'OPERADOR_PREPARADO',operacion:'ADMIN_CLI',resultado:'PERMITIDO',actorReferencia:hmac256Hex(k.pseudonimo,`OPERADOR:${op.id}`)}});
      if(auditado)candidatos.push(op);
    }
    const revocados=[];
    if(process.argv.includes('--revocar'))for(const op of candidatos){await new AdministracionOperacion(db).revocar(op.identificador,'QA-BLOQUE2-REANUDACION-CIERRE');revocados.push(op.id);}
    const resultado={fecha:new Date().toISOString(),operadoresSinRevocar:filas.length,candidatosQaAcreditados:candidatos.length,sesionesQaSinRevocar:candidatos.reduce((n,o)=>n+o._count.sesiones,0),revocados,otrosPreservados:filas.length-candidatos.length};
    fs.writeFileSync('.expo-go-sandbox-b679e217/operacion-mvp-bloque2-operadores.json',JSON.stringify(resultado,null,2));
    console.log(JSON.stringify(resultado));
  }finally{await db.onModuleDestroy();}
})().catch(e=>{console.error('REVISION_OPERADORES_FALLIDA',/^[A-Z0-9_]+$/.test(e.code??'')?e.code:'CATEGORIA_NO_DISPONIBLE');process.exitCode=1;});
