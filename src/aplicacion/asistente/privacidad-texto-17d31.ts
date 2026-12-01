import { randomUUID } from 'node:crypto';
import { array17A, claves17A, copiar17A, objeto17A } from './datos-seguros-17a';
import { argumentos17A, schemas17A, validarSchema17A } from './schemas-17a';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { ResultadoPublico17A } from './render-respuesta-17a';

const ERROR = 'Consulta experimental no válida';
const normalizar = (s: string): string => s.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim();
const PALABRA = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;
const NOMBRE = /^[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*(?: [\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*)*$/u;
// Detectores ACOTADOS; no redactor, NER ni detector universal de secretos.
const PATRONES = [
  /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+/iu,
  /(?<![\p{L}\p{N}])\+[1-9][0-9]{7,14}(?![\p{L}\p{N}])/u,
  /\b(?:dni|c[eé]dula|pasaporte)\s*[:=]\s*[a-z0-9][a-z0-9-]{4,19}(?![\p{L}\p{N}-])/iu,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/u,
  /(?<![\p{L}\p{N}])(?:sk-|ghp_)[a-z0-9_-]{16,}(?![\p{L}\p{N}_-])/iu,
  /\b(?:password|contrase[nñ]a|api[_ -]?key|token|secret)\s*[:=]\s*\S+/iu,
];
type Tipo = 'PERSONA' | 'TAREA';
interface Registro { tipo: Tipo; id: string; alias: string; nombre?: string }
interface Tramo { desde: number; hasta: number; alias: string }

/** Solo fixtures sintéticos. No autentica, no envía ni se integra con17D2/17A. */
export function crearConsultaExperimental17D31(contexto: unknown) {
  const namespace = randomUUID();
  const personas = new Map<string, Registro>();
  const tareas = new Map<string, Registro>();
  const aliases = new Map<string, Registro>();
  const nombres = new Map<string, Registro[]>();
  let activa = true;
  let proyectoId = '';
  let originales: ResultadoPublico17A[] = [];
  let proyectados: ResultadoPublico17A[] = [];
  function dispose(): void {
    activa = false; personas.clear(); tareas.clear(); aliases.clear(); nombres.clear();
    originales = []; proyectados = [];
  }
  function ejecutar<T>(accion: () => T): T {
    try { if (!activa) throw new Error(); return accion(); }
    catch { dispose(); throw new TypeError(ERROR); }
  }
  function textoId(x: unknown): string {
    if (typeof x !== 'string' || !x.trim() || /^(?:persona|tarea):/iu.test(x)) throw new Error();
    return x;
  }
  function crear(tipo: Tipo, id: string, nombre?: string): Registro {
    const mapa = tipo === 'PERSONA' ? personas : tareas;
    const alias = `${tipo.toLowerCase()}:${namespace}:${mapa.size + 1}`;
    if (aliases.has(id) || personas.has(alias) || tareas.has(alias)) throw new Error();
    const registro = Object.freeze({ tipo, id, alias, nombre });
    mapa.set(id, registro); aliases.set(alias, registro); return registro;
  }
  ejecutar(() => {
    const c = objeto17A(copiar17A(contexto)); claves17A(c, ['proyectoId', 'roster']);
    proyectoId = textoId(c.proyectoId);
    for (const valor of array17A(c.roster)) {
      const p = objeto17A(valor); claves17A(p, ['id', 'nombre']);
      const id = textoId(p.id);
      if (personas.has(id) || typeof p.nombre !== 'string') throw new Error();
      const nombre = normalizar(p.nombre);
      if (!NOMBRE.test(nombre)) throw new Error();
      const registro = crear('PERSONA', id, nombre);
      nombres.set(nombre, [...(nombres.get(nombre) ?? []), registro]);
    }
  });
  function referencia(valor: unknown): { tipo: Tipo; alias: string } {
    const r = objeto17A(copiar17A(valor)); claves17A(r, ['tipo', 'alias']);
    if ((r.tipo !== 'PERSONA' && r.tipo !== 'TAREA') || typeof r.alias !== 'string') throw new Error();
    const registro = aliases.get(r.alias);
    if (!registro || registro.tipo !== r.tipo) throw new Error();
    return Object.freeze({ tipo: r.tipo, alias: registro.alias });
  }
  function pregunta(valor: unknown): string {
    if (typeof valor !== 'string' || !valor.trim() || valor.length > 2000 || PATRONES.some(p => p.test(valor))) throw new Error();
    const tramos: Tramo[] = [];
    for (const m of valor.matchAll(/(?:persona|tarea):[\p{L}\p{N}:-]*/giu)) {
      if (!aliases.has(m[0])) throw new Error();
      tramos.push({ desde: m.index, hasta: m.index + m[0].length, alias: m[0] });
    }
    const palabras = [...valor.matchAll(PALABRA)].filter(m => !tramos.some(t => m.index >= t.desde && m.index < t.hasta));
    const candidatos: Tramo[] = [];
    for (let i = 0; i < palabras.length; i++) {
      for (let j = i; j < palabras.length; j++) {
        const inicio = palabras[i]!.index; const fin = palabras[j]!.index + palabras[j]![0].length;
        if (j > i && !/^\s+$/u.test(valor.slice(palabras[j - 1]!.index + palabras[j - 1]![0].length, palabras[j]!.index))) break;
        const conocidos = nombres.get(normalizar(valor.slice(inicio, fin)));
        if (!conocidos) continue;
        if (conocidos.length !== 1) throw new Error();
        candidatos.push({ desde: inicio, hasta: fin, alias: conocidos[0]!.alias });
      }
    }
    // Completo más largo precede a completos contenidos; solapes no contenidos rechazan.
    for (const c of candidatos.sort((a, b) => (b.hasta - b.desde) - (a.hasta - a.desde))) {
      if (tramos.some(t => c.desde >= t.desde && c.hasta <= t.hasta)) continue;
      if (tramos.some(t => c.desde < t.hasta && c.hasta > t.desde)) throw new Error();
      tramos.push(c);
    }
    const fragmentos = new Set([...nombres.keys()].flatMap(n => [...n.matchAll(PALABRA)].map(m => normalizar(m[0]))));
    for (const p of palabras) {
      if (!tramos.some(t => p.index >= t.desde && p.index + p[0].length <= t.hasta) && fragmentos.has(normalizar(p[0]))) throw new Error();
    }
    let salida = valor;
    for (const t of tramos.sort((a, b) => b.desde - a.desde)) salida = salida.slice(0, t.desde) + t.alias + salida.slice(t.hasta);
    return salida;
  }
  function persona(valor: unknown): unknown {
    const p = objeto17A(valor); const r = personas.get(p.id as string);
    if (!r || typeof p.nombre !== 'string' || normalizar(p.nombre) !== r.nombre) throw new Error();
    return { id: r.alias, nombre: r.alias };
  }
  function tareaId(valor: unknown): string {
    const id = textoId(valor); return (tareas.get(id) ?? crear('TAREA', id)).alias;
  }
  function registrar(nombre: unknown, valor: unknown): ResultadoPublico17A {
    return ejecutar(() => {
      if (typeof nombre !== 'string' || !Object.hasOwn(schemas17A, nombre)) throw new Error();
      const n = nombre as NombreTool17A; const original = copiar17A(valor);
      validarSchema17A(schemas17A[n].resultado, original);
      const d = objeto17A(original);
      if (n === 'obtener_resumen_proyecto') {
        if (d.proyectoId !== proyectoId || objeto17A(d.metricas).proyectoId !== proyectoId) throw new Error();
        d.miembros = array17A(d.miembros).map(persona);
      } else if (n === 'listar_tareas' || n === 'proximos_vencimientos') {
        d.datos = array17A(d.datos).map(valorTarea => {
          const t = objeto17A(valorTarea); if (t.proyectoId !== proyectoId) throw new Error();
          t.id = tareaId(t.id); t.titulo = t.id;
          t.tareaPadreId = t.tareaPadreId === null ? null : tareaId(t.tareaPadreId);
          t.responsable = t.responsable === null ? null : persona(t.responsable); return t;
        });
      } else if (n === 'carga_por_persona') {
        d.personas = array17A(d.personas).map(v => { const f = objeto17A(v); f.miembro = persona(f.miembro); return f; });
      } else if (d.proyectoId !== proyectoId) throw new Error();
      validarSchema17A(schemas17A[n].resultado, d);
      const salida = copiar17A({ nombre: n, datos: d }) as ResultadoPublico17A;
      originales.push(Object.freeze({ nombre: n, datos: original })); proyectados.push(salida);
      return copiar17A(salida) as ResultadoPublico17A;
    });
  }
  return Object.freeze({
    registrar,
    proyectarPregunta: (valor: unknown): string => ejecutar(() => pregunta(valor)),
    entrada: (valor: unknown) => ejecutar(() => copiar17A({ pregunta: pregunta(valor), herramientas: schemas17A, resultados: proyectados })),
    validarReferencia: (valor: unknown) => ejecutar(() => referencia(valor)),
    // SOLO backend: traducción a IDs originales, nunca contexto para proveedor.
    resolverArgumentos: (nombre: unknown, valor: unknown) => ejecutar(() => {
      const a = objeto17A(copiar17A(valor));
      if (Object.hasOwn(a, 'responsableId')) {
        if (nombre !== 'listar_tareas') throw new Error();
        const ref = referencia({ tipo: 'PERSONA', alias: a.responsableId });
        a.responsableId = aliases.get(ref.alias)!.id;
      }
      return argumentos17A(nombre, a, proyectoId);
    }),
    dispose,
  });
}
