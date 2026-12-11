/** Normalización exclusivamente para comparar entidades autorizadas. No corrige
 * nombres, no usa regex construidas con datos ni resuelve fuera del proyecto. */
export const claveEntidad = (s:string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu,' ').split(/\s+/).filter(t=>t&&!['el','la','los','las','un','una'].includes(t)).join(' ');
export function admiteResolucionEntidad(s:string):boolean {
  return s.length<=2000&&!/[<>{}=\\\r\n]/.test(s)&&/\b(?:tareas?|tareaz|tareass|subtareas?|responsable|resposable|asignadas?|detalle|fecha|prioridad|prioriad|estado)\b/i.test(s);
}
export function vincularEntidades(pregunta:string,nombres:readonly string[]):{pregunta:string;ambigua?:string} {
  const literales=pregunta.split(/("[^"\r\n]*")/);
  const claves=new Map<string,string[]>();
  for(const n of nombres){const k=claveEntidad(n);if(k){const valores=claves.get(k)??[];if(!valores.includes(n))valores.push(n);claves.set(k,valores);}}
  const entradas=[...claves].sort((a,b)=>b[0].split(' ').length-a[0].split(' ').length);
  let ambigua:string|undefined;
  const resultado=literales.map((texto,index)=>{
    if(index%2)return texto;
    const tokens=[...texto.matchAll(/[\p{L}\p{N}]+/gu)];const reemplazos:Array<{desde:number;hasta:number;nombre:string}>=[];
    for(let i=0;i<tokens.length;i++){
      let encontrado=false;
      for(const [k,valores] of entradas){
        for(let j=Math.min(tokens.length-1,i+k.split(' ').length+4);j>=i;j--){
          const desde=tokens[i]!.index!,hasta=tokens[j]!.index!+tokens[j]![0].length;
          if(claveEntidad(texto.slice(desde,hasta))!==k)continue;
          if(valores.length!==1){ambigua='Hay nombres que coinciden al ignorar artículos, acentos o puntuación. Escribe el nombre exacto entre comillas para precisar.';return texto;}
          // No introducir comillas dentro de nombres ni reinterpretar controles.
          const nombre=valores[0]!;if(/["\r\n]/.test(nombre))continue;
          reemplazos.push({desde,hasta,nombre});i=j;encontrado=true;break;
        }
        if(encontrado)break;
      }
    }
    let salida=texto;for(const r of reemplazos.reverse())salida=salida.slice(0,r.desde)+`"${r.nombre}"`+salida.slice(r.hasta);return salida;
  }).join('');
  return{pregunta:resultado,...(ambigua?{ambigua}:{})};
}
