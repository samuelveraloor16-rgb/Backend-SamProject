import crypto = require('node:crypto');
import type { PrismaClient } from '../../.artifacts/operacion-global-prisma/client';
import { ConsultasGlobales } from '../../src/aplicacion/operacion-global/consultas-operacion-global';
import type { AnilloClavesConsultasGlobal } from '../../src/dominio/puertos/claves-consultas-global.port';
import type { AutorizacionConsultasGlobal, EstadoCursorGlobal, VinculoLecturaGlobal } from '../../src/dominio/puertos/consultas-operacion-global.port';
import { ProteccionConsultasGlobal } from '../../src/infraestructura/operacion-global/proteccion-consultas-global';
import { PrismaConsultasOperacionGlobal } from '../../src/infraestructura/operacion-global/prisma-consultas-operacion-global';
import { doblesConsultas, fechaCorte, usuarioFila } from './dobles-consultas-global';

// Material artificial SOLO en memoria/Jest; no credenciales/tokens reales.
const anillo = (activa = 'fixture-A'): AnilloClavesConsultasGlobal => ({ activa, claves: [
  { id: 'fixture-A', material: Buffer.alloc(32, 0x41) }, { id: 'fixture-B', material: Buffer.alloc(32, 0x42) },
] });
const estado = (): EstadoCursorGlobal => ({
  vinculo: { operadorReferencia: 'operador-SINTETICO', sesionReferencia: 'contexto-SINTETICO-no-cookie' },
  capacidad: 'plataforma:usuarios:leer-mascarado', ruta: '/api/v1/operacion/usuarios',
  filtros: { referencia: null, esPersonal: null }, limite: 2, corte: new Date(fechaCorte), emitidoEn: new Date(fechaCorte),
  posicion: { creadoEn: new Date('2026-12-01T00:00:00Z'), id: 'id-PRIVADO-SINTETICO' },
});
const valores = () => {
  const c = estado();
  return [1, 'global-stock-v1', 'creadoEn:asc,id:asc', c.vinculo.operadorReferencia, c.vinculo.sesionReferencia,
    c.capacidad, c.ruta, null, null, 2, c.corte.getTime(), c.emitidoEn.getTime(), c.posicion.creadoEn.getTime(), c.posicion.id];
};
/** Emisor de payloads adversos autenticados SOLO TEST: permite probar validación
 * semántica/canónica después de AES real, sin exponer hooks del adaptador. */
function cifrarFixture(plano: string | Buffer, p = 'cursor', prefijo = 'gq1') {
  const kid = 'fixture-A';
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.alloc(32, 0x41), 'samproject/operacion/consultas/v1', `${kid}/${p}`, 32));
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
  c.setAAD(Buffer.from(`samproject/operacion/consultas/${prefijo}/${kid}/${p}`, 'ascii'));
  const bytes = Buffer.concat([c.update(Buffer.from(plano)), c.final()]);
  return [prefijo, kid, nonce.toString('base64url'), bytes.toString('base64url'), c.getAuthTag().toString('base64url')].join('.');
}
function cambiarParte(token: string, i: number, transformar: (s: string) => string) {
  const partes = token.split('.'); partes[i] = transformar(partes[i]!); return partes.join('.');
}
function alterarBytes(s: string) {
  const b = Buffer.from(s, 'base64url'); b[0] = b[0]! ^ 1; return b.toString('base64url');
}

function escenarioReal() {
  const d = doblesConsultas();
  const proteccion = new ProteccionConsultasGlobal(anillo());
  let vinculo: VinculoLecturaGlobal | null = estado().vinculo;
  // Doble EXCLUSIVO TEST de autoridad ya resuelta; no implementa auth/diario/MFA.
  const autorizacion: AutorizacionConsultasGlobal = { conLecturaAutorizada: jest.fn(async (_capacidad, _categoria, leer) => leer(vinculo!)) };
  const consultas = new PrismaConsultasOperacionGlobal(d.cliente as unknown as Pick<PrismaClient, '$transaction'>, d.reloj, proteccion);
  const casos = new ConsultasGlobales({ autorizacion, consultas, cursor: proteccion, minimizacion: proteccion });
  return { ...d, proteccion, casos, autorizacion, contexto: (v: VinculoLecturaGlobal | null) => { vinculo = v; } };
}

