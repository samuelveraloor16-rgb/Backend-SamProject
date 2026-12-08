import { ConsultasGlobales, type DependenciasConsultasGlobal } from '../../src/aplicacion/operacion-global/consultas-operacion-global';
import type { AutorizacionConsultasGlobal, EstadoCursorGlobal } from '../../src/dominio/puertos/consultas-operacion-global.port';
import type { CredencialSesionGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { AutorizacionPrivadaConsultasGlobal } from '../../src/infraestructura/operacion-global/autorizacion-consultas-global';
import { doblesConsultas, fechaCorte, usuarioFila } from './dobles-consultas-global';
import { escenario } from './dobles-seguridad-global';

async function preparar() {
  const d = doblesConsultas();
  const seguridad = escenario();
  const login = await seguridad.login();
  const sesion = [...seguridad.unidad.estado.sesiones.values()][0]!;
  let credencial = login.credencial;
  // Adaptador privado real, todavía sobre unidad de seguridad/Prisma DOBLES.
  const autorizacion: AutorizacionConsultasGlobal = {
    conLecturaAutorizada: jest.fn((capacidad, categoria, leer) =>
      new AutorizacionPrivadaConsultasGlobal(seguridad.casos, seguridad.c, credencial).conLecturaAutorizada(capacidad, categoria, leer)),
  };
  const casos = new ConsultasGlobales({ autorizacion, consultas: d.consultas, cursor: d.cursor, minimizacion: d.minimizacion });
  return { ...d, casos, seguridad, sesion, autorizacion, cambiarCredencial: (c: CredencialSesionGlobal) => { credencial = c; } };
}
type Preparado = Awaited<ReturnType<typeof preparar>>;
const consultas = [
  { capacidad: 'plataforma:resumen:leer', categoria: 'PLATAFORMA', ejecutar: (d: Preparado) => d.casos.obtenerResumen() },
  { capacidad: 'plataforma:usuarios:leer-mascarado', categoria: 'USUARIO', ejecutar: (d: Preparado) => d.casos.listarUsuarios() },
  { capacidad: 'plataforma:espacios:leer-estructura', categoria: 'ESPACIO', ejecutar: (d: Preparado) => d.casos.listarEspacios() },
] as const;

describe('Consultas globales — aplicación y frontera de seguridad con DOBLES', () => {
  it.each(consultas)('exige $capacidad exactamente y confirma diario antes de entregar', async c => {
    const d = await preparar();
    await c.ejecutar(d);
    expect(d.autorizacion.conLecturaAutorizada).toHaveBeenCalledWith(c.capacidad, c.categoria, expect.any(Function));
    const evento = d.seguridad.unidad.estado.diario.at(-1)!;
    expect(evento).toMatchObject({ operacion: 'LECTURA', capacidad: c.capacidad, resultado: 'ACEPTADO', codigo: 200,
      actor: { operadorReferencia: 'operador-prueba' } });
    expect(JSON.stringify(evento)).not.toMatch(/email|sintetico.invalid|NO_EXPORTAR|cookie|password|csrf|cursor|datos|totales/);
    expect(d.sesion.ultimaActividadValidaEn).toEqual(fechaCorte); // GET no renueva
  });

  it.each(consultas)('capacidad $capacidad ausente:403 antes de TODA query Prisma', async c => {
    const d = await preparar();
    const grant = d.seguridad.unidad.estado.concesiones.get('operador-prueba')!;
    d.seguridad.unidad.estado.concesiones.set('operador-prueba', { ...grant, capacidades: grant.capacidades.filter(x => x !== c.capacidad) });
    await expect(c.ejecutar(d)).rejects.toMatchObject({ codigo: 403 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
    expect(d.seguridad.unidad.estado.diario.at(-1)).toMatchObject({ operacion: 'LECTURA', capacidad: c.capacidad, codigo: 403, resultado: 'RECHAZADO' });
  });

  it.each(['MFA', 'AUDIENCIA', 'REVOCACION', 'INACTIVIDAD', 'ABSOLUTA'] as const)('%s inválida:401, ninguna query de directorio', async caso => {
    const d = await preparar();
    const s = d.seguridad.unidad.estado.sesiones.get(d.sesion.referenciaInterna)!;
    if (caso === 'MFA') d.seguridad.unidad.estado.sesiones.set(s.referenciaInterna, { ...s, mfaVerificada: false } as unknown as typeof s);
    if (caso === 'AUDIENCIA') d.seguridad.unidad.estado.sesiones.set(s.referenciaInterna, { ...s, audiencia: 'movil' } as unknown as typeof s);
    if (caso === 'REVOCACION') d.seguridad.unidad.estado.sesiones.set(s.referenciaInterna, { ...s, revocadaEn: fechaCorte });
    if (caso === 'INACTIVIDAD') d.seguridad.unidad.avanzar(900000);
    if (caso === 'ABSOLUTA') {
      d.seguridad.unidad.avanzar(3600000);
      d.seguridad.unidad.estado.sesiones.set(s.referenciaInterna, { ...s, ultimaActividadValidaEn: d.seguridad.unidad.ahora });
    }
    await expect(d.casos.listarUsuarios()).rejects.toMatchObject({ codigo: 401 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('ADMIN workspace/JWT no es sesión operadora ni autoridad, aun con claims de capacidad', async () => {
    const d = await preparar();
    d.cambiarCredencial({ clase: 'JWT_MOVIL', identificador: 'jwt-comun', rol: 'ADMINISTRADOR', capacidades: ['plataforma:resumen:leer'] } as unknown as CredencialSesionGlobal);
    await expect(d.casos.obtenerResumen()).rejects.toMatchObject({ codigo: 401 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('autorización ausente o con error nunca llama Prisma; no default/fallback', async () => {
    const d = doblesConsultas();
    const deps = { consultas: d.consultas, cursor: d.cursor, minimizacion: d.minimizacion } as unknown as DependenciasConsultasGlobal;
    await expect(new ConsultasGlobales(deps).obtenerResumen()).rejects.toMatchObject({ codigo: 503 });
    const autorizacion: AutorizacionConsultasGlobal = { conLecturaAutorizada: async () => { throw new Error('SMTP/TOTP/password@privado.invalid'); } };
    const error = await new ConsultasGlobales({ ...deps, autorizacion }).listarEspacios().catch(e => e as Error);
    expect(error).toMatchObject({ codigo: 503 }); expect(String(error)).not.toMatch(/SMTP|TOTP|password|privado/);
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('auditoría caída después de leer NO entrega datos; también falla cerrado al auditar rechazo', async () => {
    const d = await preparar(); d.seguridad.unidad.fallarAuditoria = true;
    let entregado = false;
    await expect(d.casos.obtenerResumen().then(() => { entregado = true; })).rejects.toMatchObject({ codigo: 503 });
    expect(entregado).toBe(false); expect(d.tx.usuario.count).toHaveBeenCalledTimes(1);
    d.cliente.$transaction.mockClear();
    d.cambiarCredencial({ clase: 'SESION_OPACA_OPERACION', identificador: 'inexistente' });
    await expect(d.casos.listarUsuarios()).rejects.toMatchObject({ codigo: 503 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('revalidación tras consulta impide entregar si se revoca grant durante lectura', async () => {
    const d = await preparar();
    d.tx.usuario.findMany.mockImplementation(async () => {
      const g = d.seguridad.unidad.estado.concesiones.get('operador-prueba')!;
      d.seguridad.unidad.estado.concesiones.set(g.referencia, { ...g, revocadaEn: fechaCorte });
      return [usuarioFila('a')];
    });
    await expect(d.casos.listarUsuarios()).rejects.toMatchObject({ codigo: 401 });
    expect(d.tx.usuario.findMany).toHaveBeenCalledTimes(1);
    expect(d.seguridad.unidad.estado.diario.at(-1)).toMatchObject({ codigo: 401, resultado: 'RECHAZADO' });
  });

  it.each([
    { q: 'buscar' }, { email: 'x@privado.invalid' }, { nombre: 'x' }, { orderBy: 'email' }, { archivado: true },
    { capacidades: ['plataforma:resumen:leer'] }, { rol: 'ADMINISTRADOR' }, { limite: 0 }, { limite: 101 }, { limite: 1.5 },
    { limite: '20' }, { referencia: [] }, { referencia: '' }, { cursor: null }, { esPersonal: true },
  ])('usuarios rechaza extras/shape/límite sin query: %j', async entrada => {
    const d = await preparar();
    await expect(d.casos.listarUsuarios(entrada)).rejects.toMatchObject({ codigo: 400 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('sin entrada default20; booleanos de aplicación estrictos; resumen sin filtros', async () => {
    const d = await preparar();
    const p = await d.casos.listarUsuarios();
    expect(p.meta).toEqual({ limite: 20, siguienteCursor: null, asOf: fechaCorte.toISOString(), definicionVersion: 'global-stock-v1' });
    await expect(d.casos.listarEspacios({ esPersonal: 'false' })).rejects.toMatchObject({ codigo: 400 });
    await expect(d.casos.obtenerResumen({ limite: 20 })).rejects.toMatchObject({ codigo: 400 });
    expect(JSON.stringify(p)).not.toMatch(/password|token|nombre|creadoEn|_count|sintetico.invalid|NO_EXPORTAR/);
  });

  it('referencia exacta se decodifica sin barrer base; booleano true/false se aplica', async () => {
    const d = await preparar();
    await d.casos.listarEspacios({ referencia: 'ref-prueba-ESPACIO-a', esPersonal: false, limite: 1 });
    expect(d.minimizacion.idDesdeReferencia).toHaveBeenCalledWith('ESPACIO', 'ref-prueba-ESPACIO-a');
    expect(d.tx.espacioDeTrabajo.findMany.mock.calls[0]?.[0]).toMatchObject({ where: { id: 'a', esPersonal: false }, take: 2 });
    await d.casos.listarEspacios({ esPersonal: true });
    expect(d.tx.espacioDeTrabajo.findMany.mock.calls[1]?.[0]).toMatchObject({ where: { esPersonal: true } });
    d.cliente.$transaction.mockClear();
    await expect(d.casos.listarUsuarios({ referencia: 'no-es-referencia' })).rejects.toMatchObject({ codigo: 400 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
  });

  it('cursor opaco con corte estable y ancla último visible, nueva página reautoriza y no usa caché', async () => {
    const d = await preparar();
    const inicial = await d.casos.listarUsuarios({ limite: 2 });
    const cursor = inicial.meta.siguienteCursor!;
    expect(cursor).not.toMatch(/email|@|creadoEn|operador-prueba/);
    expect(d.cursor.sellar).toHaveBeenCalledWith(expect.objectContaining({
      capacidad: 'plataforma:usuarios:leer-mascarado', ruta: '/api/v1/operacion/usuarios', limite: 2,
      corte: fechaCorte, emitidoEn: fechaCorte, filtros: { referencia: null, esPersonal: null },
      posicion: { id: 'b', creadoEn: usuarioFila('b').creadoEn },
      vinculo: { operadorReferencia: 'operador-prueba', sesionReferencia: d.sesion.referenciaInterna },
    }));
    d.reloj.ahora.mockResolvedValue(new Date(fechaCorte.getTime() + 1));
    const segunda = await d.casos.listarUsuarios({ limite: 2, cursor });
    expect(segunda.meta.asOf).toEqual(inicial.meta.asOf);
    expect(d.autorizacion.conLecturaAutorizada).toHaveBeenCalledTimes(2);
    expect(d.tx.usuario.findMany).toHaveBeenCalledTimes(2);
    expect(d.tx.usuario.findMany.mock.calls[1]?.[0]).toMatchObject({ where: {
      creadoEn: { lte: fechaCorte }, OR: [{ creadoEn: { gt: usuarioFila('b').creadoEn } }, { creadoEn: usuarioFila('b').creadoEn, id: { gt: 'b' } }],
    } });
  });

  it('doble de motor aplica keyset: empates ordenados sin duplicar/saltar; ancla borrada y altas posteriores excluidas', async () => {
    const d = await preparar();
    let filas = ['d', 'b', 'a', 'c'].map(usuarioFila);
    filas.push({ ...usuarioFila('alta-posterior'), creadoEn: new Date(fechaCorte.getTime() + 1) });
    d.tx.usuario.findMany.mockImplementation(async entrada => {
      const a = entrada as { take: number; where: { creadoEn: { lte: Date }; OR?: [
        { creadoEn: { gt: Date } }, { creadoEn: Date; id: { gt: string } },
      ] } };
      const ancla = a.where.OR?.[1];
      return filas.filter(f => f.creadoEn <= a.where.creadoEn.lte && (!ancla || f.creadoEn > ancla.creadoEn
        || (f.creadoEn.getTime() === ancla.creadoEn.getTime() && f.id > ancla.id.gt)))
        .sort((x, y) => x.creadoEn.getTime() - y.creadoEn.getTime() || (x.id < y.id ? -1 : x.id === y.id ? 0 : 1)).slice(0, a.take);
    });
    const primera = await d.casos.listarUsuarios({ limite: 2 });
    expect(primera.datos.map(u => u.referencia)).toEqual(['ref-prueba-USUARIO-a', 'ref-prueba-USUARIO-b']);
    filas = filas.filter(f => f.id !== 'b'); // borrar el ancla no rompe continuación
    d.reloj.ahora.mockResolvedValue(new Date(fechaCorte.getTime() + 2));
    const segunda = await d.casos.listarUsuarios({ limite: 2, cursor: primera.meta.siguienteCursor });
    expect(segunda.datos.map(u => u.referencia)).toEqual(['ref-prueba-USUARIO-c', 'ref-prueba-USUARIO-d']);
    expect(segunda.meta.siguienteCursor).toBeNull();
    expect(segunda.meta.asOf).toBe(primera.meta.asOf);
  });

  it.each([
    ['operador', (c: EstadoCursorGlobal) => { (c.vinculo as { operadorReferencia: string }).operadorReferencia = 'otro'; }],
    ['sesion', (c: EstadoCursorGlobal) => { (c.vinculo as { sesionReferencia: string }).sesionReferencia = 'otra'; }],
    ['ruta', (c: EstadoCursorGlobal) => { (c as { ruta: string }).ruta = '/api/v1/operacion/espacios'; }],
    ['capacidad', (c: EstadoCursorGlobal) => { (c as { capacidad: string }).capacidad = 'plataforma:resumen:leer'; }],
    ['limite', (c: EstadoCursorGlobal) => { (c as { limite: number }).limite = 100; }],
    ['referencia', (c: EstadoCursorGlobal) => { (c.filtros as { referencia: string | null }).referencia = 'otra'; }],
    ['flag', (c: EstadoCursorGlobal) => { (c.filtros as { esPersonal: boolean | null }).esPersonal = false; }],
    ['corte-futuro', (c: EstadoCursorGlobal) => { (c as { corte: Date }).corte = new Date(fechaCorte.getTime() + 1); }],
    ['posicion-fuera-corte', (c: EstadoCursorGlobal) => { c.posicion.creadoEn = new Date(fechaCorte.getTime() + 1); }],
  ] as const)('cursor scope/integridad %s rechazado antes de findMany', async (_nombre, alterar) => {
    const d = await preparar(); const p = await d.casos.listarUsuarios({ limite: 2 });
    const token = p.meta.siguienteCursor!; alterar(d.almacenCursores.get(token)!);
    d.tx.usuario.findMany.mockClear();
    await expect(d.casos.listarUsuarios({ limite: 2, cursor: token })).rejects.toMatchObject({ codigo: 400 });
    expect(d.tx.usuario.findMany).not.toHaveBeenCalled();
  });

  it.each([899999, 900000])('cursor plazo15min exacto: ahora-emisión=%s', async ms => {
    const d = await preparar(); const p = await d.casos.listarUsuarios({ limite: 2 });
    d.reloj.ahora.mockResolvedValue(new Date(fechaCorte.getTime() + ms));
    d.tx.usuario.findMany.mockClear();
    if (ms < 900000) await expect(d.casos.listarUsuarios({ limite: 2, cursor: p.meta.siguienteCursor })).resolves.toHaveProperty('datos');
    else {
      await expect(d.casos.listarUsuarios({ limite: 2, cursor: p.meta.siguienteCursor })).rejects.toMatchObject({ codigo: 400 });
      expect(d.tx.usuario.findMany).not.toHaveBeenCalled();
    }
  });

  it('cursor manipulado/dependencia caída no accede a Prisma; gate no reabre solo', async () => {
    const d = await preparar();
    await expect(d.casos.listarUsuarios({ cursor: 'manipulado' })).rejects.toMatchObject({ codigo: 400 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
    d.cursor.abrir.mockRejectedValueOnce(new Error('clave-servidor-secreta'));
    await expect(d.casos.listarUsuarios({ cursor: 'x' })).rejects.toMatchObject({ codigo: 503 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled();
    await expect(d.casos.listarUsuarios({ limite: 2 })).rejects.toMatchObject({ codigo: 503 });
  });
  it('grant revocado impide abrir siguiente página en escenario independiente', async () => {
    const d = await preparar();
    const p = await d.casos.listarUsuarios({ limite: 2 });
    const g = d.seguridad.unidad.estado.concesiones.get('operador-prueba')!;
    d.seguridad.unidad.estado.concesiones.set(g.referencia, { ...g, revocadaEn: fechaCorte });
    d.cliente.$transaction.mockClear(); d.cursor.abrir.mockClear();
    await expect(d.casos.listarUsuarios({ limite: 2, cursor: p.meta.siguienteCursor })).rejects.toMatchObject({ codigo: 401 });
    expect(d.cliente.$transaction).not.toHaveBeenCalled(); expect(d.cursor.abrir).not.toHaveBeenCalled();
  });
});
