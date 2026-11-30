import type { HerramientasRetenidas17A, LecturaRetenida17A, NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { ListarTareasAsistentePort } from '../../dominio/puertos/listar-tareas-asistente.port';
import type { ProximosVencimientosAsistentePort } from '../../dominio/puertos/proximos-vencimientos-asistente.port';
import type { CargaPersonaRepository } from '../../dominio/puertos/carga-persona.repository';
import type { EstimacionIndisponiblePort } from '../../dominio/puertos/estimacion-indisponible.port';
import type { MetricasRepository } from '../../dominio/puertos/metricas.repository';
import type { AccesoResumenProyecto, IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { MetricasService } from '../metricas/metricas.service';
import { CargaPersonaService } from '../metricas/carga-persona.service';
import { ObtenerResumenProyecto, fallo, type Resultado } from './obtener-resumen-proyecto';
import { ListarTareas } from './listar-tareas';
import { ProximosVencimientos } from './proximos-vencimientos';
import { CargaPorPersonaAsistente } from './carga-por-persona';
import { EstimarTermino } from './estimar-termino';
import { copiar17A, clonarInterno17A } from './datos-seguros-17a';
import { Guarda17A } from './guarda-17a';
import { argumentos17A } from './schemas-17a';

export interface FuentesRetenidas17A {
  resumen(): MetricasRepository & { verificarActual(): Promise<boolean> };
  listar(): ListarTareasAsistentePort;
  proximos(): ProximosVencimientosAsistentePort;
  carga(): CargaPersonaRepository;
  estimacion(): EstimacionIndisponiblePort;
}
/** Slot de lectura original; evidencia jamás es propiedad pública de una capacidad. */
class Slot17A {
  #verificar?: () => Promise<boolean>;
  #fallo = false;
  get completo() { return !!this.#verificar && !this.#fallo; }
  capturar<T>(x: T, verificar: (original: T) => Promise<boolean>): void {
    if (this.#verificar || x === null || x === undefined) { this.#fallo = true; throw new Error('Evidencia ausente'); }
    const original = clonarInterno17A(x);
    this.#verificar = () => verificar(original);
  }
  async comprobar(f: () => Promise<boolean>): Promise<boolean> {
    try { const ok = await f(); if (!ok) this.#fallo = true; return ok; }
    catch { this.#fallo = true; return false; }
  }
  async verificar(): Promise<boolean> {
    return this.completo ? this.comprobar(this.#verificar!) : false;
  }
}
class Retenida17A implements LecturaRetenida17A {
  readonly datos: unknown;
  #verificar: () => Promise<Resultado<true>>;
  constructor(datos: unknown, verificar: () => Promise<Resultado<true>>) {
    this.datos = copiar17A(datos); this.#verificar = verificar; Object.freeze(this);
  }
  verificarActual() { return this.#verificar(); }
}

/** Sin DI pública. Crear por operación; fuentes resumen por invocación. */
export class CapturaHerramientas17A implements HerramientasRetenidas17A {
  constructor(private readonly fuentes: FuentesRetenidas17A, private readonly identidad: IdentidadAsistente,
    private readonly acceso: AccesoResumenProyecto, private readonly guarda: Guarda17A) {}
  private contexto(p: string, u: string, e: string): void {
    if (p !== this.guarda.proyectoId || u !== this.guarda.usuarioId || e !== this.guarda.espacioId)
      throw new Error('Contexto no acreditado');
  }
  async ejecutar(nombre: NombreTool17A, argumentos: unknown): Promise<Resultado<LecturaRetenida17A>> {
    const slot = new Slot17A();
    try { argumentos = argumentos17A(nombre, argumentos, this.guarda.proyectoId).argumentos; }
    catch { return fallo('VALIDACION'); }
    try {
      const g = await this.guarda.verificarActual(); if (!g.ok) return g;
      let resultado: Resultado<unknown>;
      switch (nombre) {
        case 'obtener_resumen_proyecto': {
          const fuente = this.fuentes.resumen();
          const repo: MetricasRepository = { leerInstantaneaVisible: async (...args) => {
            this.contexto(args[0], args[1], this.guarda.espacioId);
            const x = await fuente.leerInstantaneaVisible(...args);
            if (x) slot.capturar(x, () => fuente.verificarActual());
            return x;
          } };
          resultado = await new ObtenerResumenProyecto(new MetricasService(repo), this.identidad, this.acceso).ejecutar(argumentos);
          if (resultado.ok) {
            const m = (resultado.datos as { metricas: { ritmo: { disponible: boolean; motivo: string } } }).metricas;
            if (m.ritmo.disponible || m.ritmo.motivo !== 'COBERTURA_NO_ACREDITADA') return fallo('NO_DISPONIBLE');
          }
          break;
        }
        case 'listar_tareas': {
          const f = this.fuentes.listar();
          const repo: ListarTareasAsistentePort = {
            leerPagina: async (a, u, e) => { this.contexto(a.proyectoId, u, e); const x = await f.leerPagina(a, u, e);
              if (x) { const args = clonarInterno17A(a); slot.capturar(x, original => f.verificarRelacionesActuales(args, original)); } return x; },
            verificarRelacionesActuales: (a, x) => slot.comprobar(() => f.verificarRelacionesActuales(a, x)),
          };
          resultado = await new ListarTareas(repo, this.identidad, this.acceso).ejecutar(argumentos); break;
        }
        case 'proximos_vencimientos': {
          const f = this.fuentes.proximos();
          const repo: ProximosVencimientosAsistentePort = {
            leerPagina: async (a, u, e) => { this.contexto(a.proyectoId, u, e); const x = await f.leerPagina(a, u, e);
              if (x) { const args = clonarInterno17A(a); slot.capturar(x, original => f.verificarRelacionesActuales(args, original)); } return x; },
            verificarRelacionesActuales: (a, x) => slot.comprobar(() => f.verificarRelacionesActuales(a, x)),
          };
          resultado = await new ProximosVencimientos(repo, this.identidad, this.acceso).ejecutar(argumentos); break;
        }
        case 'carga_por_persona': {
          const f = this.fuentes.carga();
          const repo: CargaPersonaRepository = {
            leerVisible: async (p, u, e) => { this.contexto(p, u, e); const x = await f.leerVisible(p, u, e);
              if (x) slot.capturar(x, original => f.verificarActual(p, u, original)); return x; },
            verificarActual: (p, u, x) => slot.comprobar(() => f.verificarActual(p, u, x)),
          };
          resultado = await new CargaPorPersonaAsistente(new CargaPersonaService(repo), this.identidad, this.acceso).ejecutar(argumentos); break;
        }
        case 'estimar_termino': {
          const f = this.fuentes.estimacion();
          const repo: EstimacionIndisponiblePort = {
            leer: async (p, u, e) => { this.contexto(p, u, e); const x = await f.leer(p, u, e);
              if (x) slot.capturar(x, original => f.verificarActual(p, u, original)); return x; },
            verificarActual: (p, u, x) => slot.comprobar(() => f.verificarActual(p, u, x)),
          };
          resultado = await new EstimarTermino(repo, this.identidad, this.acceso).ejecutar(argumentos); break;
        }
        default: return fallo('VALIDACION');
      }
      const comprobar = async (): Promise<Resultado<true>> => {
        const guard = await this.guarda.verificarActual(); if (!guard.ok) return guard;
        return await slot.verificar() ? { ok: true, datos: true } : fallo('NO_DISPONIBLE');
      };
      if (!resultado.ok) {
        const guard = await this.guarda.verificarActual(); if (!guard.ok) return guard;
        return !slot.completo && resultado.error.tipo !== 'VALIDACION' ? fallo('NO_DISPONIBLE') : resultado;
      }
      if (!slot.completo) return fallo('NO_DISPONIBLE');
      const verificado = await comprobar(); if (!verificado.ok) return verificado;
      return { ok: true, datos: new Retenida17A(resultado.datos, comprobar) };
    } catch { return fallo('NO_DISPONIBLE'); }
  }
}
