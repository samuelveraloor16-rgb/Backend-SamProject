import { ProveedorGroqChat } from './proveedor-groq-chat';
import { MinimizacionGroq } from './minimizacion-groq';
import { vistaCompactaGroq, MAX_BYTES_VISTA_GROQ } from './vista-compacta-groq';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { codificarArgumentosB3 } from './codec-argumentos-b3';
import { GROQ_MODEL } from './config-groq';
import { obtenerMedidorGroqLocal } from './tokenizer-groq-local';
import { renderRespuesta17A } from '../../aplicacion/asistente/render-respuesta-17a';
import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
const p='proyecto-fixture';const t='2026-12-08T00:00:00.000Z';
const rows=(total:number)=>Array.from({length:total},(_,i)=>({id:`t-${i}`,titulo:`Título sintético ${i}`,estado:'PENDIENTE',prioridad:'ALTA',
  fechaLimite:t,proyectoId:p,tareaPadreId:null,responsable:{id:`m-${i}`,nombre:`Persona sintética ${i}`},vencida:true}));
function response(tool:boolean,refs:unknown=[{resultado:0,ruta:['datos',0]}],args:unknown={proyectoId:'proyecto:actual',pageSize:5},nombre:NombreTool17A='listar_tareas'){
  return {estado:200,cabeceras:{'content-type':'application/json'},cuerpo:JSON.stringify({id:'chat-fixture',object:'chat.completion',created:1,model:GROQ_MODEL,
    usage:{prompt_tokens:20,completion_tokens:10,total_tokens:30},choices:[{index:0,finish_reason:tool?'tool_calls':'stop',message:{role:'assistant',
      ...(tool?{content:null,tool_calls:[{id:'call-fixture',type:'function',function:{name:nombre,arguments:JSON.stringify(codificarArgumentosB3(nombre,args,'proyecto:actual'))}}]}:
        {content:JSON.stringify({tipo:'final',referencias:refs})})}}]})};
}
describe('Vista compacta sintética local, sin proveedor remoto',()=>{
  test.each([25,100])('proyecto%d filas locales: fetch5, metatotal literal, final tokenizable <=2150',async total=>{
    const all=rows(total);const canonical={datos:all.slice(0,5),meta:{pagina:1,tamanoPagina:5,total,totalPaginas:Math.ceil(total/5)}};
    const e:EntradaProveedor17A={pregunta:'Lista las tareas vencidas',herramientas:schemas17A,resultados:[]};
    const bodies:string[]=[];const medidas:number[]=[];const medir=obtenerMedidorGroqLocal();
    const send=jest.fn(async peticion=>{bodies.push(peticion.cuerpo);return response(bodies.length===1);});
    const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:send},deadlineMs:15000,maxRoundtrips:3,
      maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,registrarUso:()=>{},
      medirEntradaExacta:async body=>{const n=await medir(body);medidas.push(n);return n;}});
    expect(await provider.responder(e)).toMatchObject({tipo:'herramienta',argumentos:{proyectoId:p,pageSize:5}});
    const wireSchema=JSON.parse(bodies[0]!).tools.find((x:{function:{name:string}})=>x.function.name==='listar_tareas').function.parameters.properties.pageSize;
    expect(wireSchema.anyOf).toHaveLength(2);expect(wireSchema.anyOf[0].properties.estado.enum).toEqual(['ausente']);
    expect(wireSchema.anyOf[1].properties.valor.maximum).toBe(5);
    e.resultados.push({nombre:'listar_tareas',datos:canonical});
    const decision=await provider.responder(e) as {referencias:unknown};
    expect(medidas).toHaveLength(2);expect(medidas.every(n=>n<=2150)).toBe(true);
    const final=JSON.parse(bodies[1]!);expect(final.tools).toBeUndefined();
    const view=JSON.parse(final.messages[2].content).resultados[0];expect(view.filas).toHaveLength(5);
    expect(view.pagina).toMatchObject({total,mostradas:5,hasMore:true,restantes:total-5});expect(view.pagina.nextRef.accion).toBe('NUEVA_CONSULTA_EXPLICITA_NO_AUTO');
    expect(Buffer.byteLength(JSON.stringify(view))).toBeLessThanOrEqual(MAX_BYTES_VISTA_GROQ);
    expect(provider.avisoParcial()).toContain(`${total-5} posteriores sin observar`);
    const rendered=renderRespuesta17A(decision.referencias,e.resultados);expect(rendered).toContain('Título sintético 0');expect(rendered).toContain(`"total":${total}`);
    expect(e.resultados[0]!.datos).toEqual(canonical);expect(all).toHaveLength(total);
    expect(bodies[1]).not.toContain('Persona sintética');expect(bodies[1]).not.toContain('Título sintético');
  },20000);
  test('filtros/page explícitos no reinterpretados; tamaño>5 no se recorta silenciosamente',async()=>{
    const send=jest.fn(async()=>response(true,[],{proyectoId:'proyecto:actual',estado:'EN_CURSO',prioridad:'URGENTE',page:3,pageSize:20}));
    const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:send},deadlineMs:1000,maxRoundtrips:3,maxInputTokens:2150,maxOutputTokens:500,
      vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{}});
    expect(await provider.responder({pregunta:'filtra',herramientas:schemas17A,resultados:[]})).toMatchObject({tipo:'salida_invalida_b2'});
    expect(send).toHaveBeenCalledTimes(1);
  });
  test('diagnóstico separa referencia canónica inválida de ruta válida no ofrecida; sin exponer ruta',async()=>{
    const data={proyectoId:p,calculadoEn:t,metricas:{proyectoId:p,calculadoEn:t,total:3,hechas:1,pendientes:1,enCurso:1,trabajoPendiente:2,vencidas:0,progreso:33.3,
      ritmo:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}},fechas:{fechaInicio:null,fechaFin:null},miembros:[]};
    for(const [ruta,expected] of [[['metricas','inexistente'],'FINAL_REFERENCIA_ERROR'],[['metricas','proyectoId'],'FINAL_RUTA_NO_OFRECIDA']] as const){
      const observe=jest.fn();let calls=0;
      const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:async()=>response(++calls===1,[{resultado:0,ruta}],{proyectoId:'proyecto:actual'},'obtener_resumen_proyecto')},
        deadlineMs:1000,maxRoundtrips:3,maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{},observarEtapa:observe});
      const e:EntradaProveedor17A={pregunta:'Resumen',herramientas:schemas17A,resultados:[]};await provider.responder(e);e.resultados.push({nombre:'obtener_resumen_proyecto',datos:data});
      expect(await provider.responder(e)).toMatchObject({tipo:'salida_invalida_b2'});expect(observe).toHaveBeenCalledWith(expected);
      expect(JSON.stringify(observe.mock.calls)).not.toContain('inexistente');
    }
  });
  test('referencias escalares métricas publicadas, verificadas y renderizadas sin ampliar identidad', async()=>{
    const data={proyectoId:p,calculadoEn:t,metricas:{proyectoId:p,calculadoEn:t,total:3,hechas:1,pendientes:1,enCurso:1,trabajoPendiente:2,vencidas:0,progreso:33.3,
      ritmo:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}},fechas:{fechaInicio:null,fechaFin:null},miembros:[]};
    const view=vistaCompactaGroq('obtener_resumen_proyecto',new MinimizacionGroq(p).resultado('obtener_resumen_proyecto',data),0);
    expect(view.rutas).toContainEqual(['metricas','trabajoPendiente']);expect(view.rutas).not.toContainEqual(['metricas','proyectoId']);
    const contextual=renderRespuesta17A([{resultado:0,ruta:['metricas','pendientes']}],[{nombre:'obtener_resumen_proyecto',datos:data}]);
    expect(contextual).toContain('campo ["metricas","pendientes"]: 1');
    expect(contextual).toContain('exclusivamente al estado PENDIENTE; no incluye EN_CURSO');
    expect(contextual).not.toContain('Trabajo pendiente total');
    expect(contextual).not.toContain(': 2');
    const curso=renderRespuesta17A([{resultado:0,ruta:['metricas','enCurso']}],[{nombre:'obtener_resumen_proyecto',datos:data}]);
    expect(curso).toContain('exclusivamente al estado EN_CURSO; no incluye PENDIENTE');
    expect(curso).not.toContain('Trabajo pendiente total');
    let calls=0;const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:async()=>response(++calls===1,[{resultado:0,ruta:['metricas','trabajoPendiente']}],{proyectoId:'proyecto:actual'},'obtener_resumen_proyecto')},
      deadlineMs:1000,maxRoundtrips:3,maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{}});
    const e:EntradaProveedor17A={pregunta:'Pendientes',herramientas:schemas17A,resultados:[]};await provider.responder(e);e.resultados.push({nombre:'obtener_resumen_proyecto',datos:data});
    const decision=await provider.responder(e) as {referencias:unknown};expect(renderRespuesta17A(decision.referencias,e.resultados)).toContain(': 2');
  });
  test('cada ref explícita de resumen llega intacta del wire al parser y renderer',async()=>{
    const data={proyectoId:p,calculadoEn:t,metricas:{proyectoId:p,calculadoEn:t,total:3,hechas:1,pendientes:1,enCurso:1,trabajoPendiente:2,vencidas:0,progreso:33.3,
      ritmo:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}},fechas:{fechaInicio:null,fechaFin:null},miembros:[{id:'m-😀',nombre:'Árbol 😀'}]};
    const projected=new MinimizacionGroq(p).resultado('obtener_resumen_proyecto',data);
    const view=vistaCompactaGroq('obtener_resumen_proyecto',projected,0);
    const refs:Array<{resultado:number;ruta:(string|number)[]}>=[];
    const collect=(x:unknown):void=>{
      if(Array.isArray(x)){x.forEach(collect);return;}
      if(!x||typeof x!=='object')return;
      const o=x as Record<string,unknown>;
      if(Object.keys(o).length===2&&typeof o.resultado==='number'&&Array.isArray(o.ruta)) { refs.push(o as {resultado:number;ruta:(string|number)[]}); return; }
      Object.values(o).forEach(collect);
    };
    collect(view.vista);expect(refs.map(x=>JSON.stringify(x.ruta)).sort()).toEqual(view.rutas.map(x=>JSON.stringify(x)).sort());
    expect(refs.length).toBeGreaterThan(7);
    for(const ref of refs){
      let calls=0;const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:async()=>response(++calls===1,[ref],{proyectoId:'proyecto:actual'},'obtener_resumen_proyecto')},
        deadlineMs:3000,maxRoundtrips:3,maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{}});
      const e:EntradaProveedor17A={pregunta:'¿Cómo vamos? 😀',herramientas:schemas17A,resultados:[]};
      await provider.responder(e);e.resultados.push({nombre:'obtener_resumen_proyecto',datos:data});
      const decision=await provider.responder(e) as {tipo:string;referencias:unknown};
      expect(decision.tipo).toBe('final');expect(decision.referencias).toEqual([ref]);
      expect(renderRespuesta17A(decision.referencias,e.resultados)).toContain(`campo ${JSON.stringify(ref.ruta)}`);
    }
  });
  test.each([
    {refs:[{resultado:0,ruta:[],extra:'no'}]},
    {refs:[{resultado:1,ruta:['metricas']}]},
    {refs:[{resultado:0,ruta:['metricas','constructor']}]},
    {refs:[{resultado:0,ruta:['miembros',5]}]},
    {refs:[{resultado:0,ruta:['metricas']},{resultado:0,ruta:['metricas']}]},
  ])('rechaza referencias inválidas o no observadas %#',async ({refs})=>{
    const data={proyectoId:p,calculadoEn:t,metricas:{proyectoId:p,calculadoEn:t,total:3,hechas:1,pendientes:1,enCurso:1,trabajoPendiente:2,vencidas:0,progreso:33.3,
      ritmo:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}},fechas:{fechaInicio:null,fechaFin:null},miembros:[]};
    let calls=0;const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:async()=>response(++calls===1,refs,{proyectoId:'proyecto:actual'},'obtener_resumen_proyecto')},
      deadlineMs:3000,maxRoundtrips:3,maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{}});
    const e:EntradaProveedor17A={pregunta:'Resumen',herramientas:schemas17A,resultados:[]};await provider.responder(e);e.resultados.push({nombre:'obtener_resumen_proyecto',datos:data});
    expect(await provider.responder(e)).toMatchObject({tipo:'salida_invalida_b2'});
  });
  test('vista parcial rechaza miembro existente fuera de las cinco filas ofrecidas',async()=>{
    const data={proyectoId:p,calculadoEn:t,metricas:{proyectoId:p,calculadoEn:t,total:3,hechas:1,pendientes:1,enCurso:1,trabajoPendiente:2,vencidas:0,progreso:33.3,
      ritmo:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}},fechas:{fechaInicio:null,fechaFin:null},miembros:rows(6).map(x=>x.responsable)};
    let calls=0;const observe=jest.fn();const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:async()=>response(++calls===1,[{resultado:0,ruta:['miembros',5]}],{proyectoId:'proyecto:actual'},'obtener_resumen_proyecto')},
      deadlineMs:3000,maxRoundtrips:3,maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{},observarEtapa:observe});
    const e:EntradaProveedor17A={pregunta:'Miembros',herramientas:schemas17A,resultados:[]};await provider.responder(e);e.resultados.push({nombre:'obtener_resumen_proyecto',datos:data});
    expect(await provider.responder(e)).toMatchObject({tipo:'salida_invalida_b2'});expect(observe).toHaveBeenCalledWith('FINAL_RUTA_NO_OFRECIDA');
    expect(provider.avisoParcial()).toContain('selección parcial');
  });
  test('resumen100 miembros retiene métricas literales y snapshot100, vista5 parcial',()=>{
    const canonical={proyectoId:p,calculadoEn:t,metricas:{proyectoId:p,calculadoEn:t,total:100,hechas:0,pendientes:100,enCurso:0,trabajoPendiente:100,vencidas:100,progreso:0,
      ritmo:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}},fechas:{fechaInicio:null,fechaFin:null},miembros:rows(100).map(x=>x.responsable)};
    const minimized=new MinimizacionGroq(p).resultado('obtener_resumen_proyecto',canonical);
    const r=vistaCompactaGroq('obtener_resumen_proyecto',minimized,0);expect(r.vista).toMatchObject({pagina:{total:100,mostradas:5,restantes:95}});
    expect(JSON.stringify(r.vista)).toContain('"total":100');expect(canonical.miembros).toHaveLength(100);expect(r.parcial).toContain('95 posteriores');
  });
  test('carga100: categorías globales literales, no sumas locales desde5personas',()=>{
    const canonical={calculadoEn:t,personas:rows(100).map(x=>({miembro:x.responsable,countsPendientes:2,vencidas:1})),
      categorias:[{tipo:'SIN_ASIGNAR',countsPendientes:17,vencidas:11},{tipo:'EXMIEMBROS',countsPendientes:13,vencidas:7}]};
    const r=vistaCompactaGroq('carga_por_persona',new MinimizacionGroq(p).resultado('carga_por_persona',canonical),0);
    expect(JSON.stringify(r.vista)).toContain('"countsPendientes":17');expect(canonical.personas).toHaveLength(100);
    expect(r.rutas).not.toContainEqual(['personas',5]);expect(r.rutas).not.toContainEqual([]);
  });
  test.each(['obtener_resumen_proyecto','carga_por_persona'] as const)('%s100 filas canónicas final realtokenizer<=2150 sin perder métricas',async nombre=>{
    const data=nombre==='obtener_resumen_proyecto'?{proyectoId:p,calculadoEn:t,metricas:{proyectoId:p,calculadoEn:t,total:100,hechas:0,pendientes:100,enCurso:0,trabajoPendiente:100,vencidas:100,progreso:0,
      ritmo:{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}},fechas:{fechaInicio:null,fechaFin:null},miembros:rows(100).map(x=>x.responsable)}:
      {calculadoEn:t,personas:rows(100).map(x=>({miembro:x.responsable,countsPendientes:2,vencidas:1})),
        categorias:[{tipo:'SIN_ASIGNAR',countsPendientes:17,vencidas:11},{tipo:'EXMIEMBROS',countsPendientes:13,vencidas:7}]};
    let llamadas=0;const medido:number[]=[];const measure=obtenerMedidorGroqLocal();
    const provider=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:async()=>response(++llamadas===1,[{resultado:0,ruta:[nombre==='obtener_resumen_proyecto'?'metricas':'categorias']}],{proyectoId:'proyecto:actual'},nombre)},
      deadlineMs:15000,maxRoundtrips:3,maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,registrarUso:()=>{},
      medirEntradaExacta:async body=>{const n=await measure(body);medido.push(n);return n;}});
    const e:EntradaProveedor17A={pregunta:'Resumen',herramientas:schemas17A,resultados:[]};await provider.responder(e);e.resultados.push({nombre,datos:data});
    expect(await provider.responder(e)).toMatchObject({tipo:'final'});expect(medido).toHaveLength(2);expect(medido.every(n=>n<=2150)).toBe(true);
    expect(provider.avisoParcial()).toContain('95 posteriores sin observar');
  },20000);
});
