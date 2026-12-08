import { fork, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { WorkerLifecycle } = require('../../../.expo-go-sandbox-b679e217/mvp-worker-lifecycle.cjs') as {
  WorkerLifecycle: new (spawn:()=>ChildProcess, verify:(pid:number)=>void, unexpected:()=>void, timeout?:number) => {
    start():Promise<ChildProcess>; close():Promise<void>; restart():Promise<ChildProcess>; child:ChildProcess|null;
  }
};
const fixture=resolve('harness/mvp-worker-lifecycle-fixture.cjs');
describe('lifecycle worker aislado del PostgreSQL',()=>{
  it('rechaza ready con PID ajeno sin perder propiedad ni crear otro hijo',async()=>{
    let n=0;const verify=jest.fn();
    const life=new WorkerLifecycle(()=>{n++;return fork(fixture,[],{env:{FIXTURE_BAD_PID:'true'},stdio:['ignore','ignore','ignore','ipc']});},verify,()=>{},5000);
    try {
      await expect(life.start()).rejects.toThrow('WORKER_IDENTIDAD_NO_ACREDITADA');
      expect(life.child).not.toBeNull();expect(verify).not.toHaveBeenCalled();
      await expect(life.start()).rejects.toThrow('WORKER_EXISTENTE');expect(n).toBe(1);
    } finally {await life.close();}
  });
  it('rechaza ready cuando no se acredita la propiedad del PID',async()=>{
    let n=0;const life=new WorkerLifecycle(()=>{n++;return fork(fixture,[],{env:{},stdio:['ignore','ignore','ignore','ipc']});},()=>{throw Error('fixture');},()=>{},5000);
    await expect(life.start()).rejects.toThrow('WORKER_IDENTIDAD_NO_ACREDITADA');
    await expect(life.start()).rejects.toThrow('WORKER_EXISTENTE');expect(n).toBe(1);
    const child=life.child!;child.kill();await new Promise<void>(r=>child.once('close',()=>r()));
  });
  it('cierra y reabre un solo hijo, con generación ficticia idéntica y sin tocar PG',async()=>{
    const generation='fixture-no-secret';let spawnCount=0;const unexpected=jest.fn();const verify=jest.fn();
    const life=new WorkerLifecycle(()=>{spawnCount++;return fork(fixture,[],{env:{FIXTURE_GENERATION:generation},stdio:['ignore','ignore','ignore','ipc']});},verify,unexpected,5000);
    try {
      const first=await life.start();const second=await life.restart();
      expect(first.pid).not.toBe(second.pid);expect(spawnCount).toBe(2);expect(verify).toHaveBeenCalledWith(first.pid);
      expect(unexpected).not.toHaveBeenCalled();expect(first.exitCode).toBe(0);
    } finally {await life.close();}
  });
  it('timeout de cierre no crea un segundo worker y permite recuperar al hijo propio',async()=>{
    let n=0;const unexpected=jest.fn();
    const life=new WorkerLifecycle(()=>{n++;return fork(fixture,[],{env:{FIXTURE_HANG:'true'},stdio:['ignore','ignore','ignore','ipc']});},()=>{},unexpected,300);
    const child=await life.start();
    try {await expect(life.restart()).rejects.toThrow('WORKER_CIERRE_TIMEOUT');expect(n).toBe(1);expect(life.child).toBe(child);}
    finally {child.kill();await new Promise<void>(r=>child.once('exit',()=>r()));}
  });
  it('deniega transiciones concurrentes sin duplicar procesos',async()=>{
    let n=0;const life=new WorkerLifecycle(()=>{n++;return fork(fixture,[],{env:{},stdio:['ignore','ignore','ignore','ipc']});},()=>{},()=>{},5000);
    await life.start();const one=life.restart();await expect(life.restart()).rejects.toThrow('WORKER_TRANSICION_EN_CURSO');
    try {await one;expect(n).toBe(2);} finally {await life.close();}
  });
  it('tras timeout permite recuperación explícita sin iniciar otro hijo antes del cierre',async()=>{
    let n=0;const life=new WorkerLifecycle(()=>{n++;return fork(fixture,[],{env:{FIXTURE_HANG_FIRST:'true'},stdio:['ignore','ignore','ignore','ipc']});},()=>{},()=>{},500);
    await life.start();await expect(life.restart()).rejects.toThrow('WORKER_CIERRE_TIMEOUT');expect(n).toBe(1);
    await life.restart();expect(n).toBe(2);
    // El segundo fixture también ignora el primer cierre, seguido por cierre explícito.
    await expect(life.close()).rejects.toThrow('WORKER_CIERRE_TIMEOUT');await life.close();
  });
});
