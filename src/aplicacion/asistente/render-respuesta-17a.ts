import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { array17A, claves17A, objeto17A } from './datos-seguros-17a';
import { schemas17A, validarSchema17A, type Schema17A } from './schemas-17a';

export interface ResultadoPublico17A { nombre: NombreTool17A; datos: unknown }
function campo(s: Schema17A, valor: unknown, ruta: unknown[]): unknown {
  if (!ruta.length) return valor;
  if ('anyOf' in s) {
    for (const rama of s.anyOf) {
      try { validarSchema17A(rama, valor); return campo(rama, valor, ruta); } catch { /* rama no compatible */ }
    }
    throw new Error('Referencia inválida');
  }
  const [k, ...resto] = ruta;
  if (s.type === 'object') {
    if (typeof k !== 'string' || !Object.hasOwn(s.properties, k)) throw new Error('Campo fuera de schema');
    const o = objeto17A(valor); if (!Object.hasOwn(o, k)) throw new Error('Campo ausente');
    return campo(s.properties[k]!, o[k], resto);
  }
  if (s.type === 'array') {
    const a = array17A(valor);
    if (typeof k !== 'number' || !Number.isSafeInteger(k) || k < 0 || k >= a.length) throw new Error('Índice inválido');
    return campo(s.tuple ? s.tuple[k]! : s.items, a[k], resto);
  }
  throw new Error('Ruta inválida');
}
const etiquetas: Record<NombreTool17A, string> = {
  obtener_resumen_proyecto: 'Resumen del proyecto', listar_tareas: 'Listado de tareas', proximos_vencimientos: 'Próximos vencimientos',
  carga_por_persona: 'Carga por persona', estimar_termino: 'Estimación de término',
};
/** Solo datos backend validados, en texto plano citado; no ejecuta ni acepta redacción factual del proveedor. */
export function renderRespuesta17A(referencias: unknown, resultados: ResultadoPublico17A[]): string {
  const refs = array17A(referencias); if (!refs.length) throw new Error('Referencias vacías');
  const vistas = new Set<string>(); const partes: string[] = [];
  for (const ref of refs) {
    const r = objeto17A(ref); claves17A(r, ['resultado', 'ruta']);
    if (typeof r.resultado !== 'number' || !Number.isSafeInteger(r.resultado) || r.resultado < 0 || r.resultado >= resultados.length)
      throw new Error('Resultado ajeno');
    const ruta = array17A(r.ruta);
    if (ruta.some(k => (typeof k !== 'string' && typeof k !== 'number') || ['__proto__', 'prototype', 'constructor'].includes(String(k))))
      throw new Error('Ruta prohibida');
    const clave = JSON.stringify([r.resultado, ruta]); if (vistas.has(clave)) throw new Error('Referencia duplicada'); vistas.add(clave);
    const fuente = resultados[r.resultado]!;
    const schema = schemas17A[fuente.nombre].resultado;
    validarSchema17A(schema, fuente.datos);
    const valor = campo(schema, fuente.datos, ruta);
    const d = objeto17A(fuente.datos);
    const contexto: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const k of ['proyectoId', 'calculadoEn', 'meta', 'ventana']) if (Object.hasOwn(d, k)) contexto[k] = d[k];
    // Etiqueta de ruta identifica una selección, nunca la presenta como conjunto completo.
    partes.push(`${etiquetas[fuente.nombre]} — campo ${JSON.stringify(ruta)}: ${JSON.stringify(valor)}\nContexto de esta lectura: ${JSON.stringify(contexto)}`);
    // Aclarar exclusivamente la semántica del campo seleccionado: no añadir
    // campos hermanos no seleccionados ni interpretar la pregunta del usuario.
    if (fuente.nombre === 'obtener_resumen_proyecto' && ruta.length === 2 && ruta[0] === 'metricas' &&
      (ruta[1] === 'pendientes' || ruta[1] === 'enCurso')) {
      partes.push(ruta[1] === 'pendientes'
        ? 'La cifra corresponde exclusivamente al estado PENDIENTE; no incluye EN_CURSO.'
        : 'La cifra corresponde exclusivamente al estado EN_CURSO; no incluye PENDIENTE.');
    }
  }
  return partes.join('\n\n');
}
