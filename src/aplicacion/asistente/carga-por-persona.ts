import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { CargaPorPersona } from '../../dominio/puertos/carga-persona.repository';
import { LecturaAsistenteNoDisponible, type AccesoResumenProyecto, type IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { CargaPersonaService } from '../metricas/carga-persona.service';
import { fallo, type Resultado } from './obtener-resumen-proyecto';

function validar(argumentos: unknown): string | null {
  if (!argumentos || typeof argumentos !== 'object' || Array.isArray(argumentos) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(argumentos)) ||
    Reflect.ownKeys(argumentos).length !== 1 || !Object.hasOwn(argumentos, 'proyectoId')) return null;
  const d = Object.getOwnPropertyDescriptor(argumentos, 'proyectoId');
  return d && Object.hasOwn(d, 'value') && typeof d.value === 'string' && d.value.trim() ? d.value : null;
}

/** carga_por_persona interna. Solo consume cifras de métricas: no cuenta/suma/recalcula. */
export class CargaPorPersonaAsistente {
  constructor(private readonly metricas: CargaPersonaService,
    private readonly identidad: IdentidadAsistente, private readonly acceso: AccesoResumenProyecto) {}

  async ejecutar(argumentos: unknown): Promise<Resultado<CargaPorPersona>> {
    try {
      const proyectoId = validar(argumentos);
      if (proyectoId === null) return fallo('VALIDACION');
      const inicial = await this.identidad.verificarActual();
      if (!inicial) return fallo('NO_AUTENTICADO');
      const accesoInicial = await this.acceso.leerActual(proyectoId, inicial.usuarioId);
      if (!accesoInicial) return fallo('NO_ENCONTRADO');
      if (!accesoInicial.asistenteActivo) return fallo('NO_PERMITIDO');
      const proyeccion = await this.metricas.obtener(proyectoId, inicial.usuarioId, accesoInicial.espacioId);
      if (!proyeccion) return fallo('NO_ENCONTRADO');
      const carga = proyeccion.carga;
      const datos: CargaPorPersona = { calculadoEn: carga.calculadoEn,
        personas: carga.personas.map(p => ({ miembro: { id: p.miembro.id, nombre: p.miembro.nombre },
          countsPendientes: p.countsPendientes, vencidas: p.vencidas })),
        categorias: [
          { tipo: 'SIN_ASIGNAR', countsPendientes: carga.categorias[0].countsPendientes, vencidas: carga.categorias[0].vencidas },
          { tipo: 'EXMIEMBROS', countsPendientes: carga.categorias[1].countsPendientes, vencidas: carga.categorias[1].vencidas },
        ] };
      const final = await this.identidad.verificarActual();
      if (!final || final.usuarioId !== inicial.usuarioId) return fallo('NO_AUTENTICADO');
      const accesoFinal = await this.acceso.leerActual(proyectoId, final.usuarioId);
      if (!accesoFinal || accesoFinal.espacioId !== proyeccion.instantanea.espacioId) return fallo('NO_ENCONTRADO');
      if (!accesoFinal.asistenteActivo) return fallo('NO_PERMITIDO');
      if (!await this.metricas.verificarActual(proyectoId, final.usuarioId, proyeccion.instantanea)) return fallo('NO_ENCONTRADO');
      return { ok: true, datos };
    } catch (error) {
      if (error instanceof NotFoundException) return fallo('NO_ENCONTRADO');
      if (error instanceof ForbiddenException) return fallo('NO_PERMITIDO');
      if (error instanceof LecturaAsistenteNoDisponible) return fallo('NO_DISPONIBLE');
      return fallo('INTERNO');
    }
  }
}
