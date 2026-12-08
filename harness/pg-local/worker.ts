import path from 'node:path';
import { keys, must } from './config';
import { bindParentLoss, validateInit, type Init } from './ipc';
import { actor, probe, wipeMaterial, type Checkpoint } from './scenarios';
import { makePrisma, makeQueryPrisma, openDb } from './resources';

/** Invocable SOLO con pipe IPC heredado por proceso propio. Sin socket listener,
 * stdin/env con secretos, auto-run al importar ni acceso al HTTP de la app. */
export async function workerMain(root: string) {
  must(process.send && process.connected && process.argv.slice(2).join('|')==='--private-pg-local-worker');
  bindParentLoss(process,()=>process.exit(1));
  const send = (v: object) => new Promise<void>((resolve,reject)=>process.send!(v,e=>e?reject(Error('IPC_SEND')):resolve()));
  const receive = () => new Promise<unknown>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('IPC_TIMEOUT')),45000);
    process.once('message',v=>{clearTimeout(timer);resolve(v);});
    process.once('disconnect',()=>{clearTimeout(timer);reject(Error('IPC_DISCONNECTED'));});
  });
  const pending=receive();await send({kind:'READY'}); const init=await pending as Init; validateInit(init);
  const password=init.mode==='actor'?init.material.appPassword:init.appPassword;
  const identity=await openDb(init.config,'appRole',password);await identity.end();
  const app=makePrisma(init.config,root,'appRole',password);
  try {
    if(init.mode==='probe') {
      await probe(init.config,app);await send({kind:'DONE',result:'PROBE_DENIED'});
    } else {
      const queries=makeQueryPrisma(init.config,root,password);
      try {
      const result=await actor(init.config,init.material,app,queries,async(point:Checkpoint)=>{
        const answer=receive();await send({kind:'CHECKPOINT',point});const v=await answer;keys(v,['kind','point']);must(v.kind==='CONTINUE'&&v.point===point);
      });
      await send({kind:'DONE',result});
      } finally {await queries.$disconnect().catch(()=>{});}
    }
  } finally {if(init.mode==='actor')wipeMaterial(init.material);else init.appPassword='';await app.$disconnect().catch(()=>{});}
}
if(require.main===module) {
  // __dirname: .artifacts/pg-local-runner/harness/pg-local; root no viene por IPC.
  const root=path.resolve(__dirname,'../../../..');
  workerMain(root).then(()=>process.disconnect?.()).catch(async()=>{
    if(process.connected)await new Promise<void>(r=>process.send?.({kind:'STOP'},()=>r()));
    process.exitCode=1;process.disconnect?.();
  });
}
