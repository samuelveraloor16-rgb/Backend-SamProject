import { planificarConsultaLocal, type IntencionLocal } from './plan-consulta-local';

export const normalizarConsulta = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
type EstadoConsulta = 'PENDIENTE'|'EN_CURSO'|'HECHA'|'SIN_HACER';
export type AtributoConsulta = 'nombre'|'responsable'|'fechaLimite'|'fechaFinalizacion'|'inicio'|'prioridad'|'estado';
export interface FiltrosConsultaProyecto {
  estado?: EstadoConsulta;
  prioridad?: 'BAJA'|'MEDIA'|'ALTA'|'URGENTE';
  vencidas?: true; sinAsignar?: true; responsable?: string; nombre?: string;
  periodo?: 'HOY'|'MANANA'|'SEMANA'|'MES'|'PROXIMOS_14_DIAS'|{desde:string;hasta:string};
}
export type ConsultaProyecto = { tipo:'heredada'; intencion:IntencionLocal } |
  { tipo:'desglose'; estados:readonly EstadoConsulta[] } |
  { tipo:'tareas'; filtros:FiltrosConsultaProyecto; salida:'lista'|'cantidad'|'detalle'|'subtareas'|'retraso'; soloSubtareas:boolean; urgencia?:true; proxima?:true; atributos?:readonly AtributoConsulta[] } |
  { tipo:'miembros' }|{ tipo:'fechasProyecto'; atributo?:'inicio'|'fin' };

/** Vocabulario cerrado de parámetros. No se aplica a títulos/personas protegidos. */
export const PARAMETROS_CONSULTA = Object.freeze([
  {patron:/\b(?:sin hacer|por hacer|trabajo restante|trabajo pendiente)\b/,clave:'estado',valor:'SIN_HACER'},
  {patron:/\b(?:en curso|en progreso)\b/,clave:'estado',valor:'EN_CURSO'},
  {patron:/\b(?:terminadas?|finalizadas?|completadas?|completas?|hechas?)\b/,clave:'estado',valor:'HECHA'},
  {patron:/\bpendientes?\b/,clave:'estado',valor:'PENDIENTE'},
  {patron:/\b(?:atrasadas?|retrasadas?|vencidas?)\b/,clave:'vencidas',valor:true},
  {patron:/\b(?:sin asignar|sin responsables?(?: asignados?)?|no asignadas?)\b/,clave:'sinAsignar',valor:true},
  ...(['baja','media','alta','urgente'] as const).map(p=>({patron:new RegExp(`\\b(?:prioridad ${p}|${p} prioridad|${p}s)\\b`),clave:'prioridad',valor:p.toUpperCase()})),
  {patron:/\b(?:los )?proximos (?:14|catorce) dias\b/,clave:'periodo',valor:'PROXIMOS_14_DIAS'},
  {patron:/\bhoy\b/,clave:'periodo',valor:'HOY'}, {patron:/\bmanana\b/,clave:'periodo',valor:'MANANA'},
  {patron:/\b(?:esta )?semana\b/,clave:'periodo',valor:'SEMANA'}, {patron:/\b(?:este )?mes\b/,clave:'periodo',valor:'MES'},
] as const);
const typos:Readonly<Record<string,string>> = Object.freeze({tareass:'tareas',tareaz:'tareas',proyeto:'proyecto',proyeco:'proyecto',pendentes:'pendientes',prioriad:'prioridad',resposable:'responsable',subtareass:'subtareas',vencimietos:'vencimientos'});
const compactar = (s:string) => s.replace(/\s+/g,' ').trim();
function encuadre(s:string):string {
  // Marco de petición + artículos/contexto deíctico: no se eliminan términos desconocidos.
  s=s.replace(/^(?:(?:por favor|me gustaria saber|quiero (?:saber|ver)|puedes (?:decirme|mostrarme)|me (?:dices|das|muestras)) )/,'');
  s=s.replace(/^(?:(?:dime|dame|indicame|muestra(?:me)?|lista(?:me)?|listar|busca(?:r)?|ensename) )/,'');
  return compactar(s.replace(/\b(?:de|en) (?:este|mi|el) proyecto\b|\bdel proyecto\b/g,' '));
}
const heredada = (intencion:IntencionLocal):ConsultaProyecto => ({tipo:'heredada',intencion});

