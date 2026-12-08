import { promises as fs, constants } from 'node:fs';
import path from 'node:path';
import { hash, must, scopeHash, type ConfigPgRunner, type Phase } from './config';

export interface Snapshot {
  users: number; spaces: number; operators: number; sessions: number; revoked: number; unrevoked: number;
  contexts:number; limits:number; projects:number; memberships:number;
  maxWatermark: number; provisions: number; starts: number; mfas: number; reads: number; logouts: number;
  denials:number;
  gates: number; intents: number; prepared: number; confirmed: number; sealed: number; active: number;
}
export interface EvidenceRecord {
  version: 1; phase: Phase; kind: 'INTENT' | 'STEP' | 'PASS' | 'STOP'; nonce: string; scopeSha256: string;
  approvalReference: string; buildSha256: string; databaseOid?: number; step?: string; artifactSha256?: string;
  before?: Snapshot; after?: Snapshot;
}
function validSnapshot(s:Snapshot) {
  must(Object.keys(s).sort().join('|') === 'active|confirmed|contexts|denials|gates|intents|limits|logouts|maxWatermark|memberships|mfas|operators|prepared|projects|provisions|reads|revoked|sealed|sessions|spaces|starts|unrevoked|users');
  must(Object.values(s).every(n=>Number.isSafeInteger(n)&&n>=0));
}
/** Allowlist por construccion: nunca spreads de excepcion, IPC, config o secreto. */
export function record(c: ConfigPgRunner, phase: Phase, kind: EvidenceRecord['kind'], extra: Pick<EvidenceRecord,'step'|'artifactSha256'|'databaseOid'|'before'|'after'> = {}): EvidenceRecord {
  const r: EvidenceRecord = { version: 1, phase, kind, nonce: c.nonce, scopeSha256: scopeHash(c), approvalReference: c.authorization.reference, buildSha256: c.provenance.buildSha256 };
  if (extra.step !== undefined) { must(/^[a-z0-9-]{1,96}$/.test(extra.step)); r.step = extra.step; }
  if (extra.artifactSha256 !== undefined) { must(/^[a-f0-9]{64}$/.test(extra.artifactSha256)); r.artifactSha256 = extra.artifactSha256; }
  if (extra.databaseOid !== undefined) { must(Number.isSafeInteger(extra.databaseOid) && extra.databaseOid > 0); r.databaseOid = extra.databaseOid; }
  for (const field of ['before','after'] as const) if (extra[field]) {
    const s = extra[field]!;
    validSnapshot(s); r[field] = { ...s };
  }
  return r;
}
export async function localPath(p: string, directory: boolean) {
  must(path.isAbsolute(p) && path.resolve(p) === p && !/^\\\\/.test(p));
  for (let cursor = p;; cursor = path.dirname(cursor)) {
    const s = await fs.lstat(cursor); must(!s.isSymbolicLink() && (cursor === p && !directory ? s.isFile() && s.nlink === 1 : s.isDirectory()));
    must((await fs.realpath(cursor)).toLowerCase() === cursor.toLowerCase());
    if (cursor === path.dirname(cursor)) break;
  }
}
export function parseJsonl(text: string): EvidenceRecord[] {
  must(Buffer.byteLength(text) <= 1024 * 1024 && text.endsWith('\n'));
  return text.split('\n').filter(Boolean).map(line => {
    const v = JSON.parse(line) as EvidenceRecord;
    must(v && v.version === 1 && ['INTENT','STEP','PASS','STOP'].includes(v.kind)&&['preflight','create','schema','exercise','verify'].includes(v.phase));
    must(Object.keys(v).every(k=>['version','phase','kind','nonce','scopeSha256','approvalReference','buildSha256','databaseOid','step','artifactSha256','before','after'].includes(k))
      &&/^[a-f0-9]{32}$/.test(v.nonce)&&/^[a-f0-9]{64}$/.test(v.scopeSha256)&&/^[a-f0-9]{64}$/.test(v.buildSha256)&&/^[A-Za-z0-9_-]{1,96}$/.test(v.approvalReference));
    if(v.before)validSnapshot(v.before);if(v.after)validSnapshot(v.after);
    if(v.step!==undefined)must(/^[a-z0-9-]{1,96}$/.test(v.step));
    if(v.artifactSha256!==undefined)must(/^[a-f0-9]{64}$/.test(v.artifactSha256));
    if(v.databaseOid!==undefined)must(Number.isSafeInteger(v.databaseOid)&&v.databaseOid>0);
    return v;
  });
}
export async function prior(c: ConfigPgRunner, phase: Phase, allowStop = false) {
  const p = path.join(c.paths.approvedDirectory, `${phase}.jsonl`); await localPath(p, false);
  const bytes = await fs.readFile(p); must(hash(bytes) === c.provenance.receipts[phase]);
  const entries = parseJsonl(bytes.toString('utf8')), last = entries.at(-1);
  must(last && last.phase === phase && last.nonce === c.nonce && last.scopeSha256 === scopeHash(c)
    && (last.kind === 'PASS' || allowStop) && entries[0]?.kind === 'INTENT'
    && entries.every(e=>e.phase===phase&&e.nonce===c.nonce&&e.scopeSha256===scopeHash(c)));
  return last;
}
export async function openEvidence(c: ConfigPgRunner, phase: Phase) {
  await localPath(c.paths.approvedDirectory, true);
  // O_EXCL por fase/nonce: ni truncar ni reintentar un intento anterior incierto.
  const file = await fs.open(path.join(c.paths.approvedDirectory, `${phase}.jsonl`), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  return { append: async (r: EvidenceRecord) => { await file.writeFile(JSON.stringify(r) + '\n'); await file.sync(); }, close: () => file.close() };
}
