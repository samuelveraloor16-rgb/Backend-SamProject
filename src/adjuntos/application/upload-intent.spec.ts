import { createHash, randomBytes } from 'node:crypto';
import { UploadIntentProtocol, type UploadIntent } from './upload-intent';
import type { Observation, PrivateObjectStorage, ScopedKey } from './ports';
import { AttachmentHmac } from '../infrastructure/idempotency-hmac';

const data=Buffer.from('abc');
const hmac=new AttachmentHmac(randomBytes(32).toString('hex'),'test/v1');
const intent: UploadIntent={claim:{id:'r',generation:0n,fence:0n,leaseUntil:Date.now()+120000},
  key:'adjuntos/22222222-2222-4222-8222-222222222222' as ScopedKey,
  digest:createHash('sha256').update(data).digest('hex'),bytes:3n,filename:'a.pdf',mimeType:'application/pdf'};
const scope=hmac.scope('u','POST_ADJUNTO','t','key',[intent.filename,intent.mimeType,3,intent.digest]);
async function* body(bytes=data) {yield bytes;}
function setup() {
  const present: Observation={kind:'present',object:{key:intent.key,version:'v1',digest:intent.digest},bytes:3n,ioEnded:false};
  const repo={persistUploadIntent:jest.fn().mockResolvedValue(true),recordVersionVerified:jest.fn().mockResolvedValue(true)};
  const storage={put:jest.fn().mockResolvedValue(present),observe:jest.fn().mockResolvedValue(present),deleteExact:jest.fn()} as unknown as PrivateObjectStorage;
  return {repo,storage,protocol:new UploadIntentProtocol(repo,storage,hmac)};
}
const signal=()=>new AbortController().signal;
describe('2D protocol candidate, no provider/SQL evidence',()=>{
  it('pins observation to the exact version returned by PUT, never silently switches to latest',async()=>{
    const {storage,protocol}=setup();
    await protocol.put(scope,intent,body(),signal(),Date.now()+10000);
    expect(storage.observe).toHaveBeenCalledWith(intent.key,'v1');
  });
  it('commits intent before PUT; lost response reconciles without another PUT and never settles writers',async()=>{
    const {repo,storage,protocol}=setup();
    jest.mocked(storage.put).mockImplementation(()=>{
      expect(repo.persistUploadIntent).toHaveBeenCalledTimes(1); return Promise.reject(new Error('lost'));
    });
    expect(await protocol.put(scope,intent,body(),signal(),Date.now()+10000)).toMatchObject({kind:'present',ioEnded:false});
    await protocol.reconcile(intent,'v1');
    expect(storage.put).toHaveBeenCalledTimes(1);
    expect(repo.recordVersionVerified).toHaveBeenCalledWith(expect.objectContaining({allWritersEnded:false}));
    expect(storage.deleteExact).not.toHaveBeenCalled();
  });
  it.each([Buffer.from('abd'),Buffer.from('abcd'),Buffer.alloc(0)])('rejects changed replay bytes before database or SDK',async bytes=>{
    const {repo,storage,protocol}=setup();
    expect(await protocol.put(scope,intent,body(bytes),signal(),Date.now()+10000)).toMatchObject({kind:'uncertain'});
    expect(repo.persistUploadIntent).not.toHaveBeenCalled(); expect(storage.put).not.toHaveBeenCalled();
  });
  it('rejects different HMAC content/namespace and stale CAS before network',async()=>{
    const {repo,storage,protocol}=setup();
    await protocol.put({...scope,namespaceVersion:'old'},intent,body(),signal(),Date.now()+10000);
    await protocol.put(scope,{...intent,filename:'other.pdf'},body(),signal(),Date.now()+10000);
    expect(repo.persistUploadIntent).not.toHaveBeenCalled();
    repo.persistUploadIntent.mockResolvedValue(false);
    await protocol.put(scope,intent,body(),signal(),Date.now()+10000);
    expect(storage.put).not.toHaveBeenCalled();
  });
  it.each([{bytes:4n},{object:{key:intent.key,version:'v1',digest:'b'.repeat(64)}},
    {object:{key:intent.key,version:'v2',digest:intent.digest}}, {kind:'uncertain',ioEnded:false}])('rejects mismatched observation without confirm/cleanup',async delta=>{
    const {repo,storage,protocol}=setup();
    jest.mocked(storage.observe).mockResolvedValue({...{kind:'present',bytes:3n,object:{key:intent.key,version:'v1',digest:intent.digest},ioEnded:false},...delta} as Observation);
    expect(await protocol.reconcile(intent,'v1')).toMatchObject({kind:'uncertain',ioEnded:false});
    expect(repo.recordVersionVerified).not.toHaveBeenCalled(); expect(storage.deleteExact).not.toHaveBeenCalled();
  });
});
