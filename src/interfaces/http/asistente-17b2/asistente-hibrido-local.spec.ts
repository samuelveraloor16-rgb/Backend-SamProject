import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { INestApplication } from '@nestjs/common';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaResumenRetenido17A } from '../../../infraestructura/repositorios/prisma-resumen-retenido-17a';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import { ProveedorGroqChat } from '../../../infraestructura/ia/proveedor-groq-chat';
import { TransporteGroqHttps } from '../../../infraestructura/ia/transporte-groq-https';
import { GROQ_BASE_URL, GROQ_MODEL, leerConfigGroq } from '../../../infraestructura/ia/config-groq';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import * as compositor from '../../../infraestructura/repositorios/componer-asistente-17a';
import { JwtStrategy } from '../jwt.strategy';
import { AsistenteGroqController } from './asistente-groq.controller';
import { FRONTERA_17B2 } from './frontera-17b2';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { instalarTransportePrivado17B2 } from './transporte-17b2';
import { componerFronteraGroq } from './componer-frontera-groq';
import { VERSION_AVISO_GROQ } from './aviso-groq';
import { PrismaMetricasRepository } from '../../../infraestructura/repositorios/prisma-metricas.repository';
import { ConsentimientoGroq } from './consentimiento-groq';
import { CONSENTIMIENTO_GROQ, ConsentimientoGroqController } from './consentimiento-groq.controller';
import { CONSUMO_LOCAL, ConsumoLocalController } from './consumo-local.controller';
import https from 'node:https';
import { CapturaHerramientas17A } from '../../../aplicacion/asistente/captura-herramientas-17a';
import { fallo } from '../../../aplicacion/asistente/obtener-resumen-proyecto';
import { ventanaVencimientos } from '../../../dominio/asistente/ventana-vencimientos';
import { esVencida } from '../../../dominio/metricas/progreso';
import type { TareaListadoAsistente } from '../../../dominio/puertos/listar-tareas-asistente.port';
import * as politicaConsumo from '../../../aplicacion/asistente/politica-local-consumo';
import { desarrolloNatural, holdoutNatural, negativasNaturales } from '../../../aplicacion/asistente/catalogo-natural.banco';
import { fixtureNatural, comprobarRespuestaNatural } from '../../../aplicacion/asistente/catalogo-natural.fixture';
import { catalogarConsultaProyecto } from '../../../aplicacion/asistente/catalogo-consulta-proyecto';
import { admiteResolucionEntidad } from '../../../aplicacion/asistente/entidades-consulta-proyecto';
import { TareasService } from '../../../aplicacion/tareas/tareas.service';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Prisma } from '@prisma/client';
import { DobleCuotaReservas } from './doble-cuota-reservas.fixture';
import { DobleConsultaDurable } from './doble-consulta-durable.fixture';
import { randomUUID } from 'node:crypto';
const ejecutarCapturaReal = CapturaHerramientas17A.prototype.ejecutar;

/** HTTP Nest/Express real sobre Duplex RAM: ni sockets/red, ni BD real. */
async function enviar(app: INestApplication, token: string | null, pregunta: string, proyecto = 'proyecto-fixture', lectura?: string, headersExtra: Record<string, string> = {}) {
  const contenido = lectura ? '' : JSON.stringify({ pregunta });
  const bloques: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(c: Buffer, _e, cb) { bloques.push(Buffer.from(c)); cb(); } });
  Object.defineProperty(socket, 'remoteAddress', { value: '127.0.0.1' });
  const req = new IncomingMessage(socket as Socket);
  req.method = lectura ? 'GET' : 'POST'; req.url = lectura ?? `/api/v1/proyectos/${proyecto}/asistente/consultas`; req.httpVersion = '1.1';
  req.httpVersionMajor = 1; req.httpVersionMinor = 1; req.complete = true;
  req.headers = { host: 'memoria.local', 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(contenido)), 'idempotency-key':randomUUID(), ...headersExtra };
  if (token) req.headers.authorization = `Bearer ${token}`;
  const res = new ServerResponse(req); res.assignSocket(socket as Socket);
  const terminado = new Promise<void>((ok, fail) => {
    const timer = setTimeout(() => fail(new Error('HTTP fixture timeout')), 2000);
    res.on('finish', () => { clearTimeout(timer); ok(); });
  });
  (app.getHttpAdapter().getInstance() as (r: IncomingMessage, s: ServerResponse) => void)(req, res);
  req.push(Buffer.from(contenido)); req.push(null); await terminado;
  const raw = Buffer.concat(bloques).toString('utf8'); socket.destroy();
  return { status: res.statusCode, body: JSON.parse(raw.slice(raw.indexOf('\r\n\r\n') + 4)) as unknown };
}

