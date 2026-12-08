import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { randomUUID, randomInt } from 'node:crypto';
import { AdministracionOperacion } from './aplicacion/administracion-operacion';
import { PrismaOperacionService } from './infraestructura/prisma-operacion.service';
import { cargarConfiguracionOperacion } from './infraestructura/configuracion';
import { base32Decodificar, codigoTotp, pasoActual, hash256, hmac256Hex } from './infraestructura/criptografia';
import { cargarClavesOperacion } from './infraestructura/claves';
import { OperacionMvpService } from './aplicacion/operacion-mvp.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
const integration = process.env.OPERACION_MVP_INTEGRATION === '1' ? describe : describe.skip;
integration('MVP sandbox real HTTPS con CA explícita', () => {
  let db: PrismaOperacionService, admin: AdministracionOperacion;
  const operadores: string[]=[];
  const resultados: Array<{prueba:string;ok:boolean}>=[];
  const ca=fs.readFileSync(path.join(cargarConfiguracionOperacion().directorioTls,'pki/authorities/local/root.crt'));
  const grupoIp=`127.${randomInt(1,255)}.${randomInt(1,255)}`;
  let ipSecuencia=2;
  function cliente() {
    const ip=`${grupoIp}.${ipSecuencia++}`;
    let cookie='';
    return {
      get cookie(){return cookie;}, set cookie(v:string){cookie=v;},
      async request(method:string,ruta:string,body?:unknown,csrf?:string,extra:Record<string,string>={}) {
        return new Promise<any>((resolve,reject)=>{
          const payload=body===undefined?undefined:JSON.stringify(body);
          const req=https.request({hostname:'localhost',servername:'localhost',port:8443,path:'/api/v1/operacion/'+ruta,method,ca,rejectUnauthorized:true,family:4,localAddress:ip,lookup:(_h,_o,cb)=>cb(null,'127.0.0.1',4),headers:{'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'cors','Sec-Fetch-Dest':'empty',Origin:'https://localhost:8443',...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(payload?{'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(payload))}:{}),...extra}},res=>{
            let text='';res.on('data',b=>text+=b);res.on('end',()=>{
              const cs=res.headers['set-cookie']; if(cs) for(const c of cs){const kv=c.split(';')[0]!;const name=kv.split('=')[0];cookie=cookie.split('; ').filter(v=>v&&!v.startsWith(name+'=')).concat(kv.endsWith('=')?[]:[kv]).join('; ');}
              resolve({status:res.statusCode,headers:res.headers,body:text?JSON.parse(text):null,tls:(res.socket as any)?.authorized!==false});
            });
          });req.on('error',(e:NodeJS.ErrnoException)=>reject(new Error('HTTPS_TRANSPORT_FAILED_'+(e.code??'UNKNOWN'))));if(payload)req.write(payload);req.end();
        });
      },
    };
  }
  async function operador() {
    const identificador='qa-bloque1-'+randomUUID(),password=randomUUID()+randomUUID();
    operadores.push(identificador);
    const e=await admin.preparar(identificador,password,['plataforma:resumen:leer'],'QA-BLOQUE1-AUTORIZADO');
    const secret=base32Decodificar(new URL(e.uri).searchParams.get('secret')!);
    const step=pasoActual(Date.now());
    await admin.confirmar(e.operadorId,e.contextoId,codigoTotp(secret,step-1));
    const factor=await db.prisma.factorTotpMvp.findFirst({where:{operadorId:e.operadorId,estado:'ACTIVO'}});
    expect(factor.ultimoPasoAceptado).toBeGreaterThanOrEqual(step-1);
    return {identificador,password,secret,id:e.operadorId,step};
  }
  async function inicio(c:ReturnType<typeof cliente>,o:Awaited<ReturnType<typeof operador>>) {
    const b=await c.request('GET','sesion');expect(b.status).toBe(401);
    const l=await c.request('POST','auth/iniciar',{identificador:o.identificador,contrasena:o.password},b.headers['x-csrf-token']);expect(l.status).toBe(202);
    return l;
  }
  async function sesion(c:ReturnType<typeof cliente>,o:Awaited<ReturnType<typeof operador>>) {
    const l=await inicio(c,o);
    const m=await c.request('POST','auth/verificar-mfa',{desafioId:l.body.desafioId,respuestaMfa:codigoTotp(o.secret,pasoActual(Date.now()))},l.headers['x-csrf-token']);expect(m.status).toBe(200);return m;
  }
  beforeAll(async()=>{
    db=new PrismaOperacionService();await db.onModuleInit();admin=new AdministracionOperacion(db);
    // Aislar ejecuciones consecutivas sin borrar contadores ni rebajar políticas.
    const k=cargarClavesOperacion(cargarConfiguracionOperacion().directorioClaves);
    const filas=await db.prisma.limiteIntentosMvp.findMany({where:{claveTecnica:{in:[0,1].map(i=>hmac256Hex(k.pseudonimo,`TECNICA_GLOBAL:GLOBAL:${i}`))},politica:'AUTH_IP'}});
    const fechas=filas.flatMap((f:any)=>f.ocurrencias as Date[]);
    const ahora=Number((await db.prisma.$queryRawUnsafe('SELECT (extract(epoch FROM clock_timestamp())*1000)::bigint::text ms'))[0].ms);
    const esperar=Math.max(0,...fechas.map((d:Date)=>d.getTime()+60100-ahora));
    if(esperar>0)await new Promise(r=>setTimeout(r,esperar));
  },90000);
  afterAll(async()=>{
    try {for(const id of operadores)await admin.revocar(id,'QA-BLOQUE1-CIERRE');
      const activos=await db.prisma.operadorGlobalMvp.count({where:{identificador:{in:operadores},activo:true}});
      expect(activos).toBe(0);
      fs.writeFileSync('.expo-go-sandbox-b679e217/operacion-mvp-http-evidencia.json',JSON.stringify({fecha:new Date().toISOString(),resultados,operadoresTecnicos:operadores.length,operadoresActivosAlFinal:activos,caExplicita:true,rejectUnauthorized:true},null,2));
    }finally{await db.onModuleDestroy();}
  },20000);

  it('login incorrecto/correcto, MFA incorrecto/correcto, cookie, GET sin renovar, logout y revocación',async()=>{
    const o=await operador(),c=cliente();
    const b=await c.request('GET','sesion');expect(b.status).toBe(401);
    const b2=await c.request('GET','sesion');expect(b2.headers['x-csrf-token']).toBe(b.headers['x-csrf-token']);
    expect((await c.request('POST','auth/iniciar',{identificador:o.identificador,contrasena:'incorrecta'},b.headers['x-csrf-token'])).status).toBe(401);
    const atraso=await c.request('POST','auth/iniciar',{identificador:o.identificador,contrasena:o.password},b.headers['x-csrf-token']);expect(atraso.status).toBe(429);expect(Number(atraso.headers['retry-after'])).toBeGreaterThan(0);
    await new Promise(r=>setTimeout(r,1100));
    const l=await c.request('POST','auth/iniciar',{identificador:o.identificador,contrasena:o.password},b.headers['x-csrf-token']);expect(l.status).toBe(202);
    const code=codigoTotp(o.secret,pasoActual(Date.now()));const bad=String((Number(code)+123)%1000000).padStart(6,'0');
    expect((await c.request('POST','auth/verificar-mfa',{desafioId:l.body.desafioId,respuestaMfa:bad},l.headers['x-csrf-token'])).status).toBe(401);
    await new Promise(r=>setTimeout(r,2100));
    const m=await c.request('POST','auth/verificar-mfa',{desafioId:l.body.desafioId,respuestaMfa:codigoTotp(o.secret,pasoActual(Date.now()))},l.headers['x-csrf-token']);expect(m.status).toBe(200);
    expect(m.headers['set-cookie'].join(';')).toMatch(/Secure/);expect(m.headers['set-cookie'].join(';')).toMatch(/HttpOnly/);expect(m.headers['set-cookie'].join(';')).toMatch(/SameSite=Strict/);
    expect(m.body.operador.capacidades).toEqual(['plataforma:resumen:leer']);
    const s=await db.prisma.sesionOperacionMvp.findFirst({where:{operadorId:o.id}});
    expect(s.expiraAbsolutaEn.getTime()-s.creadaEn.getTime()).toBe(3600000);
    expect(new Date(m.body.expiraEn).getTime()-s.ultimaActividadEn.getTime()).toBe(900000);
    expect(s.tokenHash).toBe(hash256(c.cookie.split('; ').find(v=>v.startsWith('__Host-samproject-operacion='))!.split('=')[1]!));
    expect((await c.request('GET','sesion')).status).toBe(200);
    expect((await db.prisma.sesionOperacionMvp.findUnique({where:{id:s.id}})).ultimaActividadEn).toEqual(s.ultimaActividadEn);
    const old=c.cookie;
    expect((await c.request('POST','auth/salir',undefined,m.headers['x-csrf-token'])).status).toBe(204);
    c.cookie=old;expect((await c.request('GET','sesion')).status).toBe(401);
    resultados.push({prueba:'login-MFA-cookie-expiraciones-config-GET-logout',ok:true});
  },30000);

  it('dos desafíos concurrentes: mismo paso TOTP sólo obtiene una aceptación',async()=>{
    const o=await operador(),a=cliente(),b=cliente();
    const la=await inicio(a,o),lb=await inicio(b,o),code=codigoTotp(o.secret,pasoActual(Date.now()));
    const r=await Promise.all([a.request('POST','auth/verificar-mfa',{desafioId:la.body.desafioId,respuestaMfa:code},la.headers['x-csrf-token']),b.request('POST','auth/verificar-mfa',{desafioId:lb.body.desafioId,respuestaMfa:code},lb.headers['x-csrf-token'])]);
    expect(r.map(x=>x.status).sort()).toEqual([200,401]);
    const ganador=r.findIndex(x=>x.status===200),clienteGanador=ganador===0?a:b,l=ganador===0?la:lb;
    expect((await clienteGanador.request('POST','auth/verificar-mfa',{desafioId:l.body.desafioId,respuestaMfa:code},l.headers['x-csrf-token'])).status).toBe(401);
    resultados.push({prueba:'antirreplay-concurrente',ok:true});
  },20000);

  it('cuatro MFA incorrectos conservan desafío; quinta válida tras atrasos completa',async()=>{
    const o=await operador(),c=cliente(),l=await inicio(c,o);
    for(const atraso of [1100,2100,4100,8100]) {
      const wrong=String((Number(codigoTotp(o.secret,pasoActual(Date.now())))+123)%1000000).padStart(6,'0');
      expect((await c.request('POST','auth/verificar-mfa',{desafioId:l.body.desafioId,respuestaMfa:wrong},l.headers['x-csrf-token'])).status).toBe(401);
      await new Promise(r=>setTimeout(r,atraso));
    }
    expect((await c.request('POST','auth/verificar-mfa',{desafioId:l.body.desafioId,respuestaMfa:codigoTotp(o.secret,pasoActual(Date.now()))},l.headers['x-csrf-token'])).status).toBe(200);
    resultados.push({prueba:'quinta-MFA-valida-tras-cuatro-fallos',ok:true});
  },30000);

  it.each(['inactividad','absoluta'])('sesión expirada por %s sin cambiar políticas',async(tipo)=>{
    const o=await operador(),c=cliente();await sesion(c,o);
    const s=await db.prisma.sesionOperacionMvp.findFirst({where:{operadorId:o.id}});
    // Sólo fixture de esta cuenta técnica. Mantener AAD/expiración absoluta intactos.
    await db.prisma.$executeRawUnsafe(tipo==='inactividad'?"UPDATE sesiones_operacion_mvp SET creada_en=creada_en-interval '16 minutes',ultima_actividad_en=ultima_actividad_en-interval '16 minutes' WHERE id=$1":"UPDATE sesiones_operacion_mvp SET creada_en=creada_en-interval '61 minutes',ultima_actividad_en=ultima_actividad_en-interval '61 minutes',expira_absoluta_en=expira_absoluta_en-interval '61 minutes' WHERE id=$1",s.id);
    expect((await c.request('GET','sesion')).status).toBe(401);resultados.push({prueba:'expiracion-'+tipo,ok:true});
  },20000);

  it('origen/CSRF/Metadata/Host/JWT local rechazados, cinco lecturas401 sin sesión global',async()=>{
    const c=cliente(),b=await c.request('GET','sesion');
    expect((await c.request('POST','auth/iniciar',{},undefined)).status).toBe(400);
    const excesivo=await c.request('POST','auth/iniciar',{identificador:'qa',contrasena:'x'.repeat(9000)});
    expect(excesivo.status).toBe(400);expect(excesivo.headers['set-cookie']).toBeUndefined();
    expect((await c.request('GET','sesion',undefined,undefined,{Origin:'https://evil.invalid'})).status).toBe(403);
    expect((await c.request('GET','sesion',undefined,undefined,{'Sec-Fetch-Site':'cross-site'})).status).toBe(403);
    expect((await c.request('GET','sesion',undefined,undefined,{Host:'evil.invalid'})).status).toBe(403);
    const tecnicas=JSON.parse(fs.readFileSync('.expo-go-sandbox-b679e217/private/MVP-20261206010603198-84a69f-accounts.json','utf8')) as Array<{email:string;contrasena:string}>;
    for(const qa of tecnicas){
      const qaApi=process.env.OPERACION_MVP_QA_API??'http://192.168.11.110:3007/api/v1';
      const login=await fetch(qaApi+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:qa.email,contrasena:qa.contrasena})});
      expect(login.status).toBe(200);
      const jwt=(await login.json() as {accessToken:string}).accessToken;
      const espacios=await fetch(qaApi+'/espacios',{headers:{Authorization:'Bearer '+jwt}});expect(espacios.status).toBe(200);
      const listado=await espacios.json() as {datos:Array<{miRol:string}>};
      expect(listado.datos.some(e=>e.miRol==='ADMINISTRADOR')).toBe(true);
      expect((await c.request('GET','sesion',undefined,undefined,{Authorization:'Bearer '+jwt})).status).toBe(401);
      for(const ruta of ['resumen','usuarios','espacios','proyectos','sistema/estado'])expect((await c.request('GET',ruta,undefined,undefined,{Authorization:'Bearer '+jwt})).status).toBe(401);
    }
    for(const ruta of ['resumen','usuarios','espacios','proyectos','sistema/estado'])expect((await c.request('GET',ruta)).status).toBe(401);
    const o=await operador();
    expect((await c.request('POST','auth/iniciar',{identificador:o.identificador,contrasena:o.password},'A'.repeat(43))).status).toBe(403);
    const l=await c.request('POST','auth/iniciar',{identificador:o.identificador,contrasena:o.password},b.headers['x-csrf-token']);expect(l.status).toBe(202);
    resultados.push({prueba:'csrf-origen-metadata-host-jwt-local-cinco401',ok:true});
  },20000);

  it('revocación CLI y recuperación no rehabilitan factor ni sesión; diario before-release falla cerrado',async()=>{
    const o=await operador(),c=cliente();await sesion(c,o);
    const viejo=await db.prisma.factorTotpMvp.findFirst({where:{operadorId:o.id,estado:'ACTIVO'}});
    const recuperacion=await admin.preparar(o.identificador,null,[],'QA-RECUPERACION',true);
    expect((await c.request('GET','sesion')).status).toBe(401);
    const f=await db.prisma.factorTotpMvp.findUnique({where:{id:viejo.id}});expect(f.estado).toBe('REVOCADO');expect(f.ultimoPasoAceptado).toBe(viejo.ultimoPasoAceptado);
    const nuevoSecreto=base32Decodificar(new URL(recuperacion.uri).searchParams.get('secret')!);
    await admin.confirmar(o.id,recuperacion.contextoId,codigoTotp(nuevoSecreto,pasoActual(Date.now())-1));
    const nuevoCliente=cliente();await sesion(nuevoCliente,{...o,secret:nuevoSecreto});
    await admin.revocar(o.identificador,'QA-REVOCACION');
    expect((await nuevoCliente.request('GET','sesion')).status).toBe(401);
    const service=new OperacionMvpService(db);
    const contextosAntes=await db.prisma.contextoDesafioMvp.count();
    jest.spyOn(service,'auditar').mockRejectedValue(new Error('AUDITORIA_FIXTURE_NO_DISPONIBLE'));
    await expect(service.bootstrap({ip:'127.0.0.100',userAgent:'qa',requestId:randomUUID(),origen:'https://localhost:8443'},undefined,undefined)).rejects.toMatchObject({statusCode:503});
    expect(await db.prisma.contextoDesafioMvp.count()).toBe(contextosAntes);
    expect(await db.prisma.auditoriaOperacionMvp.count({where:{evento:'MFA_CORRECTO'}})).toBeGreaterThan(0);
    resultados.push({prueba:'recuperacion-revocacion-auditoria-fallo-cerrado',ok:true});
  },20000);

  it('cuota técnica30/IP/min persistida devuelve429 sin emitir nuevos contextos',async()=>{
    const c=cliente();
    for(let i=0;i<30;i++)expect((await c.request('GET','sesion')).status).toBe(401);
    const r=await c.request('GET','sesion');expect(r.status).toBe(429);expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    resultados.push({prueba:'cuota-tecnica30-IP-min',ok:true});
  },20000);
});
