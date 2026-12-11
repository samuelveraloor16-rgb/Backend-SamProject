import { writeFileSync, mkdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { catalogarConsultaProyecto, type ConsultaProyecto } from './catalogo-consulta-proyecto';
import { desarrolloNatural, holdoutNatural, negativasNaturales, type ExpectativaNatural, type CasoNatural } from './catalogo-natural.banco';
import { fixtureNatural, comprobarRespuestaNatural } from './catalogo-natural.fixture';
import { prepararConsultaProyecto } from './preparar-consulta-proyecto';
import { RegistroHerramientasAsistente } from './registro-herramientas-17a';

export function significado(p:ConsultaProyecto):ExpectativaNatural {
  if(p.tipo==='desglose')return{tipo:'estados',estados:p.estados};
  if(p.tipo!=='heredada')return p.tipo==='tareas'?{tipo:'tareas',filtros:p.filtros as ExpectativaNatural['filtros'],salida:p.salida,...(p.urgencia?{urgencia:true}:{}),...(p.proxima?{proxima:true}:{}),...(p.soloSubtareas?{soloSubtareas:true}:{})}:{tipo:p.tipo};
  const i=p.intencion;
  if(i.tipo==='metrica'){
    const estados={pendientes:'PENDIENTE',enCurso:'EN_CURSO',hechas:'HECHA'} as const;
    if(i.campo in estados)return{tipo:'tareas',salida:'cantidad',filtros:{estado:estados[i.campo as keyof typeof estados]}};
    if(i.campo==='vencidas')return{tipo:'tareas',salida:'cantidad',filtros:{vencidas:true}};
    return{tipo:i.campo as 'total'|'estados'|'progreso'};
  }
  if(i.tipo==='listado')return{tipo:'tareas',salida:'lista',filtros:{...(i.prioridad?{prioridad:i.prioridad}:{}),...(i.vencidas?{vencidas:true}:{})}};
  if(i.tipo==='proximos')return{tipo:'tareas',salida:'lista',filtros:{periodo:i.ventana==='ESTA_SEMANA'?'SEMANA':i.ventana}};
  return{tipo:i.tipo};
}
export const instanciar = (s:string,tarea='Entrega dinámica (A)+',persona='Persona dinámica [B]')=>s.replaceAll('{{tarea}}',tarea).replaceAll('{{persona}}',persona);
export function reconocerCaso(c:CasoNatural) {
  const p=catalogarConsultaProyecto(instanciar(c.pregunta));
  const esperado=c.esperado.map(e=>JSON.parse(instanciar(JSON.stringify(e))) as ExpectativaNatural);
  return {p,esperado,actual:p?.map(significado)};
}
describe('Banco desarrollo fijado: reconocimiento semántico, no orientación',()=>{
  test.each(desarrolloNatural.map(c=>[c.id,c] as const))('%s',(_id,c)=>{
    const r=reconocerCaso(c);expect({pregunta:c.pregunta,plan:r.actual}).toEqual({pregunta:c.pregunta,plan:r.esperado});
  });
});
describe('Negativas fijadas: no inferir una intención parcial',()=>{
  test.each(negativasNaturales)('%s',q=>expect(catalogarConsultaProyecto(instanciar(q))).toBeNull());
});
describe('Semántica desarrollo: cada formulación con dos poblaciones/nombres/estados dinámicos',()=>{
  test.each(desarrolloNatural.map(c=>[c.id,c] as const))('%s',async(_id,c)=>{
    for(const variante of [0,1]){
      const f=await fixtureNatural(variante);
      const verificarActual=async()=>({ok:true as const,datos:true as const});
      const registro=new RegistroHerramientasAsistente({ejecutar:async(n,a)=>({ok:true,datos:{datos:JSON.parse(JSON.stringify(f.datosHerramienta(n,a))) as unknown,verificarActual}})},f.proyectoId);
      const p=await prepararConsultaProyecto(f.pregunta(c.pregunta),f.proyectoId,registro,{verificarActual},{comprobar(){}},{zona:f.zona,leerFechasReales:f.leerFechasReales});
      expect('ejecutar' in p).toBe(true);if(!('ejecutar'in p))return;
      const r=await p.ejecutar();expect(r.ok).toBe(true);if(!r.ok)return;
      comprobarRespuestaNatural(r.datos.respuesta,c.esperado,f,c.pregunta);
    }
  });
});
describe('Estructura y abstenciones legítimas, separadas del reconocimiento correcto',()=>{
  async function preparar(f:Awaited<ReturnType<typeof fixtureNatural>>,q:string){
    const verificarActual=async()=>({ok:true as const,datos:true as const});
    const registro=new RegistroHerramientasAsistente({ejecutar:async(n,a)=>({ok:true,datos:{datos:JSON.parse(JSON.stringify(f.datosHerramienta(n,a))) as unknown,verificarActual}})},f.proyectoId);
    return prepararConsultaProyecto(q,f.proyectoId,registro,{verificarActual},{comprobar(){}},{zona:f.zona,leerFechasReales:f.leerFechasReales});
  }
  test('enumeración no es filtro contradictorio; repetir pregunta/objeto no pierde una intención',()=>{
    expect(catalogarConsultaProyecto('cuantas tareas hay y cuantas tareas estan hechas')).toHaveLength(2);
    expect(catalogarConsultaProyecto('tareas pendientes y tareas urgentes')).toHaveLength(2);
    expect(catalogarConsultaProyecto('tareas pendientes y urgentes')).toEqual([expect.objectContaining({filtros:{estado:'PENDIENTE',prioridad:'URGENTE'}})]);
    expect(catalogarConsultaProyecto('cuantas tareas pendientes en curso')).toBeNull();
    expect(catalogarConsultaProyecto('proxima tarea mas urgente que vence')).toBeNull();
    expect(catalogarConsultaProyecto('cuantas tareas pendientes o terminadas')).toBeNull();
  });
  test('nombre exacto único prevalece sobre un prefijo parecido, sin falsa ambigüedad',async()=>{
    const f=await fixtureNatural(0);f.tareas.push({...f.tareas[0]!,id:'registro-extra',titulo:f.titulo+' ampliado'});
    const p=await preparar(f,`detalle de "${f.titulo}"`);expect('ejecutar'in p).toBe(true);
    if('ejecutar'in p){const r=await p.ejecutar();expect(r.ok).toBe(true);if(r.ok)expect(r.datos.respuesta).not.toContain('ampliado');}
  });
  test('dos títulos exactos son ambigüedad real y descartan también el total compuesto',async()=>{
    const f=await fixtureNatural(0);f.tareas.push({...f.tareas[0]!,id:'registro-duplicado'});
    const p=await preparar(f,`cuantas tareas hay; detalle de "${f.titulo}"`);
    expect('aclaracion'in p).toBe(true);if('aclaracion'in p){expect(p.aclaracion).toContain('varias tareas');expect(p.aclaracion).not.toContain('El proyecto tiene');}
  });
  test('dos miembros homónimos aclaran; no elige por tarea/responsable ni por ID',async()=>{
    const f=await fixtureNatural(0);f.miembros[1]!.nombre=f.miembros[0]!.nombre;
    const p=await preparar(f,f.pregunta('tareas asignadas a "{{persona}}"'));
    expect('aclaracion'in p).toBe(true);if('aclaracion'in p)expect(p.aclaracion).toContain('varias personas');
  });
  test('nombre desconocido no es vacío ni admite la parte conocida de la compuesta',async()=>{
    const f=await fixtureNatural(1);const p=await preparar(f,'cuantas tareas hay; detalle de "Entidad ausente"');
    expect('aclaracion'in p).toBe(true);if('aclaracion'in p){expect(p.aclaracion).toContain('No encontré');expect(p.aclaracion).not.toContain('El proyecto tiene');}
  });
  test('proyecto vacío devuelve ceros y listados vacíos, no ausencia de fuente',async()=>{
    const f=await fixtureNatural(2);const p=await preparar(f,'cuantas tareas hay; cuantas tareas terminadas, en curso y sin hacer; proxima tarea que vence; tareas mas urgentes; tareas sin responsables');
    expect('ejecutar'in p).toBe(true);if('ejecutar'in p){const r=await p.ejecutar();expect(r.ok).toBe(true);if(r.ok)comprobarRespuestaNatural(r.datos.respuesta,[{tipo:'total'},{tipo:'estados',estados:['HECHA','EN_CURSO','SIN_HACER']},{tipo:'tareas',salida:'lista',proxima:true,filtros:{estado:'SIN_HACER'}},{tipo:'tareas',salida:'lista',urgencia:true,filtros:{estado:'SIN_HACER'}},{tipo:'tareas',salida:'lista',filtros:{sinAsignar:true}}],f);}
  });
  test('límites: sexta cláusula permitida, séptima o conectores excesivos no producen parcial',()=>{
    expect(catalogarConsultaProyecto(Array(6).fill('miembros del proyecto').join(';'))).toHaveLength(6);
    expect(catalogarConsultaProyecto(Array(7).fill('miembros del proyecto').join(';'))).toBeNull();
    expect(catalogarConsultaProyecto(Array(30).fill('tareas').join(' y '))).toBeNull();
  });
  test('compatibilidad previa fuera del banco: vistas por prioridad, trabajo restante y próximas',()=>{
    for(const q of ['prioridades','tareas por prioridad','trabajo restante','pendientes','proximas tareas a vencer'])expect(catalogarConsultaProyecto(q)).not.toBeNull();
  });
  test('cantidad de vencidas sin otros filtros conserva RF22, no cuenta padres dos veces',async()=>{
    const f=await fixtureNatural(0);f.tareas[8]!.estado='PENDIENTE';f.tareas[8]!.vencida=true;
    const p=await preparar(f,'cuantas tareas vencidas hay');expect('ejecutar'in p).toBe(true);if('ejecutar'in p){const r=await p.ejecutar();expect(r.ok).toBe(true);if(r.ok)expect(r.datos.respuesta).toBe(`Hay ${f.metricas.vencidas} tareas vencidas sin hacer en el proyecto.`);}
  });
});
describe('HOLDOUT fijo: medición única posterior sin afinar reglas',()=>{
  test('evalúa el banco completo, publica denominadores y errores sin falsear éxito',()=>{
    const medir=(casos:readonly CasoNatural[])=>{
      const filas=casos.map(c=>{const r=reconocerCaso(c);return{id:c.id,categoria:c.esperado.map(e=>e.tipo).join('+'),reconocida:r.p!==null,correcta:isDeepStrictEqual(r.actual,r.esperado),actual:r.actual,esperado:r.esperado};});
      return{denominador:casos.length,reconocidas:filas.filter(f=>f.reconocida).length,correctas:filas.filter(f=>f.correcta).length,filas};
    };
    const desarrollo=medir(desarrolloNatural),holdout=medir(holdoutNatural);
    const negativas=negativasNaturales.map((q,i)=>({id:i+1,falsoPositivo:catalogarConsultaProyecto(instanciar(q))!==null}));
    mkdirSync('.artifacts/catalogo-natural',{recursive:true});
    writeFileSync('.artifacts/catalogo-natural/reconocimiento.json',JSON.stringify({desarrollo,holdout,negativas:{denominador:negativas.length,falsosPositivos:negativas.filter(n=>n.falsoPositivo).length,filas:negativas}},null,2));
    expect(holdout.denominador).toBe(62);expect(desarrollo.denominador).toBe(124);expect(negativas).toHaveLength(34);
    // No exigir100% a un holdout: sus fallos son resultados, no invitaciones a sobreajustarlo.
  });
});
