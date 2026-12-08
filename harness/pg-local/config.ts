import path from 'node:path';
import { createHash } from 'node:crypto';
import type { AprobacionPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import type { AlgoritmoTotpGlobal } from '../../src/infraestructura/operacion-global/criptografia-seguridad-global';

export const PHASES = ['preflight', 'create', 'schema', 'exercise', 'verify'] as const;
export type Phase = typeof PHASES[number];
export const SCENARIOS = ['success', 'two-processes', 'rollback-t2', 'audit-denied', 'ack-t1', 'ack-t2', 'ack-t3', 'kill-t1', 'kill-t2'] as const;
export type Scenario = typeof SCENARIOS[number];
export const EXCLUSIONS = 'SIN_PITR_REWIND_PERDIDA_HISTORIA_NI_FAILOVER' as const;
export function must(v: unknown): asserts v { if (!v) throw Error('STOP_PG_LOCAL'); }
export const hash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
export function keys(v: unknown, names: string[]): asserts v is Record<string, unknown> {
  must(v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join('|') === [...names].sort().join('|'));
}
const REF = /^[A-Za-z0-9_-]{1,96}$/, SHA = /^[a-f0-9]{64}$/;
export interface ConfigPgRunner {
  version: 1; protocol: 'PG_UNICO_STORE_LOCAL_SINTETICO_V1'; nonce: string; scenario: Scenario;
  authorization: { phase: Phase; executionApproved: true; profileApproved: true; reference: string; profileReference: string; exclusions: typeof EXCLUSIONS;
    custodianReference: string; rolesReference: string; targetReference: string; ddlReference: string; fixtureReference: string;
    ramKeysReference: string; faultReference: string; permittedDirectoryReference: string };
  target: { host: '127.0.0.1'; port: number; database: string; databaseOid: number | null; systemId: string; dataDirectory: string;
    maintenanceDatabase: 'postgres'; creatorRole: string; ownerRole: string; appRole: string; verifierRole: string };
  paths: { approvedDirectory: string };
  provenance: { buildSha256: string; globalV2Sha256: string; deltaSha256: string; receipts: Partial<Record<Phase, string>> };
  policy: { approvedForTrial:true; approvalReference: string; origin: 'https://localhost:8443'; csrfMax: number; inputMax: number;
    bootstrapOrigin: number; bootstrapContext: number; bootstrapPeriodMs: number;
    failureAggregation: 'COMPARTIDA'; challengeAttempt: 'SOLO_FALLO';
    window: 'MOVIL_EXCLUYE_BORDE'; collision: 'MAYOR_ESTRICTAMENTE_MAYOR_QUE_MARCA';
    delaysMs: [number, number, number, number, number]; totp: { algoritmo: AlgoritmoTotpGlobal; t0: 0 } };
}
export type SecretsPgRunner = { creatorPassword: string; ownerPassword: string; appPassword: string; verifierPassword: string };
export function validateSecrets(s: SecretsPgRunner, phase: Phase) {
  keys(s, ['creatorPassword', 'ownerPassword', 'appPassword', 'verifierPassword']);
  const active:Record<Phase,string[]>={preflight:['creatorPassword'],create:['creatorPassword'],schema:['ownerPassword'],exercise:['ownerPassword','appPassword','verifierPassword'],verify:['verifierPassword']};
  must(Object.entries(s).every(([k,v]) => typeof v === 'string' && (active[phase].includes(k) ? v.length > 0 && Buffer.byteLength(v) <= 2048 : v==='')));
}
/** Puramente estructural: referencias/flags no acreditan aprobaciones humanas. */
export function validateConfig(c: ConfigPgRunner, phase: Phase) {
  keys(c, ['version','protocol','nonce','scenario','authorization','target','paths','provenance','policy']);
  must(c.version === 1 && c.protocol === 'PG_UNICO_STORE_LOCAL_SINTETICO_V1' && /^[a-f0-9]{32}$/.test(c.nonce) && SCENARIOS.includes(c.scenario));
  const a = c.authorization;
  keys(a, ['phase','executionApproved','profileApproved','reference','profileReference','exclusions','custodianReference','rolesReference','targetReference','ddlReference','fixtureReference','ramKeysReference','faultReference','permittedDirectoryReference']);
  must(PHASES.includes(phase) && a.phase === phase && a.executionApproved === true && a.profileApproved===true && a.exclusions === EXCLUSIONS);
  for (const k of ['reference','profileReference','custodianReference','rolesReference','targetReference','ddlReference','fixtureReference','ramKeysReference','faultReference','permittedDirectoryReference'] as const) must(REF.test(a[k]));
  const t = c.target;
  keys(t, ['host','port','database','databaseOid','systemId','dataDirectory','maintenanceDatabase','creatorRole','ownerRole','appRole','verifierRole']);
  must(t.host === '127.0.0.1' && Number.isInteger(t.port) && t.port > 0 && t.port < 65536 && t.database === `samproject_g0_pg_${c.nonce}`
    && /^\d+$/.test(t.systemId) && path.isAbsolute(t.dataDirectory) && !/^\\\\/.test(t.dataDirectory) && t.maintenanceDatabase === 'postgres');
  must(['preflight','create'].includes(phase) ? t.databaseOid === null : Number.isSafeInteger(t.databaseOid) && t.databaseOid! > 0);
  const roles = [t.creatorRole,t.ownerRole,t.appRole,t.verifierRole];
  must(new Set(roles).size === 4 && roles.every(r => /^[a-z][a-z0-9_]{0,31}$/.test(r) && !['postgres','samapp_expo'].includes(r)));
  keys(c.paths, ['approvedDirectory']);
  const p = c.paths.approvedDirectory;
  must(path.isAbsolute(p) && path.resolve(p) === p && !/^\\\\/.test(p) && path.basename(p) === `pg-local-${c.nonce}`
    && !/samproject_expo|samproject_restore|\.expo-go-sandbox|Frontend-SamProject|AdminWeb-SamProject|node_modules|[\\/]\.git(?:[\\/]|$)/i.test(p));
  keys(c.provenance, ['buildSha256','globalV2Sha256','deltaSha256','receipts']);
  must([c.provenance.buildSha256,c.provenance.globalV2Sha256,c.provenance.deltaSha256].every(v => SHA.test(v)));
  must(c.provenance.receipts && typeof c.provenance.receipts === 'object' && !Array.isArray(c.provenance.receipts));
  for (const [k,v] of Object.entries(c.provenance.receipts)) must(PHASES.includes(k as Phase) && SHA.test(v));
  const needed: Partial<Record<Phase, Phase[]>> = { create: ['preflight'], schema: ['create'], exercise: ['schema'], verify: ['schema','exercise'] };
  for (const k of needed[phase] ?? []) must(c.provenance.receipts[k]);
  const pol = c.policy;
  keys(pol, ['approvedForTrial','approvalReference','origin','csrfMax','inputMax','bootstrapOrigin','bootstrapContext','bootstrapPeriodMs','failureAggregation','challengeAttempt','window','collision','delaysMs','totp']);
  keys(pol.totp, ['algoritmo','t0']);
  must(pol.approvedForTrial===true&&REF.test(pol.approvalReference) && pol.origin === 'https://localhost:8443' && pol.window === 'MOVIL_EXCLUYE_BORDE'
     && pol.collision === 'MAYOR_ESTRICTAMENTE_MAYOR_QUE_MARCA' && pol.failureAggregation === 'COMPARTIDA'
     && pol.challengeAttempt === 'SOLO_FALLO' && pol.totp.t0 === 0 && pol.totp.algoritmo === 'sha1');
   must(pol.csrfMax === 128 && pol.inputMax === 8192);
   must(pol.bootstrapOrigin === 10 && pol.bootstrapContext === 5 && pol.bootstrapPeriodMs === 300000);
   must(JSON.stringify(pol.delaysMs) === '[1000,2000,4000,8000,16000]');
  let previous = 0; for (const n of pol.delaysMs) { must(Number.isFinite(n) && n > previous && n <= 30000); previous = n; }
}
export function protocolApproval(c: ConfigPgRunner): AprobacionPgLocal {
  must(c.target.databaseOid !== null);
  return { protocolo: c.protocol, propuestaLocalAprobada: true, aprobacionReferencia: c.authorization.profileReference,
    limitacionesAceptadas: c.authorization.exclusions, nonce: c.nonce, destino: { database: c.target.database, oid: c.target.databaseOid,
      systemId: c.target.systemId, port: c.target.port, appRole: c.target.appRole } };
}
/** Invariante que debe permanecer igual entre fases, sin passwords/keys/payload. */
export function scopeHash(c: ConfigPgRunner) {
  return hash(JSON.stringify({ nonce: c.nonce, protocol: c.protocol, scenario: c.scenario, target: { ...c.target, databaseOid: null },
    paths: c.paths, policy: c.policy, profileReference: c.authorization.profileReference, exclusions: c.authorization.exclusions,
    build: c.provenance.buildSha256, global: c.provenance.globalV2Sha256, delta: c.provenance.deltaSha256 }));
}
