/** Utilidades exclusivas de pruebas: puertos RAM, sin SQL ni acceso a cuentas. */
import type { TareaListadoAsistente } from '../../dominio/puertos/listar-tareas-asistente.port';
import { MetricasService } from '../metricas/metricas.service';
import { calcularCargaPersona } from '../../dominio/metricas/carga-persona';
import { esVencida } from '../../dominio/metricas/progreso';
import { ordenarUrgenciaConsulta } from '../../dominio/asistente/urgencia-consulta-proyecto';
import { periodoConsultaProyecto, diasRetrasoProyecto } from '../../dominio/asistente/consulta-fechas-proyecto';
import type { ExpectativaNatural } from './catalogo-natural.banco';
import { presentarMetricaCanonica } from './consulta-canonica-local';

export const completarNatural = (s:string,tarea:string,persona:string)=>s.replaceAll('{{tarea}}',tarea).replaceAll('{{persona}}',persona);
export async function fixtureNatural(variante:number,proyectoId='proyecto-fixture') {
  const corte=new Date('2026-12-10T12:00:00Z'),zona='America/Guayaquil';
  const miembros=[{id:`persona-interna-${variante}-a`,nombre:`Luz [${variante}]+ y Mar`},{id:`persona-interna-${variante}-b`,nombre:`Sol (${variante}).*`}];
  const titulo=`Diseño (${variante})+ y pruebas`;
  const tareas:TareaListadoAsistente[]=Array.from({length:variante===2?0:9+variante},(_,i)=>{
    const estado=(['PENDIENTE','EN_CURSO','HECHA'] as const)[(i+variante)%3]!;
    const fechaLimite=i%4===3?null:new Date(+corte+([2,-2,0,7,1] as const)[i%5]!*86400000+i*60000).toISOString();
    return{id:`registro-interno-${variante}-${i}`,proyectoId,tareaPadreId:i===4?`registro-interno-${variante}-8`:null,
      titulo:i===0?titulo:`Entrega ${variante}.${i} [x]+`,estado,prioridad:(['ALTA','URGENTE','BAJA','MEDIA'] as const)[(i+variante)%4]!,
      fechaLimite,responsable:i%3===2?null:miembros[i%2]!,vencida:esVencida({estado,fechaLimite:fechaLimite?new Date(fechaLimite):null},corte)};
  });
  const contables=tareas.filter(t=>!tareas.some(h=>h.tareaPadreId===t.id)).map(t=>({estado:t.estado,fechaLimite:t.fechaLimite?new Date(t.fechaLimite):null}));
  const fisicos={tareasPrincipales:tareas.filter(t=>t.tareaPadreId===null).length,subtareas:tareas.filter(t=>t.tareaPadreId!==null).length};
  const instantanea={proyecto:{id:proyectoId,nombre:'Proyecto sintético'},calculadoEn:corte,contables,fisicos,
    historial:{desde:null,coberturaAcreditada:false as const,grupos:[],evidencia:null},
    resumenProyecto:{espacioId:'espacio-fixture',fechas:{fechaInicio:new Date('2026-01-01T12:00:00Z'),fechaFin:null},miembros}};
  const servicio=new MetricasService({leerInstantaneaVisible:async()=>instantanea});
  const resumenServicio=await servicio.obtenerResumenAsistente(proyectoId,'actor-fixture');
  const metricasServicio=await servicio.obtener(proyectoId,'actor-fixture');
  const metricas={...metricasServicio,calculadoEn:metricasServicio.calculadoEn.toISOString()};
  const resumen={proyectoId,calculadoEn:corte.toISOString(),metricas,fechas:resumenServicio.fechas,miembros};
  const carga=calcularCargaPersona({proyectoId,espacioId:'espacio-fixture',calculadoEn:corte,totalTareas:tareas.length,
    miembrosProyecto:miembros.map(m=>m.id),totalMiembrosProyecto:miembros.length,miembrosVigentes:miembros,totalMiembrosVigentes:miembros.length,
    tareas:tareas.map(t=>({...t,responsableId:t.responsable?.id??null,fechaLimite:t.fechaLimite?new Date(t.fechaLimite):null,
      tareaPadre:t.tareaPadreId?tareas.find(x=>x.id===t.tareaPadreId)!:null,subtareas:tareas.filter(x=>x.tareaPadreId===t.id)}))});
  const datosHerramienta=(nombre:string,args:unknown):unknown=>{
    const a=args as {page?:number;pageSize?:number};
    if(nombre==='obtener_resumen_proyecto')return resumen;
    if(nombre==='carga_por_persona')return carga;
    if(nombre==='estimar_termino')return{proyectoId,calculadoEn:corte.toISOString(),tareasRestantes:metricas.trabajoPendiente,estimacion:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}};
    if(nombre!=='listar_tareas')throw Error('TOOL_NO_ESPERADA');
    const page=a.page??1,size=a.pageSize??100;
    return{datos:tareas.slice((page-1)*size,page*size),meta:{pagina:page,tamanoPagina:size,total:tareas.length,totalPaginas:Math.ceil(tareas.length/size)}};
  };
  return{variante,proyectoId,corte,zona,miembros,titulo,tareas,instantanea,resumen,metricas,carga,datosHerramienta,
    pregunta:(s:string)=>completarNatural(s,titulo,miembros[0]!.nombre),
    leerFechasReales:async(id:string)=>({proyectoId,fechaFinalizacion:tareas.find(t=>t.id===id)?.estado==='HECHA'?new Date('2026-12-09T17:00:00Z'):null})};
}
type FixtureNatural=Awaited<ReturnType<typeof fixtureNatural>>;
/** Oráculo por descriptor congelado, independiente del parser. Métricas y orden
 * provienen de los servicios de dominio backend, jamás de cifras en la frase. */
