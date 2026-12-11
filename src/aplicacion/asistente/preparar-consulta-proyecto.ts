import type { LecturaRetenida17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { TareaListadoAsistente, ListadoTareasAsistente } from '../../dominio/puertos/listar-tareas-asistente.port';
import type { ResumenProyectoAsistente, Resultado } from './obtener-resumen-proyecto';
import { fallo } from './obtener-resumen-proyecto';
import type { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import { catalogarConsultaProyecto, normalizarConsulta, type ConsultaProyecto } from './catalogo-consulta-proyecto';
import { periodoConsultaProyecto, diasRetrasoProyecto, ZONA_CONSULTA_POR_DEFECTO, validarZonaConsulta } from '../../dominio/asistente/consulta-fechas-proyecto';
import { ordenarUrgenciaConsulta } from '../../dominio/asistente/urgencia-consulta-proyecto';
import { pasosConsultaLocal } from './plan-consulta-local';
import { ejecutarPlanLocal } from './ejecutar-plan-local';
import type { Guarda17A } from './guarda-17a';
import type { Control17A } from './orquestador-17a';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { claveEntidad, vincularEntidades } from './entidades-consulta-proyecto';

const citar = (s: string) => `«${Array.from(s, c => { const n = c.charCodeAt(0);
  return n < 32 || n === 127 || n >= 0x202a && n <= 0x202e || n >= 0x2066 && n <= 0x2069 || c === '«' || c === '»' ? `\\u${n.toString(16).padStart(4, '0')}` : c; }).join('')}»`;
const fecha = (s: string | null, zona: string) => s === null ? 'sin fecha registrada' : new Intl.DateTimeFormat('es-EC', { dateStyle: 'long', timeStyle: 'short', timeZone: zona }).format(new Date(s));
const oracion = (s:string) => s.endsWith('.')?s:s+'.';
const estado = { PENDIENTE: 'pendiente', EN_CURSO: 'en curso', HECHA: 'terminada' };
const tareaTexto = (t: TareaListadoAsistente, zona: string) => `${citar(t.titulo)}: ${estado[t.estado]}, prioridad ${t.prioridad.toLowerCase()}; vencimiento: ${fecha(t.fechaLimite, zona)}; ${t.responsable ? `responsable ${citar(t.responsable.nombre)}` : 'sin responsable asignado'}.`;
const orientar = 'No puedo resolver toda la consulta con precisión. Indica tareas, estados, prioridad, fechas, responsables o carga de este proyecto; usa comillas para nombres. No se ha consumido una consulta.';
function unError(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0, j = 0, n = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++n > 1) return false;
    if (a.length >= b.length) i++; if (b.length >= a.length) j++;
  }
  return n + (i < a.length || j < b.length ? 1 : 0) === 1;
}

/** Preparación autorizada ANTES del cargo: resolución y validación de TODAS las partes.
 * Lee como máximo 5 páginas de100 registros. Si no acredita población completa, aclara,
 * no convierte una página parcial en conteo ni elige una entidad por coincidencia parcial. */
