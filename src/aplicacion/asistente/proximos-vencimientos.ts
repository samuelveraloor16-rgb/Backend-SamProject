import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ArgumentosProximosVencimientos, ProximosVencimientosAsistente, ProximosVencimientosAsistentePort } from '../../dominio/puertos/proximos-vencimientos-asistente.port';
import { LecturaAsistenteNoDisponible, type AccesoResumenProyecto, type IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { fallo, type Resultado } from './obtener-resumen-proyecto';

const campos = ['proyectoId', 'ventana', 'page', 'pageSize'];
function validar(argumentos: unknown): ArgumentosProximosVencimientos | null {
  if (!argumentos || typeof argumentos !== 'object' || Array.isArray(argumentos) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(argumentos))) return null;
  const valores: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of Reflect.ownKeys(argumentos)) {
    if (typeof key !== 'string' || !campos.includes(key)) return null;
    const descriptor = Object.getOwnPropertyDescriptor(argumentos, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return null;
    valores[key] = descriptor.value;
  }
  if (typeof valores.proyectoId !== 'string' || !valores.proyectoId.trim()) return null;
  if (!['HOY', 'ESTA_SEMANA', 'PROXIMOS_14_DIAS'].includes(valores.ventana as string)) return null;
  for (const key of ['page', 'pageSize']) {
    if (Object.hasOwn(valores, key) && (typeof valores[key] !== 'number' || !Number.isFinite(valores[key]) ||
      !Number.isInteger(valores[key]) || valores[key] < 1 || (key === 'pageSize' && valores[key] > 100))) return null;
  }
  return { ...valores, page: valores.page ?? 1, pageSize: valores.pageSize ?? 20 } as ArgumentosProximosVencimientos;
}

/** Solo constructor interno: sin rutas, DI pública, proveedor ni escrituras. */
export class ProximosVencimientos {
  constructor(private readonly repositorio: ProximosVencimientosAsistentePort,
    private readonly identidad: IdentidadAsistente, private readonly acceso: AccesoResumenProyecto) {}

  async ejecutar(argumentos: unknown): Promise<Resultado<ProximosVencimientosAsistente>> {
    try {
      const args = validar(argumentos);
      if (!args) return fallo('VALIDACION');
      const inicial = await this.identidad.verificarActual();
      if (!inicial) return fallo('NO_AUTENTICADO');
      const accesoInicial = await this.acceso.leerActual(args.proyectoId, inicial.usuarioId);
      if (!accesoInicial) return fallo('NO_ENCONTRADO');
      if (!accesoInicial.asistenteActivo) return fallo('NO_PERMITIDO');
      const instantanea = await this.repositorio.leerPagina(args, inicial.usuarioId, accesoInicial.espacioId);
      if (!instantanea || instantanea.espacioId !== accesoInicial.espacioId) return fallo('NO_ENCONTRADO');
      const listado = instantanea.listado;
      const datos: ProximosVencimientosAsistente = {
        datos: listado.datos.map(t => ({ id: t.id, titulo: t.titulo, estado: t.estado,
          prioridad: t.prioridad, fechaLimite: t.fechaLimite, proyectoId: t.proyectoId,
          tareaPadreId: t.tareaPadreId, responsable: t.responsable === null ? null :
            { id: t.responsable.id, nombre: t.responsable.nombre }, vencida: t.vencida })),
        meta: { pagina: listado.meta.pagina, tamanoPagina: listado.meta.tamanoPagina,
          total: listado.meta.total, totalPaginas: listado.meta.totalPaginas },
        ventana: { tipo: listado.ventana.tipo, zonaHoraria: listado.ventana.zonaHoraria,
          desde: listado.ventana.desde, hastaExclusivo: listado.ventana.hastaExclusivo },
        calculadoEn: listado.calculadoEn,
      };
      const final = await this.identidad.verificarActual();
      if (!final || final.usuarioId !== inicial.usuarioId) return fallo('NO_AUTENTICADO');
      const accesoFinal = await this.acceso.leerActual(args.proyectoId, final.usuarioId);
      if (!accesoFinal || accesoFinal.espacioId !== instantanea.espacioId) return fallo('NO_ENCONTRADO');
      if (!accesoFinal.asistenteActivo) return fallo('NO_PERMITIDO');
      if (!await this.repositorio.verificarRelacionesActuales(args, instantanea)) return fallo('NO_ENCONTRADO');
      return { ok: true, datos };
    } catch (error) {
      if (error instanceof NotFoundException) return fallo('NO_ENCONTRADO');
      if (error instanceof ForbiddenException) return fallo('NO_PERMITIDO');
      if (error instanceof LecturaAsistenteNoDisponible) return fallo('NO_DISPONIBLE');
      return fallo('INTERNO');
    }
  }
}