export function filasEsperadas(e:ExpectativaNatural,f:FixtureNatural):TareaListadoAsistente[] {
  const filtro=e.filtros??{};let filas=f.tareas;
  if(filtro.nombre){const n=f.pregunta(filtro.nombre);const exactas=filas.filter(t=>t.titulo===n);if(e.salida==='subtareas')filas=filas.filter(t=>t.tareaPadreId===exactas[0]?.id);else filas=exactas;}
  if(filtro.responsable)filas=filas.filter(t=>t.responsable?.nombre===f.pregunta(filtro.responsable!));
  if(filtro.estado)filas=filas.filter(t=>filtro.estado==='SIN_HACER'?t.estado!=='HECHA':t.estado===filtro.estado);
  if(filtro.prioridad)filas=filas.filter(t=>t.prioridad===filtro.prioridad);
  if(filtro.sinAsignar)filas=filas.filter(t=>t.responsable===null);
  if(filtro.vencidas)filas=filas.filter(t=>t.vencida);
  if(e.soloSubtareas)filas=filas.filter(t=>t.tareaPadreId!==null);
  if(filtro.periodo){const v=periodoConsultaProyecto(filtro.periodo as 'HOY',f.corte,f.zona);filas=filas.filter(t=>t.estado!=='HECHA'&&t.fechaLimite!==null&&+new Date(t.fechaLimite)>=+v.desde&&+new Date(t.fechaLimite)<+v.hastaExclusivo);}
  if(e.urgencia)filas=ordenarUrgenciaConsulta(filas,f.corte);
  if(e.proxima)filas=filas.filter(t=>t.estado!=='HECHA'&&t.fechaLimite!==null&&+new Date(t.fechaLimite)>=+f.corte).sort((a,b)=>+new Date(a.fechaLimite!)-+new Date(b.fechaLimite!)||a.id.localeCompare(b.id)).slice(0,1);
  return filas;
}
export function comprobarRespuestaNatural(texto:string,esperado:readonly ExpectativaNatural[],f:FixtureNatural,pregunta='') {
  expect(texto).not.toMatch(/no puedo resolver|no se ha consumido|registro-interno-|persona-interna-|proyecto-fixture|calculadoEn|proyectoId|"datos"|"meta"|pagina|tamanoPagina/i);
  const campos={PENDIENTE:'pendientes',EN_CURSO:'enCurso',HECHA:'hechas',SIN_HACER:'trabajoPendiente'} as const;
  const etiquetas={PENDIENTE:'Pendientes',EN_CURSO:'En curso',HECHA:'Terminadas',SIN_HACER:'Sin hacer (pendientes y en curso)'};
  const titulos=new Set<string>();
  for(const e of esperado){
    const m=f.metricas;
    if(e.tipo==='total')expect(texto).toContain(presentarMetricaCanonica('total',m));
    if(e.tipo==='progreso')expect(texto).toContain(presentarMetricaCanonica('progreso',m));
    if(e.tipo==='estados'){
      if(e.estados)for(const estado of e.estados){const k=estado as keyof typeof campos;expect(texto).toContain(`${etiquetas[k]}: ${m[campos[k]]}.`);}
      else expect(texto).toContain(presentarMetricaCanonica('estados',m));
    }
    if(e.tipo==='resumen'){expect(texto).toContain(`${m.pendientes} pendientes, ${m.enCurso} en curso y ${m.hechas} terminadas`);expect(texto).toContain(presentarMetricaCanonica('progreso',m));}
    if(e.tipo==='miembros')for(const p of f.miembros)expect(texto).toContain(p.nombre);
    if(e.tipo==='fechasProyecto'){
      const q=pregunta.toLowerCase();if(!q.includes('de fin')||q.includes('inicio'))expect(texto).toContain('1 de enero de 2026');
      if(!q.includes('de inicio')||q.includes(' y fin'))expect(texto).toContain('sin fecha registrada');
    }
    if(e.tipo==='estimacion'){expect(texto).toMatch(new RegExp(`(?:Queda|Quedan) ${m.trabajoPendiente} tareas? por completar`));expect(texto).toContain('No hay historial acreditado suficiente');}
    if(e.tipo==='carga'){
      for(const p of f.carga.personas){expect(texto).toContain(`«${p.miembro.nombre}»: ${p.countsPendientes} tarea`);expect(texto).toMatch(new RegExp(`; ${p.vencidas} vencida`));}
      for(const c of f.carga.categorias)expect(texto).toContain(`${c.tipo==='SIN_ASIGNAR'?'Sin asignar':'Exmiembros'}: ${c.countsPendientes} tarea`);
    }
    if(e.tipo!=='tareas')continue;
    const filas=filasEsperadas(e,f);
    if(e.salida==='cantidad'){
      const k=e.filtros?.estado as keyof typeof campos|undefined;
      const n=k&&Object.keys(e.filtros!).length===1&&!e.soloSubtareas?m[campos[k]]:filas.length;
      expect(texto).toMatch(new RegExp(`${n} (?:tareas|subtareas)`));
      if(k==='SIN_HACER')expect(texto).toMatch(/pendientes y en curso/);
      continue;
    }
    if(e.salida==='retraso'){
      const t=filas[0];if(t){titulos.add(t.titulo);expect(texto).toContain(`${diasRetrasoProyecto(t.estado,t.fechaLimite,f.corte)} días de retraso`);}continue;
    }
    if(!filas.length){expect(texto).toContain('No hay tareas que coincidan');continue;}
    let anterior=-1;
    for(const t of filas.slice(0,20)){
      const q=pregunta.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/"[^"]*"/g,' entidad ');
      const selector=e.salida==='detalle'&&!/detalle|ficha|informacion completa/.test(q)&&/responsable|fecha|vence/.test(q);
      if(selector){
        if(/responsable/.test(q)){expect(texto).toContain(t.responsable?`«${t.responsable.nombre}»`:'Sin responsable asignado');expect(texto).not.toContain('prioridad');}
        if(/fecha limite|vence/.test(q)){const fecha=new Intl.DateTimeFormat('es-EC',{dateStyle:'long',timeStyle:'short',timeZone:f.zona}).format(new Date(t.fechaLimite!));expect(texto).toContain(fecha);expect(texto).not.toContain('prioridad');}
        continue;
      }
      titulos.add(t.titulo);expect(texto).toContain(`«${t.titulo}»`);
      const indice=texto.indexOf(`«${t.titulo}»`);if(e.urgencia){expect(indice).toBeGreaterThan(anterior);anterior=indice;}
      const estado={HECHA:'terminada',EN_CURSO:'en curso',PENDIENTE:'pendiente'}[t.estado];
      if(e.salida==='detalle')expect(texto).toContain(`«${t.titulo}»: ${estado}, prioridad ${t.prioridad.toLowerCase()}`);
      else {
        if(e.filtros?.estado&&!e.urgencia&&!e.proxima)expect(texto).toContain(estado);
        if(e.filtros?.prioridad||e.urgencia)expect(texto).toContain(t.prioridad.toLowerCase());
      }
      const fecha=t.fechaLimite===null?'sin fecha registrada':new Intl.DateTimeFormat('es-EC',{dateStyle:'long',timeStyle:'short',timeZone:f.zona}).format(new Date(t.fechaLimite));
      if(e.filtros?.periodo||e.proxima||e.salida==='detalle')expect(texto).toContain(fecha);
      if(e.salida==='detalle'){
        expect(texto).toContain(`Finalización real: ${t.estado==='HECHA'?'9 de diciembre de 2026, 12:00':'sin fecha registrada'}.`);
        expect(texto).toContain('No hay inicio real registrado');
      }
      if(e.salida==='detalle'){if(t.responsable)expect(texto).toContain(`responsable «${t.responsable.nombre}»`);else expect(texto).toContain('sin responsable asignado');}
    }
  }
  // Ninguna tarea ajena a TODOS los filtros/cláusulas, ni una respuesta parcial.
  for(const t of f.tareas)if(!titulos.has(t.titulo))expect(texto).not.toContain(`«${t.titulo}»`);
}
