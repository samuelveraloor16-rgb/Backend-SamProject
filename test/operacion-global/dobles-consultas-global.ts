/** Exclusivos Jest: ni Prisma real, ni reloj/criptografía/máscaras de producto. */
import type { Prisma, PrismaClient } from '../../.artifacts/operacion-global-prisma/client';
import type { CursorConsultasGlobal, EstadoCursorGlobal, MinimizacionConsultasGlobal } from '../../src/dominio/puertos/consultas-operacion-global.port';
import { PrismaConsultasOperacionGlobal } from '../../src/infraestructura/operacion-global/prisma-consultas-operacion-global';

export const fechaCorte = new Date('2026-12-03T12:00:00.000Z');
const fechaFila = new Date('2026-12-01T00:00:00.000Z');
export const usuarioFila = (id: string) => ({ id, creadoEn: fechaFila, email: `${id}@sintetico.invalid`, _count: { membresias: 3 },
  // Un doble defectuoso devuelve de más: el mapper NO debe propagarlo.
  passwordHash: 'NO_EXPORTAR', tokenVersion: 123, nombre: 'NO_EXPORTAR', resetTokenHash: 'NO_EXPORTAR' });
export const espacioFila = (id: string, esPersonal = false) => ({ id, creadoEn: fechaFila, esPersonal, _count: { membresias: 4 }, nombre: 'NO_EXPORTAR' });

export function doblesConsultas() {
  const tx = {
    usuario: { count: jest.fn(async (_a: unknown) => 9), findMany: jest.fn(async (_a: unknown) => [usuarioFila('a'), usuarioFila('b'), usuarioFila('c')]) },
    espacioDeTrabajo: {
      groupBy: jest.fn(async (_a: unknown) => [{ esPersonal: true, _count: { _all: 2 } }, { esPersonal: false, _count: { _all: 3 } }]),
      findMany: jest.fn(async (_a: unknown) => [espacioFila('a'), espacioFila('b', true), espacioFila('c')]),
    },
    proyecto: { groupBy: jest.fn(async (_a: unknown): Promise<Array<{ archivado: boolean; esBandejaDeEntrada: boolean; espacioId: string; _count: { _all: number } }>> => [
      { archivado: false, esBandejaDeEntrada: false, espacioId: 'a', _count: { _all: 7 } },
      { archivado: true, esBandejaDeEntrada: false, espacioId: 'a', _count: { _all: 2 } },
      { archivado: false, esBandejaDeEntrada: true, espacioId: 'a', _count: { _all: 5 } },
      { archivado: true, esBandejaDeEntrada: true, espacioId: 'a', _count: { _all: 1 } },
    ]) },
    $queryRaw: jest.fn(), $executeRaw: jest.fn(), operadorGlobal: { findMany: jest.fn() }, tarea: { findMany: jest.fn() },
  };
  const cliente = { $transaction: jest.fn(async <T>(leer: (t: Prisma.TransactionClient) => Promise<T>, _opciones: unknown): Promise<T> => leer(tx as unknown as Prisma.TransactionClient)) };
  const reloj = { ahora: jest.fn(async (_tx: Prisma.TransactionClient) => new Date(fechaCorte)) };
  const minimizacion: jest.Mocked<MinimizacionConsultasGlobal> = {
    verificarDisponibilidad: jest.fn(async () => {}),
    referencia: jest.fn(async (categoria, id) => `ref-prueba-${categoria}-${id}`),
    idDesdeReferencia: jest.fn(async (categoria, ref) => ref.startsWith(`ref-prueba-${categoria}-`) ? ref.slice(`ref-prueba-${categoria}-`.length) : null),
    // Máscara sintética CONSTANTE para aislar reglas: no algoritmo ratificado.
    emailMascarado: jest.fn(async (_email) => '***@***'),
  };
  const almacenCursores = new Map<string, EstadoCursorGlobal>();
  // structuredClone de Node/Jest puede producir Date de otro realm. El contrato
  // del codec entrega Date de aplicación, igual que un decodificador real.
  const copiarCursor = (c: EstadoCursorGlobal): EstadoCursorGlobal => ({
    vinculo: { operadorReferencia: c.vinculo.operadorReferencia, sesionReferencia: c.vinculo.sesionReferencia },
    capacidad: c.capacidad, ruta: c.ruta, filtros: { referencia: c.filtros.referencia, esPersonal: c.filtros.esPersonal },
    limite: c.limite, corte: new Date(c.corte.getTime()), emitidoEn: new Date(c.emitidoEn.getTime()),
    posicion: { id: c.posicion.id, creadoEn: new Date(c.posicion.creadoEn.getTime()) },
  });
  const cursor: jest.Mocked<CursorConsultasGlobal> = {
    verificarDisponibilidad: jest.fn(async () => {}),
    abrir: jest.fn(async valor => { const c = almacenCursores.get(valor); return c ? copiarCursor(c) : null; }),
    sellar: jest.fn(async estado => {
      const opaco = `cursor-sintetico-${almacenCursores.size}`;
      almacenCursores.set(opaco, copiarCursor(estado));
      return opaco;
    }),
  };
  const consultas = new PrismaConsultasOperacionGlobal(cliente as unknown as Pick<PrismaClient, '$transaction'>, reloj, minimizacion);
  return { tx, cliente, reloj, minimizacion, cursor, almacenCursores, consultas };
}
