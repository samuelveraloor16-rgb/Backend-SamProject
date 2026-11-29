import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { esDetalleAdjunto, esDetalleGeneral } from '../../dominio/historial/detalle';

export interface ContextoCambio {
  entidad: 'PROYECTO' | 'TAREA'; entidadId: string; espacioId: string;
  proyectoId: string; tareaId?: string; usuarioId: string;
  proyectoOrigenId?: string; proyectoDestinoId?: string;
}

/** Mismo journal/fence/versión que los escritores generales; sin nuevo historial. */
export async function appendAttachmentHistorial(tx: Prisma.TransactionClient,
  contexto: { id: string; espacioId: string; proyectoId: string; tareaId: string },
  usuarioId: string | null,
  accion: 'ADJUNTO_ACEPTADO' | 'ADJUNTO_LISTO' | 'ADJUNTO_ELIMINACION_SOLICITADA' | 'ADJUNTO_ELIMINADO_FISICAMENTE',
  metadata?: { mimeType: 'application/pdf' | 'image/png' | 'image/jpeg'; bytes: number }) {
  if (metadata && (!Number.isSafeInteger(metadata.bytes) || metadata.bytes < 1 || metadata.bytes > 5242880
    || !['application/pdf', 'image/png', 'image/jpeg'].includes(metadata.mimeType))) throw new Error('Detalle de historial inválido');
  const detalle = { adjuntoId: contexto.id, ...(metadata ?? {}) };
  if (![contexto.id, contexto.espacioId, contexto.proyectoId, contexto.tareaId].every(id => typeof id === 'string' && id.trim())
    || !esDetalleAdjunto(accion, detalle, contexto.id)) throw new Error('Detalle de historial inválido');
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(151613)`;
  await tx.$executeRaw`INSERT INTO registro_de_cambios
    (id,entidad,"entidadId",accion,detalle,"usuarioId","creadoEn","versionHistorial","actorTipo","espacioId","proyectoId","tareaId")
    VALUES (${randomUUID()},'ADJUNTO',${contexto.id},${accion},${JSON.stringify(detalle)}::jsonb,
      ${usuarioId},date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'),1,
      ${usuarioId === null ? 'SISTEMA' : 'USUARIO'},${contexto.espacioId},${contexto.proyectoId},${contexto.tareaId})`;
}
/** El único reloj es BD. El TransactionClient procede del escritor de negocio. */
export async function appendHistorial(tx: Prisma.TransactionClient, contexto: ContextoCambio, accion: string, detalle: Prisma.InputJsonObject = {}) {
  const movimiento = accion === 'MOVIDO' && contexto.entidad === 'TAREA'
    && contexto.proyectoOrigenId && contexto.proyectoDestinoId
    && contexto.proyectoOrigenId !== contexto.proyectoDestinoId && Object.keys(detalle).length === 0;
  if (!movimiento && !esDetalleGeneral(accion, detalle)) throw new Error('Detalle de historial inválido');
  const datos = movimiento ? { proyectoOrigenId: contexto.proyectoOrigenId!, proyectoDestinoId: contexto.proyectoDestinoId! } : detalle;
  // Fence corto exclusivamente BD: lector exclusivo espera commits de append;
  // escritores comparten fence y generan reloj DESPUÉS de adquirirlo.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(151613)`;
  // SQL parametrizado para no depender de un cliente generado previo a migración.
  await tx.$executeRaw`INSERT INTO "registro_de_cambios"
    ("id", "entidad", "entidadId", "accion", "detalle", "usuarioId", "creadoEn", "versionHistorial", "actorTipo", "espacioId", "proyectoId", "tareaId", "proyectoOrigenId", "proyectoDestinoId")
    VALUES (${randomUUID()}, ${contexto.entidad}, ${contexto.entidadId}, ${accion}, ${JSON.stringify(datos)}::jsonb,
      ${contexto.usuarioId}, date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'), 1, 'USUARIO',
      ${contexto.espacioId}, ${contexto.proyectoId}, ${contexto.tareaId ?? null}, ${contexto.proyectoOrigenId ?? null}, ${contexto.proyectoDestinoId ?? null})`;
}
