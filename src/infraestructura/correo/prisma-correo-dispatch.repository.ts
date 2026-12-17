import { randomUUID } from 'crypto';
import type { CorreoDispatchRepository, EvidenciaCorreoVerificado, ReservaCorreo, ResultadoCorreo } from '../../dominio/puertos/correo-eventos';
import type { PrismaService } from '../prisma/prisma.service';
import { finalizarIoCorreo, identidadCorreo, iniciarIoCorreo } from './prisma-correo-outbox';

export const VIGENCIA_CORREO_MS = 24 * 60 * 60 * 1000;

/** El borde de 24h es inclusivo. Instantes futuros y edades >24h son inválidos. */
export function dentroDeVigenciaCorreo(ocurridoEn: Date, ahora: Date): boolean {
  const edad = ahora.getTime() - ocurridoEn.getTime();
  return Number.isFinite(edad) && edad >= 0 && edad <= VIGENCIA_CORREO_MS;
}

export class PrismaCorreoDispatchRepository implements CorreoDispatchRepository {
  constructor(private readonly prisma: PrismaService) {}

  async recuperar(): Promise<void> {
    // Recuperación acotada; nunca convierte un EN_IO abandonado en reenviable.
    await this.prisma.$executeRaw`WITH vencidos AS (
      SELECT "digest" FROM "correo_outbox" WHERE "estado" = 'EN_IO'
        AND "leaseHasta" <= clock_timestamp() ORDER BY "leaseHasta" LIMIT 100 FOR UPDATE SKIP LOCKED
    ) UPDATE "correo_outbox" o SET "estado" = 'INCIERTO', "generacion" = NULL, "leaseHasta" = NULL
      FROM vencidos v WHERE o."digest" = v."digest"`;
  }

  async candidatos(): Promise<string[]> {
    const filas = await this.prisma.$queryRaw<{ digest: string }[]>`SELECT "digest" FROM "correo_outbox"
      WHERE "estado" = 'PENDIENTE' AND "proximoIntentoEn" <= clock_timestamp()
      ORDER BY "proximoIntentoEn", "digest" LIMIT 100`;
    return filas.map(f => f.digest);
  }

