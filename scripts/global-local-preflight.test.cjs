'use strict';
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const local = require('./global-local-preflight.cjs');
const real = local.loadBarrier().api;
const SID = local.EXPECTED_SID;
const rootRepo = path.resolve(__dirname, '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function metadata(dir) {
  const chain = [];
  for (let p = dir;; p = path.dirname(p)) {
    chain.push({ path: p, reparse: false, owner: SID, protected: true,
      rules: [{ sid: SID, type: 'Allow', rights: 2032127, inherited: false, inheritance: 3, propagation: 0 }] });
    if (p === path.dirname(p)) break;
  }
  return { sid: SID, chain };
}
describe('preflight SOLO preparacion: metadata/sync/children dobles, fixtures dentro proyecto', () => {
  let dir, paths, d;
  beforeEach(async () => {
    dir = await fsp.mkdtemp(path.join(__dirname, '.global-local-test-'));
    paths = { root: dir, gate: path.join(dir, 'gate'), evidence: path.join(dir, 'evidence') };
    await fsp.mkdir(paths.gate); await fsp.mkdir(paths.evidence);
    d = { paths, sid: SID, api: real, allowlist: [SID], testOnly: true,
      runtime: { platform: 'TEST_DOUBLE', osVersion: 'NO_REAL_OS_EVIDENCE' }, sourceSha256: 'public-test-source',
      collect: jest.fn(directory => metadata(directory)), verifyFile: jest.fn(async () => {}),
      syncDirectory: jest.fn(async () => {}), workers: jest.fn(async () => ({ claimCreated: true, terminated: true, rejected: true,
        acquirePid: 100, restartPid: 101, beforeSha256: 'test-double', afterSha256: 'test-double' })) };
  });
  afterEach(async () => { await fsp.rm(dir, { force: true, recursive: true }); });
  test('success explicitamente SIMULADO, sin plataforma/hardware PASS', async () => {
    const r = await local.probe(d);
    expect(r.status).toBe('SIMULATED_TEST_PASS_NO_PLATFORM_EVIDENCE'); expect(r.powerLoss).toBe('NOT_TESTED');
    expect(d.syncDirectory.mock.calls).toEqual([[paths.evidence], [paths.gate]]);
    expect(d.workers).toHaveBeenCalledTimes(1);
    const bytes = await fsp.readFile(r.evidencePath);
    expect(local.readJsonl(bytes.toString('utf8'))).toHaveLength(5); expect(r.evidenceSha256).toBe(hash(bytes));
    expect(r.sql).toBe(0); expect(r.pgConnections).toBe(0);
  });
  test.each(['evidence', 'gate'])('directory flush %s EPERM => STOP, no claims/children/no sync retry', async target => {
    d.syncDirectory.mockImplementation(async p => { if (p === paths[target]) throw Object.assign(new Error('SECRET_NOT_ECHOED'), { code: 'EPERM', errno: -4048, syscall: 'open' }); });
    const r = await local.probe(d);
    expect(r.status).toBe('FAIL_STOP'); expect(r.phase).toBe('directory'); expect(r.directorySync).toBe('FAIL_OS_OPERATION');
    expect(r.fileSync).toBe('PASS_OS_FILE_SYNC_AND_LINE_REREAD'); expect(r.failure).toEqual({ code: 'EPERM', errno: -4048, syscall: 'open' });
    expect(d.workers).not.toHaveBeenCalled(); expect(await fsp.readdir(paths.gate)).toEqual([]);
    expect(d.syncDirectory).toHaveBeenCalledTimes(target === 'evidence' ? 1 : 2);
    const lines = local.readJsonl(await fsp.readFile(r.evidencePath, 'utf8'));
    expect(lines.at(-1).status).toBe('FAIL_STOP'); expect(JSON.stringify(r)).not.toContain('SECRET');
  });
  test.each(['owner', 'reparse', 'extraRule', 'parentWrite', 'rootCreateDirectories', 'identity', 'inheritance'])('ACL %s => real validator rejects, no filesystem writes', async kind => {
    d.collect.mockImplementation(directory => {
      const m = metadata(directory);
      if (kind === 'owner') m.chain[0].owner = 'S-1-5-18';
      if (kind === 'reparse') m.chain[0].reparse = true;
      if (kind === 'extraRule') m.chain[0].rules.push({ ...m.chain[0].rules[0] });
      if (kind === 'parentWrite') m.chain[1].rules[0].sid = 'S-1-5-18';
      if (kind === 'rootCreateDirectories') { const r = m.chain.at(-1).rules[0]; r.sid = 'S-1-5-11'; r.rights = 4; r.inheritance = 0; }
      if (kind === 'identity') m.sid = 'S-1-5-21-1-2-3-1000';
      if (kind === 'inheritance') m.chain[0].rules[0].inheritance = 0;
      return m;
    });
    const r = await local.probe(d);
    expect(r.status).toBe('FAIL_STOP'); expect(r.phase).toBe('custody'); expect(r.evidencePath).toBeNull();
    expect(r.directorySync).toBe('NOT_ATTEMPTED'); expect(d.syncDirectory).not.toHaveBeenCalled(); expect(d.workers).not.toHaveBeenCalled();
    expect(await fsp.readdir(paths.evidence)).toEqual([]);
    if (kind === 'rootCreateDirectories') {
      expect(r.failure.detail.observed.matchingBits).toBe(4);
      expect(r.failure.detail.observed.sid).toBe('S-1-5-11');
      // Se informa EXACTO algoritmo actual; no se equipara a Delete/TakeOwnership.
      expect(r.failure.detail.predicate).toContain('writeMask');
    }
  });
  test('canonical/reparse de filesystem rechazado antes de collector (doble del fallo de lstat real)', async () => {
    d.api = { ...real, validarRutaLocalGlobal: async () => { throw Object.assign(new Error(), { code: 'ELOOP' }); } };
    const r = await local.probe(d); expect(r.failure.code).toBe('PATH_REJECTED'); expect(d.collect).not.toHaveBeenCalled();
  });
  test('error collector no registra stdout/stderr ni continua', async () => {
    d.collect.mockImplementation(() => { throw Object.assign(new Error('not-public'), { code: 'COLLECTOR_FAILED' }); });
    const r = await local.probe(d); expect(r.failure.code).toBe('COLLECTOR_FAILED'); expect(JSON.stringify(r)).not.toContain('not-public'); expect(d.syncDirectory).not.toHaveBeenCalled();
  });
  test('claim previo bloquea sin abrir recibo y nunca se borra', async () => {
    await fsp.writeFile(path.join(paths.gate, 'one-shot.claim'), 'existing-public-fixture');
    const r = await local.probe(d); expect(r.failure.code).toBe('GATE_NOT_EMPTY_NO_RESUME');
    expect(await fsp.readFile(path.join(paths.gate, 'one-shot.claim'), 'utf8')).toBe('existing-public-fixture');
    expect(await fsp.readdir(paths.evidence)).toEqual([]); expect(d.workers).not.toHaveBeenCalled();
  });
  test('O_EXCL real EEXIST no sobrescribe el fichero existente', async () => {
    const file = path.join(dir, 'public-fixture.txt'); await fsp.writeFile(file, 'original');
    await expect(local.exclusiveFile(file)).rejects.toMatchObject({ code: 'EEXIST' });
    expect(await fsp.readFile(file, 'utf8')).toBe('original');
  });
  test('verificacion file ACL denegada impide directory sync y children', async () => {
    d.verifyFile.mockRejectedValue(Object.assign(new Error(), { code: 'ACL_FILE_REJECTED' }));
    const r = await local.probe(d); expect(r.status).toBe('FAIL_STOP'); expect(d.syncDirectory).not.toHaveBeenCalled(); expect(d.workers).not.toHaveBeenCalled();
  });
  test('worker no demuestra rechazo/sha/pids => no PASS', async () => {
    d.workers.mockResolvedValue({ claimCreated: true, terminated: true, rejected: true, beforeSha256: 'a', afterSha256: 'b', acquirePid: 1, restartPid: 1 });
    const r = await local.probe(d); expect(r.status).toBe('FAIL_STOP'); expect(r.processRestart).toBe('FAIL_OR_NOT_ACREDITADO');
  });
  test('dos procesos reales y barrera real, ACL/sync-directorio DOBLES, sin valor de plataforma', async () => {
    const js = path.join(dir, 'fixture-worker.cjs');
    const modulePath = path.join(rootRepo, '.artifacts/operacion-global-harness/src/infraestructura/operacion-global/barrera-local-global.js');
    // Archivo creado SOLO dentro de fixture del repo, sin ACL real ni PG.
    const code = `'use strict';const {BarreraLocalGlobal}=require(${JSON.stringify(modulePath)});const fs=require('node:fs');const path=require('node:path');const dir=process.argv[2];const b=new BarreraLocalGlobal(dir,{verificar:async()=>{}},{sincronizar:async()=>{}});b.adquirir().then(()=>process.exit(41),e=>process.exit(e.codigo===503?42:43));`;
    await fsp.writeFile(js, code, { flag: 'wx' });
    const first = spawnSync(process.execPath, [js, paths.gate], { cwd: rootRepo, timeout: 15000, encoding: 'utf8' }); expect(first.status).toBe(41);
    const before = await local.markerSnapshot(paths.gate);
    const second = spawnSync(process.execPath, [js, paths.gate], { cwd: rootRepo, timeout: 15000, encoding: 'utf8' }); expect(second.status).toBe(42);
    expect(await local.markerSnapshot(paths.gate)).toEqual(before); expect(await fsp.readdir(paths.gate)).not.toContain('1.commit');
  });
});
describe('CLI inerte y argumentos cerrados (nunca privado en tests)', () => {
  test('default NO_OP no carga compiled/collector ni toca privado', () => {
    const r = spawnSync(process.execPath, ['scripts/global-local-preflight.cjs'], { cwd: rootRepo, timeout: 15000, encoding: 'utf8' });
    expect(r.status).toBe(0); expect(JSON.parse(r.stdout).status).toBe('NO_OP');
  });
  test('dependencias runtime cargadas para barrera no incluyen PG/Prisma/E2E/SQL', () => {
    const loaded = Object.keys(require.cache).filter(f => /Backend-SamProject/i.test(f));
    expect(loaded.some(f => /[\\/]node_modules[\\/](?:pg|@prisma)[\\/]/.test(f))).toBe(false);
    expect(loaded.some(f => /global-private-(?:e2e|sql)\.cjs$/.test(f))).toBe(false);
    expect(loaded.some(f => /harness[\\/]operacion-global[\\/]ejecutar\.js$/.test(f))).toBe(false);
  });
  test('fases explicitas, sin flags de bypass/allowlist', () => {
    const args = ['metadata', '--expected-root', local.EXPECTED_ROOT, '--expected-sid', SID];
    expect(local.parseArgs(args).mode).toBe('metadata');
    expect(() => local.parseArgs([...args, '--allow-sid', 'S-1-5-11'])).toThrow();
    expect(() => local.parseArgs(['probe', ...args.slice(1)])).toThrow();
    expect(local.parseArgs(['probe', ...args.slice(1), '--ack', 'LOCAL_FILES_ONLY_NO_PG']).mode).toBe('probe');
  });
  test.each(['exercise', 'create', 'schema', 'unlock', 'recover'])('no modo %s', mode => { expect(() => local.parseArgs([mode])).toThrow(); });
  test('otro root/SID rechazado sin colector, no seleccionar destino alternativo', () => {
    expect(() => local.parseArgs(['metadata', '--expected-root', rootRepo, '--expected-sid', SID])).toThrow();
    expect(() => local.parseArgs(['metadata', '--expected-root', local.EXPECTED_ROOT, '--expected-sid', 'S-1-5-18'])).toThrow();
  });
  test('JSONL linea por linea, canonico y LF; no JSON unico ni parciales', () => {
    expect(local.readJsonl('{"a":1}\n{"b":2}\n')).toEqual([{ a: 1 }, { b: 2 }]);
    expect(() => local.readJsonl('{"a":1}')).toThrow(); expect(() => local.readJsonl('[]\n')).toThrow();
    expect(() => local.readJsonl('{"b":2,"a":1}\n')).toThrow();
  });
});
