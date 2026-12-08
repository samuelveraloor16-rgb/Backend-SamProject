// Diagnóstico focal autorizado: SELECT de identidad/conteos, sin secretos ni DDL.
const fs = require('node:fs');
const { PrismaOperacionService } = require('../.artifacts/operacion-mvp-dist/operacion-mvp/infraestructura/prisma-operacion.service');
const etapa = process.argv[2];
if (!['antes','despues'].includes(etapa)) throw new Error('ETAPA_INVALIDA');
(async () => {
  const db = new PrismaOperacionService();
  try {
    await db.onModuleInit();
    const [conteos] = await db.prisma.$queryRawUnsafe('SELECT (SELECT count(*)::int FROM usuarios) usuarios,(SELECT count(*)::int FROM espacios_de_trabajo) espacios,(SELECT count(*)::int FROM proyectos) proyectos,(SELECT count(*)::int FROM tareas) tareas,(SELECT count(*)::int FROM membresias) membresias,(SELECT count(*)::int FROM registro_de_cambios) historial');
    const registro={fecha:new Date().toISOString(),conteos};
    const archivo='.expo-go-sandbox-b679e217/operacion-mvp-bloque2-'+etapa+'.json';
    fs.writeFileSync(archivo,JSON.stringify(registro,null,2));
    console.log(JSON.stringify(registro));
    if(etapa==='despues') {
      const antes=JSON.parse(fs.readFileSync('.expo-go-sandbox-b679e217/operacion-mvp-bloque2-antes.json','utf8'));
      if(JSON.stringify(antes.conteos)!==JSON.stringify(conteos)) throw new Error('CONTEOS_CAMBIARON');
      console.log('CONTEOS_IGUALES');
    }
  } finally { await db.onModuleDestroy(); }
})().catch(e=>{console.error('DIAGNOSTICO_FALLIDO', /^[A-Z0-9_]+$/.test(e.code??'')?e.code:'CATEGORIA_NO_DISPONIBLE');process.exitCode=1;});
