/** Flujo REAL compartido con el runner; solo PostgreSQL/ACK son DOBLES offline. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { activarFixtureInterna, componerActorInterno, fixtureCode, provisionarFixtureInterna, type Material, type TxFixtureOwner } from '../../harness/pg-local/scenarios';
import type { ConfigPgRunner } from '../../harness/pg-local/config';
import { NucleoProtocoloPgLocal, ProtocoloPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import { CriptografiaSeguridadGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { RelojBdGlobal } from '../../src/infraestructura/operacion-global/reloj-bd-global';
import { escenarioPrisma } from './dobles-prisma-seguridad-global';
import { aprobacionPgDoble, copiar, PgLocalDoble } from './dobles-pg-local';

function montar() {
  const e = escenarioPrisma(), db = new PgLocalDoble(e.db), clock = new RelojBdGlobal();
  const plantillas = copiar(e.db.estado);
  e.db.estado.operadores = []; e.db.estado.factores = []; e.db.estado.grants = [];
  e.db.estado.admision = []; e.db.estado.ips = [];
  const c = JSON.parse(fs.readFileSync(path.resolve('harness/pg-local/config.example.json'), 'utf8')) as ConfigPgRunner;
  const a = aprobacionPgDoble(); c.nonce = a.nonce;
  Object.assign(c.target, { database:a.destino.database, databaseOid:a.destino.oid, systemId:a.destino.systemId,
    port:a.destino.port, appRole:a.destino.appRole, ownerRole:'owner_sintetico' });
  c.policy.approvalReference = 'politica_doble';
  const m: Material = { appPassword:'', fixturePassword:'password-sintetico-valido', seed:Buffer.alloc(20,9).toString('base64url'),
    security:Buffer.alloc(32,11).toString('base64url'), queries:Buffer.alloc(32,12).toString('base64url') };
  const filasNegocio: { tabla: string; data: unknown }[] = [];
  const ownerIdentity = { db:c.target.database,login:c.target.ownerRole,role:c.target.ownerRole,host:c.target.host,port:c.target.port,
    data:c.target.dataDirectory,system_id:c.target.systemId,oid:c.target.databaseOid,dbowner:c.target.ownerRole,
    recovery:false,fsync:'on',sync:'on',fpw:'on' };
  // Owner tiene INSERT de provisión; app conserva solo delegados originales de
  // PgLocalDoble (sin INSERT de operador/factor/grant ni escrituras de negocio).
  const provisionar = async () => {
    const commits: (() => void)[] = [];
    await db.$transaction(async base => {
      const tx: TxFixtureOwner = { ...base,
        $queryRaw: async <T>(q: TemplateStringsArray) => q.join('').includes('current_database()')
          ? [copiar(ownerIdentity)] as T : base.$queryRaw<T>(q),
        operadorGlobal: { create: async ({data}) => { commits.push(() => e.db.estado.operadores.push(Object.assign(copiar(plantillas.operadores[0]!),data))); } },
        concesionGlobal: { create: async ({data}) => { commits.push(() => e.db.estado.grants.push(Object.assign(copiar(plantillas.grants[0]!),data))); } },
        factorTotpGlobal: { create: async ({data}) => { commits.push(() => e.db.estado.factores.push(Object.assign(copiar(plantillas.factores[0]!),data,
          { confirmadoEn:null,revocadoEn:null,ultimoPasoAceptado:null,secretoSobreCifrado:null,secretoFormatoVersion:null,secretoClaveReferencia:null,secretoClaveVersion:null }))); } },
        usuario: { create: async ({data}) => { commits.push(() => filasNegocio.push({tabla:'usuario',data})); } },
        espacioDeTrabajo: { create: async ({data}) => { commits.push(() => filasNegocio.push({tabla:'espacio',data})); } },
        proyecto: { create: async ({data}) => { commits.push(() => filasNegocio.push({tabla:'proyecto',data})); } },
      };
      await provisionarFixtureInterna(c,m,tx,clock);
    }, {isolationLevel:'Serializable'});
    for (const commit of commits) commit();
  };
  const unidad = new NucleoProtocoloPgLocal(db,clock,a);
  return {e,db,c,m,clock,unidad,provisionar,filasNegocio,ownerIdentity};
}
afterEach(() => jest.restoreAllMocks());

describe('Enlace fixture owner → activación/actor app, mismo claim privado', () => {
  test('provisión inerte sin claim/cifrado; activación T1/T2/T3 y cadena auth completa con identidad app separada', async () => {
    const s = montar(), sellar = jest.spyOn(CriptografiaSeguridadGlobal.prototype,'protegerFactor');
    await s.provisionar();
    expect(s.ownerIdentity.login).not.toBe(s.db.destino.login);
    expect(s.db.estado.gate).toBeNull(); expect(s.db.estado.intentos).toHaveLength(0);
    expect(sellar).not.toHaveBeenCalled(); expect(s.db.estado.usos.map(u=>u.usados)).toEqual([0,0,0,0]);
    expect(s.e.db.estado.factores[0]).toMatchObject({confirmadoEn:null,secretoSobreCifrado:null});
    expect(s.filasNegocio.map(f=>f.tabla)).toEqual(['usuario','espacio','proyecto','proyecto','usuario','espacio','proyecto','proyecto']);
    const auth = await componerActorInterno(s.c,s.m,s.unidad,s.clock);
    const claim = copiar(s.db.estado.gate!);
    expect(sellar).toHaveBeenCalledTimes(1); expect(s.db.estado.intentos[0]?.estado).toBe('SELLADA');
    // El permiso de activación sobrante no autoriza otro cifrado tras T3.
    const permiso=sellar.mock.calls[0]![3], crypt=sellar.mock.contexts[0]!;
    expect(() => crypt.protegerFactor(Buffer.from(s.m.seed,'base64url'),`fixture_${s.c.nonce}`,1,permiso)).toThrow();
    expect(s.e.db.estado.factores[0]?.confirmadoEn).toEqual(s.e.db.reloj);
    const context = () => ({ requestId:randomUUID(),tlsVerificado:true,origen:s.c.policy.origin,fetchSite:'same-origin',origenRedConfiable:`cli_${s.c.nonce}` });
    const pre = await auth.seguridad.prepararPreauth(context()); let browser='',csrf='';
    pre.consumirTransporte(t=>{browser=t.preauth!;csrf=t.csrf!;});
    const inicio = await auth.seguridad.iniciarPassword(context(),browser,csrf,{identificador:`fixture_${s.c.nonce}`,contrasena:s.m.fixturePassword});
    inicio.consumirTransporte(t=>{csrf=t.csrf!;});
    const step=Math.floor(s.e.db.reloj.getTime()/30000);
    const mfa=await auth.seguridad.verificarMfa(context(),browser,csrf,{desafioId:inicio.respuesta.desafioId,
      respuestaMfa:fixtureCode(Buffer.from(s.m.seed,'base64url'),step,'sha1')}); let token='';
    mfa.consumirTransporte(t=>{token=t.sesion!;});
    const credencial={clase:'SESION_OPACA_OPERACION' as const,identificador:token};
    const sesion=await auth.seguridad.validarSesion(context(),credencial);
    await auth.seguridad.salir(context(),credencial,sesion.csrfToken);
    await expect(auth.seguridad.validarSesion(context(),credencial)).rejects.toMatchObject({codigo:401});
    expect(s.db.estado.gate).toMatchObject({propietario:claim.propietario,epoch:claim.epoch,activaReferencia:null});
    expect(s.db.estado.intentos.every(i=>i.estado==='SELLADA')).toBe(true);
    expect(s.db.estado.usos.map(u=>u.usados)).toEqual([1,1,1,1]);
    expect(s.e.db.estado.factores[0]?.ultimoPasoAceptado).toBe(step);
    expect(s.db.estado.eventos.map(e=>e.operacion)).toEqual(['PROVISION','PREAUTH','INICIO','MFA','SESION','LOGOUT','SESION']);
    expect(s.e.db.estado.ips[0]?.enVuelo).toBe(0);
  });
  test('owner incorrecto no escribe provisión ni claim ni cifra', async () => {
    const s=montar(); s.ownerIdentity.login='otro';
    await expect(s.provisionar()).rejects.toThrow();
    expect(s.db.estado.raices).toHaveLength(0); expect(s.e.db.estado.operadores).toHaveLength(0);
    expect(s.filasNegocio).toHaveLength(0); expect(s.db.estado.gate).toBeNull();
  });
  test.each(['owner','role','login'] as const)('identidad app incorrecta %s falla antes de reserva/cifrado/escritura factor', async cambio => {
    const s=montar(); await s.provisionar(); const sellar=jest.spyOn(CriptografiaSeguridadGlobal.prototype,'protegerFactor');
    if(cambio==='owner')s.db.destino.owner=true; else s.db.destino[cambio]='owner_sintetico';
    await expect(componerActorInterno(s.c,s.m,s.unidad,s.clock)).rejects.toMatchObject({codigo:503});
    expect(sellar).not.toHaveBeenCalled();expect(s.db.estado.gate).toBeNull();expect(s.db.estado.intentos).toHaveLength(0);
    expect(s.db.estado.usos.every(u=>u.usados===0)).toBe(true); expect(s.e.db.estado.factores[0]?.confirmadoEn).toBeNull();
    expect(s.db.raw.some(q=>q.includes('FOR UPDATE'))).toBe(false);
  });
  test.each(['claim','epoch','identidad'] as const)('%s ajeno en T2 impide callback/cifrado y conserva reserva irreversible', async cambio => {
    const s=montar();await s.provisionar();const sellar=jest.spyOn(CriptografiaSeguridadGlobal.prototype,'protegerFactor');
    // Mutar antes de abrir T2 usando el ACK de T1 (cliente envolvente), no
    // sustituir el algoritmo del protocolo.
    const cliente={ $transaction: async <T>(work: Parameters<PgLocalDoble['$transaction']>[0], opts:{isolationLevel:'Serializable'}) => {
      const r=await s.db.$transaction(work,opts);
      if(s.db.calls===2){if(cambio==='claim')s.db.estado.gate!.propietario='otro';else if(cambio==='epoch')s.db.estado.gate!.epoch='otro';else s.db.destino.owner=true;}
      return r as T;
    }};
    const unidad=new NucleoProtocoloPgLocal(cliente,s.clock,aprobacionPgDoble());
    await expect(componerActorInterno(s.c,s.m,unidad,s.clock)).rejects.toMatchObject({codigo:503});
    expect(sellar).not.toHaveBeenCalled();expect(s.db.estado.usos.find(u=>u.dominio==='TOTP')?.usados).toBe(1);
    expect(s.e.db.estado.factores[0]?.confirmadoEn).toBeNull();expect(s.db.estado.eventos).toHaveLength(0);
    for(const tx of s.e.db.txs){expect(tx.factorTotpGlobal.findMany).not.toHaveBeenCalled();expect(tx.factorTotpGlobal.updateMany).not.toHaveBeenCalled();}
  });
  test('otra instancia no retoma claim libre tras activación; cero callback de conocida', async () => {
    const s=montar();await s.provisionar();await componerActorInterno(s.c,s.m,s.unidad,s.clock);
    const otra=new NucleoProtocoloPgLocal(s.db,s.clock,aprobacionPgDoble()), callback=jest.fn();
    await expect(otra.conocida(callback)).rejects.toMatchObject({codigo:503});expect(callback).not.toHaveBeenCalled();
    const n=s.db.calls;await expect(otra.conocida(callback)).rejects.toMatchObject({codigo:503});expect(s.db.calls).toBe(n);
  });
  test.each([1,2,3])('ACK incierto T%s de activación no entrega actor ni reintenta', async fase => {
    const s=montar();await s.provisionar();s.db.fallos.set(1+fase,'ACK_PERDIDO_APLICADO');
    const sellar=jest.spyOn(CriptografiaSeguridadGlobal.prototype,'protegerFactor');
    await expect(componerActorInterno(s.c,s.m,s.unidad,s.clock)).rejects.toMatchObject({codigo:503});
    const n=s.db.calls;await expect(componerActorInterno(s.c,s.m,s.unidad,s.clock)).rejects.toMatchObject({codigo:503});
    expect(s.db.calls).toBe(n);expect(sellar).toHaveBeenCalledTimes(fase===1?0:1);
    expect(s.db.estado.usos.find(u=>u.dominio==='TOTP')?.usados).toBe(1);
    expect(s.db.estado.intentos[0]?.estado).toBe(fase===1?'PREPARADA':fase===2?'CONFIRMADA':'SELLADA');
  });
  test('rollback T2 de activación conserva T1 pero no factor/auditoría; no retry', async () => {
    const s=montar();await s.provisionar();s.db.fallos.set(3,'ROLLBACK');
    await expect(componerActorInterno(s.c,s.m,s.unidad,s.clock)).rejects.toMatchObject({codigo:503});
    expect(s.e.db.estado.factores[0]?.confirmadoEn).toBeNull();expect(s.db.estado.eventos).toHaveLength(0);
    expect(s.db.estado.usos.find(u=>u.dominio==='TOTP')?.usados).toBe(1);expect(s.db.estado.intentos[0]?.estado).toBe('PREPARADA');
    const n=s.db.calls;await expect(activarFixtureInterna(s.c,s.m,s.unidad,s.clock)).rejects.toMatchObject({codigo:503});expect(s.db.calls).toBe(n);
  });
  test('epoch alterado después de T2 impide entregar actor aunque factor/diario estén confirmados', async () => {
    const s=montar();await s.provisionar();
    const cliente={ $transaction: async <T>(work: Parameters<PgLocalDoble['$transaction']>[0], opts:{isolationLevel:'Serializable'}) => {
      const r=await s.db.$transaction(work,opts);if(s.db.calls===3)s.db.estado.gate!.epoch='otro';return r as T;
    }};
    const unidad=new NucleoProtocoloPgLocal(cliente,s.clock,aprobacionPgDoble());
    await expect(componerActorInterno(s.c,s.m,unidad,s.clock)).rejects.toMatchObject({codigo:503});
    expect(s.e.db.estado.factores[0]?.confirmadoEn).toEqual(s.e.db.reloj);expect(s.db.estado.eventos).toHaveLength(1);
    expect(s.db.estado.intentos[0]?.estado).toBe('CONFIRMADA');expect(s.db.estado.gate?.activaReferencia).not.toBeNull();
    const n=s.db.calls;await expect(unidad.conocida(jest.fn())).rejects.toMatchObject({codigo:503});expect(s.db.calls).toBe(n);
  });
  test.each(['q','retencion'] as const)('budget %s deniega antes de cifrado/confirmación, sin reset ni provisión nueva', async budget => {
    const s=montar();await s.provisionar();
    if(budget==='q')s.db.estado.usos.find(u=>u.dominio==='TOTP')!.usados=65536;else s.e.db.presupuesto.margen=false;
    const sellar=jest.spyOn(CriptografiaSeguridadGlobal.prototype,'protegerFactor');
    await expect(componerActorInterno(s.c,s.m,s.unidad,s.clock)).rejects.toMatchObject({codigo:503});
    expect(sellar).not.toHaveBeenCalled();expect(s.e.db.estado.factores[0]?.confirmadoEn).toBeNull();
    expect(s.db.estado.intentos).toHaveLength(0);expect(s.db.estado.usos).toHaveLength(4);expect(s.db.estado.raices).toHaveLength(1);
  });
  test('composición con frontera pública no abre SQL ni claim ni cifra', async () => {
    const s=montar();await s.provisionar();const n=s.db.calls,sellar=jest.spyOn(CriptografiaSeguridadGlobal.prototype,'protegerFactor');
    const publica=new ProtocoloPgLocal(s.db,s.clock,aprobacionPgDoble());
    await expect(componerActorInterno(s.c,s.m,publica,s.clock)).rejects.toMatchObject({codigo:503});
    expect(s.db.calls).toBe(n);expect(s.db.estado.gate).toBeNull();expect(sellar).not.toHaveBeenCalled();
  });
});
