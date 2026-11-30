import { NotFoundException } from '@nestjs/common';
import { MetricasService } from '../metricas/metricas.service';
import { LecturaAsistenteNoDisponible, type AccesoResumenProyecto, type IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';

type TipoError = 'VALIDACION' | 'NO_AUTENTICADO' | 'NO_ENCONTRADO' | 'NO_PERMITIDO' | 'NO_DISPONIBLE' | 'INTERNO';
export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: { tipo: TipoError; mensaje: string } };
type MetricasOriginales = Awaited<ReturnType<MetricasService['obtener']>>;
export interface ResumenProyectoAsistente {
  proyectoId: string;
  calculadoEn: string;
  metricas: Omit<MetricasOriginales, 'calculadoEn'> & { calculadoEn: string };
  fechas: { fechaInicio: string | null; fechaFin: string | null };
  miembros: Array<{ id: string; nombre: string }>;
}
const mensajes: Record<TipoError, string> = {
  VALIDACION: 'Argumentos no válidos', NO_AUTENTICADO: 'Autenticación requerida',
  NO_ENCONTRADO: 'Recurso no encontrado', NO_PERMITIDO: 'Asistente desactivado',
  NO_DISPONIBLE: 'Servicio no disponible', INTERNO: 'No se pudo completar la solicitud',
};
export const fallo = (tipo: TipoError): Resultado<never> => ({ ok: false, error: { tipo, mensaje: mensajes[tipo] } });

/** Única operación interna RF25 autorizada. Sin controlador, registro de tools ni DI pública.
 * El contexto es un puerto de servidor, no una identidad suministrada al ejecutar. */
export class ObtenerResumenProyecto {
  constructor(private readonly metricas: MetricasService,
    private readonly identidad: IdentidadAsistente, private readonly acceso: AccesoResumenProyecto) {}

  async ejecutar(argumentos: unknown): Promise<Resultado<ResumenProyectoAsistente>> {
    try {
      if (!argumentos || typeof argumentos !== 'object' || Array.isArray(argumentos) ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(argumentos)) ||
        Reflect.ownKeys(argumentos).length !== 1 || !Object.hasOwn(argumentos, 'proyectoId')) return fallo('VALIDACION');
      const descriptor = Object.getOwnPropertyDescriptor(argumentos, 'proyectoId');
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) return fallo('VALIDACION');
      const proyectoId: unknown = descriptor.value;
      // ID opaco, no UUID ni nueva restricción CUID/longitud. Sin normalización silenciosa.
      if (typeof proyectoId !== 'string' || !proyectoId.trim()) return fallo('VALIDACION');
      const inicial = await this.identidad.verificarActual();
      if (!inicial) return fallo('NO_AUTENTICADO');
      const accesoInicial = await this.acceso.leerActual(proyectoId, inicial.usuarioId);
      if (!accesoInicial) return fallo('NO_ENCONTRADO');
      if (!accesoInicial.asistenteActivo) return fallo('NO_PERMITIDO');
      const resumen = await this.metricas.obtenerResumenAsistente(proyectoId, inicial.usuarioId);
      if (resumen.espacioId !== accesoInicial.espacioId) return fallo('NO_ENCONTRADO');
      const calculadoEn = resumen.metricas.calculadoEn.toISOString();
      const datos: ResumenProyectoAsistente = {
        proyectoId: resumen.metricas.proyectoId, calculadoEn,
        // Única transformación: serialización Fecha, sin reconstruir cifras RF22.
        metricas: { ...resumen.metricas, calculadoEn },
        fechas: { fechaInicio: resumen.fechas.fechaInicio === null ? null : resumen.fechas.fechaInicio.toISOString(),
          fechaFin: resumen.fechas.fechaFin === null ? null : resumen.fechas.fechaFin.toISOString() },
        miembros: resumen.miembros.map(({ id, nombre }) => ({ id, nombre })),
      };
      // Justo antes de liberar: NO releer desde RepeatableRead ni reensamblar datos.
      const final = await this.identidad.verificarActual();
      if (!final || final.usuarioId !== inicial.usuarioId) return fallo('NO_AUTENTICADO');
      const accesoFinal = await this.acceso.leerActual(proyectoId, final.usuarioId);
      if (!accesoFinal || accesoFinal.espacioId !== resumen.espacioId) return fallo('NO_ENCONTRADO');
      if (!accesoFinal.asistenteActivo) return fallo('NO_PERMITIDO');
      return { ok: true, datos };
    } catch (error) {
      if (error instanceof NotFoundException) return fallo('NO_ENCONTRADO');
      if (error instanceof LecturaAsistenteNoDisponible) return fallo('NO_DISPONIBLE');
      return fallo('INTERNO');
    }
  }
}
