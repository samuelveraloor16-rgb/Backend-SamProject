'use strict';
// Worker ficticio: sin Nest, SQL, sockets o credenciales reales.
let cierres=0;
process.on('message',m=>{
  if(m?.type!=='close')return;
  cierres++;
  if(process.env.FIXTURE_HANG==='true')return;
  if(process.env.FIXTURE_HANG_FIRST==='true' && cierres===1)return;
  process.send({type:'closed',appCloseResolved:true},()=>process.disconnect());
});
process.send(process.env.FIXTURE_GENERATION && process.env.FIXTURE_GENERATION!=='fixture-no-secret'
  ? {type:'startup-error'} : {type:'ready',pid:process.env.FIXTURE_BAD_PID==='true'?process.pid+1:process.pid});
