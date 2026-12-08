import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {randomUUID,randomInt,createHash} from 'node:crypto';
import {calcularProgreso} from '../dominio/metricas/progreso';
import {leerTareasContables} from '../infraestructura/repositorios/tareas-contables';
import {AdministracionOperacion} from './aplicacion/administracion-operacion';
import {OperacionMvpService} from './aplicacion/operacion-mvp.service';
import {ConsultasMvpService,entradaHttpConsulta} from './aplicacion/consultas-mvp.service';
import {PrismaOperacionService} from './infraestructura/prisma-operacion.service';
import {cargarConfiguracionOperacion} from './infraestructura/configuracion';
import {proteccionConsultasMvp} from './infraestructura/claves-consultas';
import {base32Decodificar,codigoTotp,pasoActual} from './infraestructura/criptografia';
import {CAPACIDADES_OPERACION_MVP,type CapacidadOperacionMvp} from './dominio/tipos';

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('entrada HTTP consultas MVP',()=>{
  it('coerción acotada y sin arrays/coerciones ambiguas',()=>{
    expect(entradaHttpConsulta({limite:'20',esPersonal:'false'})).toEqual({limite:20,esPersonal:false});
    for(const limite of ['01','0','1e2','-1',['20'],20]) expect(()=>entradaHttpConsulta({limite})).toThrow();
  });
});
const integration=process.env.OPERACION_MVP_INTEGRATION==='1'?describe:describe.skip;
integration('Bloque2 HTTPS/PG reales',()=>{
  let db:PrismaOperacionService,admin:AdministracionOperacion;
  const operadores:string[]=[];
  const resultados:string[]=[];
  const rutas=['resumen','usuarios','espacios','proyectos','sistema/estado'];
  const caps=CAPACIDADES_OPERACION_MVP;
  let custodioAntes:string;
  const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
  async function custodio(){
    return hash(await db.prisma.operadorGlobalMvp.findUnique({where:{identificador:'operador-custodio-fixture'},include:{capacidades:true,factores:true}}));
  }
  const grupo=`127.${randomInt(1,255)}.${randomInt(1,255)}`;let n=2;
  const ca=fs.readFileSync(path.join(cargarConfiguracionOperacion().directorioTls,'pki/authorities/local/root.crt'));
  function cliente(){let cookie='';const ip=grupo+'.'+n++;return{
    get cookie(){return cookie;},set cookie(v:string){cookie=v;},
    async get(ruta:string,method='GET',body?:unknown,csrf?:string,extra:Record<string,string>={}){
      return new Promise<any>((resolve,reject)=>{
        const payload=body===undefined?undefined:JSON.stringify(body);
        const req=https.request({hostname:'localhost',servername:'localhost',port:8443,path:'/api/v1/operacion/'+ruta,method,
          ca,rejectUnauthorized:true,family:4,localAddress:ip,lookup:(_h,_o,cb)=>cb(null,'127.0.0.1',4),headers:{
            Origin:'https://localhost:8443','Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'cors','Sec-Fetch-Dest':'empty',
            ...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(payload?{'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(payload))}:{}),...extra}},res=>{
          let text='';res.on('data',b=>text+=b);res.on('end',()=>{
            for(const c of res.headers['set-cookie']??[]){const kv=c.split(';')[0]!,name=kv.split('=')[0];cookie=cookie.split('; ').filter(v=>v&&!v.startsWith(name+'=')).concat(kv.endsWith('=')?[]:[kv]).join('; ');}
            resolve({status:res.statusCode,headers:res.headers,body:text?JSON.parse(text):null});
          });
        });req.on('error',(e:NodeJS.ErrnoException)=>reject(new Error('HTTPS_'+(e.code??'UNKNOWN'))));if(payload)req.write(payload);req.end();
      });
    },
  };}
  async function operador(capacidades:readonly CapacidadOperacionMvp[]=caps){
    const identificador='qa-bloque2-'+randomUUID(),password=randomUUID()+randomUUID();operadores.push(identificador);
    const e=await admin.preparar(identificador,password,[...capacidades],'QA-BLOQUE2-AUTORIZADO');
    const secreto=base32Decodificar(new URL(e.uri).searchParams.get('secret')!);
    await admin.confirmar(e.operadorId,e.contextoId,codigoTotp(secreto,pasoActual(Date.now())-1));
    const c=cliente(),b=await c.get('sesion');expect(b.status).toBe(401);
    const l=await c.get('auth/iniciar','POST',{identificador,contrasena:password},b.headers['x-csrf-token']);expect(l.status).toBe(202);
    const m=await c.get('auth/verificar-mfa','POST',{desafioId:l.body.desafioId,respuestaMfa:codigoTotp(secreto,pasoActual(Date.now()))},l.headers['x-csrf-token']);expect(m.status).toBe(200);
    return {c,id:e.operadorId,identificador};
  }
  beforeAll(async()=>{db=new PrismaOperacionService();await db.onModuleInit();admin=new AdministracionOperacion(db);custodioAntes=await custodio();});
  afterAll(async()=>{
    try{
      for(const o of operadores)await admin.revocar(o,'QA-BLOQUE2-CIERRE');
      const activos=await db.prisma.operadorGlobalMvp.count({where:{identificador:{in:operadores},activo:true}});
      const sesiones=await db.prisma.sesionOperacionMvp.count({where:{operador:{identificador:{in:operadores}},revocadaEn:null}});
      expect(activos).toBe(0);expect(sesiones).toBe(0);
      expect((await custodio())===custodioAntes).toBe(true);
      expect(await db.prisma.factorTotpMvp.count({where:{operador:{identificador:{in:operadores}},revocadoEn:null}})).toBe(0);
      fs.writeFileSync('.expo-go-sandbox-b679e217/operacion-mvp-bloque2-evidencia.json',JSON.stringify({fecha:new Date().toISOString(),resultados,operadores:operadores.length,activos,sesiones,caExplicita:true,rejectUnauthorized:true},null,2));
    }finally{await db.onModuleDestroy();}
  },20000);
  it('cinco200, proyecciones mínimas, stock real y auditoría confirmada',async()=>{
    const o=await operador();
    const prev=await db.prisma.auditoriaOperacionMvp.count({where:{evento:'LECTURA',resultado:'PERMITIDO'}});
    const respuestas=[];
    for(const ruta of rutas){const r=await o.c.get(ruta);expect(r.status).toBe(200);expect(r.headers['cache-control']).toBe('no-store');respuestas.push(r.body);}
    const [stock,usuarios,espacios,proyectos,salud]=respuestas;
    expect(stock.totales.usuariosRegistrados).toBe(await db.prisma.usuario.count());
    expect(stock.totales.espaciosExistentes).toBe(await db.prisma.espacioDeTrabajo.count());
    expect(stock.totales.proyectosActivos+stock.totales.proyectosArchivados+stock.totales.bandejasExistentes).toBe(await db.prisma.proyecto.count({where:{eliminadoEn:null}}));
    expect(Object.keys(usuarios.datos[0]).sort()).toEqual(['emailMascarado','referencia','totalEspacios']);
    expect(usuarios.datos.every((u:any)=>u.emailMascarado==='***@***')).toBe(true);
    expect(Object.keys(espacios.datos[0]).sort()).toEqual(['esPersonal','referencia','totalBandejas','totalMiembros','totalProyectosOrdinarios']);
    expect(Object.keys(proyectos.datos[0]).sort()).toEqual(['archivado','esBandejaDeEntrada','espacioReferencia','referencia']);
    expect(salud.componentes).toEqual(['API','PERSISTENCIA','AUDITORIA'].map(componente=>({componente,estado:'DISPONIBLE'})));
    const internos=await db.prisma.proyecto.findMany({select:{id:true}});
    for(const p of internos)expect(JSON.stringify(respuestas)).not.toContain(p.id);
    const post=await db.prisma.auditoriaOperacionMvp.count({where:{evento:'LECTURA',resultado:'PERMITIDO'}});expect(post-prev).toBe(5);
    resultados.push('cincoGET200-select-minimo-stock-sin-duplicados-diario-real');
  },30000);
  it('v2 opt-in: caps antiguas no conceden PII, sesión identificada ni renovación; CLI unión invalida sesiones y conserva secretos',async()=>{
    const o=await operador(caps.slice(0,5));
    const s=await o.c.get('sesion');expect(Object.keys(s.body.operador).sort()).toEqual(['capacidades','referencia']);
    for(const ruta of rutas)expect((await o.c.get(ruta+'?version=2')).status).toBe(403);
    expect((await o.c.get('sesion?version=2')).status).toBe(403);
    expect((await o.c.get('sesion/renovar-inactividad','POST',undefined,s.body.csrfToken)).status).toBe(403);
    const original=await db.prisma.operadorGlobalMvp.findUnique({where:{id:o.id},include:{factores:true}});
    const anteriores=await db.prisma.capacidadOperadorMvp.count({where:{operadorId:o.id,revocadaEn:null}});
    await admin.agregarCapacidades(o.identificador,[caps[5]],'QA-V2-UNION-INDEPENDIENTE');
    const actual=await db.prisma.operadorGlobalMvp.findUnique({where:{id:o.id},include:{factores:true}});
    expect(hash({p:original!.passwordHash,f:original!.factores})===hash({p:actual!.passwordHash,f:actual!.factores})).toBe(true);
    expect(actual!.autorizacionVersion).toBe(original!.autorizacionVersion+1);
    expect(await db.prisma.capacidadOperadorMvp.count({where:{operadorId:o.id,revocadaEn:null}})).toBe(anteriores+1);
    expect((await o.c.get('usuarios')).status).toBe(401);
    await admin.agregarCapacidades(o.identificador,[caps[5]],'QA-V2-NOOP');
    expect((await db.prisma.operadorGlobalMvp.findUnique({where:{id:o.id}}))!.autorizacionVersion).toBe(actual!.autorizacionVersion);
    resultados.push('v2-caps-antiguas403-union-auditada-invalida-sesion-conserva-passwordTOTP-noop');
  },30000);
  it('v2 cinco GET reales, filtros/búsquedas/cursor/versiones y RF22 hojas con mismo corte',async()=>{
    const o=await operador();
    const respuestas:any[]=[];
    for(const ruta of rutas){const r=await o.c.get(ruta+'?version=2');expect(r.status).toBe(200);respuestas.push(r.body);}
    const [resumen,usuarios,espacios,proyectos,salud]=respuestas;
    expect(Object.keys(usuarios.datos[0]).sort()).toEqual(['cantidadEspacios','correo','fechaRegistro','nombre','referencia']);
    expect(Object.keys(espacios.datos[0]).sort()).toEqual(['bandejas','fechaCreacion','miembros','nombre','proyectos','referencia','tipo']);
    expect(salud.componentes.every((c:any)=>c.ultimaComprobacion===salud.asOf&&c.disponibilidad==='DISPONIBLE')).toBe(true);
    expect(resumen.totales.usuarios).toBe(await db.prisma.usuario.count());
    for(const p of proyectos.datos){
      const id=await proteccionConsultasMvp().idDesdeReferencia('PROYECTO',p.referencia);
      const hojas=await leerTareasContables(db.prisma as any,id!);
      const m=calcularProgreso(hojas,new Date(proyectos.meta.asOf));
      expect({cantidadTareas:p.cantidadTareas,progreso:p.progreso,tareas:p.tareas}).toEqual({cantidadTareas:m.total,progreso:m.progreso,tareas:{pendientes:m.pendientes,enCurso:m.enCurso,hechas:m.hechas,vencidas:m.vencidas}});
    }
    const q=(v:string)=>encodeURIComponent(v);
    expect((await o.c.get('usuarios?version=2&nombre='+q(usuarios.datos[0].nombre)+'&correo='+q(usuarios.datos[0].correo))).body.datos.length).toBeGreaterThan(0);
    expect((await o.c.get('espacios?version=2&tipo='+espacios.datos[0].tipo+'&nombre='+q(espacios.datos[0].nombre))).body.datos.length).toBeGreaterThan(0);
    expect((await o.c.get('proyectos?version=2&estado='+proyectos.datos[0].estado+'&espacioReferencia='+q(proyectos.datos[0].espacio.referencia))).status).toBe(200);
    for(const ruta of ['usuarios','espacios','proyectos']){
      const uno=await o.c.get(ruta+'?version=2&limite=1');expect(uno.status).toBe(200);
      const cursor=uno.body.meta.siguienteCursor;expect(typeof cursor).toBe('string');
      expect((await o.c.get(ruta+'?version=2&limite=1&cursor='+q(cursor))).status).toBe(200);
      expect((await o.c.get(ruta+'?limite=1&cursor='+q(cursor))).status).toBe(400);
      expect((await o.c.get(ruta+'?version=2&limite=1&nombre=otro&cursor='+q(cursor))).status).toBe(400);
      const state=proteccionConsultasMvp().abrirVersionDos(cursor)!;
      const viejo=proteccionConsultasMvp().sellarVersionDos({...state,emitido:Date.now()-901000,corte:Date.now()-902000});
      expect((await o.c.get(ruta+'?version=2&limite=1&cursor='+q(viejo))).status).toBe(400);
    }
    for(const sufijo of ['?version=3','?version=2&limite=101','?version=2&correo=','?version=2&nombre=a&nombre=b','?version=2&token=x'])expect((await o.c.get('usuarios'+sufijo)).status).toBe(400);
    const identificada=await o.c.get('sesion?version=2');expect(identificada.status).toBe(200);expect(identificada.body.operador.identificador).toBe(o.identificador);
    expect(identificada.body.operador.capacidades).toEqual([...caps]);
    expect((await o.c.get('sesion')).body.operador.identificador).toBeUndefined();
    expect((await o.c.get('sesion')).body.operador.capacidades).toEqual(caps.slice(0,5));
    const soloV2=await operador(caps.slice(5));
    for(const ruta of rutas)expect((await soloV2.c.get(ruta)).status).toBe(403);
    expect((await soloV2.c.get('usuarios?version=2')).status).toBe(200);
    const primera=await o.c.get('usuarios?version=2&limite=1');
    expect((await soloV2.c.get('usuarios?version=2&limite=1&cursor='+q(primera.body.meta.siguienteCursor))).status).toBe(400);
    const token=o.c.cookie.split('; ').find(x=>x.startsWith('__Host-samproject-operacion='))!.split('=')[1]!;
    const auth=new OperacionMvpService(db),consultas=new ConsultasMvpService(db,auth),original=auth.auditar.bind(auth);
    const fallo=jest.spyOn(auth,'auditar').mockImplementation(async(...args)=>{if(args[1]==='LECTURA')throw new Error('DIARIO_INYECTADO');return original(...args);});
    try {
      await expect(consultas.consultar({requestId:randomUUID(),ip:'127.0.0.1',userAgent:'QA',origen:'https://localhost:8443'},token,'usuarios',{version:'2'})).rejects.toMatchObject({statusCode:503});
    } finally {fallo.mockRestore();}
    resultados.push('v2-cinco200-filtros-busquedas-cursor-cruzado-vencido400-RF22-fuente-corte-exactos-sesion-optin');
  },60000);
  it('jerarquía v2 por referencias y membresía real, paginada, protegida y sin PII adicional',async()=>{
    const o=await operador(),q=encodeURIComponent;
    const u=await db.prisma.usuario.findFirst({orderBy:{membresias:{_count:'desc'}},select:{id:true}});
    expect(u).not.toBeNull();
    const crypto=proteccionConsultasMvp(),ur=await crypto.referencia('USUARIO',u!.id);
    const detalle=await o.c.get('usuarios?version=2&referencia='+q(ur));
    expect(detalle.status).toBe(200);expect(detalle.body.datos).toHaveLength(1);
    const esperados=await db.prisma.espacioDeTrabajo.findMany({where:{membresias:{some:{usuarioId:u!.id}}},select:{id:true}});
    const obtenidos:string[]=[];let cursor:string|null=null;let primera:string|null=null;
    do {
      const r=await o.c.get('espacios?version=2&usuarioReferencia='+q(ur)+'&limite=1'+(cursor?'&cursor='+q(cursor):''));
      expect(r.status).toBe(200);
      for(const e of r.body.datos)obtenidos.push((await crypto.idDesdeReferencia('ESPACIO',e.referencia))!);
      cursor=r.body.meta.siguienteCursor;if(!primera)primera=cursor;
    } while(cursor);
    expect(obtenidos.sort()).toEqual(esperados.map((e:{id:string})=>e.id).sort());
    const er=await crypto.referencia('ESPACIO',esperados[0]!.id);
    const espacio=await o.c.get('espacios?version=2&referencia='+q(er)+'&usuarioReferencia='+q(ur));
    expect(espacio.status).toBe(200);expect(espacio.body.datos).toHaveLength(1);
    const ps=await o.c.get('proyectos?version=2&espacioReferencia='+q(er)+'&limite=100');
    expect(ps.status).toBe(200);
    const reales=await db.prisma.proyecto.findMany({where:{espacioId:esperados[0]!.id,eliminadoEn:null},select:{id:true}});
    expect(ps.body.datos.length).toBe(Math.min(100,reales.length));
    if(ps.body.datos.length){
      const p=ps.body.datos[0];
      const dp=await o.c.get('proyectos?version=2&referencia='+q(p.referencia)+'&espacioReferencia='+q(er));
      expect(dp.status).toBe(200);expect(dp.body.datos).toHaveLength(1);
      expect(Object.keys(dp.body.datos[0]).sort()).toEqual(['cantidadTareas','esBandejaDeEntrada','espacio','estado','nombre','progreso','referencia','tareas']);
    }
    const inexistente=await crypto.referencia('USUARIO',randomUUID());
    expect((await o.c.get('espacios?version=2&usuarioReferencia='+q(inexistente))).body.datos).toEqual([]);
    expect((await o.c.get('espacios?version=2&referencia='+q(er)+'&usuarioReferencia='+q(inexistente))).body.datos).toEqual([]);
    for(const ref of ['ilegible',er])expect((await o.c.get('espacios?version=2&usuarioReferencia='+q(ref))).status).toBe(400);
    if(primera)for(const filtro of ['', '&usuarioReferencia='+q(inexistente)])
      expect((await o.c.get('espacios?version=2&limite=1'+filtro+'&cursor='+q(primera))).status).toBe(400);
    expect((await o.c.get('espacios?usuarioReferencia='+q(ur))).status).toBe(400);
    const sinCap=await operador(['plataforma:usuarios:leer-directorio-v2']);
    expect((await sinCap.c.get('espacios?version=2&usuarioReferencia='+q(ur))).status).toBe(403);
    expect((await cliente().get('espacios?version=2&usuarioReferencia='+q(ur))).status).toBe(401);
    resultados.push('jerarquia-v2-referencia-membresia-PG-paginada-AND-cursor400-caps403-anon401');
  },60000);
  it('POST explícito renueva idle dentro absoluta, CSRF/origen exigidos, vencida401, GET sin actividad',async()=>{
    const o=await operador();const s=await o.c.get('sesion');
    const inicial=(await db.prisma.sesionOperacionMvp.findFirst({where:{operadorId:o.id,revocadaEn:null}}))!;
    await o.c.get('resumen');
    expect((await db.prisma.sesionOperacionMvp.findUnique({where:{id:inicial.id}}))!.ultimaActividadEn.getTime()).toBe(inicial.ultimaActividadEn.getTime());
    expect((await o.c.get('sesion/renovar-inactividad','POST')).status).toBe(403);
    expect((await o.c.get('sesion/renovar-inactividad','POST',undefined,s.body.csrfToken,{Origin:'https://otro.invalid'})).status).toBe(403);
    expect((await o.c.get('sesion/renovar-inactividad','POST',{},s.body.csrfToken)).status).toBe(400);
    const r=await o.c.get('sesion/renovar-inactividad','POST',undefined,s.body.csrfToken);expect(r.status).toBe(200);
    const actual=(await db.prisma.sesionOperacionMvp.findUnique({where:{id:inicial.id}}))!;
    expect(new Date(r.body.expiraEn).getTime()).toBe(Math.min(actual.expiraAbsolutaEn.getTime(),actual.ultimaActividadEn.getTime()+900000));
    expect(actual.expiraAbsolutaEn.getTime()).toBe(inicial.expiraAbsolutaEn.getTime());
    expect(await db.prisma.auditoriaOperacionMvp.count({where:{evento:'INACTIVIDAD_RENOVADA',resultado:'PERMITIDO'}})).toBeGreaterThan(0);
    await db.prisma.sesionOperacionMvp.update({where:{id:inicial.id},data:{creadaEn:new Date(Date.now()-902000),ultimaActividadEn:new Date(Date.now()-901000)}});
    expect((await o.c.get('sesion/renovar-inactividad','POST',undefined,s.body.csrfToken)).status).toBe(401);
    await db.prisma.sesionOperacionMvp.update({where:{id:inicial.id},data:{creadaEn:new Date(Date.now()-3601000),ultimaActividadEn:new Date(Date.now()-1000),expiraAbsolutaEn:new Date(Date.now()-500)}});
    expect((await o.c.get('sesion/renovar-inactividad','POST',undefined,s.body.csrfToken)).status).toBe(401);
    resultados.push('POST-idle200-CSRF403-origen403-body400-absoluta-inmutable-GETsinrenovar-expirada401-audit');
  },30000);
  it('cada consulta401 sin sesión y403 con capacidad específica ausente',async()=>{
    const anon=cliente();for(const ruta of rutas)expect((await anon.get(ruta)).status).toBe(401);
    for(let i=0;i<rutas.length;i++){
      const o=await operador(caps.filter(c=>c!==caps[i]));
      expect((await o.c.get(rutas[i]!)).status).toBe(403);
    }
    resultados.push('cinco401-cinco403-capacidad-persistida');
  },60000);
  it('páginas, filtros exactos, cursor malformado/manipulado/cruzado/vencido',async()=>{
    const o=await operador();
    for(const ruta of ['usuarios','espacios','proyectos']){
      const primera=await o.c.get(ruta+'?limite=1');expect(primera.status).toBe(200);
      const cursor=primera.body.meta.siguienteCursor;expect(typeof cursor).toBe('string');
      const segunda=await o.c.get(ruta+'?limite=1&cursor='+encodeURIComponent(cursor));expect(segunda.status).toBe(200);
      const crypto=proteccionConsultasMvp(),categoria=ruta==='usuarios'?'USUARIO':ruta==='espacios'?'ESPACIO':'PROYECTO';
      expect(await crypto.idDesdeReferencia(categoria,primera.body.datos[0].referencia)).not.toBe(await crypto.idDesdeReferencia(categoria,segunda.body.datos[0].referencia));
      expect((await o.c.get(ruta+'?referencia='+encodeURIComponent(primera.body.datos[0].referencia))).body.datos).toHaveLength(1);
      for(const sufijo of ['?cursor=malformado','?limite=101','?email=privado','?limite=1&cursor='+encodeURIComponent(cursor+'x')])expect((await o.c.get(ruta+sufijo)).status).toBe(400);
      const otra=ruta==='usuarios'?'espacios':'usuarios';expect((await o.c.get(otra+'?limite=1&cursor='+encodeURIComponent(cursor))).status).toBe(400);
      const estado=(await crypto.abrir(cursor))!,emitidoEn=new Date(Date.now()-901000);
      const viejo=await crypto.sellar({...estado,emitidoEn,corte:new Date(Math.min(estado.corte.getTime(),emitidoEn.getTime()))});expect((await o.c.get(ruta+'?limite=1&cursor='+encodeURIComponent(viejo))).status).toBe(400);
    }
    resultados.push('paginacion-referencias-cursor-AEAD-manipulado-cruzado-vencido');
  },30000);
  it('revocación inmediata y diario inyectado fallido503 sin datos',async()=>{
    const o=await operador();await admin.revocar(o.identificador,'QA-BLOQUE2-REVOCACION');
    for(const ruta of rutas)expect((await o.c.get(ruta)).status).toBe(401);
    const activo=await operador(),auth=new OperacionMvpService(db),consultas=new ConsultasMvpService(db,auth);
    const token=activo.c.cookie.split('; ').find(x=>x.startsWith('__Host-samproject-operacion='))!.split('=')[1]!;
    const auditarOriginal=auth.auditar.bind(auth);
    const fallo=jest.spyOn(auth,'auditar').mockImplementation(async(...args)=>{
      if(args[1]==='LECTURA')throw new Error('FALLO_DIARIO_FINAL_INYECTADO');
      return auditarOriginal(...args);
    });
    await expect(consultas.consultar({requestId:randomUUID(),ip:'127.0.0.1',userAgent:'QA',origen:'https://localhost:8443'},token,'resumen',{})).rejects.toMatchObject({statusCode:503});fallo.mockRestore();
    resultados.push('revocacion-real401-diario-fallo-inyectado503-sin-datos');
  },30000);
  it('cuota persistente50/min agregada entre las cinco rutas',async()=>{
    const o=await operador();for(let i=0;i<50;i++)expect((await o.c.get(rutas[i%5]!)).status).toBe(200);
    const r=await o.c.get('resumen');expect(r.status).toBe(429);expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    resultados.push('cuota50-agregada-operador429');
  },60000);
});