describe('Entrada actual Groq híbrida, métricas reales y dependencias externas DOBLES', () => {
  let app: INestApplication, token: string, jwt: JwtService;
  let aceptado: boolean, activo: boolean, gateAbierto: boolean, consumidas: number;
  let instantanea: NonNullable<Awaited<ReturnType<PrismaResumenRetenido17A['leerInstantaneaVisible']>>>;
  const actor = { id: 'actor-fixture', tokenVersion: 1, email: 'fixture@example.invalid', nombre: 'Fixture',
    fotoUrl: null, passwordHash: 'FICTICIO', resetTokenHash: null, resetTokenExpires: null,
    creadoEn: new Date('2026-01-01'), actualizadoEn: new Date('2026-01-01') };
  const actores = [actor, { ...actor, id: 'actor-equipo-fixture' }, { ...actor, id: 'actor-ajeno-fixture' }, { ...actor, id: 'actor-sin-consent-fixture' }];
  const usuarios = { buscarPorId: async (id: string) => actores.find(a => a.id === id) ?? null };
  const clave = jest.fn(() => { throw new Error('NO LEER CLAVE'); });
  const medir = jest.fn(async () => 10);
  const gate = jest.fn(() => { if (!gateAbierto) throw new Error('GATE_CERRADO'); });
  const leer = jest.fn(async (p: string, _u: string) => p === 'proyecto-fixture' ? { espacioId: 'espacio-fixture', asistenteActivo: activo } : null);
  let reserva: jest.SpyInstance, proveedor: jest.SpyInstance, transporte: jest.SpyInstance, finalizar: jest.SpyInstance;
  let query: jest.Mock, execute: jest.Mock;
  let invalidarConfiguracionRemota: () => void;
  let db: PrismaService;
  let construccionPresupuesto: jest.SpyInstance;
  let fallbackAutomatico: boolean;
  const holdoutHTTP:Array<{id:string;categoria:string;reconocida:boolean;semanticaCorrecta:boolean;status:number;cargo:number}>=[];
  afterAll(()=>{
    if(!holdoutHTTP.length)return;
    mkdirSync('.artifacts/catalogo-natural',{recursive:true});
    writeFileSync('.artifacts/catalogo-natural/holdout-http.json',JSON.stringify({denominador:holdoutNatural.length,ejecutadas:holdoutHTTP.length,reconocidas:holdoutHTTP.filter(x=>x.reconocida).length,semanticaCorrecta:holdoutHTTP.filter(x=>x.semanticaCorrecta).length,abstenciones:holdoutHTTP.filter(x=>!x.reconocida).length,filas:holdoutHTTP},null,2));
  });
  beforeEach(async () => {
    jest.spyOn(https, 'request').mockImplementation(() => { throw new Error('RED_PROHIBIDA_FIXTURE'); });
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('RED_PROHIBIDA_FIXTURE'));
    aceptado = true; activo = true; gateAbierto = false; consumidas = 0; fallbackAutomatico = true;
    instantanea = { proyecto: { id: 'proyecto-fixture', nombre: 'NO EXPONER NOMBRE' }, calculadoEn: new Date('2026-01-01'),
      contables: ['PENDIENTE', 'EN_CURSO', 'HECHA', 'HECHA', 'HECHA'].map(estado => ({ estado, fechaLimite: null })) as typeof instantanea.contables,
      fisicos: { tareasPrincipales: 5, subtareas: 0 },
      historial: { desde: null, coberturaAcreditada: false, grupos: [], evidencia: null },
      resumenProyecto: { espacioId: 'espacio-fixture', fechas: { fechaInicio: null, fechaFin: null }, miembros: [] } };
    jest.spyOn(PrismaResumenRetenido17A.prototype, 'leerInstantaneaVisible').mockImplementation(async () => instantanea);
    jest.spyOn(PrismaResumenRetenido17A.prototype, 'verificarActual').mockResolvedValue(true);
    // El catálogo publicado puede pedir listar_tareas incluso para un filtro/cantidad.
    // Antes el doble solo ofrecía el resumen y convertía esa lectura en 503 artificial.
    jest.spyOn(CapturaHerramientas17A.prototype, 'ejecutar').mockImplementation(async function(this: CapturaHerramientas17A, n, a) {
      if (n !== 'listar_tareas') return ejecutarCapturaReal.call(this, n, a);
      const datos = instantanea.contables.map((t, i) => ({ id: `fixture-${i}`, proyectoId: 'proyecto-fixture', tareaPadreId: null,
        titulo: `Tarea ${i}`, estado: t.estado, fechaLimite: null, prioridad: 'MEDIA', responsable: null, vencida: false }));
      return { ok: true, datos: { datos: { datos, meta: { pagina: 1, tamanoPagina: 100, total: datos.length, totalPaginas: datos.length ? 1 : 0 } }, verificarActual: async () => ({ ok: true, datos: true }) } };
    });
    reserva = jest.spyOn(PrismaPresupuestoLocal.prototype, 'reservar').mockResolvedValue();
    finalizar = jest.spyOn(PrismaPresupuestoLocal.prototype, 'finalizar').mockResolvedValue();
    proveedor = jest.spyOn(ProveedorGroqChat.prototype, 'responder').mockRejectedValue(new Error('PROVEEDOR_CAIDO'));
    transporte = jest.spyOn(TransporteGroqHttps.prototype, 'enviar').mockRejectedValue(new Error('NO_RED'));
    const ledger = new DobleCuotaReservas(() => consumidas, n => { consumidas = n; });
    const durable = new DobleConsultaDurable(() => consumidas,n=>{consumidas=n;});
    query = jest.fn(async (sql: Prisma.Sql) => {
      const d=durable.query(sql);if(d!==undefined)return d;
      const r = ledger.query(sql); if (r !== undefined) return r;
      if (sql.sql.includes('FOR SHARE')) return aceptado ? [{ version: VERSION_AVISO_GROQ }] : [];
      if (sql.sql.includes('cuotas_asistente_diarias')) {
        const admitida = consumidas < 10; if (admitida) consumidas++;
        return [{ admitida, retryAfterSegundos: 10 }];
      }
      if (sql.sql.includes('SELECT EXISTS')) return [{ vigente: aceptado }];
      throw new Error('SQL NO PERMITIDO EN DOBLE');
    });
    execute = jest.fn(async (sql: Prisma.Sql) => durable.execute(sql)??ledger.execute(sql) ?? 0);
    db = { $queryRaw: query, $executeRaw: execute,
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ $queryRaw: query, $executeRaw: execute }) } as unknown as PrismaService;
    const config = leerConfigGroq({ AI_PROVIDER: 'groq', AI_BASE_URL: GROQ_BASE_URL, AI_MODEL: GROQ_MODEL,
      AI_API_KEY: 'fixture_no_real_0123456789', AI_FREE_ACCOUNT_APPROVED: 'true', AI_PRIVACY_APPROVED: 'true',
      AI_NOTICE_ACCEPTED: 'true', AI_RATE_LIMITS_APPROVED: 'true', AI_GROQ_RPM: '30', AI_GROQ_RPD: '1000',
      AI_GROQ_TPM: '8000', AI_GROQ_TPD: '200000', AI_GROQ_MAX_CONCURRENCY: '1' });
    if (config.provider !== 'groq') throw new Error('fixture');
    const configuracionFixture = { ...config, rateLimits: { ...config.rateLimits } };
    invalidarConfiguracionRemota = () => {
      configuracionFixture.rateLimits.rpm = 0;
    };
    let frontera: ReturnType<typeof componerFronteraGroq>;
    const verificar = async (t: string, u: string) => (await new JwtIdentidadAsistente(jwt, usuarios, () => t).verificarActual())?.usuarioId === u;
    const m = await Test.createTestingModule({ imports: [PassportModule.register({ defaultStrategy: 'jwt' }),
      JwtModule.register({ secret: 'SOLO_FIXTURE_HIBRIDO_NO_REAL' }), ThrottlerModule.forRoot([{ name: 'default', ttl: 60000, limit: 100 }])],
      controllers: [AsistenteGroqController, ConsentimientoGroqController, ConsumoLocalController], providers: [JwtStrategy, Jwt17B2Guard,
        { provide: ConfigService, useValue: { get: () => 'SOLO_FIXTURE_HIBRIDO_NO_REAL' } },
        { provide: USUARIO_REPOSITORY, useValue: usuarios }, { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: CONSENTIMIENTO_GROQ, useValue: { verificar,
          vigente: (u: string) => new ConsentimientoGroq(db).vigente(u) } },
        { provide: CONSUMO_LOCAL, useValue: { verificar, leer: (u: string) => frontera.consumoPropio(u) } },
        { provide: FRONTERA_17B2, inject: [JwtService], useFactory: (jwt: JwtService) => frontera = componerFronteraGroq({
          prisma: db, config: configuracionFixture, leerClave: clave, medirEntradaExacta: medir, exigirEgresoPrivado: gate, fallbackAutomatico: () => fallbackAutomatico,
          identidad: t => new JwtIdentidadAsistente(jwt, usuarios, () => t), acceso: { leerActual: leer } }) },
      ] }).compile();
    app = m.createNestApplication({ logger: false }); app.setGlobalPrefix('api/v1'); instalarTransportePrivado17B2(app); await app.init();
    jwt = m.get(JwtService); token = jwt.sign({ sub: actor.id, tokenVersion: 1 }, { expiresIn: '5m' });
    construccionPresupuesto = jest.spyOn(politicaConsumo, 'validarLimitesLocal');
  });
  afterEach(async () => { await app?.close(); jest.restoreAllMocks(); jest.clearAllMocks(); });
  function sinGroq() {
    for (const spy of [reserva, finalizar, proveedor, transporte, clave, medir, gate, construccionPresupuesto]) expect(spy).not.toHaveBeenCalled();
    const sql = JSON.stringify([...query.mock.calls, ...execute.mock.calls]);
    expect(sql).not.toMatch(/asistente_tokens_dia_local|asistente_reservas_local|asistente_politica_groq/);
  }
  function herramientasFixture() {
    // DOBLE de herramientas retenidas: no PostgreSQL, ORM, cuentas o datos reales.
    const corte = new Date('2026-12-10T12:00:00Z');
    instantanea.calculadoEn = corte;
    const fechas = ['2026-12-09T10:00:00Z', '2026-12-10T00:00:00Z', '2026-12-10T23:59:59Z',
      '2026-12-11T00:00:00Z', '2026-12-13T23:59:59Z', '2026-12-14T00:00:00Z',
      '2026-12-23T23:59:59Z', '2026-12-24T00:00:00Z', null];
    const tareas: TareaListadoAsistente[] = fechas.map((fecha, i) => ({
      id: `id-privado-${i}`, proyectoId: 'proyecto-fixture', tareaPadreId: i === 2 ? 'id-privado-0' : null,
      titulo: `Tarea sintética ${i}`, estado: i === 8 ? 'HECHA' : 'PENDIENTE',
      prioridad: (['BAJA', 'MEDIA', 'ALTA', 'URGENTE'] as const)[i % 4]!,
      fechaLimite: fecha === null ? null : new Date(fecha).toISOString(), responsable: null,
      vencida: esVencida({ estado: i === 8 ? 'HECHA' : 'PENDIENTE', fechaLimite: fecha === null ? null : new Date(fecha) }, corte),
    }));
    let relacionesVigentes = true;
    jest.spyOn(TareasService.prototype,'obtener').mockImplementation(async(id,u)=>{
      const t=tareas.find(t=>t.id===id);if(!t||!actores.slice(0,2).some(a=>a.id===u))throw Error('FIXTURE_NOT_VISIBLE');
      return{...t,fechaFinalizacion:null} as unknown as Awaited<ReturnType<TareasService['obtener']>>;
    });
    const original = ejecutarCapturaReal;
    const captura = jest.spyOn(CapturaHerramientas17A.prototype, 'ejecutar').mockImplementation(async function (this: CapturaHerramientas17A, n, argumentos) {
      if (n === 'obtener_resumen_proyecto') return original.call(this, n, argumentos);
      const a = argumentos as { proyectoId: string; prioridad?: string; vencidas?: true; ventana: 'HOY' | 'ESTA_SEMANA' | 'PROXIMOS_14_DIAS' };
      let datos: unknown;
      if (n === 'listar_tareas' || n === 'proximos_vencimientos') {
        const v = n === 'proximos_vencimientos' ? ventanaVencimientos(a.ventana, corte) : null;
        const filas = tareas.filter(t => (!a.prioridad || t.prioridad === a.prioridad) && (!a.vencidas || t.vencida) &&
          (!v || t.estado !== 'HECHA' && t.fechaLimite !== null && new Date(t.fechaLimite) >= v.desde && new Date(t.fechaLimite) < v.hastaExclusivo));
        datos = { datos: filas.slice(0, 20), meta: { pagina: 1, tamanoPagina: 20, total: filas.length, totalPaginas: Math.ceil(filas.length / 20) },
          ...(v ? { ventana: { tipo: a.ventana, zonaHoraria: 'UTC', desde: v.desde.toISOString(), hastaExclusivo: v.hastaExclusivo.toISOString() }, calculadoEn: corte.toISOString() } : {}) };
      } else if (n === 'carga_por_persona') datos = { calculadoEn: corte.toISOString(),
        personas: [{ miembro: { id: 'id-privado-persona', nombre: 'Miembro sintético' }, countsPendientes: 2, vencidas: 1 }],
        categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 3, vencidas: 1 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] };
      else datos = { proyectoId: a.proyectoId, calculadoEn: corte.toISOString(), tareasRestantes: 2,
        estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } };
      return { ok: true, datos: { datos: JSON.parse(JSON.stringify(datos)) as unknown, verificarActual: async () => relacionesVigentes ? { ok: true, datos: true } : fallo('NO_ENCONTRADO') } };
    });
    return { tareas, captura, revocarRelaciones: () => { relacionesVigentes = false; } };
  }
  async function herramientasNaturales(variante:number) {
    const f=await fixtureNatural(variante);instantanea=f.instantanea;
    const original=ejecutarCapturaReal;
    jest.spyOn(CapturaHerramientas17A.prototype,'ejecutar').mockImplementation(async function(this:CapturaHerramientas17A,n,a){
      if(n==='obtener_resumen_proyecto')return original.call(this,n,a);
      return{ok:true,datos:{datos:JSON.parse(JSON.stringify(f.datosHerramienta(n,a))) as unknown,verificarActual:async()=>({ok:true,datos:true})}};
    });
    jest.spyOn(TareasService.prototype,'obtener').mockImplementation(async(id,u)=>{
      expect(u).toBe(actor.id);const t=f.tareas.find(t=>t.id===id);if(!t)throw Error('NOT_FOUND');
      return{...t,...await f.leerFechasReales(id)} as unknown as Awaited<ReturnType<TareasService['obtener']>>;
    });
    return f;
  }
  test.each(desarrolloNatural.map(c=>[c.id,c] as const))('Natural HTTP dev %s: identidad→consentimiento→plan→cuota→datos→render',async(_id,c)=>{
    fallbackAutomatico=false;invalidarConfiguracionRemota();const f=await herramientasNaturales(Number(c.id.split('-')[1])%2);
    const r=await enviar(app,token,f.pregunta(c.pregunta));expect(r.status).toBe(200);expect(consumidas).toBe(1);
    comprobarRespuestaNatural((r.body as {respuesta:string}).respuesta,c.esperado,f,c.pregunta);sinGroq();
  });
  test.each(negativasNaturales)('Natural HTTP negativa: %s',async q=>{
    fallbackAutomatico=false;invalidarConfiguracionRemota();consumidas=10;
    const r=await enviar(app,token,q);expect(r.status).toBe(200);expect(JSON.stringify(r.body)).toMatch(/no consume una consulta|No se ha consumido una consulta/);expect(consumidas).toBe(10);sinGroq();
  });
  test.each(holdoutNatural.map(c=>[c.id,c] as const))('HOLDOUT HTTP fijo %s: medir sin afinar reglas',async(_id,c)=>{
    fallbackAutomatico=false;invalidarConfiguracionRemota();const f=await herramientasNaturales(Number(c.id.split('-')[1])%2);
    const pregunta=f.pregunta(c.pregunta),reconocida=catalogarConsultaProyecto(pregunta)!==null;
    const r=await enviar(app,token,pregunta);
    const fila={id:c.id,categoria:c.esperado.map(e=>e.tipo).join('+'),reconocida,semanticaCorrecta:false,status:r.status,cargo:consumidas};holdoutHTTP.push(fila);
    expect(r.status).toBe(200);
    if(!reconocida){expect(JSON.stringify(r.body)).toMatch(/no consume una consulta|No se ha consumido una consulta/);expect(consumidas).toBe(0);}
    else{expect(consumidas).toBe(1);comprobarRespuestaNatural((r.body as {respuesta:string}).respuesta,c.esperado,f,c.pregunta);fila.semanticaCorrecta=true;}
    sinGroq();
  });
  test('Natural HTTP Android: cinco intenciones completas, saldo10 compartido y orientación gratuita',async()=>{
    fallbackAutomatico=false;const f=await herramientasNaturales(0);
    const preguntas=['Cómo va mi proyecto?','Cuántas tareas están terminadas, en curso y sin hacer?','Cuál es la próxima tarea que vence?','Cuáles son las tareas más urgentes?','Que tareas no tienen responsables?'];
    for(const pregunta of preguntas){const r=await enviar(app,token,pregunta);expect(r.status).toBe(200);expect(JSON.stringify(r.body)).not.toMatch(/no puedo resolver|no consume|no se ha consumido/);}
    expect(consumidas).toBe(5);
    const orden=await enviar(app,token,'Cuáles son las tareas más urgentes?');
    comprobarRespuestaNatural((orden.body as {respuesta:string}).respuesta,[{tipo:'tareas',salida:'lista',urgencia:true,filtros:{estado:'SIN_HACER'}}],f);
    const proxima=await enviar(app,token,'Cuál es la próxima tarea que vence?');
    comprobarRespuestaNatural((proxima.body as {respuesta:string}).respuesta,[{tipo:'tareas',salida:'lista',proxima:true,filtros:{estado:'SIN_HACER'}}],f);
    for(let i=0;i<3;i++)expect((await enviar(app,token,'Cuántas tareas hay')).status).toBe(200);
    expect(consumidas).toBe(10);expect((await enviar(app,token,'Cuántas tareas hay')).status).toBe(429);
    const free=await enviar(app,token,'Cuántas tareas hay; dibuja un gato');expect(free.status).toBe(200);expect(JSON.stringify(free.body)).not.toContain('El proyecto tiene');expect(consumidas).toBe(10);sinGroq();
  });
  test('Natural HTTP guardas: anónimo401, ajeno404 y flag403; local no exige consentimiento externo (§23)',async()=>{
    fallbackAutomatico=false;await herramientasNaturales(0);const q='cuantas tareas terminadas, en curso y sin hacer';
    expect((await enviar(app,null,q)).status).toBe(401);
    expect((await enviar(app,token,q,'proyecto-ajeno')).status).toBe(404);
    activo=false;expect((await enviar(app,token,q)).status).toBe(403);activo=true;
    expect(consumidas).toBe(0);
    aceptado=false;expect((await enviar(app,token,q)).status).toBe(200);
    expect(consumidas).toBe(1);sinGroq();
  });
  test('Natural HTTP local no lee consentimiento remoto obsoleto ni bloquea datos locales',async()=>{
    fallbackAutomatico=false;await herramientasNaturales(1);
    const original=query.getMockImplementation()!;query.mockImplementation(async s=>s.sql.includes('FOR SHARE')?[{version:'version-obsoleta-fixture'}]:original(s));
    const r=await enviar(app,token,'tareas sin responsables');expect(r.status).toBe(200);expect(consumidas).toBe(1);
    expect(query.mock.calls.some(([s]:[Prisma.Sql])=>s.sql.includes('FOR SHARE'))).toBe(false);sinGroq();
  });
  test('Natural HTTP compuesta sin parcial ante fallo de fuente; no se confunde con vacío',async()=>{
    fallbackAutomatico=false;await herramientasNaturales(0);
    const original=CapturaHerramientas17A.prototype.ejecutar as jest.Mock;
    const implementacion=original.getMockImplementation() as (this:CapturaHerramientas17A,n:unknown,a:unknown)=>Promise<unknown>;
    original.mockImplementation(async function(this:CapturaHerramientas17A,n:unknown,a:unknown){if(n==='listar_tareas')return fallo('NO_DISPONIBLE');return implementacion.call(this,n,a);});
    const r=await enviar(app,token,'cuantas tareas hay; tareas sin responsables');expect(r.status).toBe(503);expect(JSON.stringify(r.body)).not.toMatch(/El proyecto tiene|No hay tareas/);expect(consumidas).toBe(0);sinGroq();
  });
  test('Natural HTTP vacío y sin hacer canónico: cero no es error; render sin metadatos',async()=>{
    fallbackAutomatico=false;const f=await herramientasNaturales(2);
    const r=await enviar(app,token,'cuantas tareas terminadas, en curso y sin hacer; tareas sin responsables; proxima tarea que vence');
    expect(r.status).toBe(200);expect(consumidas).toBe(1);comprobarRespuestaNatural((r.body as {respuesta:string}).respuesta,[{tipo:'estados',estados:['HECHA','EN_CURSO','SIN_HACER']},{tipo:'tareas',salida:'lista',filtros:{sinAsignar:true}},{tipo:'tareas',salida:'lista',proxima:true,filtros:{estado:'SIN_HACER'}}],f);sinGroq();
  });
  test('Natural HTTP revalidación tras admisión descarta todo; mantiene cargo compartido existente',async()=>{
    fallbackAutomatico=false;await herramientasNaturales(1);let revocado=false;
    jest.spyOn(PrismaResumenRetenido17A.prototype,'verificarActual').mockImplementation(async()=>!revocado);
    const original=query.getMockImplementation()!;query.mockImplementation(async s=>{const r=await original(s);if(s.sql.includes('cuotas_asistente_diarias'))revocado=true;return r;});
    const r=await enviar(app,token,'cuantas tareas hay; tareas mas urgentes');expect(r.status).toBe(503);expect(consumidas).toBe(0);expect(JSON.stringify(r.body)).not.toMatch(/El proyecto tiene|Entrega/);sinGroq();
  });
  test('catálogo: no reconocida con fallbackOFF devuelve orientación sin cargo ni dependencia remota', async () => {
    fallbackAutomatico = false; invalidarConfiguracionRemota();
    const r = await enviar(app, token, 'compara con el presupuesto de otro proyecto');
    expect(r.status).toBe(200); expect(JSON.stringify(r.body)).toContain('no consume una consulta');
    expect(consumidas).toBe(0); expect(PrismaResumenRetenido17A.prototype.leerInstantaneaVisible).not.toHaveBeenCalled(); sinGroq();
    aceptado = false; expect((await enviar(app, token, 'pregunta desconocida')).status).toBe(200); expect(consumidas).toBe(0);
  });
  test('catálogo: ambigüedad/no coincidencia y compuesta válida, HTTP200 sin cargo o un solo cargo', async () => {
    fallbackAutomatico = false; invalidarConfiguracionRemota(); herramientasFixture();
    expect((await enviar(app, token, 'detalle de "Tarea sintética"')).status).toBe(200);
    expect(consumidas).toBe(0);
    const desconocida = await enviar(app, token, 'detalle de "No existe"');
    expect(desconocida.status).toBe(200); expect(JSON.stringify(desconocida.body)).toContain('No encontré'); expect(consumidas).toBe(0);
    const compuesta = await enviar(app, token, 'cuantas subtareas sin hacer hay; tareas sin hacer sin asignar');
    expect(compuesta.status).toBe(200); expect(JSON.stringify(compuesta.body)).toContain('1 subtareas'); expect(consumidas).toBe(1); sinGroq();
  });
  test('catálogo: cuatro identidades con autorizaciones diferentes, orientación y lectura mantienen aislamiento', async () => {
    fallbackAutomatico = false; herramientasFixture();
    const leerOriginal = leer.getMockImplementation()!;
    leer.mockImplementation(async (p, u) => u === actores[2]!.id ? null : leerOriginal(p, u));
    const qOriginal = query.getMockImplementation()!;
    query.mockImplementation(async (s: { sql: string; values: unknown[] }) => {
      if (s.sql.includes('consentimiento_groq') && s.values.includes(actores[3]!.id)) return s.sql.includes('FOR SHARE') ? [] : [{ vigente: false }];
      return qOriginal(s);
    });
    const tokens = actores.map(a => jwt.sign({ sub: a.id, tokenVersion: 1 }, { expiresIn: '5m' }));
    expect((await enviar(app, tokens[0]!, 'consulta incierta')).status).toBe(200);
    expect((await enviar(app, tokens[1]!, 'detalle de "Tarea sintética 1"')).status).toBe(200);
    expect((await enviar(app, tokens[2]!, 'consulta incierta')).status).toBe(404);
    expect((await enviar(app, tokens[3]!, 'consulta incierta')).status).toBe(200);
    expect((await enviar(app, null, 'consulta incierta')).status).toBe(401);
    expect(consumidas).toBe(1); sinGroq();
  });
  test('catálogo: orientación conserva throttler incluso sin cuota disponible', async () => {
    fallbackAutomatico = false; consumidas = 10;
    for (let i = 0; i < 100; i++) expect((await enviar(app, token, 'pregunta fuera de alcance')).status).toBe(200);
    expect((await enviar(app, token, 'pregunta fuera de alcance')).status).toBe(429);
    expect(consumidas).toBe(10); sinGroq();
  });
  test('catálogo: flag reversible true conserva flujo remoto previo con doble sin red', async () => {
    fallbackAutomatico = false;
    expect((await enviar(app, token, 'compara con el mes anterior')).status).toBe(200); expect(consumidas).toBe(0);
    fallbackAutomatico = true; gateAbierto = true;
    jest.spyOn(compositor, 'componerAsistente17A').mockReturnValue({ ejecutar: async () => ({ ok: true, datos: { respuesta: 'Respuesta del doble autorizado' } }) } as unknown as ReturnType<typeof compositor.componerAsistente17A>);
    expect((await enviar(app, token, 'compara con el mes anterior')).body).toEqual({ respuesta: 'Respuesta del doble autorizado' });
    expect(reserva).toHaveBeenCalledTimes(1); expect(finalizar).toHaveBeenCalledTimes(1);
    expect(https.request).not.toHaveBeenCalled(); expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  test('TZ nueva: header propio opcional cambia período civil sin guardar perfil; inválido400 sin cargo', async () => {
    fallbackAutomatico = false; herramientasFixture();
    const q = 'tareas del 10 al 13 de diciembre de 2026';
    const guayaquil = await enviar(app, token, q);
    expect(guayaquil.status).toBe(200); expect(JSON.stringify(guayaquil.body)).toContain('Tarea sintética 5');
    const utc = await enviar(app, token, q, undefined, undefined, { 'x-sam-time-zone': 'UTC' });
    expect(utc.status).toBe(200); expect(JSON.stringify(utc.body)).not.toContain('Tarea sintética 5');
    expect(JSON.stringify(guayaquil.body)).not.toBe(JSON.stringify(utc.body));
    const invalida = await enviar(app, token, q, undefined, undefined, { 'x-sam-time-zone': 'Not/AZone' });
    expect(invalida.status).toBe(400); expect(consumidas).toBe(2); sinGroq();
  });
  test('TZ nueva: fecha española imposible orienta sin cuota y compuesta urgencia tiene un cargo', async () => {
    fallbackAutomatico = false; herramientasFixture();
    const invalida = await enviar(app, token, 'tareas desde 31/02/2026 hasta 15/03/2026');
    expect(invalida.status).toBe(200); expect(JSON.stringify(invalida.body)).toContain('período no es válido'); expect(consumidas).toBe(0);
    const r = await enviar(app, token, 'tareas mas urgentes; tareas del 10 al 13 de diciembre de 2026');
    expect(r.status).toBe(200); expect(JSON.stringify(r.body)).toContain('Más urgentes'); expect(consumidas).toBe(1);
    const aclaracion = await enviar(app, token, 'peticion no reconocida'); expect(aclaracion.status).toBe(200); expect(consumidas).toBe(1); sinGroq();
  });
  test('compuesta de tres métricas cobra una consulta y relee resumen actual, no tres cuotas', async () => {
    invalidarConfiguracionRemota();
    const pregunta = '¿Cuántas tareas hay? ¿Cuántas están completas? ¿Cuál es el porcentaje del avance?';
    const r = await enviar(app, token, pregunta);
    expect(r).toEqual({ status: 200, body: { respuesta: 'El proyecto tiene 5 tareas.\n\n3 tareas.\n\nEl proyecto lleva un 60 % de avance.' } });
    expect(consumidas).toBe(1);
    expect(PrismaResumenRetenido17A.prototype.leerInstantaneaVisible).toHaveBeenCalledTimes(1);
    instantanea.contables = [];
    const vacio = await enviar(app, token, pregunta); expect(vacio.status).toBe(200);
    expect(JSON.stringify(vacio.body)).toContain('0 % de avance'); expect(consumidas).toBe(2); sinGroq();
  });
  test('secuencia local de ventanas, carga, prioridades y estimación con herramientas DOBLES sin red', async () => {
    invalidarConfiguracionRemota(); const f = herramientasFixture();
    const utc = (p: string) => enviar(app, token, p, undefined, undefined, { 'x-sam-time-zone': 'UTC' });
    const lineas = (r: {body: unknown}) => (r.body as {respuesta: string}).respuesta.split('\n').filter(Boolean);
    const hoy = await utc('que tareas vencen hoy');
    expect(hoy.status).toBe(200); expect(lineas(hoy)).toHaveLength(2);
    expect(JSON.stringify(hoy.body)).toContain('Tarea sintética 1'); expect(JSON.stringify(hoy.body)).not.toContain('Tarea sintética 3');
    const semana = await utc('vencimientos esta semana');
    expect(semana.status).toBe(200); expect(lineas(semana)).toHaveLength(5);
    expect(JSON.stringify(semana.body)).not.toContain('Tarea sintética 5');
    const catorce = await utc('proximos vencimientos');
    expect(catorce.status).toBe(200); expect(lineas(catorce)).toHaveLength(6);
    expect(JSON.stringify(catorce.body)).not.toContain('Tarea sintética 7');
    const atrasadas = await enviar(app, token, 'que tareas estan atrasadas');
    expect(atrasadas.status).toBe(200); expect(lineas(atrasadas)).toHaveLength(2);
    const carga = await enviar(app, token, 'carga de trabajo por miembro');
    expect(carga.status).toBe(200); expect(JSON.stringify(carga.body)).toContain('Miembro sintético');
    expect(JSON.stringify(carga.body)).toContain('Sin asignar: 3');
    const prioridades = await enviar(app, token, 'tareas de prioridad alta y tareas urgentes y cuando terminamos');
    expect(prioridades.status).toBe(200); expect(JSON.stringify(prioridades.body)).toContain('Tarea sintética 2»' + ': alta');
    expect(JSON.stringify(prioridades.body)).toContain('urgente'); expect(JSON.stringify(prioridades.body)).toContain('historial acreditado');
    f.tareas[2]!.titulo = 'Nombre actualizado';
    expect(JSON.stringify((await enviar(app, token, 'tareas de prioridad alta')).body)).toContain('Nombre actualizado');
    expect(consumidas).toBe(7); // Nueve herramientas, siete preguntas admitidas.
    expect(f.captura.mock.calls.filter(([n])=>n==='obtener_resumen_proyecto')).toHaveLength(6); // carga clásica solo lee su propia herramienta.
    expect(JSON.stringify([hoy, semana, catorce, atrasadas, carga, prioridades])).not.toMatch(/id-privado|calculadoEn|tareaPadreId|proyectoId/);
    sinGroq();
  });
  test('una cláusula desconocida conserva fallback entero: no ejecuta ni cobra parte local', async () => {
    const f = herramientasFixture();
    expect((await enviar(app, token, 'avance y compara con otro mes')).status).toBe(503);
    expect(f.captura).not.toHaveBeenCalled(); expect(consumidas).toBe(0); expect(gate).toHaveBeenCalledTimes(1);
  });
  test.each(['vencimientos hoy y carga por persona', 'tareas atrasadas y avance', 'tareas urgentes y cuando terminamos'])
  ('compuestas respetan consentimiento, flag, cuota, aislamiento y revocación: %s', async pregunta => {
    const f = herramientasFixture(); aceptado = false;
    // No se autoriza transferencia externa, pero tampoco se impone su consentimiento a una local.
    aceptado = true; activo = false; expect((await enviar(app, token, pregunta)).status).toBe(403);
    activo = true; expect((await enviar(app, null, pregunta)).status).toBe(401);
    expect((await enviar(app, token, pregunta, 'proyecto-ajeno')).status).toBe(404);
    expect(f.captura).not.toHaveBeenCalled();
    consumidas = 10; expect((await enviar(app, token, pregunta)).status).toBe(429);
    expect(consumidas).toBe(10); consumidas = 0;
     f.revocarRelaciones(); expect((await enviar(app, token, pregunta)).status).toBe(503);
    expect(consumidas).toBe(0); sinGroq();
  });
  test.each([
    ['cuantas tareas hay', 'El proyecto tiene 5 tareas.'],
    ['cuantas por estado', 'No se ha consumido una consulta'],
    ['cuantas pendientes', '1 tareas.'], ['cuantas en curso', '1 tareas.'],
    ['cuantas completadas', '3 tareas.'], ['qué porcentaje de avance llevamos', '60 % de avance'],
    ['Cuántas tareas tiene el proyecto?', 'El proyecto tiene 5 tareas.'],
    ['Cuál es el porcentaje del avance del proyecto?', 'El proyecto lleva un 60 % de avance.'],
    ['Cuántas tareas están completas?', '3 tareas.'],
    ['¿CUÁNTAS TAREAS ESTÁN COMPLETADAS?', '3 tareas.'],
    ['cuantas tareas estan terminadas.', '3 tareas.'],
    ['cuantas tareas estan finalizadas en este proyecto', '3 tareas.'],
    ['el porcentaje del progreso', '60 % de avance'], ['¿Cuál es el porcentaje de avance del proyecto?', '60 % de avance'],
  ])('directa natural, DTO compatible: %s', async (p, texto) => {
    const r = await enviar(app, token, p); expect(r.status).toBe(200);
    expect(r.body).toEqual({ respuesta: expect.stringContaining(texto) }); expect(consumidas).toBe(p==='cuantas por estado'?0:1); sinGroq();
    expect(JSON.stringify(r.body)).not.toMatch(/NO EXPONER|trabajoPendiente|miembros|calculadoEn|proyectoId|proyecto-fixture|2026-01-01|fuentes/);
  });
  test('cero hojas y porcentaje fraccionario canónico con formato español', async () => {
    instantanea.contables = [];
    expect((await enviar(app, token, 'total de tareas')).body).toEqual({ respuesta: expect.stringContaining('0 tareas') });
    expect((await enviar(app, token, 'Cuál es el porcentaje del avance del proyecto?')).body).toEqual({ respuesta: 'El proyecto lleva un 0 % de avance.' });
    expect((await enviar(app, token, 'Cuántas tareas están completas?')).body).toEqual({ respuesta: '0 tareas.' });
    instantanea.contables = ['PENDIENTE', 'EN_CURSO', 'HECHA'].map(estado => ({ estado, fechaLimite: null })) as typeof instantanea.contables;
    expect((await enviar(app, token, 'Cuál es el porcentaje del avance del proyecto?')).body).toEqual({ respuesta: 'El proyecto lleva un 33,3 % de avance.' });
    expect((await enviar(app, token, 'Cuántas tareas están completas?')).body).toEqual({ respuesta: '1 tareas.' }); sinGroq();
  });
  test.each(([[null, true, true, 'proyecto-fixture', 401], ['jwt', false, true, 'proyecto-fixture', 200],
    ['jwt', true, false, 'proyecto-fixture', 403], ['jwt', true, true, 'otro-proyecto', 404]] as const)
    .flatMap(caso => ['Cuántas tareas tiene el proyecto?', 'Cuál es el porcentaje del avance del proyecto?', 'Cuántas tareas están completas?']
      .map(pregunta => [...caso, pregunta] as const)))
  ('controles antes de cuota local: %s/%s/%s/%s/%s/%s', async (auth, consent, flag, p, status, pregunta) => {
    aceptado = consent; activo = flag; expect((await enviar(app, auth ? token : null, pregunta, p)).status).toBe(status);
    expect(consumidas).toBe(status===200?1:0);
    if(status!==200)expect(PrismaResumenRetenido17A.prototype.leerInstantaneaVisible).not.toHaveBeenCalled(); sinGroq();
  });
  test.each(['Cuántas tareas tiene el proyecto?', 'Cuál es el porcentaje del avance del proyecto?', 'Cuántas tareas están completas?'])
  ('límite diario compartido10 aplica a %s sin presupuesto Groq', async pregunta => {
    consumidas = 10; const r = await enviar(app, token, pregunta); expect(r.status).toBe(429);
    expect(consumidas).toBe(10);
    if(pregunta!=='Cuántas tareas están completas?')expect(PrismaResumenRetenido17A.prototype.leerInstantaneaVisible).not.toHaveBeenCalled(); sinGroq();
  });
  test('throttler existente rechaza directas sin cuota ni lectura adicional', async () => {
    for (let i = 0; i < 100; i++) await enviar(app, token, 'total de tareas');
    const antes = query.mock.calls.length;
    expect((await enviar(app, token, 'total de tareas')).status).toBe(429); expect(query.mock.calls).toHaveLength(antes); sinGroq();
  });
  test('revocación de acceso o testigos durante lectura no libera respuesta', async () => {
    jest.spyOn(PrismaResumenRetenido17A.prototype, 'verificarActual').mockResolvedValue(false);
    expect((await enviar(app, token, 'total de tareas')).status).toBe(503); sinGroq();
  });
  test('reloj de cuota inválido falla cerrado sin incrementar ni leer métricas', async () => {
    aceptado = false;
    const original=query.getMockImplementation()!;query.mockImplementation(async(s:Prisma.Sql)=>s.sql==='SELECT clock_timestamp() AS ahora'?[{ahora:'RELOJ_INVALIDO'}]:original(s));
    expect((await enviar(app, token, 'total de tareas')).status).toBe(503);
    expect(consumidas).toBe(0); expect(PrismaResumenRetenido17A.prototype.leerInstantaneaVisible).not.toHaveBeenCalled(); sinGroq();
  });
  test('retirada de consentimiento remoto durante lectura local no simula revocación de acceso', async () => {
    jest.spyOn(PrismaResumenRetenido17A.prototype, 'verificarActual').mockImplementation(async () => { aceptado = false; return true; });
    expect((await enviar(app, token, 'total de tareas')).status).toBe(200); expect(consumidas).toBe(1); sinGroq();
  });
  test('snapshot de otro espacio nunca se publica', async () => {
    instantanea.resumenProyecto!.espacioId = 'otro-espacio-fixture';
    expect((await enviar(app, token, 'total de tareas')).status).toBe(404); sinGroq();
  });
  test('cuota SQL usa límite configurado10, bloqueo y solo contador compartido', async () => {
    expect((await enviar(app, token, 'total de tareas')).status).toBe(200);
    expect(execute.mock.calls.filter(([sql]: [{sql:string}]) => sql.sql.includes('UPDATE asistente_ventanas SET consumidas=consumidas+1'))).toHaveLength(1);
    expect(execute.mock.calls.some(([sql]: [{sql:string}]) => sql.sql.includes('LOCK TABLE cuotas_asistente_diarias'))).toBe(true);
    expect(query.mock.calls.some(([sql]:[{sql:string}])=>sql.sql.includes("SET estado='CONFIRMADA'"))).toBe(true);
    sinGroq();
  });
  test('fallback conserva gate remoto antes de reserva', async () => {
    expect((await enviar(app, token, 'compara el proyecto con el mes pasado')).status).toBe(503);
    expect(gate).toHaveBeenCalledTimes(1); expect(reserva).not.toHaveBeenCalled(); expect(consumidas).toBe(0);
  });
  test('configuración remota no utilizable no construye presupuesto en una directa', async () => {
    invalidarConfiguracionRemota(); // Solo objeto RAM del servidor fixture; nunca configuración activa.
    const r = await enviar(app, token, 'cuantas tareas');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ respuesta: 'El proyecto tiene 5 tareas.' });
    expect(consumidas).toBe(1);
    sinGroq();
  });
  test('misma configuración remota inválida falla cerrada después de autenticación, sin envío ni cargo', async () => {
    invalidarConfiguracionRemota(); gateAbierto = true;
    expect((await enviar(app, token, 'compara el proyecto con el mes pasado')).status).toBe(503);
    expect(consumidas).toBe(0);
    for (const spy of [reserva, finalizar, proveedor, transporte, clave, medir]) expect(spy).not.toHaveBeenCalled();
    expect(https.request).not.toHaveBeenCalled(); expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  test.each(['CONCURRENCIA', 'CUARENTENA', 'TPM'] as const)
  ('secuencia HTTP con restricción %s: fuente/snapshot y reserva reales sobre SQL doble aislado', async motivo => {
    gateAbierto = true;
    reserva.mockRestore(); // Ejecutar el método transaccional productivo, nunca una reserva real en PG.
    const fuente = { minuto: 0, dia: 0, tokensMinuto: 0n, tokensDia: 0n,
      activas: motivo === 'CONCURRENCIA' ? 1 : 0, inciertas: motivo === 'CUARENTENA' ? 1 : 0,
      cuarentenas: motivo === 'CUARENTENA' ? 1 : 0, retryAfter: 0, restriccionesSinPlazo: 0 };
    if (motivo === 'TPM') fuente.tokensMinuto = 8000n;
    const anterior = query.getMockImplementation()!;
    query.mockImplementation(async (sql: { sql: string }) => {
      if (sql.sql.includes('WITH r AS')&&sql.sql.includes(' AS refill')) return [{ instante: new Date('2026-12-10T12:00:00Z'), dia: '2026-12-10', refill: '2026-12-11T00:00:00.000Z', retry: 43200 }];
      if (sql.sql.includes('"cuarentenaSegundos" AS segundos')) return [{ segundos: 300 }];
      if (sql.sql.includes('AS consultas')) return [{ consultas: consumidas, usuario: 0n, global: 0n, inciertas: 0, confirmados: 0n }];
      if (sql.sql.includes('AS "tokensMinuto"')) return [{ ...fuente }];
      return anterior(sql);
    });
    const leerConsumo = () => enviar(app, token, '', undefined, '/api/v1/asistente/consumo');
    const antes = await leerConsumo();
    expect(antes.status).toBe(200);
    expect(antes.body).toEqual(expect.objectContaining({ disponibilidad: expect.objectContaining({
      local: { saldoConsultas: 10, admisiblePorCuota: true }, remota: { admisible: false, motivos: [motivo] },
    }) }));
    expect((await enviar(app, token, 'cuantas tareas')).status).toBe(200);
    expect((await enviar(app, token, 'compara el proyecto con el mes pasado')).status).toBe(503);
    expect(consumidas).toBe(1); // Reserva remota rechazada ANTES de cobrar otra consulta.
    expect((await enviar(app, token, 'porcentaje de avance')).body).toEqual({ respuesta: 'El proyecto lleva un 60 % de avance.' });
    expect(consumidas).toBe(2);
    expect((await leerConsumo()).body).toEqual(expect.objectContaining({ disponibilidad: expect.objectContaining({
      local: { saldoConsultas: 8, admisiblePorCuota: true }, remota: { admisible: false, motivos: [motivo] },
    }) }));
    for (const spy of [proveedor, transporte, clave, medir, finalizar]) expect(spy).not.toHaveBeenCalled();
    expect(https.request).not.toHaveBeenCalled(); expect(globalThis.fetch).not.toHaveBeenCalled();
    for (const [sql] of [...query.mock.calls, ...execute.mock.calls] as [{ sql: string }][]) {
      expect(sql.sql).not.toMatch(/INSERT INTO\s+"?asistente_(tokens|reservas)/);
    }
  });
  test('GET consentimiento y directas conservan usuario/versión tras recrear servicio, no aceptación por sesión', async () => {
    const versiones = new Map([[actor.id, VERSION_AVISO_GROQ], [actores[1]!.id, 'version-anterior-fixture']]);
    const anterior = query.getMockImplementation()!;
    query.mockImplementation(async (sql: { sql: string; values: unknown[] }) => {
      const usuario = sql.values.find(v => actores.some(a => a.id === v)) as string;
      if (sql.sql.includes('SELECT EXISTS') && sql.sql.includes('FROM consentimiento_groq')) return [{ vigente: versiones.get(usuario) === VERSION_AVISO_GROQ }];
      if (sql.sql.includes('FOR SHARE')) return versiones.has(usuario) ? [{ version: versiones.get(usuario) }] : [];
      return anterior(sql);
    });
    const otroToken = jwt.sign({ sub: actores[1]!.id, tokenVersion: 1 }, { expiresIn: '5m' });
    const get = (t: string) => enviar(app, t, '', undefined, '/api/v1/asistente/consentimiento');
    expect((await get(token)).body).toEqual({ version: VERSION_AVISO_GROQ, aceptado: true });
    expect((await get(otroToken)).body).toEqual({ version: VERSION_AVISO_GROQ, aceptado: false });
    expect((await enviar(app, token, 'cuantas tareas')).status).toBe(200);
    expect((await enviar(app, otroToken, 'cuantas tareas')).status).toBe(200);
    // Nuevo objeto de aplicación lee el mismo almacenamiento RAM: reinicio lógico, no BD activa.
    expect(await new ConsentimientoGroq(db).vigente(actor.id)).toBe(true);
    versiones.delete(actor.id);
    expect((await get(token)).body).toEqual({ version: VERSION_AVISO_GROQ, aceptado: false });
    expect((await enviar(app, token, 'cuantas tareas')).status).toBe(200);
    versiones.set(actor.id, 'version-anterior-fixture');
    expect((await get(token)).body).toEqual({ version: VERSION_AVISO_GROQ, aceptado: false });
    versiones.set(actor.id, VERSION_AVISO_GROQ);
    expect((await get(token)).body).toEqual({ version: VERSION_AVISO_GROQ, aceptado: true });
    expect((await enviar(app, token, 'cuantas tareas')).status).toBe(200);
    expect(consumidas).toBe(4); sinGroq();
  });
  test.each(['completar tareas', 'cuantas tareas no estan completas', 'el porcentaje del progreso de otros proyectos'])
  ('negativa/mutación/otro proyecto no se convierten en lectura local: %s', async pregunta => {
    const entidad = admiteResolucionEntidad(pregunta);
    const r=await enviar(app, token, pregunta); expect(r.status).toBe(entidad?200:503);
    if(entidad)expect(JSON.stringify(r.body)).toMatch(/No se ha consumido una consulta/);
    expect(gate).toHaveBeenCalledTimes(entidad?0:1); expect(reserva).not.toHaveBeenCalled(); expect(consumidas).toBe(0);
    if(!entidad)expect(PrismaResumenRetenido17A.prototype.leerInstantaneaVisible).not.toHaveBeenCalled();
  });
  test('fallback con proveedor/orquestador DOBLE conserva reserva y finalización sin red', async () => {
    gateAbierto = true;
    const ejecutar = jest.fn(async () => ({ ok: true, datos: { respuesta: 'Fallback fixture' } }));
    jest.spyOn(compositor, 'componerAsistente17A').mockReturnValue({ ejecutar } as unknown as ReturnType<typeof compositor.componerAsistente17A>);
    expect((await enviar(app, token, 'compara el proyecto con el mes pasado')).body).toEqual({ respuesta: 'Fallback fixture' });
    expect(gate).toHaveBeenCalledTimes(1); expect(reserva).toHaveBeenCalledTimes(1); expect(ejecutar).toHaveBeenCalledWith('compara el proyecto con el mes pasado');
    expect(finalizar).toHaveBeenCalledWith({ estado: 'FINALIZADA', input: 0, output: 0 });
    expect(transporte).not.toHaveBeenCalled();
  });
  test('remota sin consentimiento rechaza antes de cuota; revocación posterior libera sin publicar datos', async () => {
    gateAbierto=true; aceptado=false;
    const q='compara el proyecto con el mes pasado';
    expect((await enviar(app,token,q)).status).toBe(403); expect(consumidas).toBe(0);expect(reserva).not.toHaveBeenCalled();
    aceptado=true;
    jest.spyOn(compositor,'componerAsistente17A').mockReturnValue({ejecutar:async()=>{aceptado=false;return{ok:true,datos:{respuesta:'NO PUBLICAR'}};}} as unknown as ReturnType<typeof compositor.componerAsistente17A>);
    const r=await enviar(app,token,q);expect(r.status).toBe(403);expect(JSON.stringify(r.body)).not.toContain('NO PUBLICAR');expect(consumidas).toBe(0);
  });
  test.each(['fallo','salida inválida'] as const)('remota %s no consume consulta', async tipo => {
    gateAbierto=true;
    jest.spyOn(compositor,'componerAsistente17A').mockReturnValue({ejecutar:async()=>tipo==='fallo'?fallo('NO_DISPONIBLE'):{ok:true,datos:{respuesta:''}}} as unknown as ReturnType<typeof compositor.componerAsistente17A>);
    const r=await enviar(app,token,'compara el proyecto con el mes pasado');expect(r.status).toBe(tipo==='fallo'?503:500);expect(consumidas).toBe(0);expect(transporte).not.toHaveBeenCalled();
  });
  test('tres identidades/espacios, vacío/poblado/subtareas y cambios: repositorio RF22 real sobre DB RAM', async () => {
    const proyectos = [
      { id: 'p-personal-fixture', espacioId: 'e-personal-fixture', miembros: [actor.id] },
      { id: 'p-equipo-fixture', espacioId: 'e-equipo-fixture', miembros: [actor.id, actores[1]!.id] },
      { id: 'p-ajeno-fixture', espacioId: 'e-ajeno-fixture', miembros: [actores[2]!.id] },
    ];
    const tareas = [
      { id: 'padre', proyectoId: proyectos[1]!.id, tareaPadreId: null, estado: 'HECHA' },
      { id: 'hija-1', proyectoId: proyectos[1]!.id, tareaPadreId: 'padre', estado: 'HECHA' },
      { id: 'hija-2', proyectoId: proyectos[1]!.id, tareaPadreId: 'padre', estado: 'EN_CURSO' },
      { id: 'simple', proyectoId: proyectos[1]!.id, tareaPadreId: null, estado: 'PENDIENTE' },
      { id: 'privada', proyectoId: proyectos[2]!.id, tareaPadreId: null, estado: 'HECHA' },
    ];
    const repoPorUsuario = new PrismaMetricasRepository({ $transaction: async (fn: (tx: unknown) => unknown) => fn({
      $queryRaw: async (sql: TemplateStringsArray, proyectoId: string) => sql.join('').includes('statement_timestamp') ? [{ corte: new Date('2026-12-01T12:00:00Z') }] :
        sql.join('').includes('tareasPrincipales') ? [{ tareasPrincipales: tareas.filter(t=>t.proyectoId===proyectoId&&t.tareaPadreId===null).length,
          subtareas: tareas.filter(t=>t.proyectoId===proyectoId&&t.tareaPadreId!==null).length }] : [],
      proyecto: { findFirst: async ({ where }: { where: { id: string; espacio: { membresias: { some: { usuarioId: string } } } } }) => {
        const p = proyectos.find(p => p.id === where.id && p.miembros.includes(where.espacio.membresias.some.usuarioId));
        return p ? { ...p, nombre: 'NO FILTRAR NOMBRE', fechaInicio: null, fechaFin: null } : null;
      } },
      proyectoMiembro: { findMany: async () => [] },
      tarea: { findMany: async ({ where }: { where: { proyectoId: string; subtareas: unknown } }) => {
        expect(where.subtareas).toEqual({ none: {} }); // selección productiva leerTareasContables, no conteo cliente.
        return tareas.filter(t => t.proyectoId === where.proyectoId && !tareas.some(h => h.tareaPadreId === t.id))
          .map(t => ({ estado: t.estado, fechaLimite: null }));
      }, count: async ({where}: {where:{proyectoId:string;tareaPadreId:unknown}}) => tareas.filter(t=>t.proyectoId===where.proyectoId && (where.tareaPadreId===null?t.tareaPadreId===null:t.tareaPadreId!==null)).length },
      fronteraHistorialFinalizaciones: { findUnique: async () => null },
    }) } as unknown as PrismaService);
    jest.spyOn(PrismaResumenRetenido17A.prototype, 'leerInstantaneaVisible')
      .mockImplementation((p, u, proyeccion) => repoPorUsuario.leerInstantaneaVisible(p, u, proyeccion));
    leer.mockImplementation(async (p, u) => {
      const proyecto = proyectos.find(x => x.id === p && x.miembros.includes(u));
      return proyecto ? { espacioId: proyecto.espacioId, asistenteActivo: true } : null;
    });
    const tokens = actores.map(a => jwt.sign({ sub: a.id, tokenVersion: 1 }, { expiresIn: '5m' }));
    expect((await enviar(app, tokens[0]!, 'cuantas tareas tenemos', proyectos[0]!.id)).body).toEqual({ respuesta: 'El proyecto tiene 0 tareas.' });
    for (const t of tokens.slice(0, 2)) {
      expect((await enviar(app, t!, 'cuantas tareas tenemos', proyectos[1]!.id)).body).toEqual({ respuesta: 'El proyecto tiene 3 tareas.' });
      expect((await enviar(app, t!, 'cuantas tareas estan pendientes', proyectos[1]!.id)).body).toEqual({ respuesta: '1 tareas.' });
    }
    expect((await enviar(app, tokens[1]!, 'porcentaje de avance', proyectos[1]!.id)).body).toEqual({ respuesta: 'El proyecto lleva un 33,3 % de avance.' });
    tareas[2]!.estado = 'HECHA'; // solo fixture RAM: siguiente consulta vuelve a leer métricas.
    expect((await enviar(app, tokens[0]!, 'porcentaje de avance', proyectos[1]!.id)).body).toEqual({ respuesta: 'El proyecto lleva un 66,7 % de avance.' });
    expect((await enviar(app, tokens[2]!, 'cuantas tareas tenemos', proyectos[2]!.id)).body).toEqual({ respuesta: 'El proyecto tiene 1 tarea.' });
    for (const [t, p] of [[tokens[0], proyectos[2]!.id], [tokens[2], proyectos[1]!.id], [tokens[1], proyectos[0]!.id]]) {
      expect((await enviar(app, t!, 'cuantas tareas tenemos', p)).status).toBe(404);
    }
    sinGroq();
  });
});
