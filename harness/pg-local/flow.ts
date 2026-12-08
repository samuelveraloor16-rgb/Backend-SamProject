import { must, type ConfigPgRunner } from './config';
import type { Snapshot } from './evidence';
import type { Init, OwnedWorker } from './ipc';
import type { Material } from './scenarios';

export interface ExercisePorts {
  snapshot(): Promise<Snapshot>;
  fixture(): Promise<void>;
  spawn(init: Init): OwnedWorker;
  revokeAuditInsert(): Promise<void>;
  note(step: string): Promise<void>;
}
export function assertOutcome(c: ConfigPgRunner, before: Snapshot | undefined, after: Snapshot) {
  must(after.users===2 && after.spaces===2 && after.projects===4 && after.memberships===2 && after.operators===1 && after.provisions===1 && after.reads===4 && after.logouts===1 && after.denials===1 && after.gates===1);
  if(c.scenario==='success'||c.scenario==='two-processes') {
    must(after.sessions===1 && after.revoked===1 && after.unrevoked===0 && after.mfas===1 && after.maxWatermark>0 && after.active===0
      && after.prepared===0 && after.confirmed===0 && after.intents===after.sealed);return;
  }
  must(before && before.mfas===1 && before.sessions===1 && before.revoked===1 && before.maxWatermark>0 && before.active===0);
  const committed=['ack-t2','ack-t3','kill-t2'].includes(c.scenario), delta=committed?1:0;
  must(after.sessions===before.sessions+delta && after.mfas===before.mfas+delta && (committed ? after.maxWatermark>before.maxWatermark : after.maxWatermark===before.maxWatermark)
    && after.revoked===before.revoked && after.unrevoked===delta && after.intents===before.intents+1 && after.starts===before.starts);
  if(c.scenario==='ack-t3') must(after.active===0 && after.sealed===before.sealed+1 && after.prepared===0 && after.confirmed===0);
  else if(committed) must(after.active===1 && after.confirmed===1 && after.prepared===0 && after.sealed===before.sealed);
  else must(after.active===1 && after.prepared===1 && after.confirmed===0 && after.sealed===before.sealed);
}
/** Mismo flujo con puertos reales en entry; tests inyectan DOBLES sin crear
 * procesos/conexiones. Un solo escenario por BD, fixture una vez y sin resume. */
export async function exerciseFlow(c: ConfigPgRunner, material: Material, p: ExercisePorts) {
  const empty=await p.snapshot();must(Object.values(empty).every(v=>v===0));
  await p.note('fixture-intent');await p.fixture();await p.note('fixture-commit-known');
  const workers: OwnedWorker[]=[];let before:Snapshot|undefined;
  const spawn=(init:Init)=>{const w=p.spawn(init);workers.push(w);return w;};
  const deny=async(actor:OwnedWorker)=>{
    const old=await p.snapshot(), probe=spawn({kind:'INIT',mode:'probe',config:c,appPassword:material.appPassword});must(actor.pid!==probe.pid);
    const result=await probe.next();must(result.kind==='DONE'&&result.result==='PROBE_DENIED');await probe.close();
    must(JSON.stringify(await p.snapshot())===JSON.stringify(old));await p.note('new-process-denied-no-confirmed-effects');
  };
  try {
    const worker=spawn({kind:'INIT',mode:'actor',config:c,material});let terminal=false,parallel=false,faultObserved=false;
    for(;;) {
      const event=await worker.next();
      if(event.kind==='DONE') {
        must(event.result===(c.scenario==='success'||c.scenario==='two-processes'?'CHAIN_PASS':'TERMINAL_503'));break;
      }
      must(event.kind==='CHECKPOINT');
      if(event.point==='parallel-t1') {
        must(c.scenario==='two-processes'&&!parallel);parallel=true;const s=await p.snapshot();must(s.prepared===1&&s.active===1&&s.intents===s.sealed+1);
        await deny(worker);await p.note('two-owned-processes-contended-before-t2');
      } else if(event.point==='terminal-ready') {
        must(!terminal&&c.scenario!=='success'&&c.scenario!=='two-processes');terminal=true;before=await p.snapshot();await p.note('terminal-before-observed');
      } else if(event.point==='audit-ready') {
        must(terminal&&c.scenario==='audit-denied');await p.note('intent-revoke-audit-insert');await p.revokeAuditInsert();faultObserved=true;await p.note('audit-insert-effectively-denied');
      } else if(event.point==='rollback-t2') {
        must(terminal&&c.scenario==='rollback-t2');faultObserved=true;await p.note('controlled-rollback-inside-t2-before-commit');
      } else {
        must(terminal);
        const target=c.scenario.endsWith('t1')?'known-t1':c.scenario.endsWith('t2')?'known-t2':'known-t3';must(event.point===target);
        faultObserved=true;await p.note(`${event.point}-checkpoint-no-delivery`);
        if(c.scenario.startsWith('kill-')) {await worker.terminateOwn();await p.note('own-worker-abruptly-terminated');break;}
        must(c.scenario.startsWith('ack-'));await p.note('controlled-ack-suppression-not-network-cut');
      }
      await worker.send({kind:'CONTINUE',point:event.point});
    }
    must(c.scenario==='two-processes'?parallel:c.scenario==='success'||faultObserved);
    const after=await p.snapshot();assertOutcome(c,before,after);
    // Solo prueba de rechazo: no reutilizar credenciales/owner ni recuperar sesion.
    await deny(worker);await p.note('independent-after-observed');return {before,after};
  } finally {
    let closed=true;for(const worker of workers)try{await worker.close();}catch{closed=false;}
    must(closed); // No declarar PASS con un worker propio que no pudo cerrarse.
  }
}
