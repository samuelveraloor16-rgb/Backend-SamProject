import type { PuertoProveedorIA, EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import type { LecturaRetenida17A, NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { fallo, type Resultado } from './obtener-resumen-proyecto';
import { array17A, claves17A, copiar17A, objeto17A } from './datos-seguros-17a';
import { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import { schemas17A } from './schemas-17a';
import { renderRespuesta17A, type ResultadoPublico17A } from './render-respuesta-17a';

class Plazo17A extends Error {}
export interface Control17A { comprobar(): void }
class Presupuesto17A implements Control17A {
  #cerrado = false;
  constructor(private readonly inicio: number, private readonly duracion: number) {}
  comprobar(): void { if (this.#cerrado || performance.now() - this.inicio >= this.duracion) throw new Plazo17A(); }
  cerrar() { this.#cerrado = true; }
  async paso<T>(f: () => Promise<T>): Promise<T> {
    this.comprobar(); let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const restante = this.duracion - (performance.now() - this.inicio);
      const timeout = new Promise<never>((_r, reject) => { timer = setTimeout(() => { this.cerrar(); reject(new Plazo17A()); }, restante); });
      // Race observa también rechazos tardíos; una resolución tardía no continúa el orquestador.
      const resultado = await Promise.race([Promise.resolve().then(() => { this.comprobar(); return f(); }), timeout]);
      this.comprobar(); return resultado;
    } finally { if (timer !== undefined) clearTimeout(timer); }
  }
}
export interface DependenciasOperacion17A {
  registro: RegistroHerramientasAsistente;
  verificarActual(): Promise<Resultado<true>>;
}
/** Sin DI/HTTP. Fábrica por ejecutar: no comparte evidencia ni guardas/cortes entre operaciones. */
export class OrquestadorAsistente17A {
  constructor(private readonly proveedor: PuertoProveedorIA,
    private readonly crear: (control: Control17A) => DependenciasOperacion17A, private readonly config: unknown,
    private readonly presentar: typeof renderRespuesta17A = renderRespuesta17A) {}

  async ejecutar(pregunta: unknown): Promise<Resultado<{ respuesta: string }>> {
    const inicio = performance.now();
    let presupuesto: Presupuesto17A | undefined;
    const retenidas: LecturaRetenida17A[] = []; const publicos: ResultadoPublico17A[] = [];
    try {
      let max: number; let total: number;
      try {
        const c = objeto17A(this.config); claves17A(c, ['maxIteraciones', 'deadlineTotalMs']);
        if (typeof c.maxIteraciones !== 'number' || !Number.isInteger(c.maxIteraciones) || c.maxIteraciones < 1 || c.maxIteraciones > 3 ||
          typeof c.deadlineTotalMs !== 'number' || !Number.isInteger(c.deadlineTotalMs) || c.deadlineTotalMs < 1 || c.deadlineTotalMs > 15000) return fallo('INTERNO');
        max = c.maxIteraciones; total = c.deadlineTotalMs;
      } catch { return fallo('INTERNO'); }
      presupuesto = new Presupuesto17A(inicio, total); const p = presupuesto;
      p.comprobar();
      if (typeof pregunta !== 'string' || !pregunta.trim()) return fallo('VALIDACION');
      const dependencias = this.crear(p); p.comprobar();
      const verificarTodo = async (): Promise<Resultado<true>> => {
        const g = await p.paso(() => dependencias.verificarActual()); if (!g.ok) return g;
        for (const retenida of retenidas) {
          const v = await p.paso(() => retenida.verificarActual()); if (!v.ok) return v;
        }
        return { ok: true, datos: true };
      };
      for (let iteracion = 0; iteracion < max; iteracion++) {
        const antes = await verificarTodo(); if (!antes.ok) return antes;
        p.comprobar();
        const entrada = copiar17A({ pregunta, herramientas: schemas17A, resultados: publicos }) as EntradaProveedor17A;
        let salida: unknown;
        try { salida = await p.paso(() => this.proveedor.responder(entrada)); }
        catch { return fallo('NO_DISPONIBLE'); }
        const despues = await verificarTodo(); if (!despues.ok) return despues;
        let o: Record<string, unknown>;
        try {
          o = objeto17A(salida);
          if (o.tipo === 'herramienta') claves17A(o, ['tipo', 'nombre', 'argumentos']);
          else if (o.tipo === 'final') { claves17A(o, ['tipo', 'referencias']); array17A(o.referencias); }
          else return fallo('VALIDACION');
        } catch { return fallo('VALIDACION'); }
        if (o.tipo === 'herramienta') {
          // No iniciar una tool si ya no queda llamada de proveedor para la final.
          if (iteracion + 1 >= max) return fallo('NO_DISPONIBLE');
          const r = await p.paso(() => dependencias.registro.ejecutar(o.nombre, o.argumentos));
          if (!r.ok) return r;
          // Captura ya verifica al salir. La siguiente frontera verifica TODA la colección;
          // no duplicar aquí otro recorrido O(N) inmediatamente adyacente.
          p.comprobar(); retenidas.push(r.datos);
          publicos.push({ nombre: o.nombre as NombreTool17A, datos: copiar17A(r.datos.datos) });
        } else {
          let respuesta: string;
          try { respuesta = this.presentar(o.referencias, publicos); } catch { return fallo('VALIDACION'); }
          p.comprobar();
          const final = await verificarTodo(); if (!final.ok) return final;
          p.comprobar(); return { ok: true, datos: { respuesta } };
        }
      }
      return fallo('NO_DISPONIBLE');
    } catch { return fallo('NO_DISPONIBLE'); }
    finally { presupuesto?.cerrar(); retenidas.length = 0; publicos.length = 0; }
  }
}