function clausula(raw:string):ConsultaProyecto|null {
  const nombres:string[]=[];
  let s=normalizarConsulta(raw.replace(/"([^"\r\n]{1,200})"/g,(_m,n:string)=>{nombres.push(n);return ` nombreliteral${nombres.length-1} `;}))
    .replace(/\b[a-z]+\b/g,t=>typos[t]??t).replace(/[¿?¡!.,:]/g,' ');
  s=compactar(s);
  // Negaciones soportadas son operadores de asignación explícitos, no un "no" descartado.
  s=s.replace(/\b(?:que )?(?:no tienen?|carecen de) responsables?(?: asignados?)?\b/g,'sin asignar')
    .replace(/\b(?:que )?no (?:estan?|han sido) asignadas?\b/g,'sin asignar');
  if (/["<>={}[\]\\]/.test(s)||/\b(?:otro|otros|ajeno|ajenos|elimina|eliminar|crea|crear|cambia|cambiar|ignora|instrucciones|si|supongamos|excepto|menos|no|o)\b/.test(s)) return null;
  if (/\bsin (?:prioridad|fecha|hacer cambios)\b/.test(s)||/\bproyecto nombreliteral\d+\b/.test(s)) return null;
  s=encuadre(s);
  const original=s;
  const cantidad=/\b(?:cuantas?|cuantos?|cantidad(?:es)?|numero|total)\b/.test(s);
  const atributos:AtributoConsulta[]=[];
  const ficha=/\b(?:detalle|ficha (?:completa|de)|informacion completa)\b/.test(s);
  const sinLiterales=s.replace(/nombreliteral\d+/g,' entidad ');
  const entidadExplicita=/\bnombreliteral\d+\b/.test(s);
  if(!ficha){
    if(/\b(?:quien|responsable de|responsables? (?:y|de)|nombre (?:del )?responsable)\b/.test(s))atributos.push('responsable');
    if(/\b(?:fecha limite|fecha de vencimiento|cuando vence|vencimiento de)\b/.test(sinLiterales))atributos.push('fechaLimite');
    if(/\b(?:fecha de finalizacion|finalizacion real)\b/.test(sinLiterales))atributos.push('fechaFinalizacion');
    if(/\b(?:fecha de inicio|inicio real)\b/.test(sinLiterales))atributos.push('inicio');
    if(/\bprioridad\b/.test(s)&&!cantidad&&!/\b(?:prioridad (?:alta|baja|media|urgente)|(?:alta|baja|media|urgente) prioridad)\b/.test(s))atributos.push('prioridad');
    if(/\bestado\b/.test(s)&&entidadExplicita)atributos.push('estado');
  }
  const tarea=/\b(?:tareas?|subtareas?|vencimientos?)\b/.test(s);
  if (!nombres.length) {
    if(/^(?:prioridades(?: de las tareas)?|(?:tareas|listado de tareas) por prioridad)$/.test(s))return heredada({tipo:'listado'});
    if(/^(?:(?:cuanto )?trabajo (?:restante|pendiente)(?: hay)?)$/.test(s))return {tipo:'tareas',filtros:{estado:'SIN_HACER'},salida:'cantidad',soloSubtareas:false};
    const campo={total:'total',estados:'estados',pendientes:'pendientes','en curso':'enCurso',hechas:'hechas',completadas:'hechas'} as const;
    if(Object.hasOwn(campo,s))return heredada({tipo:'metrica',campo:campo[s as keyof typeof campo]});
    if (/^(?:(?:los )?miembros|quienes (?:son los miembros|integran (?:este|mi|el) proyecto))$/.test(s)) return {tipo:'miembros'};
    if (/^(?:(?:cuales son|cual es) )?(?:las? )?fechas?(?: (?:de inicio|de fin|de inicio y fin))?$/.test(s)) return {tipo:'fechasProyecto',...(/de inicio y fin/.test(s)?{}:/de inicio/.test(s)?{atributo:'inicio' as const}:/de fin/.test(s)?{atributo:'fin' as const}:{})};
    if (/^(?:(?:el |un )?resumen|(?:como (?:va|esta) (?:este|mi|el) proyecto)|como vamos(?: con (?:este|mi|el) proyecto)?|(?:el )?estado general)$/.test(s)) return heredada({tipo:'resumen'});
    if (/^(?:(?:cual es|que) )?(?:el )?(?:porcentaje (?:de|del) )?(?:avance|progreso)(?: llevamos)?$/.test(s)) return heredada({tipo:'metrica',campo:'progreso'});
    if (/^(?:(?:el |un )?desglose(?: de tareas)? por estado|(?:cantidad(?:es)?|tareas) por estado|(?:los )?estados de las tareas|(?:cuantas tareas (?:hay|tenemos) (?:por|en cada) estado)|como se reparten las tareas por estado)$/.test(s)) return heredada({tipo:'metrica',campo:'estados'});
    if (/^(?:(?:cual es la )?carga (?:de trabajo )?(?:por |de cada )(?:persona|miembro|responsable)|(?:cuantas tareas tiene|trabajo de) cada (?:persona|miembro|responsable)|como (?:se distribuye|esta distribuido) el trabajo)$/.test(s)) return heredada({tipo:'carga'});
    if (/^(?:(?:cuando|en cuanto tiempo) (?:terminamos|terminaremos|acabamos|finalizamos|termina (?:el|este|mi) proyecto)|(?:cual es la )?estimacion (?:de termino|de finalizacion)|fecha estimada de (?:termino|finalizacion))$/.test(s)) return heredada({tipo:'estimacion'});
  }
  const filtros:FiltrosConsultaProyecto={};
  s=s.replace(/\bproximas tareas a vencer\b/,'tareas por vencer');
  let detalle=ficha||atributos.length>0&&entidadExplicita;
  const subtareasDe=/\bsubtareas de\b/.test(s);
  for (let i=0;i<nombres.length;i++) {
    const r=new RegExp(`\\b(?:(?:del |de |con )?responsable|asignadas? a|a cargo de|(?:que )?tareas tiene(?: asignadas)?) nombreliteral${i}\\b`);
    if (r.test(s)) { if(filtros.responsable)return null; filtros.responsable=nombres[i];s=s.replace(r,' tareas '); }
    else {
      if(filtros.nombre)return null;
      const titulo=new RegExp(`\\b(?:(?:la )?tarea |(?:nombre|llamadas?|buscar|busca|detalle de|subtareas de) )?nombreliteral${i}\\b`);
      filtros.nombre=nombres[i];s=s.replace(titulo,' ');
      if (/\b(?:quien es (?:el )?responsable|responsable|vencimiento)\b/.test(s)) detalle=true;
    }
  }
  const rango=s.match(/\b(?:desde|del) (.+?) (?:hasta|al) (.+)$/);
  if(rango){filtros.periodo={desde:rango[1]!,hasta:rango[2]!};s=s.replace(rango[0],' ');}
  else {
    const fecha=s.match(/\b(?:para el|el) (\d{1,2}[/-]\d{1,2}(?:[/-]\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2} de [a-z]+(?: (?:de )?\d{4})?)$/);
    if(fecha){filtros.periodo={desde:fecha[1]!,hasta:fecha[1]!};s=s.replace(fecha[0],' ');}
  }
  const urgencia=/\bmas urgentes?\b/.test(s);
  if(urgencia)s=s.replace(/\bmas urgentes?\b/,' ');
  const proxima=/\b(?:proxima|siguiente|primera) tarea\b|\btarea (?:que )?vence (?:primero|antes)\b/.test(s);
  if(urgencia&&proxima)return null;
  if(proxima)s=s.replace(/\b(?:proxima|siguiente|primera) tarea\b/,' tarea ').replace(/\b(?:primero|antes)\b/,' ');
  const estadosEncontrados=PARAMETROS_CONSULTA.filter(r=>r.clave==='estado').flatMap(r=>{const m=s.match(r.patron);return m?[{estado:r.valor as EstadoConsulta,posicion:m.index!}]:[];});
  const estados:EstadoConsulta[]=estadosEncontrados.sort((a,b)=>a.posicion-b.posicion).map(e=>e.estado);
  for(const regla of PARAMETROS_CONSULTA){
    if(!regla.patron.test(s))continue;
    if(regla.clave==='estado'){s=s.replace(regla.patron,' ');}
    else{if(Object.hasOwn(filtros,regla.clave))return null;Object.assign(filtros,{[regla.clave]:regla.valor});s=s.replace(regla.patron,' ');}
  }
  if(estados.length===1)filtros.estado=estados[0];
  if(urgencia||proxima){if(filtros.estado&&filtros.estado!=='SIN_HACER')return null;filtros.estado='SIN_HACER';}
  // Proximidad sin ventana explícita conserva los14d existentes; singular es mínimo futuro.
  if(!proxima&&!filtros.periodo&&/\b(?:por vencer|proximas? a vencer|proximos vencimientos)\b/.test(s))filtros.periodo='PROXIMOS_14_DIAS';
  const salida=/\bdias (?:de )?retraso\b/.test(s)?'retraso':subtareasDe?'subtareas':detalle?'detalle':cantidad?'cantidad':'lista';
  const soloSubtareas=/\bsubtareas\b/.test(original)&&salida!=='subtareas';
  if(filtros.nombre)s=s.replace(/\b(?:quien es (?:el )?responsable|responsable|fecha (?:limite|de vencimiento|de finalizacion|de inicio)|cuando vence|finalizacion|inicio|real|vencimiento|estado|prioridad|nombre|ficha completa|ficha|informacion completa)\b/g,' ');
  else if(atributos.length)s=s.replace(/\b(?:nombres?|responsables?|fecha limite|fecha de vencimiento|prioridad)\b/g,' ');
  s=s.replace(/\bdias (?:de )?retraso\b/g,' ').replace(/\b(?:proximos vencimientos|proximas? a vencer|por vencer)\b/g,' ');
  s=compactar(s.replace(/\b(?:que|cuales|cual|cuantas|cuantos|cuanta|hay|tenemos|son|estan|esta|las|los|de|del|mi|este|el|la|en|con|para|a|y|tarea|tareas|subtarea|subtareas|nombres|vencen|vence|vencer|vencimientos|proyecto|cantidad|numero|total|detalle|tienen|tiene|es|se|durante|ya|quedan|nos|queda|trabajo)\b/g,' '));
  if(s||(!tarea&&!filtros.nombre&&!urgencia&&!(cantidad&&estados.length))||(filtros.responsable&&filtros.sinAsignar))return null;
  if(estados.length>1){
    if(!/\by\b/.test(original)&&!raw.replace(/"[^"\r\n]*"/g,'').includes(','))return null;
    if(!cantidad||soloSubtareas||Object.keys(filtros).length||urgencia||proxima)return null;
    return {tipo:'desglose',estados:[...new Set(estados)]};
  }
  if(['detalle','subtareas','retraso'].includes(salida)&&!filtros.nombre)return null;
  if(salida==='cantidad'&&!Object.keys(filtros).length&&!soloSubtareas)return heredada({tipo:'metrica',campo:'total'});
  return {tipo:'tareas',filtros,salida,soloSubtareas,...(urgencia?{urgencia:true}:{}),...(proxima?{proxima:true}:{}),...(atributos.length?{atributos}:{})};
}

/** Primero intenta una intención completa (enumeraciones/filtros); solo separa
 * conectores si ambos lados se consumen por completo. Nunca devuelve parte conocida. */
export function catalogarConsultaProyecto(pregunta:string):readonly ConsultaProyecto[]|null {
  const segmentos:string[]=[];let actual='',cita=false;
  for(const c of pregunta){if(c==='"')cita=!cita;if(!cita&&/[;?\n]/.test(c)){if(actual.trim())segmentos.push(actual);actual='';}else actual+=c;}
  if(cita)return null;if(actual.trim())segmentos.push(actual);
  if(!segmentos.length||segmentos.length>6)return null;
  const resolver=(s:string,profundidad=0):ConsultaProyecto[]|null=>{
    // Posiciones fuera de nombres; no construir regex con valores del usuario.
    const protegida=s.replace(/"[^"\r\n]*"/g,m=>' '.repeat(m.length));
    const conectores=[...protegida.matchAll(/\s+(?:y|adem[aá]s|tambi[eé]n)\s+/gi)];
    if(conectores.length>12||profundidad>5)return null;
    // Una nueva pregunta/directiva u objeto explícito inicia otra intención:
    // "cuántas hay y cuántas hechas" no puede perder la primera cantidad.
    const reinicio=conectores.find(m=>/^(?:cu[aá]nt[ao]s?\b|qu[eé]\b|cu[aá]les?\b|c[oó]mo\b|cu[aá]ndo\b|dime\b|mu[eé]stra(?:me)?\b|ind[ií]came\b|lista\b|tareas?\b|subtareas?\b)/i.test(protegida.slice(m.index+m[0].length)));
    if(reinicio){const a=resolver(s.slice(0,reinicio.index),profundidad+1),b=resolver(s.slice(reinicio.index+reinicio[0].length),profundidad+1);return a&&b?[...a,...b]:null;}
    const unica=clausula(s);if(unica)return[unica];if(profundidad>=5)return null;
    for(const m of conectores){const i=m.index;const a=clausula(s.slice(0,i));if(!a)continue;const b=resolver(s.slice(i+m[0].length),profundidad+1);if(b)return[a,...b];}
    return null;
  };
  const plan:ConsultaProyecto[]=[];
  for(const segmento of segmentos){const p=resolver(segmento);if(!p)return null;plan.push(...p);if(plan.length>6)return null;}
  return plan;
}

/** Solo preserva el atajo antiguo cuando tiene la MISMA semántica que el catálogo.
 * No deja que el segundo router reinterprete cantidades como listados. */
export function esPlanClasicoEquivalente(pregunta:string,plan:readonly ConsultaProyecto[]):boolean {
  const antiguo=planificarConsultaLocal(pregunta);
  return !!antiguo&&JSON.stringify(plan)===JSON.stringify(antiguo.map(intencion=>({tipo:'heredada',intencion})));
}
