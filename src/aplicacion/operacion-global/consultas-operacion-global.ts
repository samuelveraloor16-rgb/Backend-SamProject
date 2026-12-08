import { DEFINICION_STOCK_GLOBAL, type EspacioDirectorioGlobal, type PaginaDirectorioGlobal, type UsuarioDirectorioGlobal } from '../../dominio/operacion-global/consultas-globales';
import type { AutorizacionConsultasGlobal, CapacidadConsultaGlobal, ConsultasOperacionGlobal, CursorConsultasGlobal, EstadoCursorGlobal, FiltrosCursorGlobal, MinimizacionConsultasGlobal, RutaDirectorioGlobal, VinculoLecturaGlobal } from '../../dominio/puertos/consultas-operacion-global.port';
import { ErrorSeguridadGlobal } from './error-seguridad-global';

export interface DependenciasConsultasGlobal {
  readonly autorizacion: AutorizacionConsultasGlobal;
  readonly consultas: ConsultasOperacionGlobal;
  readonly cursor: CursorConsultasGlobal;
  readonly minimizacion: MinimizacionConsultasGlobal;
}
interface EntradaDirectorio {
  limite: number;
  cursor: string | null;
  filtros: FiltrosCursorGlobal;
}
/** Casos de uso no registrados en Nest. No reciben actor/grant/sesión/roles desde
 * parámetros cliente; la autorización obligatoria se inyecta por petición.
 * Adaptador privado de autorización disponible; persistencia/composición real
 * siguen bloqueadas. No autenticación derivada de parámetros de consulta.
 */
export class ConsultasGlobales {
  constructor(private readonly d: DependenciasConsultasGlobal) {}

  obtenerResumen(entrada: unknown = {}) {
    return this.protegida('plataforma:resumen:leer', 'PLATAFORMA', async () => {
      this.objetoPermitido(entrada, []);
      return this.d.consultas.enInstantanea(async tx => {
        this.exigirFecha(tx.ahora, 503);
        const t = await tx.resumen();
        return {
          asOf: tx.ahora.toISOString(), definicionVersion: DEFINICION_STOCK_GLOBAL,
          // Representación descriptiva del stock G0, sin nuevos estados/ventanas.
          poblacion: {
            usuarios: 'EXISTENTES', espacios: 'EXISTENTES_PERSONALES_Y_EQUIPO',
            proyectos: 'ORDINARIOS_NO_ELIMINADOS', bandejas: 'NO_ELIMINADAS_SEPARADAS',
          },
          ventana: null,
          totales: {
            usuariosRegistrados: t.usuariosRegistrados, espaciosExistentes: t.espaciosExistentes,
            espaciosPersonales: t.espaciosPersonales, espaciosEquipo: t.espaciosEquipo,
            proyectosActivos: t.proyectosActivos, proyectosArchivados: t.proyectosArchivados,
            bandejasExistentes: t.bandejasExistentes, bandejasActivas: t.bandejasActivas,
            bandejasArchivadas: t.bandejasArchivadas,
          },
        };
      });
    });
  }

  listarUsuarios(entrada: unknown = {}): Promise<PaginaDirectorioGlobal<UsuarioDirectorioGlobal>> {
    return this.directorio('USUARIO', entrada);
  }
  listarEspacios(entrada: unknown = {}): Promise<PaginaDirectorioGlobal<EspacioDirectorioGlobal>> {
    return this.directorio('ESPACIO', entrada);
  }

  private directorio(categoria: 'USUARIO', entrada: unknown): Promise<PaginaDirectorioGlobal<UsuarioDirectorioGlobal>>;
  private directorio(categoria: 'ESPACIO', entrada: unknown): Promise<PaginaDirectorioGlobal<EspacioDirectorioGlobal>>;
  private directorio(categoria: 'USUARIO' | 'ESPACIO', entrada: unknown): Promise<PaginaDirectorioGlobal<UsuarioDirectorioGlobal | EspacioDirectorioGlobal>> {
    const capacidad = categoria === 'USUARIO' ? 'plataforma:usuarios:leer-mascarado' : 'plataforma:espacios:leer-estructura';
    const ruta: RutaDirectorioGlobal = categoria === 'USUARIO' ? '/api/v1/operacion/usuarios' : '/api/v1/operacion/espacios';
    return this.protegida(capacidad, categoria, async vinculo => {
      const e = this.entrada(entrada, categoria);
      await this.d.cursor.verificarDisponibilidad();
      await this.d.minimizacion.verificarDisponibilidad();
      // Decodificación exacta antes de acceso al directorio; nunca búsqueda PII.
      const idExacto = e.filtros.referencia === null ? null
        : await this.d.minimizacion.idDesdeReferencia(categoria, e.filtros.referencia);
      if (e.filtros.referencia !== null && (typeof idExacto !== 'string' || !idExacto)) throw new ErrorSeguridadGlobal(400);
      const abierto = e.cursor === null ? null : await this.d.cursor.abrir(e.cursor);
      if (e.cursor !== null && !abierto) throw new ErrorSeguridadGlobal(400);
      return this.d.consultas.enInstantanea(async tx => {
        this.exigirFecha(tx.ahora, 503);
        if (abierto) this.exigirCursor(abierto, e, ruta, capacidad, vinculo, tx.ahora);
        const corte = abierto?.corte ?? tx.ahora;
        const consulta = { limite: e.limite, corte, despues: abierto?.posicion ?? null, idExacto };
        const pagina = categoria === 'USUARIO' ? await tx.usuarios(consulta) : await tx.espacios(consulta, e.filtros.esPersonal);
        const siguienteCursor = pagina.siguiente === null ? null : await this.d.cursor.sellar({
          vinculo: { operadorReferencia: vinculo.operadorReferencia, sesionReferencia: vinculo.sesionReferencia },
          capacidad, ruta, filtros: { referencia: e.filtros.referencia, esPersonal: e.filtros.esPersonal },
          limite: e.limite, corte, emitidoEn: tx.ahora, posicion: { id: pagina.siguiente.id, creadoEn: pagina.siguiente.creadoEn },
        });
        if (siguienteCursor !== null && (typeof siguienteCursor !== 'string' || !siguienteCursor)) throw new ErrorSeguridadGlobal(503);
        // Allowlist final explícita, aunque una dependencia defectuosa añada campos.
        const datos = categoria === 'USUARIO'
          ? (pagina.datos as readonly UsuarioDirectorioGlobal[]).map(u => ({ referencia: u.referencia, emailMascarado: u.emailMascarado, totalEspacios: u.totalEspacios }))
          : (pagina.datos as readonly EspacioDirectorioGlobal[]).map(s => ({ referencia: s.referencia, esPersonal: s.esPersonal,
            totalMiembros: s.totalMiembros, totalProyectosOrdinarios: s.totalProyectosOrdinarios, totalBandejas: s.totalBandejas }));
        return { datos, meta: { limite: e.limite, siguienteCursor, asOf: corte.toISOString(), definicionVersion: DEFINICION_STOCK_GLOBAL } };
      });
    });
  }