describe('Protección real de consultas globales — AEAD/keyring aislados', () => {
  afterEach(() => jest.restoreAllMocks());

  it('roundtrip autenticado opaco, nonce96/tag128, salida allowlist y aleatoriedad', async () => {
    const p = new ProteccionConsultasGlobal(anillo());
    const c = estado();
    const token = await p.sellar(c);
    expect(await p.abrir(token)).toEqual(c);
    const partes = token.split('.');
    expect(partes.slice(0, 2)).toEqual(['gq1', 'fixture-A']);
    expect(Buffer.from(partes[2]!, 'base64url')).toHaveLength(12);
    expect(Buffer.from(partes[4]!, 'base64url')).toHaveLength(16);
    expect(await p.sellar(c)).not.toBe(token);
    expect(token).not.toMatch(/PRIVADO|SINTETICO|operador|contexto|creadoEn/);
    expect(Buffer.from(partes[3]!, 'base64url').toString('utf8')).not.toMatch(/PRIVADO|SINTETICO|operador|contexto|creadoEn/);
    expect(JSON.stringify(p)).toBe('{}');
  });

  it.each([2, 3, 4])('alteración de nonce/ciphertext/tag (parte%s) rechazada', async i => {
    const p = new ProteccionConsultasGlobal(anillo());
    expect(await p.abrir(cambiarParte(await p.sellar(estado()), i, alterarBytes))).toBeNull();
  });

  it.each(['fixture-B', 'no-autorizada', '../key', '', 'x'.repeat(33)])('keyId modificado %s no se admite', async kid => {
    const p = new ProteccionConsultasGlobal(anillo());
    expect(await p.abrir(cambiarParte(await p.sellar(estado()), 1, () => kid))).toBeNull();
  });

  it.each([
    '', 'a'.repeat(4097), 'gq2.a.b.c.d', '{"alg":"none"}', 'gq1.fixture-A.a.b.c.extra',
  ])('formato/tamaño/algoritmo/version no confiables: %s', async token => {
    expect(await new ProteccionConsultasGlobal(anillo()).abrir(token)).toBeNull();
  });

  it.each([
    [0, () => 'gq2'], [2, (s: string) => `${s}=`], [2, () => Buffer.alloc(11).toString('base64url')],
    [3, () => '*'], [4, () => Buffer.alloc(15).toString('base64url')], [4, (s: string) => `${s}=`],
  ] as const)('encoding y longitudes estrictos, parte%s', async (i, fn) => {
    const p = new ProteccionConsultasGlobal(anillo());
    expect(await p.abrir(cambiarParte(await p.sellar(estado()), i, fn))).toBeNull();
  });

  it.each([
    [0, 2], [1, 'global-stock-v2'], [2, 'id:desc'], [3, ''], [4, 'x'.repeat(129)],
    [5, 'plataforma:resumen:leer'], [6, '/api/v1/operacion/proyectos'], [7, {}], [8, false],
    [9, 101], [9, '2'], [9, 1.5], [10, -1], [10, fechaCorte.getTime() + 1], [11, null],
    [12, fechaCorte.getTime() + 1], [13, ''], [13, 'x'.repeat(129)], [13, '\u0000privado'],
  ])('payload autenticado semánticamente inválido, posición%s', async (i, valor) => {
    const v = valores(); v[i as number] = valor as never;
    expect(await new ProteccionConsultasGlobal(anillo()).abrir(cifrarFixture(JSON.stringify(v)))).toBeNull();
  });

  it.each([
    () => ` ${JSON.stringify(valores())}`, () => JSON.stringify([...valores(), 'extra']),
    () => JSON.stringify({ ...valores(), algoritmo: 'none' }), () => '[1,',
    () => JSON.stringify(valores()).replace('[1,', '[1.0,'),
    () => JSON.stringify(valores()).replace('id-PRIVADO', '\\u0069d-PRIVADO'),
  ])('rechaza JSON no canónico, extra o malformado aun autenticado', async plano => {
    expect(await new ProteccionConsultasGlobal(anillo()).abrir(cifrarFixture(plano()))).toBeNull();
  });

  it('acota JSON antes de parsear y rechaza UTF8 no válido', async () => {
    const p = new ProteccionConsultasGlobal(anillo());
    const parse = jest.spyOn(JSON, 'parse');
    expect(await p.abrir(cifrarFixture('x'.repeat(3001)))).toBeNull();
    expect(await p.abrir(cifrarFixture(Buffer.from([0xc0, 0xaf])))).toBeNull();
    expect(parse).not.toHaveBeenCalled();
  });

  it('rotación: escribe activa, lee allowlist, retirada invalida, entrada copiada', async () => {
    const a = anillo();
    const p = new ProteccionConsultasGlobal(a);
    const viejo = await p.sellar(estado());
    const rotada = new ProteccionConsultasGlobal(anillo('fixture-B'));
    expect(await rotada.abrir(viejo)).toEqual(estado());
    expect((await rotada.sellar(estado())).split('.')[1]).toBe('fixture-B');
    const retirada = new ProteccionConsultasGlobal({ activa: 'fixture-B', claves: [anillo().claves[1]!] });
    expect(await retirada.abrir(viejo)).toBeNull();
    a.claves[0]!.material.fill(0);
    expect(await p.abrir(viejo)).toEqual(estado());
  });

  it.each([
    undefined, {}, { activa: 'x', claves: [] }, { activa: 'ausente', claves: anillo().claves },
    { activa: 'fixture-A', claves: [{ id: 'fixture-A', material: Buffer.alloc(31) }] },
    { activa: 'fixture-A', claves: [anillo().claves[0], anillo().claves[0]] },
    { activa: 'fixture-A', claves: Array(9).fill(anillo().claves[0]) },
    { activa: 'fixture-A', claves: [{ id: '../x', material: Buffer.alloc(32) }] },
  ])('sin keyring válido falla cerrado sin secreto: %j', entrada => {
    let error: unknown;
    try { new ProteccionConsultasGlobal(entrada as AnilloClavesConsultasGlobal); } catch (e) { error = e; }
    expect(error).toMatchObject({ codigo: 503 });
    expect(String(error)).toBe('ErrorSeguridadGlobal: Seguridad no verificable');
    expect(JSON.stringify(error)).not.toMatch(/material|fixture|claves/);
  });
});

