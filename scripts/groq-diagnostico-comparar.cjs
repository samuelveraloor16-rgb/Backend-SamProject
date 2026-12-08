'use strict';
// Solo texto generado por renderer backend de fixture sintético; no registra texto.
module.exports=function compare(text,category,metrics){
 if(typeof text!=='string')return {semanticaCanonica:false,campos:[]};
 const target={cantidad:'total',progreso:'progreso',pendientes:'trabajoPendiente'}[category];
 const allowed=['total','hechas','pendientes','enCurso','trabajoPendiente','vencidas','progreso'];
 let found=false,invalid=false,count=0;const campos=[];
 for(const line of text.split('\n')){
  const complement=/^Trabajo pendiente total \(estados PENDIENTE y EN_CURSO\): (\d+)$/.exec(line);
  if(complement){campos.push('trabajoPendiente');if(Number(complement[1])!==metrics.trabajoPendiente)invalid=true;else if(target==='trabajoPendiente')found=true;continue;}
  const match=/^Resumen del proyecto — campo (\[.*?\]): (.*)$/.exec(line);if(!match)continue;
  try{const route=JSON.parse(match[1]),value=JSON.parse(match[2]);count++;
   if(route.length===1&&route[0]==='metricas'&&value&&typeof value==='object'){
    for(const k of allowed){if(value[k]!==metrics[k])invalid=true;campos.push(k)}if(value[target]===metrics[target])found=true;
   }else if(route.length===2&&route[0]==='metricas'&&allowed.includes(route[1])){
    campos.push(route[1]);if(value!==metrics[route[1]])invalid=true;else if(route[1]===target)found=true;
   }
  }catch{invalid=true}
 }
 return {semanticaCanonica:count>0&&found&&!invalid,campos:[...new Set(campos)]};
};