export async function prepararConsultaProyecto(pregunta: string, proyectoId: string,
  registro: Pick<RegistroHerramientasAsistente, 'ejecutar'>, guarda: Pick<Guarda17A, 'verificarActual'>, control: Control17A,
  opciones: { zona?: string; zonaExplicita?: boolean; leerFechasReales?:(id:string)=>Promise<{ proyectoId:string; fechaFinalizacion:Date|null }> } = {}) {
  const zona = validarZonaConsulta(opciones.zona ?? ZONA_CONSULTA_POR_DEFECTO);
  const retenidas: LecturaRetenida17A[] = [];
  const verificacionesFechas: Array<()=>Promise<boolean>> = [];
  const verificar = async () => { try { control.comprobar();
    for (const r of retenidas) { const v = await r.verificarActual(); control.comprobar(); if (!v.ok) return false; }
    for (const v of verificacionesFechas) { if (!await v()) return false; control.comprobar(); }
    const g = await guarda.verificarActual(); control.comprobar(); return g.ok; } catch { return false; } };
  const aclarar = (texto = orientar) => ({ aclaracion: texto, verificar });
  let plan = catalogarConsultaProyecto(pregunta);
  const leer = async (nombre: Parameters<RegistroHerramientasAsistente['ejecutar']>[0], argumentos: unknown) => {
    control.comprobar(); const r = await registro.ejecutar(nombre, argumentos); control.comprobar();
    if (!r.ok) throw new Error('Lectura no disponible'); retenidas.push(r.datos); return r.datos.datos;
  };
  try {
    const resumen = await leer('obtener_resumen_proyecto', { proyectoId }) as ResumenProyectoAsistente;
    const corte = new Date(resumen.calculadoEn);
    // Valida todos los períodos ANTES de consultas de tareas/cargo.
    for (const p of plan??[]) if (p.tipo === 'tareas' && p.filtros.periodo) {
      try { periodoConsultaProyecto(p.filtros.periodo, corte, zona); } catch { return aclarar(`El período no es válido. Usa día/mes/año, «10 de diciembre de 2026» o un rango de días real, ordenado y de hasta un año. Sin año se usa el año actual en ${zona}; ambos días se incluyen. No se ha consumido una consulta.`); }
    }
    const filas: TareaListadoAsistente[] = [];
    if (!plan||plan.some(p => p.tipo === 'tareas')) {
      for (let page = 1; page <= 5; page++) {
        const d = await leer('listar_tareas', { proyectoId, page, pageSize: 100 }) as ListadoTareasAsistente;
        filas.push(...d.datos);
        if (d.meta.totalPaginas <= page) {
          if (filas.length !== d.meta.total || new Set(filas.map(t => t.id)).size !== filas.length) throw new Error('Listado cambió');
          break;
        }
        if (page === 5) return aclarar('Hay demasiadas tareas para resolver nombres o filtros con certeza. Consulta una prioridad o ventana más específica por separado. No se ha consumido una consulta.');
      }
    }
    if(!plan){
      const vinculo=vincularEntidades(pregunta,[...filas.map(t=>t.titulo),...resumen.miembros.map(m=>m.nombre),...filas.flatMap(t=>t.responsable?[t.responsable.nombre]:[])]);
      if(vinculo.ambigua)return aclarar(vinculo.ambigua+' No se ha consumido una consulta.');
      plan=catalogarConsultaProyecto(vinculo.pregunta);
      if(!plan)return aclarar('No pude identificar todos los nombres o filtros. Indica el nombre completo de la tarea o responsable; puedes usar comillas. No se ha consumido una consulta.');
      for(const p of plan)if(p.tipo==='tareas'&&p.filtros.periodo){try{periodoConsultaProyecto(p.filtros.periodo,corte,zona);}catch{return aclarar('El período no es válido. Revisa las fechas; no se ha consumido una consulta.');}}
    }
    const partes: string[] = [];
    for (const p of plan) {
      control.comprobar();
      if (p.tipo === 'heredada') {
        const r = await ejecutarPlanLocal(pasosConsultaLocal([p.intencion], proyectoId), proyectoId, { ejecutar: async (n, a) => {
          if (retenidas.length >= 12) throw new Error('Límite de lecturas');
          if (n === 'obtener_resumen_proyecto') return { ok:true as const, datos:retenidas[0]! };
          const lectura = await registro.ejecutar(n, a); if (lectura.ok) retenidas.push(lectura.datos); return lectura;
        } }, guarda, control, zona);
        if (!r.ok) throw new Error('Parte no disponible'); partes.push(r.datos.respuesta); continue;
      }
      if (p.tipo === 'miembros') { partes.push(resumen.miembros.length ? `Miembros del proyecto: ${resumen.miembros.map(m => citar(m.nombre)).join(', ')}.` : 'No hay miembros registrados en este proyecto.'); continue; }
      if (p.tipo === 'fechasProyecto') { partes.push(p.atributo?`${fecha(p.atributo==='inicio'?resumen.fechas.fechaInicio:resumen.fechas.fechaFin,zona)}.`:`Inicio: ${fecha(resumen.fechas.fechaInicio, zona)}. Fin previsto: ${fecha(resumen.fechas.fechaFin, zona)}.`); continue; }
      if (p.tipo === 'desglose') {
        const campos = { PENDIENTE:'pendientes', EN_CURSO:'enCurso', HECHA:'hechas', SIN_HACER:'trabajoPendiente' } as const;
        const etiquetas = { PENDIENTE:'Pendientes', EN_CURSO:'En curso', HECHA:'Terminadas', SIN_HACER:'Sin hacer (pendientes y en curso)' };
        partes.push(p.estados.map(e=>`${etiquetas[e]}: ${resumen.metricas[campos[e]]}.`).join(' ')); continue;
      }
      const resultado = resolverTareas(p, filas, resumen, corte, zona);
      if ('aclaracion' in resultado) return aclarar(resultado.aclaracion);
      partes.push(resultado.texto);
      if (p.tipo === 'tareas' && p.salida === 'detalle' && p.filtros.nombre && (!p.atributos||p.atributos.includes('fechaFinalizacion'))&&opciones.leerFechasReales) {
        const t = filas.find(t => claveEntidad(t.titulo) === claveEntidad(p.filtros.nombre!));
        if (t) {
          const original = await opciones.leerFechasReales(t.id); control.comprobar();
          if (original.proyectoId !== proyectoId) throw new Error('Ámbito diferente');
          const valor = original.fechaFinalizacion?.toISOString() ?? null;
          if(!p.atributos)partes.push(`Finalización real: ${fecha(valor, zona)}. No hay inicio real registrado.`);
          else if(p.atributos.includes('fechaFinalizacion'))partes.push(oracion(fecha(valor,zona)));
          verificacionesFechas.push(async () => { const actual = await opciones.leerFechasReales!(t.id); return actual.proyectoId === proyectoId && (actual.fechaFinalizacion?.toISOString() ?? null) === valor; });
        }
      }
    }
    if (!await verificar()) throw new Error('Lectura revocada');
    const respuesta = partes.filter(Boolean).join('\n\n');
    return { ejecutar: async (): Promise<Resultado<{ respuesta: string }>> => await verificar() ? { ok: true, datos: { respuesta } } : fallo('NO_DISPONIBLE') };
  } catch { throw new LecturaAsistenteNoDisponible(); }
}

