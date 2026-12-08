'use strict';
// SOLO objetos en memoria: no mkdir, archivos fixture, procesos, ACL OS o PG.
const path = require('node:path');
const { loadBarrier, explainAcl, EXPECTED_SID } = require('./global-local-preflight.cjs');
const { validarAclDirectorioGlobal: validate } = loadBarrier().api;
const SID = EXPECTED_SID;
const SYSTEM = 'S-1-5-18';
const ADMIN = 'S-1-5-32-544';
const UNAUTHORIZED = 'S-1-5-21-1-2-3-1000';
const dir = path.resolve('MEMORY_ONLY_NOT_CREATED', 'private-final');
function ace(sid = SID, rights = 2032127) {
  return { sid, type: 'Allow', rights, inherited: false, inheritance: 3, propagation: 0 };
}
function fixture() {
  const chain = [];
  for (let p = dir;; p = path.dirname(p)) {
    chain.push({ path: p, reparse: false, owner: SID, protected: true, rules: [ace()] });
    if (p === path.dirname(p)) break;
  }
  return { sid: SID, chain };
}
describe('scope contrato ACL: FINAL exclusivo vs ANCESTOR allowlist explicita', () => {
  test('fixture minima pasa; no equivale a ACL Windows acreditada', () => {
    expect(() => validate(fixture(), dir, [SID])).not.toThrow();
  });
  test.each([SYSTEM, ADMIN])('ancestro %s NO se autoacepta por identidad de infraestructura', principal => {
    const m = fixture(); m.chain[1].rules.push(ace(principal));
    expect(() => validate(m, dir, [SID])).toThrow();
    const e = explainAcl(m, dir, [SID]);
    expect(e).toMatchObject({ diagnosticType: 'ACE_WRITER_NOT_EXPLICITLY_TRUSTED', scope: 'ANCESTOR',
      sourceKey: 'collector.chain[1].rules[1].sid', policyKey: 'custody.ancestorWriterSids', expected: [SID], observed: { sid: principal, rights: 2032127 } });
  });
  test('alcance: ACE unica NO se aplica a ancestro con lista EXPLICITAMENTE inyectada SOLO fixture', () => {
    const m = fixture(); m.chain[1].owner = SYSTEM; m.chain[1].protected = false; m.chain[1].rules.push(ace(SYSTEM));
    // No modifica allowlist de CLI/harness ni constituye aprobacion humana.
    expect(() => validate(m, dir, [SID, SYSTEM])).not.toThrow();
    expect(() => validate(m, dir, [SID])).toThrow();
    expect(explainAcl(m, dir, [SID])).toMatchObject({ scope: 'ANCESTOR', diagnosticType: 'OWNER_NOT_EXPLICITLY_TRUSTED', sourceKey: 'collector.chain[1].owner' });
  });
  test('final sigue exclusivo aunque SYSTEM figure en allowlist sintetica', () => {
    const m = fixture(); m.chain[0].rules.push(ace(SYSTEM));
    expect(() => validate(m, dir, [SID, SYSTEM])).toThrow();
    expect(explainAcl(m, dir, [SID, SYSTEM])).toMatchObject({ scope: 'FINAL_DIRECTORY', diagnosticType: 'FINAL_EXCLUSIVE_ACE_REQUIRED', sourceKey: 'collector.chain[0]' });
  });
  test('owner final no puede ser SYSTEM ni estando en lista sintetica', () => {
    const m = fixture(); m.chain[0].owner = SYSTEM;
    expect(() => validate(m, dir, [SID, SYSTEM])).toThrow();
    expect(explainAcl(m, dir, [SID, SYSTEM]).diagnosticType).toBe('FINAL_EXCLUSIVE_ACE_REQUIRED');
  });
  test.each([
    ['DELETE_CHILD', 64], ['DELETE', 65536], ['WRITE_DAC', 262144], ['WRITE_OWNER', 524288], ['FullControl', 2032127],
  ])('ancestro no autorizado %s conserva rechazo', (_name, rights) => {
    const m = fixture(); m.chain[1].rules.push(ace(UNAUTHORIZED, rights));
    expect(() => validate(m, dir, [SID])).toThrow();
    const e = explainAcl(m, dir, [SID]); expect(e.observed.sid).toBe(UNAUTHORIZED); expect(e.observed.matchingBits).not.toBe(0);
  });
  test('CreateDirectories=4 se informa exacto, no se convierte en DELETE_CHILD/WRITE_DAC', () => {
    const m = fixture(); m.chain.at(-1).rules.push({ ...ace('S-1-5-11', 4), inheritance: 0 });
    expect(() => validate(m, dir, [SID])).toThrow();
    expect(explainAcl(m, dir, [SID]).observed).toMatchObject({ sid: 'S-1-5-11', rights: 4, matchingBits: 4 });
  });
  test.each(['path', 'reparse'])('redireccion %s denegada aun con principales permitidos', field => {
    const m = fixture(); if (field === 'path') m.chain[1].path += '-redirect'; else m.chain[1].reparse = true;
    expect(() => validate(m, dir, [SID])).toThrow();
    expect(explainAcl(m, dir, [SID])).toMatchObject({ scope: 'ANCESTOR', diagnosticType: field === 'path' ? 'PATH_CHAIN_MISMATCH' : 'REPARSE_NOT_EXCLUDED' });
  });
  test.each(['unprotected', 'inherited', 'rights', 'inheritance', 'propagation', 'deny'])('final %s denegado sin perder protecciones', field => {
    const m = fixture(); const r = m.chain[0].rules[0];
    if (field === 'unprotected') m.chain[0].protected = false;
    if (field === 'inherited') r.inherited = true;
    if (field === 'rights') r.rights = 1179817;
    if (field === 'inheritance') r.inheritance = 0;
    if (field === 'propagation') r.propagation = 2;
    if (field === 'deny') r.type = 'Deny';
    expect(() => validate(m, dir, [SID])).toThrow();
    expect(explainAcl(m, dir, [SID]).diagnosticType).toBe('FINAL_EXCLUSIVE_ACE_REQUIRED');
  });
  test.each([null, {}, { sid: SID, chain: [] }])('metadata incompleta falla cerrada %p', m => {
    expect(() => validate(m, dir, [SID])).toThrow();
  });
  test('SID ajeno y owner ancestral ajeno no implican trust por ejecutar CLI', () => {
    const m = fixture(); m.chain[1].owner = UNAUTHORIZED;
    expect(() => validate(m, dir, [SID])).toThrow();
    expect(explainAcl(m, dir, [SID]).sourceKey).toBe('collector.chain[1].owner');
    m.sid = UNAUTHORIZED; expect(() => validate(m, dir, [SID])).toThrow();
  });
  test('diagnostico no autopuebla ni muta metadata/allowlist', () => {
    const m = fixture(); m.chain[1].rules.push(ace(SYSTEM)); const allowed = [SID]; const before = JSON.stringify(m);
    explainAcl(m, dir, allowed);
    expect(allowed).toEqual([SID]); expect(JSON.stringify(m)).toBe(before);
  });
  test('limite verificado: mascara actual NO mapea GENERIC_WRITE; cero no es prueba de inocuidad', () => {
    const mask = 2 | 4 | 16 | 64 | 256 | 65536 | 262144 | 524288;
    // Microsoft File Security: GENERIC_WRITE mapea FILE_WRITE_DATA/APPEND_DATA/
    // WRITE_EA/WRITE_ATTRIBUTES/...; en DIRECTORY los dos primeros son crear hijos.
    // Esta prueba caracteriza un LIMITE del algoritmo, NO autoriza esa ACE ni
    // implementa AccessCheck o un mapping nuevo que cambie aceptacion.
    expect((0x40000000 & mask)).toBe(0);
    expect(((2 | 4 | 16 | 256) & mask)).not.toBe(0);
  });
  test('CreateDirectories sin otros bits no contiene DELETE/DELETE_CHILD/takeover, pero politica actual conserva rechazo', () => {
    const dangerous = 64 | 65536 | 262144 | 524288;
    expect(4 & dangerous).toBe(0);
    const m = fixture(); m.chain[1].rules.push({ ...ace(UNAUTHORIZED, 4), inheritance: 0, propagation: 0 });
    expect(() => validate(m, dir, [SID])).toThrow();
    expect(explainAcl(m, dir, [SID]).observed.matchingBits).toBe(4);
    // No concluye derechos efectivos Windows ni posibilidad de renombrar.
  });
  test.each([1, 2, 3])('NoPropagate/InheritOnly flags=%s no se ignoran para regalar PASS', propagation => {
    const m = fixture(); m.chain[1].rules.push({ ...ace(UNAUTHORIZED, 65536), propagation });
    // Final protegido NO basta para demostrar que un intermedio no es borrable.
    expect(m.chain[0].protected).toBe(true); expect(() => validate(m, dir, [SID])).toThrow();
    expect(explainAcl(m, dir, [SID]).observed.propagation).toBe(propagation);
  });
  test('DELETE_CHILD ancestral se rechaza aunque todo hijo de fixture tenga DACL protegida', () => {
    const m = fixture(); m.chain.at(-1).rules.push(ace(UNAUTHORIZED, 64));
    expect(m.chain.every(c => c.protected === true)).toBe(true);
    expect(() => validate(m, dir, [SID])).toThrow();
  });
});