describe('Referencias y minimización reales — sin identificadores públicos supuestos', () => {
  it('ref aleatorizada reversible exacta/indexable, entidades/propósitos separados', async () => {
    const p = new ProteccionConsultasGlobal(anillo());
    const id = 'id-interno-PRIVADO-no-publico';
    const u = await p.referencia('USUARIO', id);
    const s = await p.referencia('ESPACIO', id);
    expect(await p.idDesdeReferencia('USUARIO', u)).toBe(id);
    expect(await p.idDesdeReferencia('ESPACIO', s)).toBe(id);
    expect(await p.referencia('USUARIO', id)).not.toBe(u); // no determinismo prometido G0
    expect(await p.idDesdeReferencia('ESPACIO', u)).toBeNull();
    expect(await p.idDesdeReferencia('USUARIO', s)).toBeNull();
    expect(await p.abrir(u.replace(/^gr1/, 'gq1'))).toBeNull();
    expect(await p.idDesdeReferencia('USUARIO', (await p.sellar(estado())).replace(/^gq1/, 'gr1'))).toBeNull();
    expect(u).not.toContain(id);
    expect(Buffer.from(u.split('.')[3]!, 'base64url').toString()).not.toContain(id);
  });

  it('resolución independiente del proceso, ligada a clave; rotación/retirada explícitas', async () => {
    const p = new ProteccionConsultasGlobal(anillo());
    const ref = await p.referencia('USUARIO', 'id-sintetico-privado');
    expect(await new ProteccionConsultasGlobal(anillo()).idDesdeReferencia('USUARIO', ref)).toBe('id-sintetico-privado');
    expect(await new ProteccionConsultasGlobal(anillo('fixture-B')).idDesdeReferencia('USUARIO', ref)).toBe('id-sintetico-privado');
    const otraRaiz = new ProteccionConsultasGlobal({ activa: 'fixture-A', claves: [{ id: 'fixture-A', material: Buffer.alloc(32, 0x43) }] });
    expect(await otraRaiz.idDesdeReferencia('USUARIO', ref)).toBeNull();
    expect(await otraRaiz.abrir(await p.sellar(estado()))).toBeNull();
    const retirada = new ProteccionConsultasGlobal({ activa: 'fixture-B', claves: [anillo().claves[1]!] });
    expect(await retirada.idDesdeReferencia('USUARIO', ref)).toBeNull();
  });

  it.each(['id-interno-PRIVADO', 'cuid-no-publico', 'x'.repeat(1025), '', 'gr1.a.b.c.d'])('rawID/formato de referencia no autorizado: %s', async ref => {
    expect(await new ProteccionConsultasGlobal(anillo()).idDesdeReferencia('USUARIO', ref)).toBeNull();
  });

  it('referencias auténticas también validan esquema, categoría, tipos y canónico', async () => {
    const p = new ProteccionConsultasGlobal(anillo());
    for (const v of [[2, 'USUARIO', 'id'], [1, 'ESPACIO', 'id'], [1, 'USUARIO', {}], [1, 'USUARIO', 'id', 'extra']]) {
      expect(await p.idDesdeReferencia('USUARIO', cifrarFixture(JSON.stringify(v), 'USUARIO', 'gr1'))).toBeNull();
    }
    expect(await p.idDesdeReferencia('USUARIO', cifrarFixture(' [1,"USUARIO","id"]', 'USUARIO', 'gr1'))).toBeNull();
    const ref = await p.referencia('USUARIO', 'id');
    expect(await p.idDesdeReferencia('USUARIO', cambiarParte(ref, 3, alterarBytes))).toBeNull();
    expect(await p.idDesdeReferencia('USUARIO', cambiarParte(ref, 4, alterarBytes))).toBeNull();
  });

  it.each(['nombre.apellido@privado.invalid', 'a@b', 'MUY.LARGO+tag@SUB.PRIVADO.INVALID', 'é漢字@dominio.invalid', 'sin-arroba'])('máscara sin usuario/dominio/longitud para %s', async email => {
    const p = new ProteccionConsultasGlobal(anillo());
    expect(await p.emailMascarado(email)).toBe('***@***');
    expect(await p.emailMascarado(email)).not.toBe(email);
  });

  it.each(['', '***@***', 'x'.repeat(321), 'a\u0000@b'])('email inválido/colisión no expone original: %j', async email => {
    await expect(new ProteccionConsultasGlobal(anillo()).emailMascarado(email)).rejects.toMatchObject({ codigo: 503 });
  });
});

