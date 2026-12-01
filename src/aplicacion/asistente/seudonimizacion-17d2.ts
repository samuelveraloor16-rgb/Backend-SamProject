import { randomUUID } from 'node:crypto';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { array17A, claves17A, copiar17A, objeto17A } from './datos-seguros-17a';
import { renderRespuesta17A, type ResultadoPublico17A } from './render-respuesta-17a';
import { argumentos17A, schemas17A, validarSchema17A } from './schemas-17a';

interface PersonaPrivada { readonly tipo: 'PERSONA'; readonly originalId: string; readonly alias: string }
const ERROR = 'Consulta experimental no válida';

/** Experimento local: NO autentica, NO revalida SQL, NO se conecta a17A ni al proveedor. */
export function crearConsultaExperimental17D2(contexto: unknown) {
  let proyectoId: string;
  try {
    const c = objeto17A(contexto); claves17A(c, ['proyectoId']);
    if (typeof c.proyectoId !== 'string' || !c.proyectoId.trim()) throw new Error();
    proyectoId = c.proyectoId;
  } catch { throw new TypeError(ERROR); }
  const namespace = randomUUID(); // Entropía local; nunca hash de PII ni namespace aportado por modelo.
  const porId = new Map<string, PersonaPrivada>();
  const porAlias = new Map<string, PersonaPrivada>();
  let originales: ResultadoPublico17A[] = [];
  let proyecciones: ResultadoPublico17A[] = [];
  let activa = true;
  function dispose(): void {
    activa = false; porId.clear(); porAlias.clear(); originales = []; proyecciones = [];
  }
  function ejecutar<T>(accion: () => T): T {
    try { if (!activa) throw new Error(); return accion(); }
    catch { dispose(); throw new TypeError(ERROR); }
  }
  function persona(valor: unknown): unknown {
    const p = objeto17A(valor);
    const id = p.id as string; // Solo después del schema completo del resultado.
    let registro = porId.get(id);
    if (!registro) {
      const alias = `persona:${namespace}:${porId.size + 1}`;
      if (porAlias.has(id) || porId.has(alias) || alias === id) throw new Error();
      registro = Object.freeze({ tipo: 'PERSONA', originalId: id, alias });
      porId.set(id, registro); porAlias.set(alias, registro);
    }
    return { id: registro.alias, nombre: registro.alias };
  }
  function registrar(nombre: unknown, datos: unknown): ResultadoPublico17A {
    return ejecutar(() => {
      if (typeof nombre !== 'string' || !Object.hasOwn(schemas17A, nombre)) throw new Error();
      const n = nombre as NombreTool17A;
      const original = copiar17A(datos);
      // Validar la copia inerte exacta usada después: no dos lecturas de un Proxy mutable.
      validarSchema17A(schemas17A[n].resultado, original);
      const d = objeto17A(original);
      if (n === 'obtener_resumen_proyecto') {
        if (d.proyectoId !== proyectoId || objeto17A(d.metricas).proyectoId !== proyectoId) throw new Error();
        d.miembros = array17A(d.miembros).map(persona);
      } else if (n === 'listar_tareas' || n === 'proximos_vencimientos') {
        d.datos = array17A(d.datos).map(tarea => {
          const t = objeto17A(tarea);
          if (t.proyectoId !== proyectoId) throw new Error();
          t.responsable = t.responsable === null ? null : persona(t.responsable);
          return t;
        });
      } else if (n === 'carga_por_persona') {
        // Este schema no tiene proyectoId: ligadura explícita del fixture, no prueba de autorización.
        d.personas = array17A(d.personas).map(fila => {
          const f = objeto17A(fila); f.miembro = persona(f.miembro); return f;
        });
      } else if (d.proyectoId !== proyectoId) throw new Error();
      validarSchema17A(schemas17A[n].resultado, d);
      const proyectado = copiar17A({ nombre: n, datos: d }) as ResultadoPublico17A;
      originales.push(Object.freeze({ nombre: n, datos: original }));
      proyecciones.push(proyectado);
      return copiar17A(proyectado) as ResultadoPublico17A;
    });
  }
  function entrada(pregunta: unknown) {
    return ejecutar(() => {
      if (typeof pregunta !== 'string' || !pregunta.trim() || pregunta.length > 2000) throw new Error();
      // Texto libre deliberadamente literal: NO constituye redacción de PII.
      return copiar17A({ pregunta, herramientas: schemas17A, resultados: proyecciones });
    });
  }
  function resolverArgumentos(nombre: unknown, valor: unknown) {
    return ejecutar(() => {
      const a = objeto17A(copiar17A(valor));
      if (Object.hasOwn(a, 'responsableId')) {
        if (nombre !== 'listar_tareas' || typeof a.responsableId !== 'string') throw new Error();
        const registro = porAlias.get(a.responsableId);
        if (!registro || registro.tipo !== 'PERSONA') throw new Error();
        a.responsableId = registro.originalId;
      }
      // Resultado SOLO backend: nunca incorporarlo a entrada/proyección.
      return argumentos17A(nombre, a, proyectoId);
    });
  }
  function finalizar(referencias: unknown): string {
    return ejecutar(() => {
      const refs = copiar17A(referencias);
      const texto = renderRespuesta17A(refs, originales);
      dispose(); // Terminal: tampoco permite registrar/renderizar otra vez.
      return texto;
    });
  }
  return Object.freeze({ registrar, entrada, resolverArgumentos, finalizar, dispose });
}
