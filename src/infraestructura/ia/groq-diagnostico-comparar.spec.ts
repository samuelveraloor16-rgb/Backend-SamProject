// eslint-disable-next-line @typescript-eslint/no-require-imports
const compare = require('../../../scripts/groq-diagnostico-comparar.cjs') as (s:string,k:string,m:object)=>{semanticaCanonica:boolean;campos:string[]};
describe('comparación sintética estricta del renderer',()=>{
  const m={total:3,hechas:1,pendientes:1,enCurso:1,trabajoPendiente:2,vencidas:0,progreso:33.3};
  test('diferencia pendiente de estado de trabajo pendiente',()=>{
    const estado='Resumen del proyecto — campo ["metricas","pendientes"]: 1';
    const trabajo='Resumen del proyecto — campo ["metricas","trabajoPendiente"]: 2';
    expect(compare(estado,'pendientes',m)).toEqual({semanticaCanonica:false,campos:['pendientes']});
    expect(compare(trabajo,'pendientes',m)).toEqual({semanticaCanonica:true,campos:['trabajoPendiente']});
    expect(compare(`${estado}\nTrabajo pendiente total (estados PENDIENTE y EN_CURSO): 2`,'pendientes',m)).toEqual({semanticaCanonica:true,campos:['pendientes','trabajoPendiente']});
  });
  test('objeto canónico completo y dato contradictorio',()=>{
    expect(compare(`Resumen del proyecto — campo ["metricas"]: ${JSON.stringify(m)}`,'cantidad',m).semanticaCanonica).toBe(true);
    expect(compare('Resumen del proyecto — campo ["metricas","total"]: 8','cantidad',m).semanticaCanonica).toBe(false);
  });
});
