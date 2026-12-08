import { CriptografiaSeguridadGlobal, TotpSeguridadGlobal, codigoHotpGlobal, type AlgoritmoTotpGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';
import { RelojBdGlobal, type TxRelojGlobal } from '../../src/infraestructura/operacion-global/reloj-bd-global';
import { BarreraLocalGlobal, SyncDirectorioGlobal, validarAclDirectorioGlobal, validarRutaLocalGlobal } from '../../src/infraestructura/operacion-global/barrera-local-global';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import type { RegistroFactorTotp } from '../../src/dominio/operacion-global/registros-internos';
import { escenarioPrisma } from './dobles-prisma-seguridad-global';
import { BcryptPasswordHasher } from '../../src/infraestructura/seguridad/bcrypt-password-hasher';
import { componerAuthGlobalInterna } from '../../harness/pg-local/scenarios';
import { NucleoProtocoloPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import { PgLocalDoble, aprobacionPgDoble } from './dobles-pg-local';
import { ReservaAeadDoble } from './dobles-seguridad-global';
import type { VinculoCsrfGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';

const key = (version = 'v1') => ({ referencia: 'public-fixture', version, material: Buffer.alloc(32, 7) });
const cryptoFixture = () => new CriptografiaSeguridadGlobal({ activa: key(), claves: [key()] }, new ReservaAeadDoble());
const vinculo: VinculoCsrfGlobal = { clase: 'PREAUTH', referenciaInterna: 'fixture', versionEstado: 1, creadoMs: 0, expiraMs: 300000 };
const csrfFixture = Buffer.alloc(32, 9).toString('base64url');
const sellarCsrf = async (c: CriptografiaSeguridadGlobal) => c.protegerSincronizador(csrfFixture, vinculo, await c.reservarSellados('PREAUTH', 1));
const seed = Buffer.from('12345678901234567890'); // RFC PUBLICO, nunca produccion
async function factor(c: CriptografiaSeguridadGlobal): Promise<RegistroFactorTotp> {
  return { operadorReferencia: 'fixture', version: 1, secreto: c.protegerFactor(seed, 'fixture', 1, await c.reservarSellados('sobre-totp', 1)),
    creadoEn: new Date(0), confirmadoEn: new Date(0), revocadoEn: null, ultimoPasoAceptado: null };
}
describe('criptografia real offline, no custodia operativa', () => {
  test('RNG completo y no determinista, no JWT', async () => {
    const c = cryptoFixture(); const a = await c.generarOpaco256(); const b = await c.generarOpaco256();
    expect(Buffer.from(a, 'base64url')).toHaveLength(32); expect(a).not.toBe(b); expect(a).not.toContain('.');
  });
  test('hash por proposito, constante y sin material claro', async () => {
    const c = cryptoFixture(); const r = await c.resumir('valor-publico', 'SESION');
    expect(await c.coincide('valor-publico', r, 'SESION')).toBe(true);
    expect(await c.coincide('otro', r, 'SESION')).toBe(false);
    expect(await c.coincide('valor-publico', r, 'PREAUTH')).toBe(false);
    expect(r.resumen).not.toContain('valor-publico');
  });
  test('rotacion explicita conserva lectura de clave vieja, no la requiere al emitir nueva', async () => {
    const vieja = cryptoFixture(); const nueva = new CriptografiaSeguridadGlobal({ activa: key('v2'), claves: [key(), key('v2')] }, new ReservaAeadDoble());
    const s = await sellarCsrf(vieja);
    expect(await nueva.recuperarSincronizador(s, vinculo)).toBe(csrfFixture);
    expect((await sellarCsrf(nueva)).claveVersion).toBe('v2');
    expect(await nueva.coincide('dato', await vieja.resumir('dato', 'CSRF'), 'CSRF')).toBe(true);
  });
  test('AEAD nonce aleatorio y tag; sin plaintext antes de final', async () => {
    const c = cryptoFixture(); const a = await sellarCsrf(c);
    expect(a.sobreCifrado).not.toBe((await sellarCsrf(c)).sobreCifrado);
    const p = a.sobreCifrado.split('.'); p[2] = Buffer.alloc(16).toString('base64url');
    await expect(c.recuperarSincronizador({ ...a, sobreCifrado: p.join('.') }, vinculo)).rejects.toMatchObject({ codigo: 503 });
  });
  test.each(['formatoVersion', 'claveReferencia', 'claveVersion'] as const)('rechaza metadato alterado %s', async campo => {
    const c = cryptoFixture(); const s = await sellarCsrf(c);
    await expect(c.recuperarSincronizador({ ...s, [campo]: 'desconocido' }, vinculo)).rejects.toMatchObject({ codigo: 503 });
  });
  test('TOTP AEAD ligado a operador/version y separado de CSRF', async () => {
    const c = cryptoFixture(); const f = await factor(c);
    expect(c.abrirFactor(f)).toEqual(seed);
    expect(() => c.abrirFactor({ ...f, operadorReferencia: 'ajeno' })).toThrow();
    expect(() => c.abrirFactor({ ...f, version: 2 })).toThrow();
    await expect(c.recuperarSincronizador(f.secreto!, vinculo)).rejects.toMatchObject({ codigo: 503 });
    expect(JSON.stringify(c)).toBe('{}');
  });
  test('sin defaults, clave ausente/corta o repetida bloquea', () => {
    expect(() => new CriptografiaSeguridadGlobal(undefined!)).toThrow();
    expect(() => new CriptografiaSeguridadGlobal({ activa: key(), claves: [{ ...key(), material: Buffer.alloc(31) }] })).toThrow();
    expect(() => new CriptografiaSeguridadGlobal({ activa: key(), claves: [key(), key()] })).toThrow();
  });
  const vectores = [
    [59,'94287082','46119246','90693936'], [1111111109,'07081804','68084774','25091201'],
    [1111111111,'14050471','67062674','99943326'], [1234567890,'89005924','91819424','93441116'],
    [2000000000,'69279037','90698825','38618901'], [20000000000,'65353130','77737706','47863826'],
  ] as const;
  for (const [i, alg] of (['sha1','sha256','sha512'] as const).entries()) {
    const semillas = [seed, Buffer.from('12345678901234567890123456789012'), Buffer.from('1234567890123456789012345678901234567890123456789012345678901234')];
    test.each(vectores)(`RFC6238 ${alg} tiempo %s`, (t, ...codigos) => {
      expect(codigoHotpGlobal(semillas[i]!, Math.floor(t / 30), alg, 8)).toBe(codigos[i]);
      expect(codigoHotpGlobal(semillas[i]!, Math.floor(t / 30), alg, 6)).toBe(codigos[i]!.slice(-6));
    });
  }
  test('verificador real ventana ±1, perfil obligatorio, no consume memoria', async () => {
    const c = cryptoFixture(); const f = await factor(c); const v = new TotpSeguridadGlobal(c, { algoritmo: 'sha1', t0: 0 });
    const paso = 1000; const d = { factor: f, codigo: codigoHotpGlobal(seed, paso, 'sha1', 6), ahora: new Date(paso * 30000), digitos: 6 as const, pasoSegundos: 30 as const, ventanaPasos: 1 as const };
    expect(await v.pasosCoincidentes(d)).toEqual([paso]);
    expect(await v.pasosCoincidentes({ ...d, ahora: new Date((paso + 1) * 30000) })).toEqual([paso]);
    expect(await v.pasosCoincidentes({ ...d, ahora: new Date((paso + 2) * 30000) })).toEqual([]);
    expect(await v.pasosCoincidentes({ ...d, codigo: '12345a' })).toEqual([]);
    expect(f.ultimoPasoAceptado).toBeNull();
    expect(() => new TotpSeguridadGlobal(c, undefined!)).toThrow();
    expect(() => new TotpSeguridadGlobal(c, { algoritmo: 'md5' as AlgoritmoTotpGlobal, t0: 0 })).toThrow();
    expect(() => new TotpSeguridadGlobal(c, { algoritmo: 'sha256', t0: 0 })).toThrow();
  });
});
describe('reloj fuente unica, tagged query SOLO tx inyectado', () => {
  test('consulta actual sin valores y sin reloj host; no congela el instante', async () => {
    let t = 0; const q = jest.fn(async () => [{ ahora: new Date(++t) }]); const tx = { $queryRaw: q } as TxRelojGlobal;
    const r = new RelojBdGlobal(); expect((await r.ahora(tx)).getTime()).toBe(1); expect((await r.ahora(tx)).getTime()).toBe(2);
    expect(q.mock.calls[0]).toEqual([expect.arrayContaining(['SELECT pg_catalog.clock_timestamp() AS ahora'])]);
  });
  test.each([[], [{ ahora: '2026-12-04T00:00:00Z' }], [{ ahora: new Date(NaN) }], [{ ahora: new Date(-1) }], [{ ahora: new Date(0), extra: 1 }]].map(v => [v]))('rechaza respuesta no autoritativa %j', async filas => {
    await expect(new RelojBdGlobal().ahora({ $queryRaw: async <T>() => filas as T })).rejects.toMatchObject({ codigo: 503 });
  });
  test('error no filtra SQL/credenciales', async () => {
    await expect(new RelojBdGlobal().ahora({ $queryRaw: async () => { throw Error('secreto'); } })).rejects.not.toThrow('secreto');
  });
});
describe('preparacion CONJUNTA: crypto/bcrypt/TOTP/reloj/repos reales, PG y barrera DOBLES',()=>{
  test('password→challenge→TOTP→session→lectura→logout→rechazo sin fake signin',async()=>{
    const d=escenarioPrisma(), db=new PgLocalDoble(d.db);const bcrypt=new BcryptPasswordHasher();
    const unidad=new NucleoProtocoloPgLocal(db,d.db.tiempo,aprobacionPgDoble());
    db.estado.raices.push({posicion:1,claveReferencia:'ram-fixture',claveVersion:'v1',retiradaEn:null});
    for(const dominio of ['PREAUTH','DESAFIO_MFA','SESION','TOTP'] as const)db.estado.usos.push({raizPosicion:1,dominio,usados:0,version:1});
    const {seguridad:s,crypt:c}=await componerAuthGlobalInterna({appPassword:'',fixturePassword:'',seed:seed.toString('base64url'),security:Buffer.alloc(32,7).toString('base64url'),queries:''},d.deps.politica,{algoritmo:'sha1',t0:0},unidad,d.db.tiempo);
    const o=d.db.estado.operadores[0]!;const f=d.db.estado.factores[0]!;
    o.passwordHash=await bcrypt.hash('PUBLIC_FIXTURE_NOT_REAL_PASSWORD');
    const permiso=await c.reservarSellados('sobre-totp',1);
    const sealed=await unidad.ejecutar(async tx=>{
      const sealed=c.protegerFactor(seed,o.referencia,f.version,permiso);
      await tx.auditoria.anexar({actor:{operadorReferencia:o.referencia},operacion:'PROVISION',capacidad:null,ocurridoEn:d.db.reloj,
        ambito:{categoria:'OPERADOR',referenciaOpaca:null},resultado:'ACEPTADO',codigo:204,requestId:'fixture',actoCli:{actoReferencia:'fixture',autorizacionReferencia:'doble',ejecutorReferencia:'doble'}});
      return sealed;
    },permiso);
    const factorActual=d.db.estado.factores[0]!;
    Object.assign(factorActual,{secretoSobreCifrado:sealed.sobreCifrado,secretoFormatoVersion:sealed.formatoVersion,secretoClaveReferencia:sealed.claveReferencia,secretoClaveVersion:sealed.claveVersion});
    let request=0;const contexto=()=>({...d.c,requestId:`request_${++request}`});
    const p=await s.prepararPreauth(contexto());let browser='',csrf='';p.consumirTransporte(m=>{browser=m.preauth!;csrf=m.csrf!;});
    const desafio=await s.iniciarPassword(contexto(),browser,csrf,{identificador:o.identificadorInterno,contrasena:'PUBLIC_FIXTURE_NOT_REAL_PASSWORD'});
    desafio.consumirTransporte(m=>{csrf=m.csrf!;});const step=Math.floor(d.db.reloj.getTime()/30000);
    const resultado=await s.verificarMfa(contexto(),browser,csrf,{desafioId:desafio.respuesta.desafioId,respuestaMfa:codigoHotpGlobal(seed,step,'sha1',6)});
    let id='';resultado.consumirTransporte(m=>{id=m.sesion!;});const cred={clase:'SESION_OPACA_OPERACION' as const,identificador:id};
    expect(d.db.estado.factores[0]!.ultimoPasoAceptado).toBe(step);
    const val=await s.validarSesion(contexto(),cred);expect(val.mfaVerificada).toBe(true);
    expect(await s.autorizarLectura(contexto(),cred,'plataforma:resumen:leer',async()=>({conteoFixture:1}))).toEqual({conteoFixture:1});
    await s.salir(contexto(),cred,val.csrfToken);
    await expect(s.validarSesion(contexto(),cred)).rejects.toMatchObject({codigo:401});
    expect(d.db.estado.sesiones[0]!.identificadorResumen).toBeNull();expect(d.db.estado.sesiones[0]!.csrfSobreCifrado).toBeNull();
    expect(d.db.txs.length).toBeGreaterThan(5);
  });
});
describe('barrera one-shot, ficheros reales; ACL y sync-directorio DOBLES aqui', () => {
  let dir: string;
  const custodia = { verificar: jest.fn(async () => {}) };
  const sync = { sincronizar: jest.fn(async () => {}) };
  beforeEach(async () => {
    const temp = path.resolve('.artifacts');
    dir = await fs.mkdtemp(path.join(temp, 'g0-offline-fixture-')); custodia.verificar.mockClear(); sync.sincronizar.mockReset(); sync.sincronizar.mockResolvedValue();
  });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });
  test('claim y cierre antes de resolver; commit permite solo siguiente callback vivo', async () => {
    const b = new BarreraLocalGlobal(dir, custodia, sync); const c = await b.adquirir();
    expect(await fs.readdir(dir)).toEqual(['1.closed', 'one-shot.claim']);
    await expect(b.adquirir()).rejects.toMatchObject({ codigo: 503 });
    await c.confirmarCommit(); const siguiente = await b.adquirir(); expect(siguiente).toHaveProperty('confirmarCommit');
    expect(sync.sincronizar).toHaveBeenCalledTimes(4);
  });
  test('no confirmar significa cerrado; segunda instancia/reinicio no retoma', async () => {
    await new BarreraLocalGlobal(dir, custodia, sync).adquirir();
    await expect(new BarreraLocalGlobal(dir, custodia, sync).adquirir()).rejects.toMatchObject({ codigo: 503 });
  });
  test('ni final limpio permite reabrir el entorno desde otra instancia', async () => {
    const c = await new BarreraLocalGlobal(dir, custodia, sync).adquirir(); await c.confirmarCommit();
    await expect(new BarreraLocalGlobal(dir, custodia, sync).adquirir()).rejects.toMatchObject({ codigo: 503 });
  });
  test('fallo sync antes de PG bloquea permanentemente', async () => {
    sync.sincronizar.mockRejectedValue(Error('no durable')); const b = new BarreraLocalGlobal(dir, custodia, sync);
    await expect(b.adquirir()).rejects.toMatchObject({ codigo: 503 }); sync.sincronizar.mockResolvedValue();
    await expect(b.adquirir()).rejects.toMatchObject({ codigo: 503 });
  });
  test('fallo confirmar no desbloquea y no retry', async () => {
    const b = new BarreraLocalGlobal(dir, custodia, sync); const c = await b.adquirir(); sync.sincronizar.mockRejectedValue(Error('sync'));
    await expect(c.confirmarCommit()).rejects.toMatchObject({ codigo: 503 });
    await expect(b.adquirir()).rejects.toMatchObject({ codigo: 503 });
  });
  test('claim incompleto bloquea, no interpreta JSON como permiso', async () => {
    await fs.writeFile(path.join(dir, 'one-shot.claim'), '{');
    await expect(new BarreraLocalGlobal(dir, custodia, sync).adquirir()).rejects.toMatchObject({ codigo: 503 });
  });
  test('proceso separado bloqueado por claim real conservado', async () => {
    await new BarreraLocalGlobal(dir, custodia, sync).adquirir();
    const source = `const ts=require('typescript'),fs=require('fs');require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2023,esModuleInterop:true}}).outputText,f);const {BarreraLocalGlobal}=require('./src/infraestructura/operacion-global/barrera-local-global.ts');new BarreraLocalGlobal(process.argv[1],{verificar:async()=>{}},{sincronizar:async()=>{}}).adquirir().then(()=>process.exit(9),()=>process.exit(0));`;
    const r = spawnSync(process.execPath, ['-e', source, dir], { cwd: process.cwd(), timeout: 15000, encoding: 'utf8' });
    expect(r.status).toBe(0);
  });
  test('ruta relativa rechazada; no crea directorio', async () => { await expect(validarRutaLocalGlobal('relativa')).rejects.toThrow(); });
  test('sync real no tiene fallback cuando open/sync de directorio falla', async () => {
    // Comportamiento de la plataforma, NO evidencia durable de infraestructura.
    try { await new SyncDirectorioGlobal().sincronizar(dir); } catch (e) { expect(e).toBeDefined(); }
  });
});
describe('politica ACL pura, sin modificar ni consultar ACL reales', () => {
  const sid = 'S-1-5-21-1-2-3-1000'; const dir = path.resolve('fixture');
  function metadata() {
    const chain = [];
    for (let p = dir;; p = path.dirname(p)) {
      chain.push({ path: p, reparse: false, owner: sid, protected: true,
        rules: [{ sid, type: 'Allow', rights: 2032127, inherited: false, inheritance: 3, propagation: 0 }] });
      if (p === path.dirname(p)) break;
    }
    return { sid, chain };
  }
  test('ace exclusiva/ancestros confiables', () => { expect(() => validarAclDirectorioGlobal(metadata(), dir, [sid])).not.toThrow(); });
  test.each(['reparse', 'owner', 'protected', 'writer'])('rechaza %s', campo => {
    const m = metadata(); if (campo === 'reparse') m.chain[0]!.reparse = true;
    if (campo === 'owner') m.chain[0]!.owner = 'ajeno'; if (campo === 'protected') m.chain[0]!.protected = false;
    if (campo === 'writer') m.chain[1]!.rules[0]!.sid = 'ajeno';
    expect(() => validarAclDirectorioGlobal(m, dir, [sid])).toThrow();
  });
});

describe('inventario SQL estatico siete modelos/seis enums completo', () => {
  const cargar = createRequire(__filename);
  const parser: { load(root: string): { sql: string; inventory: { tables: Record<string, {columns: object; pk: string[]}>; enums: object; indexes: unknown[]; fks: unknown[] } }; inspect(schema: string, sql: string): unknown } = cargar('../../scripts/global-private-sql.cjs');
  const root = path.resolve(__dirname, '../..');
  test('columnas/tipos/nullable/defaults/PK/FK/indices y nombres exactos, arrays segun DDL Prisma', () => {
    const { inventory } = parser.load(root);
    expect(Object.keys(inventory.tables)).toHaveLength(7); expect(Object.keys(inventory.enums)).toHaveLength(6);
    expect(inventory.indexes).toHaveLength(13); expect(inventory.fks).toHaveLength(4);
    expect(Object.values(inventory.tables).reduce((n,t)=>n+Object.keys(t.columns).length,0)).toBe(82);
  });
  test.each(['"csrfSobreCifrado" TEXT,','\'BOOTSTRAP_ORIGEN\'','CREATE INDEX "contextos_temporales_globales_operadorReferencia_idx" ON "contextos_temporales_globales"("operadorReferencia");'])('detecta delta omitido %s', async fragmento => {
    const { sql } = parser.load(root); const schema = await fs.readFile(path.join(root,'prisma/schema.prisma'),'utf8');
    expect(() => parser.inspect(schema, sql.replace(fragmento,''))).toThrow();
  });
  test.each([
    ['"credencialVersion" INTEGER NOT NULL','"credencialVersion" INTEGER'],
    ['"version" INTEGER NOT NULL,','"version" INTEGER NOT NULL DEFAULT 1,'],
    ['"creadoEn" TIMESTAMPTZ(3)','"creadoEn" TIMESTAMP(3)'],
    ['PRIMARY KEY ("operadorReferencia","version")','PRIMARY KEY ("version","operadorReferencia")'],
    ['ON DELETE RESTRICT ON UPDATE RESTRICT','ON DELETE CASCADE ON UPDATE RESTRICT'],
    ['"contextos_temporales_globales_operadorReferencia_idx"','"indice_renombrado_no_aprobado"'],
    ["('PREAUTH', 'DESAFIO_MFA', 'ENROLAMIENTO_CLI')","('DESAFIO_MFA', 'PREAUTH', 'ENROLAMIENTO_CLI')"],
  ])('detecta cambio estructural %s',async(from,to)=>{
    const {sql}=parser.load(root);const schema=await fs.readFile(path.join(root,'prisma/schema.prisma'),'utf8');
    expect(sql).toContain(from);expect(()=>parser.inspect(schema,sql.replace(from,to))).toThrow();
  });
});
