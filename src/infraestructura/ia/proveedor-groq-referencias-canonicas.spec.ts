import { ProveedorGroqChat } from './proveedor-groq-chat';
import { GROQ_MODEL } from './config-groq';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { codificarArgumentosB3 } from './codec-argumentos-b3';
import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';

const p='proyecto-fixture';
const wire=(tool:boolean,contenido='r0_1')=>({estado:200,cabeceras:{'content-type':'application/json'},cuerpo:JSON.stringify({id:'c',object:'chat.completion',created:1,model:GROQ_MODEL,
  usage:{prompt_tokens:10,completion_tokens:5,total_tokens:15},choices:[{index:0,finish_reason:tool?'tool_calls':'stop',message:{role:'assistant',...(tool?{content:null,
    tool_calls:[{id:'call',type:'function',function:{name:'listar_tareas',arguments:JSON.stringify(codificarArgumentosB3('listar_tareas',{proyectoId:'proyecto:actual',pageSize:5},'proyecto:actual'))}}]}:
    {content:JSON.stringify({tipo:'final',referencias:[contenido]})})}}]})});

describe('Final Groq con referencias canónicas ofrecidas',()=>{
  test('schema enumera IDs opacos y el backend los traduce antes del renderer 17A',async()=>{
    const cuerpos:string[]=[];let n=0;const proveedor=new ProveedorGroqChat({proyectoId:p,frontera:{enviar:async q=>{cuerpos.push(q.cuerpo);return wire(++n===1);}},deadlineMs:1000,maxRoundtrips:3,
      maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{}});
    const e:EntradaProveedor17A={pregunta:'prioriza lo importante',herramientas:schemas17A,resultados:[]};
    expect(await proveedor.responder(e)).toMatchObject({tipo:'herramienta',nombre:'listar_tareas'});
    e.resultados.push({nombre:'listar_tareas',datos:{datos:[{id:'t1',titulo:'Sintética',estado:'PENDIENTE',prioridad:'ALTA',fechaLimite:null,proyectoId:p,tareaPadreId:null,responsable:null,vencida:false}],meta:{pagina:1,tamanoPagina:5,total:1,totalPaginas:1}}});
    const final=await proveedor.responder(e) as {tipo:string;referencias:unknown};
    expect(final).toEqual({tipo:'final',referencias:[{resultado:0,ruta:['datos',0]}]});
    const schema=JSON.parse(cuerpos[1]!).response_format.json_schema.schema;expect(schema.properties.referencias.items.enum).toContain('r0_1');
    expect(cuerpos[1]).not.toContain('"ruta"');
  });
  test('un ID no ofrecido se rechaza sin reparación ni retry',async()=>{
    let n=0;const enviar=jest.fn(async()=>wire(++n===1,'r0_999'));const proveedor=new ProveedorGroqChat({proyectoId:p,frontera:{enviar},deadlineMs:1000,maxRoundtrips:3,
      maxInputTokens:2150,maxOutputTokens:500,vistaCompacta:true,medirEntradaExacta:async()=>100,registrarUso:()=>{}});
    const e:EntradaProveedor17A={pregunta:'prioriza',herramientas:schemas17A,resultados:[]};await proveedor.responder(e);
    e.resultados.push({nombre:'listar_tareas',datos:{datos:[],meta:{pagina:1,tamanoPagina:5,total:0,totalPaginas:0}}});
    expect(await proveedor.responder(e)).toMatchObject({tipo:'salida_invalida_b2'});expect(enviar).toHaveBeenCalledTimes(2);
  });
});
