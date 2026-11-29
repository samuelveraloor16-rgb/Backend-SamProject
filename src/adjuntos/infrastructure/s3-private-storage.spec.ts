import { createHash } from 'node:crypto';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { S3PrivateStorageCandidate, createPrivateS3Storage, probePrivateBucket } from './s3-private-storage';
import type { ScopedKey } from '../application/ports';

const key = 'adjuntos/22222222-2222-4222-8222-222222222222' as ScopedKey;
const bytes = Buffer.from('abc');
const digest = createHash('sha256').update(bytes).digest('hex');
const head = { VersionId: 'v1', ContentLength: 3, ChecksumSHA256: Buffer.from(digest, 'hex').toString('base64'),
  Metadata: { attempt: key.slice('adjuntos/'.length), sha256: digest } };
async function* body() { yield bytes; }
function setup() {
  const send = jest.fn();
  const storage = new S3PrivateStorageCandidate({ send, config: { maxAttempts: async () => 1 } } as unknown as S3Client, 'private');
  return { send, storage };
}
const input = () => ({ key, body: body(), maxBytes: 5242880n, noClobber: true as const,
  expectedDigest: digest, expectedBytes: 3n,
  deadline: Date.now() + 1000, signal: new AbortController().signal });
describe('S3 candidate: doubles only; OFF', () => {
  it('rejects opaque SDK retries and changed replay bytes before network', async () => {
    const send=jest.fn();
    const storage=new S3PrivateStorageCandidate({send,config:{maxAttempts:async()=>3}} as unknown as S3Client,'private');
    expect(await storage.put(input())).toMatchObject({kind:'uncertain',ioEnded:false});
    expect(send).not.toHaveBeenCalled();
    const f=setup();
    expect(await f.storage.put({...input(),expectedDigest:'b'.repeat(64)})).toMatchObject({kind:'uncertain'});
    expect(f.send).not.toHaveBeenCalled();
  });
  it('never activates from configuration, including approved development provider', () => {
    expect(() => createPrivateS3Storage({ environment: 'development', provider: 'minio', endpoint: 'http://localhost', bucket: 'private' })).toThrow('VALIDATION_REQUIRED');
    expect(() => createPrivateS3Storage({ environment: 'production', provider: 'aws', endpoint: '', bucket: '' })).toThrow();
  });
  it('conditional put and exact version verification never assert remote writer settlement', async () => {
    const { send, storage } = setup();
    send.mockResolvedValueOnce({ VersionId: 'v1' }).mockResolvedValueOnce(head);
    expect(await storage.put(input())).toMatchObject({ kind: 'present', ioEnded: false, object: { digest, version: 'v1' } });
    expect(send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
    expect((send.mock.calls[0][0] as PutObjectCommand).input.IfNoneMatch).toBe('*');
    expect((send.mock.calls[1][0] as HeadObjectCommand).input.VersionId).toBe('v1');
  });
  it.each(['PreconditionFailed', 'ConditionalRequestConflict', 'TimeoutError'])('reconciles ambiguous %s without assuming absence', async name => {
    const { send, storage } = setup();
    send.mockRejectedValueOnce(Object.assign(new Error(), { name })).mockResolvedValueOnce(head);
    expect(await storage.put(input())).toMatchObject({ kind: 'present', ioEnded: false });
  });
  it.each([{ VersionId: '' }, { VersionId: 'null' }, { VersionId: undefined }, { ChecksumSHA256: undefined },
    { ChecksumSHA256: 'wrong', ETag: digest }, { ChecksumType: 'COMPOSITE' }, { Metadata: {} }])('rejects invalid version/checksum evidence %j', async delta => {
    const { send, storage } = setup(); send.mockResolvedValue({ ...head, ...delta });
    expect(await storage.observe(key)).toEqual({ kind: 'uncertain', ioEnded: false });
  });
  it('abort + HEAD404 is not a barrier for a late PUT', async () => {
    const { send, storage } = setup(); send.mockRejectedValue(Object.assign(new Error(), { name: 'NotFound' }));
    expect(await storage.cancelAndSettle(key)).toEqual({ kind: 'uncertain', ioEnded: false });
    expect(await storage.observe(key)).toEqual({ kind: 'uncertain', ioEnded: false });
  });
  it.each(['NoSuchVersion', 'NetworkError'])('exact delete %s retains debt and never substitutes a delete marker', async name => {
    const { send, storage } = setup(); send.mockResolvedValueOnce({}).mockRejectedValueOnce(Object.assign(new Error(), { name }));
    expect(await storage.deleteExact(key, 'v1', new AbortController().signal)).toEqual({ kind: 'uncertain', ioEnded: false });
    expect(send).not.toHaveBeenCalled();
  });
  it('rejects missing version without I/O', async () => {
    const { send, storage } = setup(); await storage.deleteExact(key, undefined, new AbortController().signal); expect(send).not.toHaveBeenCalled();
  });
  it.each(['corrupt', 'partial', 'throw'])('never exposes %s stream; fresh retry validates whole exact version', async mode => {
    const { send, storage } = setup();
    async function* broken() { yield Buffer.from(mode === 'corrupt' ? 'bad' : 'a'); if (mode === 'throw') throw new Error(); }
    send.mockResolvedValueOnce({ ...head, Body: broken() }).mockResolvedValueOnce({ ...head, Body: body() });
    const object = { key, version: 'v1', digest };
    await expect(storage.read(object, new AbortController().signal)).rejects.toThrow('UNVERIFIED');
    const stream = await storage.read(object, new AbortController().signal);
    const chunks: Uint8Array[] = []; for await (const chunk of stream) chunks.push(chunk);
    expect(Buffer.concat(chunks).toString()).toBe('abc');
  });
  it.each([undefined, {}, { PublicAccessBlockConfiguration: { BlockPublicAcls: true } }])('inconclusive privacy capabilities fail closed', async access => {
    const { send } = setup(); send.mockResolvedValueOnce({ Status: 'Enabled' }).mockResolvedValueOnce({ PolicyStatus: { IsPublic: false } }).mockResolvedValueOnce(access);
    expect(await probePrivateBucket({ send } as unknown as S3Client, 'private')).toBe('blocked');
  });
  it('unsupported capability fails closed', async () => {
    const { send } = setup(); send.mockRejectedValue(new Error('NotImplemented'));
    expect(await probePrivateBucket({ send } as unknown as S3Client, 'private')).toBe('blocked');
  });
});
