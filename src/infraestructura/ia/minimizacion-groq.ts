import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { copiar17A, objeto17A, array17A } from '../../aplicacion/asistente/datos-seguros-17a';
import { validarSchema17A, schemas17A, argumentos17A } from '../../aplicacion/asistente/schemas-17a';
import { ErrorTransporteB2 } from './adaptador-proveedor-http-b2';

export const PROYECTO_GROQ = 'proyecto:actual';
/** Defensa parcial reconocible, NO anonimización semántica del texto libre. Sin eco ni logs. */
export function redactarPreguntaGroq(texto: string): string {
  return texto.replace(/-----BEGIN[\s\S]*?-----END[^\n]*-----/g, '[SECRETO OMITIDO]')
    .replace(/\b(?:gsk_|sk-)[A-Za-z0-9_-]+\b/g, '[SECRETO OMITIDO]')
    .replace(/\bBearer\s+\S+/gi, '[SECRETO OMITIDO]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[SECRETO OMITIDO]')
    .replace(/\b(?:password|contrasena|contraseña|api[_ -]?key|token)\s*[:=]\s*\S+/gi, '[SECRETO OMITIDO]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[CORREO OMITIDO]');
}
/** Copia cerrada por schemas17A: conserva cardinalidad/rutas/métricas, nunca trunca resultados. */
export class MinimizacionGroq {
  readonly #personas = new Map<string, string>();
  readonly #tareas = new Map<string, string>();
  readonly #nombres = new Set<string>();
  constructor(private readonly proyectoId: string) {}
  #alias(mapa: Map<string, string>, id: string, tipo: string): string {
    if (!mapa.has(id)) mapa.set(id, `${tipo}:${mapa.size + 1}`);
    return mapa.get(id)!;
  }
  #persona(valor: unknown): unknown {
    const p = objeto17A(valor);
    this.#nombres.add(p.nombre as string);
    const alias = this.#alias(this.#personas, p.id as string, 'persona'); return { id: alias, nombre: alias };
  }
  pregunta(texto: string): string {
    let segura = redactarPreguntaGroq(texto);
    // Nombres conocidos por resultados autorizados previos, sin inferir identidades desconocidas.
    for (const nombre of this.#nombres) if (nombre.trim()) segura = segura.split(nombre).join('[PERSONA OMITIDA]');
    return segura;
  }
  resultado(nombre: NombreTool17A, datos: unknown): unknown {
    try {
      const d = objeto17A(copiar17A(datos)); validarSchema17A(schemas17A[nombre].resultado, d);
      if (Object.hasOwn(d, 'proyectoId')) {
        if (d.proyectoId !== this.proyectoId) throw new ErrorTransporteB2(); d.proyectoId = PROYECTO_GROQ;
      }
      if (nombre === 'obtener_resumen_proyecto') {
        const m = objeto17A(d.metricas); if (m.proyectoId !== this.proyectoId) throw new ErrorTransporteB2();
        m.proyectoId = PROYECTO_GROQ; d.metricas = m; d.miembros = array17A(d.miembros).map(p => this.#persona(p));
      } else if (nombre === 'listar_tareas' || nombre === 'proximos_vencimientos') {
        d.datos = array17A(d.datos).map(x => {
          const t = objeto17A(x); if (t.proyectoId !== this.proyectoId) throw new ErrorTransporteB2();
          t.proyectoId = PROYECTO_GROQ; t.id = this.#alias(this.#tareas, t.id as string, 'tarea'); t.titulo = t.id;
          if (t.tareaPadreId !== null) t.tareaPadreId = this.#alias(this.#tareas, t.tareaPadreId as string, 'tarea');
          if (t.responsable !== null) t.responsable = this.#persona(t.responsable); return t;
        });
      } else if (nombre === 'carga_por_persona') {
        d.personas = array17A(d.personas).map(x => { const p = objeto17A(x); p.miembro = this.#persona(p.miembro); return p; });
      }
      validarSchema17A(schemas17A[nombre].resultado, d); return d;
    } catch { throw new ErrorTransporteB2(); }
  }
  argumentos(nombre: NombreTool17A, valor: unknown): unknown {
    const a = objeto17A(copiar17A(valor));
    if (a.proyectoId !== PROYECTO_GROQ) throw new ErrorTransporteB2();
    a.proyectoId = this.proyectoId;
    if (Object.hasOwn(a, 'responsableId')) {
      const original = [...this.#personas].find(([, alias]) => alias === a.responsableId)?.[0];
      if (!original) throw new ErrorTransporteB2(); a.responsableId = original;
    }
    return argumentos17A(nombre, a, this.proyectoId).argumentos;
  }
  dispose(): void { this.#personas.clear(); this.#tareas.clear(); this.#nombres.clear(); }
}
