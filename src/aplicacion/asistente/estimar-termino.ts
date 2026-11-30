import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { EstimacionIndisponiblePort } from '../../dominio/puertos/estimacion-indisponible.port';
import { LecturaAsistenteNoDisponible, type AccesoResumenProyecto, type IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { fallo, type Resultado } from './obtener-resumen-proyecto';

export interface EstimacionIndisponible {
  proyectoId: string; calculadoEn: string; tareasRestantes: number;
  estimacion: { disponible: false; motivo: 'COBERTURA_NO_ACREDITADA' };
}

/** 16F.1: consume el objeto RF22, sin contar ni predecir. Sin entrada pública/DI. */
export class EstimarTermino {
  constructor(private readonly fuente: EstimacionIndisponiblePort,
    private readonly identidad: IdentidadAsistente, private readonly acceso: AccesoResumenProyecto) {}

  async ejecutar(argumentos: unknown): Promise<Resultado<EstimacionIndisponible>> {
    try {
      if (!argumentos || typeof argumentos !== 'object' || Array.isArray(argumentos) ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(argumentos)) ||
        Reflect.ownKeys(argumentos).length !== 1 || !Object.hasOwn(argumentos, 'proyectoId')) return fallo('VALIDACION');
      const d = Object.getOwnPropertyDescriptor(argumentos, 'proyectoId');
      if (!d || !Object.hasOwn(d, 'value') || typeof d.value !== 'string' || !d.value.trim()) return fallo('VALIDACION');
      const proyectoId: string = d.value;
      const inicial = await this.identidad.verificarActual();
      if (!inicial) return fallo('NO_AUTENTICADO');
      const accesoInicial = await this.acceso.leerActual(proyectoId, inicial.usuarioId);
      if (!accesoInicial) return fallo('NO_ENCONTRADO');
      if (!accesoInicial.asistenteActivo) return fallo('NO_PERMITIDO');
      const lectura = await this.fuente.leer(proyectoId, inicial.usuarioId, accesoInicial.espacioId);
      if (!lectura || lectura.proyectoId !== proyectoId || lectura.espacioId !== accesoInicial.espacioId ||
        lectura.metricas.proyectoId !== proyectoId) return fallo('NO_ENCONTRADO');
      const m = lectura.metricas;
      if (!(m.calculadoEn instanceof Date) || !Number.isFinite(m.calculadoEn.getTime()) ||
        !Number.isSafeInteger(m.trabajoPendiente) || m.trabajoPendiente < 0 ||
        m.ritmo.disponible || m.ritmo.motivo !== 'COBERTURA_NO_ACREDITADA') throw new Error('Fuente incompatible');
      const datos: EstimacionIndisponible = { proyectoId: m.proyectoId,
        calculadoEn: m.calculadoEn.toISOString(), tareasRestantes: m.trabajoPendiente,
        estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } };
      const final = await this.identidad.verificarActual();
      if (!final || final.usuarioId !== inicial.usuarioId) return fallo('NO_AUTENTICADO');
      const accesoFinal = await this.acceso.leerActual(proyectoId, final.usuarioId);
      if (!accesoFinal || accesoFinal.espacioId !== lectura.espacioId) return fallo('NO_ENCONTRADO');
      if (!accesoFinal.asistenteActivo) return fallo('NO_PERMITIDO');
      if (!await this.fuente.verificarActual(proyectoId, final.usuarioId, lectura)) return fallo('NO_ENCONTRADO');
      return { ok: true, datos };
    } catch (error) {
      if (error instanceof NotFoundException) return fallo('NO_ENCONTRADO');
      if (error instanceof ForbiddenException) return fallo('NO_PERMITIDO');
      if (error instanceof LecturaAsistenteNoDisponible) return fallo('NO_DISPONIBLE');
      return fallo('INTERNO');
    }
  }
}
