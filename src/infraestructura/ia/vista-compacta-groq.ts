import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { objeto17A, array17A } from '../../aplicacion/asistente/datos-seguros-17a';

export const MAX_FILAS_GROQ = 5;
export const MAX_BYTES_VISTA_GROQ = 4096;
type Ruta = (string | number)[];
/** Copia proveedor, no reemplaza resultado canónico retenido/revalidado por17A. */
export function vistaCompactaGroq(nombre: NombreTool17A, valor: unknown, resultado: number) {
  const d = objeto17A(valor); const rutas: Ruta[] = [];const referencias:Array<{id:string;resultado:number;ruta:Ruta}>=[];
  // El proveedor recibe IDs opacos enumerados; nunca debe reconstruir rutas JSON.
  const ref = (ruta: Ruta) => { const id=`r${resultado}_${referencias.length}`;rutas.push(ruta);referencias.push({id,resultado,ruta});return id; };
  const campo = nombre === 'obtener_resumen_proyecto' ? 'miembros' : nombre === 'carga_por_persona' ? 'personas' :
    ['listar_tareas', 'proximos_vencimientos'].includes(nombre) ? 'datos' : undefined;
  if (!campo) return { vista: { nombre, ref: ref([]), datos: d }, rutas,referencias, parcial: '' };
  const filas = array17A(d[campo]);
  const meta = d.meta ? objeto17A(d.meta) : null;
  const total = meta ? meta.total as number : filas.length;
  const pagina = meta ? meta.pagina as number : 1;
  const tamano = meta ? meta.tamanoPagina as number : filas.length;
  const cantidad = Math.min(filas.length, MAX_FILAS_GROQ);
  const restantes = Math.max(0, total - ((pagina - 1) * tamano + cantidad));
  const globales: Record<string, unknown> = {};
  // Cifras/categorías globales literales backend: nunca agregadas desde la página.
  for (const k of ['metricas', 'fechas', 'categorias', 'calculadoEn', 'ventana', 'meta']) if (Object.hasOwn(d, k)) globales[k] = { ref: ref([k]), valor: d[k] };
  // El objeto métrico completo ya se ofreció en valor. Publicar explícitamente
  // referencias a sus cifras escalares evita rechazar selecciones legítimas,
  // sin autorizar campos de identidad ni rutas a datos no mostrados.
  if (nombre === 'obtener_resumen_proyecto' && Object.hasOwn(d, 'metricas')) {
    const metricas = objeto17A(d.metricas); const refsCampos: Record<string, unknown> = {};
    for (const k of ['total', 'hechas', 'pendientes', 'enCurso', 'trabajoPendiente', 'vencidas', 'progreso']) {
      if (Object.hasOwn(metricas, k) && typeof metricas[k] === 'number') refsCampos[k] = ref(['metricas', k]);
    }
    (globales.metricas as { refsCampos?: unknown }).refsCampos = refsCampos;
  }
  const columnas = campo === 'datos' ? ['id','estado','prioridad','fechaLimite','responsable','vencida','tareaPadreId'] :
    campo === 'miembros' ? ['id'] : ['miembro','countsPendientes','vencidas'];
  const anteriores=Math.min(total,(pagina-1)*tamano);
  const paginable=campo==='datos';
  const vista = { nombre, globales, columnas, filas: filas.slice(0, cantidad).map((x,i) => {
    const row=objeto17A(x); return { ref:ref([campo,i]), valores:columnas.map(k=>row[k]) };
  }), pagina: { total, pagina, mostradas:cantidad, hasMore:restantes>0, restantes, anterioresNoObservadas:anteriores,
    nextRef:restantes>0?{ resultado, campo, offset:(pagina-1)*tamano+cantidad,
      accion:paginable?'NUEVA_CONSULTA_EXPLICITA_NO_AUTO':'REFERENCIA_RETENIDA_NO_CURSOR_RECUPERABLE' }:null } };
  if (Buffer.byteLength(JSON.stringify(vista))>MAX_BYTES_VISTA_GROQ) throw new Error('VISTA_EXCEDE_LIMITE');
  return { vista, rutas,referencias, parcial: total>cantidad ? `${nombre}: selección parcial, página ${pagina}, ${cantidad} filas observadas de ${total}; ${anteriores} anteriores y ${restantes} posteriores sin observar. ` +
    (paginable?'Solicite otra consulta con filtros/página explícitos; no se consultan automáticamente.':
      'Este tool no admite cursor de miembros/personas; la referencia retenida no permite recuperar otra página. Puede formular otra consulta focal mediante listados filtrados; no se promete acceso a todas las filas con este tool.') : '' };
}
