import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '../../.artifacts/operacion-global-pg-local-prisma/client';
import { CriptografiaSeguridadGlobal, TotpSeguridadGlobal, type AlgoritmoTotpGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { BcryptPasswordHasher } from '../../src/infraestructura/seguridad/bcrypt-password-hasher';
import { RelojBdGlobal, type TxRelojGlobal } from '../../src/infraestructura/operacion-global/reloj-bd-global';
import { ProtocoloPgLocal, NucleoProtocoloPgLocal, type ClientePgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import { exigirPersistenciaAuthB1 } from '../../src/infraestructura/operacion-global/compatibilidad-auth-b1';
import { PrismaAdmisionAuthGlobal } from '../../src/infraestructura/operacion-global/transaccion-seguridad-global';
import { DiarioPreCoreGlobal } from '../../src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository';
import type { TiempoBdSeguridadGlobal } from '../../src/infraestructura/operacion-global/prisma-seguridad-global.types';
import { SeguridadOperacionGlobal, type ContextoSolicitudGlobal, type CredencialSesionGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { AutorizacionPrivadaConsultasGlobal } from '../../src/infraestructura/operacion-global/autorizacion-consultas-global';
import { PrismaConsultasOperacionGlobal } from '../../src/infraestructura/operacion-global/prisma-consultas-operacion-global';
import { ProteccionConsultasGlobal } from '../../src/infraestructura/operacion-global/proteccion-consultas-global';
import { ConsultasGlobales } from '../../src/aplicacion/operacion-global/consultas-operacion-global';
import type { PoliticaSeguridadOperacionGlobal, ReservaDurableAeadGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import type { RegistroFactorTotp } from '../../src/dominio/operacion-global/registros-internos';
import { must, protocolApproval, type ConfigPgRunner } from './config';
import { identityTx } from './resources';
import { aliasSelladoSintetico, provisionarSelladoSintetico, type TxProvisionSellado } from './provision-sellado';

export interface Material { appPassword: string; fixturePassword: string; seed: string; security: string; queries: string }
export type Checkpoint = 'parallel-t1' | 'terminal-ready' | 'known-t1' | 'known-t2' | 'known-t3' | 'audit-ready' | 'rollback-t2';
export type Hook = (point: Checkpoint) => Promise<void>;
export function newMaterial(appPassword: string): Material {
  return { appPassword, fixturePassword: randomBytes(32).toString('base64url'), seed: randomBytes(20).toString('base64url'),
    security: randomBytes(32).toString('base64url'), queries: randomBytes(32).toString('base64url') };
}
export function wipeMaterial(m: Material) { m.appPassword = ''; m.fixturePassword = ''; m.seed = ''; m.security = ''; m.queries = ''; }
export function decode(v: string, size: number) { const b = Buffer.from(v,'base64url'); must(b.length === size && b.toString('base64url') === v); return b; }
export function fixtureCode(seed: Buffer, step: number, alg: AlgoritmoTotpGlobal, digits: 6 | 8 = 6) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step)); const h = createHmac(alg,seed).update(counter).digest();
  try { return String((h.readUInt32BE(h[h.length-1]! & 15) & 0x7fffffff) % 10 ** digits).padStart(digits,'0'); }
  finally { counter.fill(0); h.fill(0); }
}
export async function expectedRejection(p: Promise<unknown>, code: number) {
  try { await p; } catch (e) { must((e as { codigo?: number }).codigo === code); return; } throw Error('EXPECTED_REJECTION_MISSING');
}
function crypto(m: Material, usos?: ReservaDurableAeadGlobal) {
  const root = decode(m.security,32);
  try { return new CriptografiaSeguridadGlobal({ activa: { referencia:'ram-fixture',version:'v1' }, claves:[{referencia:'ram-fixture',version:'v1',material:root}] }, usos); }
  finally { root.fill(0); }
}
export async function fixture(c: ConfigPgRunner, m: Material, owner: PrismaClient) {
  exigirPersistenciaAuthB1();
  await owner.$transaction(async tx => {
    await provisionarFixtureInterna(c, m, tx, new RelojBdGlobal());
  }, { isolationLevel: 'Serializable' });
}

/** Owner SOLO provisiona filas inertes: no claim, intención, reserva ni cifrado.
 * El factor sin confirmar/material no sirve para autenticar. App solo actualizará
 * esa fila ya provisionada; no recibe INSERT/owner ni autoridad de custodia. */
export interface TxFixtureOwner extends TxProvisionSellado, TxRelojGlobal {
  operadorGlobal: { create(args: { data: Prisma.OperadorGlobalUncheckedCreateInput }): Promise<unknown> };
  factorTotpGlobal: { create(args: { data: Prisma.FactorTotpGlobalUncheckedCreateInput }): Promise<unknown> };
  concesionGlobal: { create(args: { data: Prisma.ConcesionGlobalUncheckedCreateInput }): Promise<unknown> };
  usuario: { create(args: { data: Prisma.UsuarioUncheckedCreateInput }): Promise<unknown> };
  espacioDeTrabajo: { create(args: { data: Prisma.EspacioDeTrabajoCreateInput }): Promise<unknown> };
  proyecto: { create(args: { data: Prisma.ProyectoUncheckedCreateInput }): Promise<unknown> };
}
export async function provisionarFixtureInterna(c: ConfigPgRunner, m: Material, tx: TxFixtureOwner, clock: RelojBdGlobal) {
  await identityTx(tx,c,'ownerRole');
  const crypt = crypto(m), bcrypt = new BcryptPasswordHasher();
  const passwordHash = await bcrypt.hash(m.fixturePassword), op = `fixture_${c.nonce}`;
  const now = await clock.ahora(tx);
  const alias = await crypt.resumir(JSON.stringify(['COMPARTIDA', `cli_${c.nonce}`]), 'ORIGEN_RED');
  await provisionarSelladoSintetico(tx, { operador: op, ahora: now, aliasResumen: aliasSelladoSintetico(alias) });
  await tx.operadorGlobal.create({ data:{ referencia:op,identificadorInterno:op,passwordHash,credencialVersion:1,creadoEn:now } });
  await tx.factorTotpGlobal.create({ data:{ operadorReferencia:op,version:1,creadoEn:now,confirmadoEn:null,ultimoPasoAceptado:null } });
  await tx.concesionGlobal.create({ data:{ concesionReferencia:`grant_${c.nonce}`,operadorReferencia:op,version:1,
    capacidades:['RESUMEN_LEER','USUARIOS_LEER_MASCARADO','ESPACIOS_LEER_ESTRUCTURA'],concedidaEn:now,revisadaEn:now } });
  for (const i of [1,2]) {
    const user = `user_${c.nonce}_${i}`, space = `space_${c.nonce}_${i}`;
    await tx.usuario.create({ data:{ id:user,email:`fixture${i}@example.invalid`,nombre:`Ficticio ${i}`,passwordHash,creadoEn:now } });
    await tx.espacioDeTrabajo.create({ data:{ id:space,nombre:`Sintetico ${i}`,esPersonal:i===1,creadoEn:now,membresias:{create:{usuarioId:user,rol:'ADMINISTRADOR'}} } });
    await tx.proyecto.create({ data:{ id:`project_${c.nonce}_${i}`,nombre:'Ficticio',espacioId:space,archivado:i===2,creadoEn:now } });
    await tx.proyecto.create({ data:{ id:`inbox_${c.nonce}_${i}`,nombre:'Bandeja de entrada',espacioId:space,esBandejaDeEntrada:true,creadoEn:now } });
  }
}

/** Activación y actor usan ESTA misma unidad app, viva y no exportable por IPC.
 * Owner ya terminó antes de crearla. T1 reserva sobre filas provisionadas, T2
 * confirma factor+diario por CAS y T3 sella; ninguna provisión elevada en T1. */
export async function activarFixtureInterna(c: ConfigPgRunner, m: Material,
  protocolo: NucleoProtocoloPgLocal, clock: TiempoBdSeguridadGlobal) {
  const crypt = crypto(m, protocolo), totp = new TotpSeguridadGlobal(crypt,c.policy.totp);
  const seed = decode(m.seed,20), op = `fixture_${c.nonce}`;
  try {
    const permiso = await crypt.reservarSellados('sobre-totp', 1);
    await protocolo.ejecutarEnTx(async (puertos, tx) => {
      const now = await clock.ahora(tx), previous = Math.floor(now.getTime()/30000)-1; must(previous >= 0);
      const pendiente = await tx.factorTotpGlobal.findMany({ where: { operadorReferencia:op,version:1,
        confirmadoEn:null,revocadoEn:null,secretoSobreCifrado:null,secretoFormatoVersion:null,
        secretoClaveReferencia:null,secretoClaveVersion:null,ultimoPasoAceptado:null }, take:1 });
      must(pendiente.length===1);
      const sealed = crypt.protegerFactor(seed,op,1,permiso);
      const f: RegistroFactorTotp = { operadorReferencia:op,version:1,secreto:sealed,creadoEn:now,confirmadoEn:now,revocadoEn:null,ultimoPasoAceptado:null };
      must((await totp.pasosCoincidentes({ factor:f,codigo:fixtureCode(seed,previous,c.policy.totp.algoritmo),ahora:now,digitos:6,pasoSegundos:30,ventanaPasos:1 })).includes(previous));
      must((await tx.factorTotpGlobal.updateMany({ where:{ operadorReferencia:op,version:1,confirmadoEn:null,revocadoEn:null,
        secretoSobreCifrado:null,secretoFormatoVersion:null,secretoClaveReferencia:null,secretoClaveVersion:null,ultimoPasoAceptado:null },
        data:{ confirmadoEn:now,ultimoPasoAceptado:previous,secretoSobreCifrado:sealed.sobreCifrado,
          secretoFormatoVersion:sealed.formatoVersion,secretoClaveReferencia:sealed.claveReferencia,secretoClaveVersion:sealed.claveVersion } })).count === 1);
       await puertos.auditoria.anexar({ actor:{operadorReferencia:op},operacion:'PROVISION',capacidad:null,ocurridoEn:now,
         ambito:{categoria:'OPERADOR',referenciaOpaca:null},resultado:'ACEPTADO',codigo:204,requestId:randomUUID(),
         actoCli:{actoReferencia:c.authorization.fixtureReference,autorizacionReferencia:c.authorization.reference,ejecutorReferencia:c.authorization.custodianReference} });
    },permiso);
  } finally { seed.fill(0); }
}

/** Wrapper de INYECCION, no Prisma/PG falsos. Exactamente un callback real, sin
 * retry. ACK_PERDIDO es supresion POSconfirmacion, NO demuestra corte de socket. */
export class FaultController {
  private mode: 'none' | 'parallel' | ConfigPgRunner['scenario'] = 'none';
  constructor(private readonly real: ClientePgLocal, private readonly hook: Hook) {}
  arm(mode: FaultController['mode']) { this.mode = mode; }
  readonly client: ClientePgLocal = { $transaction: async <T>(work: Parameters<ClientePgLocal['$transaction']>[0], options: { isolationLevel:'Serializable' }): Promise<T> => {
    let phase = 0; const mode = this.mode;
    const result = await this.real.$transaction(async tx => {
      // Observar la intención del protocolo, NO contar T0/reloj/admisión como
      // T1/T2/T3. Delegados reales intactos, mismo tx/callback y sin retry.
      const value = await work({ ...tx, intentoEnsayoPgLocal: { ...tx.intentoEnsayoPgLocal,
        create: async args => { const r = await tx.intentoEnsayoPgLocal.create(args); phase = 1; return r; },
        findUnique: async args => { const r = await tx.intentoEnsayoPgLocal.findUnique(args);
          if (r?.estado === 'PREPARADA') phase = 2;
          if (r?.estado === 'CONFIRMADA') phase = 3;
          return r; },
      } });
      if (mode === 'rollback-t2' && phase === 2) {await this.hook('rollback-t2');throw Error('CONTROLLED_ROLLBACK_T2');}
      return value;
    },options);
    if (mode === 'parallel' && phase === 1) { await this.hook('parallel-t1'); this.mode = 'none'; }
    const target = mode === 'ack-t1' || mode === 'kill-t1' ? 1 : mode === 'ack-t2' || mode === 'kill-t2' ? 2 : mode === 'ack-t3' ? 3 : 0;
    if (target > 0 && phase === target) {
      await this.hook(`known-t${phase}` as Checkpoint);
      throw Error('CONTROLLED_ACK_SUPPRESSED'); // Kill branches no llegan aqui si padre termina el worker.
    }
    return result as T;
  } };
}
export function policy(c: ConfigPgRunner): PoliticaSeguridadOperacionGlobal {
  const p = c.policy;
  return { referencia:p.approvalReference,origenExactoHttps:p.origin,maxLongitudCsrf:p.csrfMax,maxLongitudEntrada:p.inputMax,
    bootstrap:{porOrigen:p.bootstrapOrigin,porContexto:p.bootstrapContext,periodoMs:p.bootstrapPeriodMs},agregacionFallos:p.failureAggregation,intentoDesafio:p.challengeAttempt,
    eventosEnVentana:(events,now,period)=>events.filter(e=>e.getTime()>now.getTime()-period),atrasoFalloMs:n=>p.delaysMs[Math.min(n,5)-1]!,
    seleccionarPaso:steps=>steps.length?Math.max(...steps):null };
}
/** Composición INTERNA compartida por el actor preparado y los tests offline.
 * Ningún cliente/config se construye aquí. No habilita las entradas operativas. */
export async function componerAuthGlobalInterna(m: Material, politica: PoliticaSeguridadOperacionGlobal,
  perfilTotp: ConfigPgRunner['policy']['totp'], unidad: NucleoProtocoloPgLocal, clock: TiempoBdSeguridadGlobal) {
  const crypt = crypto(m, unidad), password = new BcryptPasswordHasher();
  const dummyPasswordHash = await password.hash(randomBytes(32).toString('base64url'));
  const diario = new DiarioPreCoreGlobal(unidad, () => unidad.conocida(tx => clock.ahora(tx)), randomUUID(), politica.referencia);
  const admision = new PrismaAdmisionAuthGlobal(unidad.conocida.bind(unidad), clock, crypt, diario);
  const seguridad = new SeguridadOperacionGlobal({ unidad,primitivas:crypt,password,totp:new TotpSeguridadGlobal(crypt,perfilTotp),politica,
    admision,dummyPasswordHash,autoridadRevocacion:{verificar:async()=>{throw Error('CLI_AUTHORITY_NOT_PROVIDED');}},actividad:{verificar:async()=>false} });
  return { seguridad, crypt, diario, admision, password, dummyPasswordHash };
}
/** Enlace usado por actor y ensayo offline: no recibe owner ni un claim externo. */
export async function componerActorInterno(c: ConfigPgRunner, m: Material, unidad: NucleoProtocoloPgLocal, clock: TiempoBdSeguridadGlobal) {
  await activarFixtureInterna(c,m,unidad,clock);
  return componerAuthGlobalInterna(m,policy(c),c.policy.totp,unidad,clock);
}
export async function probe(c: ConfigPgRunner, app: PrismaClient) {
  exigirPersistenciaAuthB1();
  await app.$transaction(async tx=>{await identityTx(tx,c,'appRole');must(await tx.gateEnsayoPgLocal.findUnique({where:{id:1}}));});
  const unit = new ProtocoloPgLocal(boundClient(c,app),new RelojBdGlobal(),protocolApproval(c)); let entered = false;
  await expectedRejection(unit.ejecutar(async () => { entered = true; throw Error('PROBE_MUST_NOT_ENTER'); }),503); must(!entered);
}
function boundClient(c:ConfigPgRunner,app:PrismaClient):ClientePgLocal {
  return {$transaction:async(work,options)=>app.$transaction(async tx=>{await identityTx(tx,c,'appRole');return work(tx);},options)};
}
/** Actor REAL futuro, sin HTTP/guard publicos ni fixtures de persistencia/auth.
 * Contexto interno CLI no es evidencia TLS/cookie. Ningun dato de negocio sale IPC. */
export async function actor(c: ConfigPgRunner, m: Material, app: PrismaClient, queryClient: ConstructorParameters<typeof PrismaConsultasOperacionGlobal>[0], hook: Hook) {
  exigirPersistenciaAuthB1();
  const clock = new RelojBdGlobal(), fault = new FaultController(boundClient(c,app),hook);
  const unit = new NucleoProtocoloPgLocal(fault.client,clock,protocolApproval(c));
  const { seguridad } = await componerActorInterno(c,m,unit,clock);
  const qroot = decode(m.queries,32), seed = decode(m.seed,20);
  const protection = new ProteccionConsultasGlobal({activa:'ram-v1',claves:[{id:'ram-v1',material:qroot}]}); qroot.fill(0);
  const context = (): ContextoSolicitudGlobal => ({requestId:randomUUID(),tlsVerificado:true,origen:c.policy.origin,fetchSite:'same-origin',origenRedConfiable:`cli_${c.nonce}`});
  const challenge = async () => {
    const ctx = context(), pre = await seguridad.prepararPreauth(ctx); let browser='', csrf='';
    pre.consumirTransporte(t=>{browser=t.preauth!;csrf=t.csrf!;});
    const start = await seguridad.iniciarPassword(context(),browser,csrf,{identificador:`fixture_${c.nonce}`,contrasena:m.fixturePassword});
    start.consumirTransporte(t=>{csrf=t.csrf!;});
    const {now,f}=await app.$transaction(async tx=>{
      await identityTx(tx,c,'appRole');const now=await clock.ahora(tx);
      const f=await tx.factorTotpGlobal.findUniqueOrThrow({where:{operadorReferencia_version:{operadorReferencia:`fixture_${c.nonce}`,version:1}},select:{ultimoPasoAceptado:true}});return {now,f};
    });
    const step = [Math.floor(now.getTime()/30000),Math.floor(now.getTime()/30000)+1].find(p=>f.ultimoPasoAceptado === null || p > f.ultimoPasoAceptado); must(step !== undefined);
    return {browser,csrf,id:start.respuesta.desafioId,code:fixtureCode(seed,step,c.policy.totp.algoritmo)};
  };
  const mfa = (d: Awaited<ReturnType<typeof challenge>>) => seguridad.verificarMfa(context(),d.browser,d.csrf,{desafioId:d.id,respuestaMfa:d.code});
  try {
    if (c.scenario === 'two-processes') fault.arm('parallel');
    const d = await challenge(), result = await mfa(d); let token=''; result.consumirTransporte(t=>{token=t.sesion!;});
    const credential: CredencialSesionGlobal = {clase:'SESION_OPACA_OPERACION',identificador:token};
    const queries = new ConsultasGlobales({autorizacion:new AutorizacionPrivadaConsultasGlobal(seguridad,context(),credential),
      consultas:new PrismaConsultasOperacionGlobal(queryClient,{ahora:async tx=>{await identityTx(tx,c,'appRole');return clock.ahora(tx);}},protection),cursor:protection,minimizacion:protection});
    const summary = await queries.obtenerResumen(); must(summary.totales.usuariosRegistrados===2 && summary.totales.espaciosExistentes===2
      && summary.totales.espaciosPersonales===1 && summary.totales.proyectosActivos===1 && summary.totales.proyectosArchivados===1 && summary.totales.bandejasExistentes===2);
    const users = await queries.listarUsuarios({limite:1}); must(users.datos.length===1 && users.datos[0]?.emailMascarado==='***@***' && users.meta.siguienteCursor);
    const page2 = await queries.listarUsuarios({limite:1,cursor:users.meta.siguienteCursor}); must(page2.datos.length===1 && page2.meta.siguienteCursor===null);
    const spaces = await queries.listarEspacios(); must(spaces.datos.length===2 && spaces.datos.every(e=>e.totalMiembros===1 && e.totalProyectosOrdinarios===1 && e.totalBandejas===1));
    const session = await seguridad.validarSesion(context(),credential); await seguridad.salir(context(),credential,session.csrfToken);
    await expectedRejection(seguridad.validarSesion(context(),credential),401);
    token='';
    if (c.scenario==='success' || c.scenario==='two-processes') return 'CHAIN_PASS' as const;
    const terminal = await challenge(); await hook('terminal-ready');
    if (c.scenario==='audit-denied') await hook('audit-ready'); else fault.arm(c.scenario);
    // Nunca consumir transporte de este intento terminal, ni repetir credenciales.
    await expectedRejection(mfa(terminal),503);
    return 'TERMINAL_503' as const;
  } finally { seed.fill(0); }
}