function resolverTareas(p: Extract<ConsultaProyecto, { tipo: 'tareas' }>, filas: TareaListadoAsistente[], resumen: ResumenProyectoAsistente, corte: Date, zona: string): { texto: string } | { aclaracion: string } {
  const f = p.filtros; let datos = filas; let alcance = '';
  const aclarar = (s: string) => ({ aclaracion: `${s} No se ha consumido una consulta.` });
  if (p.salida==='cantidad'&&!p.soloSubtareas&&f.vencidas&&Object.keys(f).length===1)
    return {texto:`Hay ${resumen.metricas.vencidas} tareas vencidas sin hacer en el proyecto.`};
  if (p.salida === 'cantidad' && !p.soloSubtareas && Object.keys(f).length === 1 && f.estado) {
    const campos = { SIN_HACER: 'trabajoPendiente', PENDIENTE: 'pendientes', EN_CURSO: 'enCurso', HECHA: 'hechas' } as const;
    return { texto: `${resumen.metricas[campos[f.estado]]} tareas${f.estado==='SIN_HACER'?' sin hacer (pendientes y en curso)':''}.` };
  }
  if (f.nombre) {
    const n = claveEntidad(f.nombre);
    const literales=filas.filter(t=>normalizarConsulta(t.titulo)===normalizarConsulta(f.nombre!));
    const exactas = literales.length?literales:filas.filter(t=>claveEntidad(t.titulo)===n);
    const coincidencias = exactas.length ? exactas : filas.filter(t => claveEntidad(t.titulo).includes(n));
    if (['detalle', 'subtareas', 'retraso'].includes(p.salida) && coincidencias.length === 1 && claveEntidad(coincidencias[0]!.titulo) !== n)
      return aclarar(`¿Te refieres a ${citar(coincidencias[0]!.titulo)}? Confirma el nombre completo; no he elegido una tarea.`);
    if (!coincidencias.length) {
      const similares = filas.filter(t => unError(normalizarConsulta(t.titulo), n));
      return aclarar(similares.length === 1 ? `No hay coincidencia con ese nombre. ¿Te refieres a ${citar(similares[0]!.titulo)}? Confirma el nombre completo; no he elegido una tarea.` : 'No encontré una tarea con ese nombre en este proyecto. Revisa el nombre; no es una cantidad cero de trabajo.');
    }
    if (['detalle', 'subtareas', 'retraso'].includes(p.salida) && coincidencias.length !== 1)
      return aclarar(`Hay varias tareas con nombres similares: ${[...new Set(coincidencias.map(t=>citar(t.titulo)))].slice(0,3).join(', ')}. Especifica el nombre completo; si son idénticos, no puedo elegir una tarea.`);
    if (p.salida === 'subtareas') datos = filas.filter(t => t.tareaPadreId === coincidencias[0]!.id);
    else datos = coincidencias;
  }
  if (f.responsable) {
    const miembros = new Map([...resumen.miembros, ...filas.flatMap(t => t.responsable ? [t.responsable] : [])].map(m => [m.id, m]));
    const literales=[...miembros.values()].filter(m=>normalizarConsulta(m.nombre)===normalizarConsulta(f.responsable!));
    const matches = literales.length?literales:[...miembros.values()].filter(m => claveEntidad(m.nombre) === claveEntidad(f.responsable!));
    if (matches.length !== 1) return aclarar(matches.length ? 'Hay varias personas con ese nombre. No puedo elegir un responsable sin una referencia inequívoca.' : 'No encontré ese responsable autorizado en este proyecto. Revisa el nombre.');
    datos = datos.filter(t => t.responsable?.id === matches[0]!.id);
  }
  if (p.soloSubtareas) datos = datos.filter(t => t.tareaPadreId !== null);
  if (f.sinAsignar) datos = datos.filter(t => t.responsable === null);
  if (f.prioridad) datos = datos.filter(t => t.prioridad === f.prioridad);
  if (f.estado) datos = datos.filter(t => f.estado === 'SIN_HACER' ? t.estado !== 'HECHA' : t.estado === f.estado);
  if (f.vencidas) datos = datos.filter(t => t.vencida);
  if (f.periodo) {
    const v = periodoConsultaProyecto(f.periodo, corte, zona);
    alcance = '';
    datos = datos.filter(t => t.estado !== 'HECHA' && t.fechaLimite !== null && new Date(t.fechaLimite) >= v.desde && new Date(t.fechaLimite) < v.hastaExclusivo);
  }
  if (p.urgencia) {
    datos = ordenarUrgenciaConsulta(datos, corte);
    alcance = 'Más urgentes:\n';
  }
  if (p.proxima) {
    datos = datos.filter(t=>t.estado!=='HECHA'&&t.fechaLimite!==null&&+new Date(t.fechaLimite)>=+corte)
      .sort((a,b)=>+new Date(a.fechaLimite!)-+new Date(b.fechaLimite!)||(a.id<b.id?-1:a.id>b.id?1:0)).slice(0,1);
    alcance = 'Próxima tarea por vencer:\n';
  }
  if (p.salida === 'retraso') {
    const t = datos[0]; if (!t) return aclarar('La tarea no coincide con los filtros solicitados.');
    const dias = diasRetrasoProyecto(t.estado, t.fechaLimite, corte);
    return { texto: dias === null ? `${citar(t.titulo)} no tiene fecha límite registrada.` : `${citar(t.titulo)}: ${dias} días de retraso.${t.estado === 'HECHA' ? ' Está terminada.' : ''}` };
  }
  if (p.salida === 'cantidad') return { texto: `${datos.length} ${p.soloSubtareas ? 'subtareas' : 'tareas'}.` };
  if (!datos.length) return { texto: `${alcance}No hay tareas que coincidan con esos filtros en este proyecto.` };
  if(p.atributos){
    const linea=(t:TareaListadoAsistente)=>p.atributos!.flatMap(a=>a==='fechaFinalizacion'?[]:[a==='responsable'?t.responsable?citar(t.responsable.nombre):'Sin responsable asignado':a==='fechaLimite'?fecha(t.fechaLimite,zona):a==='inicio'?'No hay inicio real registrado':a==='estado'?estado[t.estado]:a==='prioridad'?t.prioridad.toLowerCase():citar(t.titulo)]).join('; ');
    if(p.salida==='detalle')return{texto:linea(datos[0]!)?oracion(linea(datos[0]!)):''};
    return{texto:datos.slice(0,20).map(t=>`${citar(t.titulo)}: ${linea(t)}`).join('\n')+(datos.length>20?'\nHay más resultados; precisa los filtros.':'')};
  }
  const campos=p.salida==='detalle'?null:[...(f.periodo||p.proxima?['fechaLimite']:[]),...(f.prioridad||p.urgencia?['prioridad']:[]),...(f.estado&&!p.urgencia&&!p.proxima?['estado']:[])];
  const fila=(t:TareaListadoAsistente)=>campos===null?tareaTexto(t,zona):`${citar(t.titulo)}${campos.length?': '+campos.map(a=>a==='fechaLimite'?fecha(t.fechaLimite,zona):a==='prioridad'?t.prioridad.toLowerCase():estado[t.estado]).join('; '):''}`;
  return { texto: `${alcance}${datos.slice(0, 20).map(fila).join('\n')}${datos.length > 20 ? '\nHay más resultados; precisa los filtros.' : ''}` };
}