  async preparar(digest: string, evidencia: EvidenciaCorreoVerificado) {
    return this.prisma.$transaction(async tx => {
      // Lectura sin lock solo para localizar; luego proyecto→tarea como productores.
      const original = await tx.correoOutbox.findUnique({ where: { digest } });
      if (!original || original.estado !== 'PENDIENTE') return null;
      const ubicacion = await tx.tarea.findUnique({ where: { id: original.tareaId }, select: { proyectoId: true } });
      if (ubicacion) {
        await tx.$queryRaw`SELECT "id" FROM "proyectos" WHERE "id" = ${ubicacion.proyectoId} FOR SHARE`;
        await tx.$queryRaw`SELECT "id" FROM "tareas" WHERE "id" = ${original.tareaId} FOR SHARE`;
      }
      await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id" = ${original.usuarioId} FOR SHARE`;
      const locked = await tx.$queryRaw<{ digest: string }[]>`SELECT "digest" FROM "correo_outbox"
        WHERE "digest" = ${digest} AND "estado" = 'PENDIENTE'
          AND "proximoIntentoEn" <= clock_timestamp() FOR UPDATE SKIP LOCKED`;
      if (!locked.length) return null;
      const evento = await tx.correoOutbox.findUniqueOrThrow({ where: { digest } });
      const [{ ocurridoEn }] = await tx.$queryRaw<[{ ocurridoEn: Date }]>`SELECT "ocurridoEn" AT TIME ZONE 'UTC' AS "ocurridoEn"
        FROM "correo_outbox" WHERE "digest" = ${digest}`;
      // Prisma adapter-pg actual pierde offset en lecturas timestamptz con sesión
      // no UTC; no usar su fecha decodificada para vigencia o frontera.
      evento.ocurridoEn = ocurridoEn;
      const diferir = () => tx.$executeRaw`UPDATE "correo_outbox" SET "proximoIntentoEn" = clock_timestamp() + interval '1 minute' WHERE "digest" = ${digest}`;
      const descartar = () => tx.correoOutbox.update({ where: { digest }, data: { estado: 'FALLIDO' } });
      const tarea = await tx.tarea.findUnique({ where: { id: evento.tareaId }, include: { proyecto: true } });
      if (tarea && tarea.proyectoId !== ubicacion?.proyectoId) {
        // No se bloqueó el proyecto nuevo. Nunca autorizar con ubicación antigua.
        await diferir(); return null;
      }
      if (!tarea || tarea.proyecto.eliminadoEn || tarea.proyecto.archivado || evento.intentos >= 6) {
        await descartar(); return null;
      }
      const miembros = await tx.$queryRaw<{ usuarioId: string }[]>`SELECT "usuarioId" FROM "membresias"
        WHERE "espacioId" = ${tarea.proyecto.espacioId} AND "usuarioId" = ${evento.usuarioId} FOR SHARE`;
      const preferencias = await tx.$queryRaw<{ correo: boolean }[]>`SELECT "correo" FROM "preferencias_notificaciones"
        WHERE "usuarioId" = ${evento.usuarioId} AND "tipo"::text = ${evento.tipo} FOR SHARE`;
      const usuario = await tx.usuario.findUnique({ where: { id: evento.usuarioId }, select: { email: true } });
      if (!miembros.length || preferencias[0]?.correo !== true || !usuario) { await descartar(); return null; }
      if (evento.tipo === 'MENCION' || evento.tipo === 'COMENTARIO') {
        await tx.$queryRaw`SELECT "id" FROM "comentarios" WHERE "id" = ${evento.comentarioId} FOR SHARE`;
        const comentario = evento.comentarioId ? await tx.comentario.findUnique({
          where: { id: evento.comentarioId }, include: { menciones: { where: { usuarioId: evento.usuarioId } } },
        }) : null;
        if (!comentario || comentario.tareaId !== tarea.id || comentario.autorId === evento.usuarioId
          || (evento.tipo === 'MENCION' ? !comentario.menciones.length
            : tarea.responsableId !== evento.usuarioId || comentario.menciones.length > 0)) {
          await descartar(); return null;
        }
      } else if (tarea.responsableId !== evento.usuarioId) { await descartar(); return null; }
      const [{ ahora }] = await tx.$queryRaw<[{ ahora: Date }]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora`;
      const vencimiento = evento.tipo === 'TAREA_POR_VENCER' || evento.tipo === 'TAREA_VENCIDA';
      if (vencimiento) {
        const previa = evento.tipo === 'TAREA_POR_VENCER';
        const fecha = tarea.fechaLimite;
        const prefijo = previa ? 'venc24' : 'vencfin';
        if (!fecha || tarea.estado === 'HECHA'
          || evento.digest !== identidadCorreo({ claveUnica: `${prefijo}:${tarea.id}:${evento.usuarioId}:${fecha.toISOString()}`, usuarioId: evento.usuarioId })
          || evento.ocurridoEn.getTime() !== fecha.getTime() - (previa ? 86400000 : 0)
          || evento.ocurridoEn > ahora || (previa && fecha <= ahora)) { await descartar(); return null; }
      }
      // Todos los eventos caducan a las 24h inclusive. Para asignaciones y
      // comentarios, cualquier mutación posterior de la tarea (incluidas
      // reasignación A→B→A, finalización y reapertura) hace obsoleto el evento.
      // El propio UPDATE de asignación precede al ocurridoEn tomado del reloj BD.
      if (!dentroDeVigenciaCorreo(evento.ocurridoEn, ahora)
        || ((!vencimiento) && tarea.actualizadoEn > evento.ocurridoEn)) {
        await descartar(); return null;
      }
      // El usuario está bloqueado: evidencia corresponde a la dirección actual.
      // Ausencia/revocación de evidencia consume terminalmente esta intención:
      // habilitar o verificar después nunca libera correo histórico.
      if (!await evidencia.acredita(evento.usuarioId, usuario.email)) { await descartar(); return null; }
      const reserva = await iniciarIoCorreo(tx, digest, randomUUID());
      return reserva ? { ...reserva, direccion: usuario.email } : null;
    }, { timeout: 10000, maxWait: 5000 });
  }

  async finalizar(reserva: ReservaCorreo, resultado: ResultadoCorreo): Promise<void> {
    await this.prisma.$transaction(async tx => {
      await finalizarIoCorreo(tx, reserva, resultado);
    });
  }
}