  private async protegida<T>(capacidad: CapacidadConsultaGlobal, categoria: 'PLATAFORMA' | 'USUARIO' | 'ESPACIO', leer: (v: VinculoLecturaGlobal) => Promise<T>): Promise<T> {
    try {
      if (!this.d?.autorizacion || typeof this.d.autorizacion.conLecturaAutorizada !== 'function') throw new ErrorSeguridadGlobal(503);
      return await this.d.autorizacion.conLecturaAutorizada(capacidad, categoria, async vinculo => {
        if (!vinculo || typeof vinculo.operadorReferencia !== 'string' || !vinculo.operadorReferencia
          || vinculo.operadorReferencia.length > 128 || typeof vinculo.sesionReferencia !== 'string' || !vinculo.sesionReferencia
          || vinculo.sesionReferencia.length > 128) throw new ErrorSeguridadGlobal(503);
        return leer(vinculo);
      });
    } catch (error) {
      if (error instanceof ErrorSeguridadGlobal) throw error;
      throw new ErrorSeguridadGlobal(503); // sin cause/PII/stack del proveedor
    }
  }
  private objetoPermitido(valor: unknown, claves: readonly string[]): asserts valor is Record<string, unknown> {
    if (!valor || typeof valor !== 'object' || Array.isArray(valor) || Object.getPrototypeOf(valor) !== Object.prototype
      || Reflect.ownKeys(valor).some(k => typeof k !== 'string' || !claves.includes(k))) throw new ErrorSeguridadGlobal(400);
  }
  private entrada(valor: unknown, categoria: 'USUARIO' | 'ESPACIO'): EntradaDirectorio {
    this.objetoPermitido(valor, categoria === 'USUARIO' ? ['limite', 'cursor', 'referencia'] : ['limite', 'cursor', 'referencia', 'esPersonal']);
    // Entrada de aplicación tipada, no coerción HTTP aún pendiente en G1.
    const limite = Object.hasOwn(valor, 'limite') ? valor.limite : 20;
    if (typeof limite !== 'number' || !Number.isInteger(limite) || limite < 1 || limite > 100) throw new ErrorSeguridadGlobal(400);
    for (const clave of ['cursor', 'referencia']) {
      const maximo = clave === 'cursor' ? 4096 : 1024;
      if (Object.hasOwn(valor, clave) && (typeof valor[clave] !== 'string' || !valor[clave] || valor[clave].length > maximo)) throw new ErrorSeguridadGlobal(400);
    }
    if (Object.hasOwn(valor, 'esPersonal') && typeof valor.esPersonal !== 'boolean') throw new ErrorSeguridadGlobal(400);
    return { limite, cursor: (valor.cursor as string | undefined) ?? null,
      filtros: { referencia: (valor.referencia as string | undefined) ?? null, esPersonal: (valor.esPersonal as boolean | undefined) ?? null } };
  }
  private exigirFecha(fecha: Date, codigo: 400 | 503) {
    if (!(fecha instanceof Date) || !Number.isFinite(fecha.getTime())) throw new ErrorSeguridadGlobal(codigo);
  }
  private exigirCursor(c: EstadoCursorGlobal, e: EntradaDirectorio, ruta: RutaDirectorioGlobal, capacidad: CapacidadConsultaGlobal, v: VinculoLecturaGlobal, ahora: Date) {
    this.exigirFecha(c.corte, 400); this.exigirFecha(c.emitidoEn, 400); this.exigirFecha(c.posicion?.creadoEn, 400);
    if (c.vinculo?.operadorReferencia !== v.operadorReferencia || c.vinculo?.sesionReferencia !== v.sesionReferencia
      || c.capacidad !== capacidad || c.ruta !== ruta || c.limite !== e.limite
      || c.filtros?.referencia !== e.filtros.referencia || c.filtros?.esPersonal !== e.filtros.esPersonal
      || typeof c.posicion.id !== 'string' || !c.posicion.id || c.posicion.creadoEn > c.corte
      || c.corte > c.emitidoEn || c.emitidoEn > ahora || ahora.getTime() >= c.emitidoEn.getTime() + 900000) throw new ErrorSeguridadGlobal(400);
  }
}
