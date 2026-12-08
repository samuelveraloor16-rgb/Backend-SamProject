'use strict';
// SOLO fixture: redirige el broker a custodia ficticia aislada. Ningún selector
// de este doble está disponible en launcher/entrypoint productivos.
const cp=require('node:child_process'),path=require('node:path');
const original=cp.spawn;
cp.spawn=function(command,args,options){
  if(command!=='powershell.exe'||args.at(-1)!=='ServidorLAN')throw Error('FIXTURE_UNEXPECTED_SPAWN');
  return original(command,[...args.slice(0,-1),'FixtureServidorLANTest'],options);
};
const {spawnGroqLan}=require('../scripts/groq-lan-child.cjs');
const {WorkerLifecycle}=require('../.expo-go-sandbox-b679e217/mvp-worker-lifecycle.cjs');
const env={};for(const k of ['SystemRoot','WINDIR','TEMP','TMP','PATH','LOCALAPPDATA','USERPROFILE','APPDATA'])if(process.env[k])env[k]=process.env[k];
let starts=0,verified=0;const pids=[];
const verify=(pid,parent,entry)=>{if(!Number.isInteger(pid)||!Number.isInteger(parent)||!entry.endsWith('groq-servidor-fijo.cjs'))throw Error('FIXTURE_IDENTITY');verified++;};
const life=new WorkerLifecycle(()=>{starts++;return spawnGroqLan(env,verify);},pid=>{if(!Number.isInteger(pid))throw Error('FIXTURE_PID');},()=>{},30000);
(async()=>{
  const first=await life.start();pids.push(first.pid);
  const second=await life.restart();pids.push(second.pid);
  await life.close();
  if(starts!==2||verified!==2||pids[0]===pids[1]||life.child!==null)throw Error('FIXTURE_FAILED');
  console.log(JSON.stringify({dpapi:'FICTICIO_TEMP',nest:'DOBLE',sql:false,redRemota:false,inicios:starts,cierres:2,identidades:verified,canalReal:true}));
})().catch(()=>{console.error('FIXTURE_LAN_FAILED');process.exitCode=1;});
