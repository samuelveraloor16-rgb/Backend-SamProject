import type { ChildProcess } from 'node:child_process';
import { keys, must, validateConfig, type ConfigPgRunner } from './config';
import { decode, type Checkpoint, type Material } from './scenarios';

export type Init = { kind:'INIT'; mode:'actor'; config:ConfigPgRunner; material:Material } | { kind:'INIT'; mode:'probe'; config:ConfigPgRunner; appPassword:string };
export type WorkerEvent = { kind:'READY' } | { kind:'CHECKPOINT'; point:Checkpoint } | { kind:'DONE'; result:'CHAIN_PASS'|'TERMINAL_503'|'PROBE_DENIED' } | {kind:'STOP'};
const POINTS = ['parallel-t1','terminal-ready','known-t1','known-t2','known-t3','audit-ready','rollback-t2'];
export function validateInit(v: Init) {
  must(v && v.kind==='INIT' && ['actor','probe'].includes(v.mode));
  keys(v,v.mode==='actor'?['kind','mode','config','material']:['kind','mode','config','appPassword']); validateConfig(v.config,'exercise');
  if (v.mode==='probe') { must(typeof v.appPassword==='string' && v.appPassword.length>0 && v.appPassword.length<=2048); return; }
  keys(v.material,['appPassword','fixturePassword','seed','security','queries']);
  must(typeof v.material.appPassword==='string' && v.material.appPassword.length>0 && v.material.appPassword.length<=2048 && /^[A-Za-z0-9_-]{43}$/.test(v.material.fixturePassword));
  for(const [field,n] of [['seed',20],['security',32],['queries',32]] as const) decode(v.material[field],n).fill(0);
}
export function validateWorkerEvent(v: WorkerEvent) {
  must(v && typeof v==='object');
  if (v.kind==='CHECKPOINT') { keys(v,['kind','point']); must(POINTS.includes(v.point)); }
  else if (v.kind==='DONE') { keys(v,['kind','result']); must(['CHAIN_PASS','TERMINAL_503','PROBE_DENIED'].includes(v.result)); }
  else { keys(v,['kind']); must(v.kind==='READY'||v.kind==='STOP'); }
}
export function safeEnv() {
  const env: NodeJS.ProcessEnv = {};
  for(const key of ['SystemRoot','WINDIR','TEMP','TMP','PATH','PATHEXT','COMSPEC','LOCALAPPDATA','APPDATA','USERPROFILE']) if(process.env[key]!==undefined) env[key]=process.env[key];
  return env;
}
/** Perdida del padre => terminar ESTE worker, sin nuevos trabajos/recovery. No
 * afirma rollback de una TX ya enviada. Puerto inyectable para test sin exit OS. */
export function bindParentLoss(channel:{once(event:'disconnect',listener:()=>void):unknown}, stopSelf:()=>void) {
  channel.once('disconnect',stopSelf);
}
export interface OwnedWorker {
  readonly pid: number;
  next(): Promise<WorkerEvent>;
  send(v: {kind:'CONTINUE';point:Checkpoint}): Promise<void>;
  terminateOwn(): Promise<void>;
  close(): Promise<void>;
}
/** Solo un handle creado por fork propio: no PID/config/pg_terminate_backend.
 * Este wrapper no se ejecuta al importar. Tests usan puerto OwnedWorker doble. */
export function ownedWorker(child: ChildProcess, init: Init): OwnedWorker {
  validateInit(init); must(child.pid && child.connected);
  const queue: WorkerEvent[] = [], waiters: {resolve:(v:WorkerEvent)=>void;reject:(e:Error)=>void}[] = [];
  let ended=false, sent=false, bad=false, done=false;
  const fail = () => { bad=true; for(const w of waiters.splice(0)) w.reject(Error('WORKER_STOP')); };
  child.on('message', (v: WorkerEvent) => {
    try {
      validateWorkerEvent(v);
      if(v.kind==='READY') { must(!sent); sent=true; child.send(init); return; }
      must(sent && !ended && v.kind!=='STOP'); if(v.kind==='DONE')done=true;
      const waiter=waiters.shift(); if(waiter) waiter.resolve(v); else queue.push(v);
    } catch { fail(); }
  });
  child.on('error',fail);
  child.on('exit',()=>{ended=true;if(waiters.length)fail();});
  // Nada de reenviar texto del hijo (Prisma/PG pueden incluir secretos en errores).
  for(const stream of [child.stdout,child.stderr]) stream?.on('data',()=>{fail();child.kill('SIGKILL');});
  const exit = () => ended ? Promise.resolve() : new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('WORKER_EXIT_TIMEOUT')),10000); child.once('exit',()=>{clearTimeout(timer);resolve();});
  });
  return {
    pid: child.pid,
    next: async()=>{
      must(!bad);const queued=queue.shift();if(queued)return queued;must(!ended);
      return new Promise<WorkerEvent>((resolve,reject)=>{
        const timer=setTimeout(()=>{fail();reject(Error('WORKER_TIMEOUT'));},45000);
        waiters.push({resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
      });
    },
    send: async v=>{must(!ended&&!bad&&child.connected);await new Promise<void>((resolve,reject)=>child.send(v,e=>e?reject(Error('IPC_SEND')):resolve()));},
    terminateOwn: async()=>{must(!ended);must(child.kill('SIGKILL'));await exit();},
    close: async()=>{if(!ended&&!done)child.kill('SIGKILL');try{await exit();}catch{if(!ended)child.kill('SIGKILL');await exit();}},
  };
}
