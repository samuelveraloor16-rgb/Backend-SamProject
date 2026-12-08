'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const acl = require('./validate-credential-acl.cjs');
const { custody, receiptPolicy, jsonl, makeReceipt, validateToc, catalogCounts, safeError, cleanEnv } = require('./restore-backup-isolated.cjs');
function fixture() {
  const sid = 'S-1-5-21-871035131-2588789623-1886727440-1001';
  const rule = { sid, accessType: 'Allow', rights: 2032127, isInherited: false, inheritanceFlags: 3, propagationFlags: 0 };
  return { currentUserSid: sid,
    chain: acl.ancestors(acl.TARGET).map((p, i) => ({ path: p, canonicalPath: p, reparsePoint: false, isDirectory: i !== 0 })),
    directory: { path: acl.PRIVATE, canonicalPath: acl.PRIVATE, ownerSid: sid, protected: true, rules: [{ ...rule }] },
    file: { path: acl.TARGET, canonicalPath: acl.TARGET, ownerSid: sid, protected: false,
      rules: [{ ...rule, isInherited: true, inheritanceFlags: 0 }] } };
}
test('harness invokes actual validator and accepts already authorized safe inheritance without reading secrets', () => {
  const read = jest.spyOn(fs, 'readFileSync');
  const result = custody(() => {}, fixture);
  expect(result).toEqual({ ok: true, mode: 'verified-parent-inheritance' });
  expect(read).not.toHaveBeenCalled();
  read.mockRestore();
});
test('custody fails closed with exact metadata expected/observed and no raw secret error', () => {
  const metadata = fixture(); metadata.file.ownerSid = 'S-1-5-18';
  try { custody(() => {}, () => metadata); throw new Error('unexpected pass'); }
  catch (e) {
    expect(e.guard).toBe('credential.custody');
    expect(e.observed.file.ownerSid).toBe('S-1-5-18');
    expect(e.expected).toContain('verified effective inheritance');
  }
  expect(() => custody(() => {}, () => { throw new Error('SECRET_PRIVATE'); })).toThrow('Guard failed');
});
test('JSONL is parsed line by line including blank lines and BOM', () => {
  expect(jsonl('\uFEFF{"a":1}\r\n\r\n{"b":2}\n')).toEqual([{ a: 1 }, { b: 2 }]);
  expect(() => jsonl('{"a":1}\nINVALID\n')).toThrow();
});
test('durable receipt is exclusive and every append readbacks complete JSONL', () => {
  const file = path.join('C:\\Users\\samue\\AppData\\Local\\Temp\\opencode', 'restore-harness-unit-' + crypto.randomUUID() + '.jsonl');
  let r;
  try {
    r = makeReceipt(file, 'unit-no-db');
    r.log('first'); r.log('second', { exit: 0 });
    expect(jsonl(fs.readFileSync(file, 'utf8')).map(x => x.event)).toEqual(['first', 'second']);
    expect(() => makeReceipt(file, 'must-not-overwrite')).toThrow();
  } finally { if (r) r.close(); if (fs.existsSync(file)) fs.unlinkSync(file); }
});
function receiptFixture() {
  const first = 'C:\\Users\\samue\\SamProject-private\\G2_9\\recibos';
  const sid = fixture().currentUserSid;
  const chain = [];
  for (let p = first;; p = path.dirname(p)) { chain.push({ path: p, canonical: p, directory: true, reparse: false }); if (path.dirname(p) === p) break; }
  return { sid, owner: sid, protected: true, chain,
    rules: [sid, 'S-1-5-18', 'S-1-5-32-544'].map(sid => ({ sid, type: 'Allow', rights: 2032127, inherited: false, inheritance: 3, propagation: 0 })) };
}
test('receipt custody is separate policy: permits only authorized user/SYSTEM/Admins protected directory', () => {
  expect(receiptPolicy(receiptFixture())).toBe(true);
  const m = receiptFixture(); m.rules.push({ ...m.rules[0], sid: 'S-1-1-0' });
  expect(receiptPolicy(m)).toBe(false);
});
test.each(['owner', 'protected', 'reparse', 'inheritance', 'deny', 'duplicate'])('rejects unsafe receipt %s', kind => {
  const m = receiptFixture();
  if (kind === 'owner') m.owner = 'S-1-5-18';
  if (kind === 'protected') m.protected = false;
  if (kind === 'reparse') m.chain[0].reparse = true;
  if (kind === 'inheritance') m.rules[0].inheritance = 0;
  if (kind === 'deny') m.rules[0].type = 'Deny';
  if (kind === 'duplicate') m.rules[1].sid = m.sid;
  expect(receiptPolicy(m)).toBe(false);
});
function toc() { return ';     dbname: samproject_expo\n;     Dumped from database version: 18.7\n;     Dumped by pg_dump version: 18.7\n1; 1 2 TABLE public tareas samapp_expo\n'; }
test('TOC admits original db name as metadata, not a restore destination', () => {
  expect(() => validateToc(toc(), { tables: [{ name: 'tareas' }] }, () => {})).not.toThrow();
});
test.each(['EXTENSION - external samapp_expo', 'EVENT TRIGGER - send_mail samapp_expo', 'FUNCTION external send_mail() samapp_expo'])('rejects unaccredited TOC kind %s', row => {
  expect(() => validateToc(toc() + '2; 1 3 ' + row + '\n', { tables: [{ name: 'tareas' }] }, () => {})).toThrow('Guard failed');
});
test('PG18 NOT NULL has a separate count and does not inflate CHECK/PK/FK counts', () => {
  const c = { tables: [{}], columns: [{}, {}], indexes: [{ unique: true }, { unique: false }],
    constraints: ['p', 'f', 'u', 'c', 'n', 'n'].map(type => ({ type })) };
  expect(catalogCounts(c)).toEqual({ tables: 1, columns: 2, PK: 1, FK: 1, UNIQUE: 1, CHECK: 1, NOT_NULL: 2,
    constraintsTotalPG18: 6, indexes: 2, uniqueIndexes: 1 });
});
test('child tool environment excludes inherited PG connection redirects and URLs', () => {
  process.env.PGSERVICE = 'untrusted-service'; process.env.PGDATABASE = 'protected-database';
  const e = cleanEnv('RAM_TEST_NOT_A_REAL_SECRET');
  expect(e.PGHOST).toBe('127.0.0.1'); expect(e.PGPORT).toBe('55432');
  expect(e.PGSERVICE).toBeUndefined(); expect(e.PGDATABASE).toBeUndefined(); expect(e.DATABASE_URL).toBeUndefined();
  expect(e.PGPASSWORD).toBe('RAM_TEST_NOT_A_REAL_SECRET');
  delete process.env.PGSERVICE; delete process.env.PGDATABASE;
});
test('unknown failures never echo secrets/URLs/driver messages', () => {
  const e = Object.assign(new Error('postgres://PRIVATE'), { code: 'bad private value' });
  expect(JSON.stringify(safeError(e))).not.toContain('PRIVATE');
  expect(safeError(e).code).toBeNull();
});
test('write path is gated and exactly one restore invocation has explicit exclusive target and safety flags', () => {
  const source = fs.readFileSync(path.join(__dirname, 'restore-backup-isolated.cjs'), 'utf8');
  const readIndex = source.indexOf('credentials = json(acl.TARGET)');
  expect(source.lastIndexOf('custody(log);', readIndex)).toBeGreaterThan(0);
  expect(source.indexOf("if (mode === '--preflight')")).toBeLessThan(source.indexOf('await createClient.query(`CREATE DATABASE'));
  expect(source.match(/spawnSync\(path\.join\(BIN, 'pg_restore\.exe'\)/g)).toHaveLength(1);
  expect(source).toContain("'-d', target"); expect(source).toContain("'--exit-on-error', '--single-transaction'");
  expect(source).not.toContain("'--clean'"); expect(source).not.toContain("'--create'");
  expect(source).not.toMatch(/DROP DATABASE|ALTER ROLE|GRANT /);
  expect(source.indexOf("guard('restore.exit', 0")).toBeLessThan(source.indexOf('const c = await catalog(verify)'));
});
