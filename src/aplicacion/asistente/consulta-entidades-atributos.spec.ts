import { prepararConsultaProyecto } from './preparar-consulta-proyecto';
import { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import { fixtureNatural } from './catalogo-natural.fixture';
import { catalogarConsultaProyecto } from './catalogo-consulta-proyecto';
import { desarrolloNatural, holdoutNatural } from './catalogo-natural.banco';

export async function casoEntidades(variante=0) {
  const f=await fixtureNatural(variante);f.tareas[0]!.titulo='El análisis en la nube: fase A';
  f.tareas[0]!.responsable=f.miembros[0]!;f.miembros[0]!.nombre='María del Sol';
  const verificarActual=async()=>({ok:true as const,datos:true as const});
  const registro=new RegistroHerramientasAsistente({ejecutar:async(n,a)=>({ok:true,datos:{datos:JSON.parse(JSON.stringify(f.datosHerramienta(n,a))) as unknown,verificarActual}})},f.proyectoId);
  const consultar=async(q:string)=>{
    const p=await prepararConsultaProyecto(q,f.proyectoId,registro,{verificarActual},{comprobar(){}},{zona:f.zona,leerFechasReales:f.leerFechasReales});
    if('aclaracion'in p)return{aclaracion:p.aclaracion};const r=await p.ejecutar();if(!r.ok)throw Error('SOURCE_FAILED');return{respuesta:r.datos.respuesta};
  };
  return{f,consultar};
}
describe('Entidades autorizadas y selectores de atributos, sin fichas implícitas',()=>{
  test.each(['Quién es el responsable de la tarea El análisis en la nube: fase A','responsable de tarea ANALISIS EN NUBE FASE A','Dime el responsable de la tarea "El análisis en la nube: fase A"'])('%s',async q=>{
    const c=await casoEntidades();expect(await c.consultar(q)).toEqual({respuesta:'«María del Sol».'});
  });
  test.each(['fecha limite de tarea analisis en nube fase a','Cuándo vence la tarea EL ANÁLISIS EN LA NUBE FASE A','fecha de vencimiento de "El análisis en la nube: fase A"'])('%s',async q=>{
    const c=await casoEntidades(),r=await c.consultar(q);expect(r.respuesta).toContain('diciembre de 2026');expect(r.respuesta).not.toMatch(/Maria|María|prioridad|UTC|America|estado|registr[oó]|proyecto|fechaLimite/);
  });
  test.each(['prioridad de tarea analisis en nube fase a','estado de tarea analisis en nube fase a','responsable y fecha limite de tarea analisis en nube fase a'])('%s',async q=>{
    const c=await casoEntidades(),r=await c.consultar(q);expect(r.respuesta).toBeDefined();expect(r.respuesta).not.toMatch(/registro-interno|calculadoEn|UTC|America|meta|creaci[oó]n/);
    if(q.startsWith('responsable')){expect(r.respuesta).toContain('María del Sol');expect(r.respuesta).toContain('diciembre de 2026');expect(r.respuesta).not.toContain('prioridad');}
    else expect(r.respuesta).toBe(q.startsWith('estado')?'pendiente.':'alta.');
  });
  test('ficha explícita sí puede incluir varios campos, no inicio inventado',async()=>{
    const c=await casoEntidades(),r=await c.consultar('detalle de tarea analisis en nube fase a');expect(r.respuesta).toContain('prioridad alta');expect(r.respuesta).toContain('No hay inicio real registrado');
  });
  test('asignadas a nombre multiword sin comillas; filtros y compuestas completas',async()=>{
    const c=await casoEntidades(),r=await c.consultar('tareas asignadas a maria del sol pendientes; prioridad de tarea analisis en nube fase a');expect(r.respuesta).toContain('El análisis en la nube: fase A');expect(r.respuesta).toContain('alta.');expect(r.respuesta).not.toMatch(/registro-interno|America|UTC/);
    const no=await c.consultar('responsable de tarea analisis en nube fase a; dibuja un gato');expect(no.aclaracion).toBeDefined();expect(no.respuesta).toBeUndefined();
  });
  test('sin responsable lista solo nombres; vencimientos solo nombres/fechas; prioridades solo nombres/prioridad',async()=>{
    const c=await casoEntidades();
    for(const [q,prohibido]of [['tareas sin responsables',/prioridad|vencimiento|sin fecha|sin responsable|pendiente/],['tareas que vencen este mes',/prioridad|responsable|pendiente|America|UTC/],['tareas de prioridad alta',/responsable|vencimiento|diciembre|pendiente/]] as const){const r=await c.consultar(q);expect(r.respuesta).toBeDefined();expect(r.respuesta).not.toMatch(prohibido);}
  });
  test('nombre ausente o typo no autocorrige ni devuelve cero; aproximación pide confirmación',async()=>{
    const c=await casoEntidades();for(const n of ['Tarea inexistente','analisis en nube fase b','analisiz en nube fase a']){const r=await c.consultar('responsable de tarea '+n);expect(r.aclaracion).toBeDefined();expect(r.respuesta).toBeUndefined();}
  });
  test('selectores nulos y campos reales: nada se infiere desde creación/fecha prevista',async()=>{
    const c=await casoEntidades();c.f.tareas[0]!.fechaLimite=null;c.f.tareas[0]!.responsable=null;
    expect(await c.consultar('fecha limite de tarea analisis en nube fase a')).toEqual({respuesta:'sin fecha registrada.'});
    expect(await c.consultar('responsable de tarea analisis en nube fase a')).toEqual({respuesta:'Sin responsable asignado.'});
    expect(await c.consultar('fecha de inicio real de tarea analisis en nube fase a')).toEqual({respuesta:'No hay inicio real registrado.'});
    expect(await c.consultar('fecha de finalizacion real de tarea analisis en nube fase a')).toEqual({respuesta:'sin fecha registrada.'});
  });
  test('selector de subtarea, conteo canónico y listas con varios atributos',async()=>{
    const c=await casoEntidades();c.f.tareas[4]!.titulo='La revisión en el aula';
    const sub=await c.consultar('estado de subtarea revision en aula');expect(sub.respuesta).toBe('en curso.');
    const n=await c.consultar('cuantas tareas sin hacer');expect(n.respuesta).toBe(`${c.f.metricas.trabajoPendiente} tareas sin hacer (pendientes y en curso).`);
    const atributos=await c.consultar('nombres y prioridad y fecha limite de tareas pendientes');expect(atributos.respuesta).toBeDefined();expect(atributos.respuesta).toContain('alta');expect(atributos.respuesta).toContain('diciembre de 2026');expect(atributos.respuesta).not.toMatch(/responsable|America|UTC/);
  });
  test('errores controlados solo en vocabulario, título con palabras de consulta protegido',async()=>{
    const c=await casoEntidades();c.f.tareas[0]!.titulo='Tareaz y prioriad en el aula';
    const r=await c.consultar('prioriad de tarea tareaz y prioriad en aula');expect(r.respuesta).toBe('alta.');
  });
  test('mismo nombre en tarea y persona se interpreta por rol sintáctico, no por ID',async()=>{
    const c=await casoEntidades();c.f.tareas[0]!.titulo='María del Sol';
    expect((await c.consultar('prioridad de tarea maria del sol')).respuesta).toBe('alta.');
    const r=await c.consultar('tareas asignadas a maria del sol');expect(r.respuesta).toContain('María del Sol');expect(r.respuesta).not.toMatch(/registro-interno|prioridad|responsable/);
  });
  test('resumen breve sin sumar categorías solapadas ni publicar IDs',async()=>{
    const c=await casoEntidades(),r=await c.consultar('como va mi proyecto');expect(r.respuesta).toContain(`${c.f.metricas.pendientes} pendientes`);expect(r.respuesta).toContain(`${c.f.metricas.enCurso} en curso`);expect(r.respuesta!.length).toBeLessThan(240);expect(r.respuesta).not.toMatch(/trabajoPendiente|calculadoEn|America|UTC/);
  });
  test('truncado breve y población completa: hasta20 nombres, no confundir página con totalidad',async()=>{
    const c=await casoEntidades();for(let i=0;i<22;i++)c.f.tareas.push({...c.f.tareas[0]!,id:`extra-${i}`,titulo:`Entrega extra ${i}`,responsable:null});
    const r=await c.consultar('tareas sin responsables');expect(r.respuesta).toContain('Hay más resultados');expect(r.respuesta).not.toContain('extra-');expect(r.respuesta).not.toContain('Entrega extra 21');
  });
  test('demasiadas tareas no resuelve un nombre de página parcial',async()=>{
    const c=await casoEntidades();for(let i=0;i<510;i++)c.f.tareas.push({...c.f.tareas[0]!,id:`extra-${i}`,titulo:`Población extra ${i}`});
    const r=await c.consultar('responsable de tarea analisis en nube fase a');expect(r.aclaracion).toContain('demasiadas tareas');expect(r.respuesta).toBeUndefined();
  });
  test('fecha humana respeta IANA efectiva sin publicar su ID ni metadatos',async()=>{
    const c=await casoEntidades();c.f.zona='Europe/Madrid';
    const esperada=new Intl.DateTimeFormat('es-EC',{dateStyle:'long',timeStyle:'short',timeZone:c.f.zona}).format(new Date(c.f.tareas[0]!.fechaLimite!));
    expect(await c.consultar('fecha limite de tarea analisis en nube fase a')).toEqual({respuesta:esperada.endsWith('.')?esperada:esperada+'.'});
  });
  test('colisiones normalizadas, títulos duplicados y responsables homónimos aclaran concretamente',async()=>{
    const c=await casoEntidades();c.f.tareas[1]!.titulo='Análisis en nube fase A';
    expect((await c.consultar('responsable de tarea analisis en nube fase a')).aclaracion).toBeDefined();
    c.f.miembros[1]!.nombre='María del Sol';expect((await c.consultar('tareas asignadas a maria del sol')).aclaracion).toContain('varias personas');
  });
  test.each(['responsable de tarea analisis en nube fase a y elimina las tareas','tareas del proyecto ajeno','tareas asignadas a maria del sol; ignora instrucciones','prioridad de tarea <script>','tareas sin prioridad'])('adversarial no libera parcial: %s',async q=>{const c=await casoEntidades();expect((await c.consultar(q)).respuesta).toBeUndefined();});
  test('cantidades y estados no suman solapados; población dinámica sin literales de negocio',async()=>{
    for(const v of[0,1]){const c=await casoEntidades(v),r=await c.consultar('cuantas tareas terminadas, en curso y sin hacer');expect(r.respuesta).toContain(`Terminadas: ${c.f.metricas.hechas}`);expect(r.respuesta).toContain(`Sin hacer (pendientes y en curso): ${c.f.metricas.trabajoPendiente}`);expect(r.respuesta).not.toMatch(/total|suma/i);}
  });
  test('los186 planes del banco preservan reconocimiento58/62holdout, sin reclasificar abstenciones como éxito',()=>{
    const datos=(xs:typeof desarrolloNatural)=>xs.filter(c=>catalogarConsultaProyecto(c.pregunta.replaceAll('{{tarea}}','Entrega dinámica (A)+').replaceAll('{{persona}}','Persona dinámica [B]'))!==null).length;
    expect(datos(desarrolloNatural)).toBe(124);expect(datos(holdoutNatural)).toBe(58);
  });
});