describe('Aplicación + Prisma doble con protección REAL, sin conectar servicios', () => {
  afterEach(() => jest.restoreAllMocks());

  it('página/cursor serializados no filtran PII/IDs/campos sensibles y filtro resuelve ID exacto', async () => {
    const d = escenarioReal();
    const privado = 'id-PRIVADO-solo-servidor';
    d.tx.usuario.findMany.mockResolvedValue([usuarioFila(privado), usuarioFila('otro-ID-PRIVADO')]);
    const log = jest.spyOn(console, 'log'); const errorLog = jest.spyOn(console, 'error'); const warn = jest.spyOn(console, 'warn');
    const pagina = await d.casos.listarUsuarios({ limite: 1 });
    expect(Object.keys(pagina.datos[0]!)).toEqual(['referencia', 'emailMascarado', 'totalEspacios']);
    expect(JSON.stringify(pagina)).not.toMatch(/PRIVADO|NO_EXPORTAR|sintetico.invalid|password|tokenVersion|resetToken|creadoEn|_count|nombre/);
    expect(log).not.toHaveBeenCalled(); expect(errorLog).not.toHaveBeenCalled(); expect(warn).not.toHaveBeenCalled();
    const ref = pagina.datos[0]!.referencia;
    d.tx.usuario.findMany.mockClear();
    await d.casos.listarUsuarios({ referencia: ref, limite: 1 });
    expect(d.tx.usuario.findMany.mock.calls[0]![0]).toMatchObject({ where: { id: privado }, take: 2,
      select: { id: true, creadoEn: true, email: true, _count: { select: { membresias: true } } } });
  });

  it.each(['operador', 'sesion', 'limite', 'filtro', 'ruta', 'contexto-perdido'] as const)('cursor real vinculado: %s rechazado antes de leer', async caso => {
    const d = escenarioReal();
    const p = await d.casos.listarUsuarios({ limite: 2 });
    d.tx.usuario.findMany.mockClear(); d.tx.espacioDeTrabajo.findMany.mockClear(); d.cliente.$transaction.mockClear();
    if (caso === 'operador') d.contexto({ ...estado().vinculo, operadorReferencia: 'otro-operador' });
    if (caso === 'sesion') d.contexto({ ...estado().vinculo, sesionReferencia: 'otra-sesion' });
    if (caso === 'contexto-perdido') d.contexto(null);
    const entrada = { limite: caso === 'limite' ? 1 : 2, cursor: p.meta.siguienteCursor,
      ...(caso === 'filtro' ? { referencia: await d.proteccion.referencia('USUARIO', 'a') } : {}) };
    await expect(caso === 'ruta' ? d.casos.listarEspacios(entrada) : d.casos.listarUsuarios(entrada)).rejects.toMatchObject({ codigo: caso === 'contexto-perdido' ? 503 : 400 });
    expect(d.tx.usuario.findMany).not.toHaveBeenCalled(); expect(d.tx.espacioDeTrabajo.findMany).not.toHaveBeenCalled();
    if (caso === 'contexto-perdido') expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it.each([-1, 899999, 900000, 900001])('vigencia real15min: diferencia %s, frontera >= exacta', async ms => {
    const d = escenarioReal();
    const p = await d.casos.listarUsuarios({ limite: 2 });
    d.tx.usuario.findMany.mockClear();
    d.reloj.ahora.mockResolvedValue(new Date(fechaCorte.getTime() + ms));
    if (ms >= 0 && ms < 900000) await expect(d.casos.listarUsuarios({ limite: 2, cursor: p.meta.siguienteCursor })).resolves.toHaveProperty('datos');
    else {
      await expect(d.casos.listarUsuarios({ limite: 2, cursor: p.meta.siguienteCursor })).rejects.toMatchObject({ codigo: 400 });
      expect(d.tx.usuario.findMany).not.toHaveBeenCalled();
    }
  });

  it('esPersonal, orden y grant/capacidad no se amplían por cursor real', async () => {
    const d = escenarioReal();
    const p = await d.casos.listarEspacios({ limite: 2, esPersonal: true });
    d.tx.espacioDeTrabajo.findMany.mockClear();
    await expect(d.casos.listarEspacios({ limite: 2, esPersonal: false, cursor: p.meta.siguienteCursor })).rejects.toMatchObject({ codigo: 400 });
    await expect(d.casos.listarEspacios({ limite: 2, esPersonal: true, orderBy: 'id:desc', cursor: p.meta.siguienteCursor })).rejects.toMatchObject({ codigo: 400 });
    expect(d.tx.espacioDeTrabajo.findMany).not.toHaveBeenCalled();
    // La autoridad real sigue siendo un puerto; el rechazo lo simula el doble.
    const rechazada: AutorizacionConsultasGlobal = { conLecturaAutorizada: jest.fn(async () => { throw new Error('autoridad-no-verificable'); }) };
    const casos = new ConsultasGlobales({ autorizacion: rechazada, consultas: d.consultas, cursor: d.proteccion, minimizacion: d.proteccion });
    d.cliente.$transaction.mockClear();
    await expect(casos.listarUsuarios({ limite: 2, cursor: p.meta.siguienteCursor })).rejects.toMatchObject({ codigo: 503 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it.each(['cursor-largo', 'referencia-larga', 'rawID', 'tamper'] as const)('%s falla antes de transacción', async caso => {
    const d = escenarioReal();
    const entrada = caso === 'cursor-largo' ? { cursor: 'x'.repeat(4097) }
      : caso === 'referencia-larga' ? { referencia: 'x'.repeat(1025) }
      : caso === 'rawID' ? { referencia: 'id-interno-no-autorizado' }
      : { cursor: cambiarParte(await d.proteccion.sellar(estado()), 4, alterarBytes) };
    const error = await d.casos.listarUsuarios(entrada).catch(e => e as Error);
    expect(error).toMatchObject({ codigo: 400 });
    expect(String(error)).not.toMatch(/interno|fixture|PRIVADO|material/);
    expect(JSON.stringify(error)).not.toMatch(/interno|fixture|PRIVADO|material/);
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it.each(['error', 'longitud'] as const)('RNG %s: fail-closed sanitizado antes de Prisma', async caso => {
    const d = escenarioReal();
    if (caso === 'error') jest.spyOn(crypto, 'randomBytes').mockImplementation(() => { throw new Error('NO_EXPORTAR-material-privado'); });
    else jest.spyOn(crypto, 'randomBytes').mockImplementation((() => Buffer.alloc(11)) as typeof crypto.randomBytes);
    const error = await d.casos.listarUsuarios().catch(e => e as Error);
    expect(error).toMatchObject({ codigo: 503 });
    expect(String(error)).not.toMatch(/NO_EXPORTAR|material|privado/);
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('AEAD no disponible: error sanitizado antes de Prisma, sin fallback', async () => {
    const d = escenarioReal();
    jest.spyOn(crypto, 'createCipheriv').mockImplementation(() => { throw new Error('NO_EXPORTAR-detalle-crypto'); });
    const error = await d.casos.listarUsuarios().catch(e => e as Error);
    expect(error).toMatchObject({ codigo: 503 });
    expect(String(error)).not.toMatch(/NO_EXPORTAR|crypto/);
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('fallo crypto posterior al preflight tampoco entrega página parcial', async () => {
    const d = escenarioReal();
    const rng = crypto.randomBytes;
    let llamadas = 0;
    jest.spyOn(crypto, 'randomBytes').mockImplementation(((n: number) => {
      if (++llamadas > 2) throw new Error('NO_EXPORTAR-RNG');
      return rng(n);
    }) as typeof crypto.randomBytes);
    await expect(d.casos.listarUsuarios({ limite: 1 })).rejects.toMatchObject({ codigo: 503 });
    expect(d.tx.usuario.findMany).toHaveBeenCalledTimes(1);
  });

  it('no clave suministrada: constructor falla antes de cualquier consulta', () => {
    const d = doblesConsultas();
    expect(() => new ProteccionConsultasGlobal(undefined as unknown as AnilloClavesConsultasGlobal)).toThrow('Seguridad no verificable');
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });
});
