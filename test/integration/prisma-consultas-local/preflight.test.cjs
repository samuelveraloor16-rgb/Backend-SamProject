'use strict';
const path = require('node:path');
const cp = require('node:child_process');
const fs = require('node:fs');
const P = require('./preflight.cjs');
const nonce = '0123456789abcdef0123456789abcdef';
const config = () => ({ ...P.parse(['run', '--nonce', nonce, '--expected-pid', '13304', '--ack', P.ACK]), postmasterEpoch: '1796500000' });
const identity = () => ({ host: '127.0.0.1', port: 55432, database: 'postgres', login: 'sandbox_bootstrap', role: 'sandbox_bootstrap',
  system_id: P.SYSTEM_ID, data_directory: P.DATA, oid: 5, postmaster_epoch: '1796500000' });
const actor = () => ({ rolname: 'sandbox_bootstrap', rolcanlogin: true, rolcreatedb: false, rolsuper: true });

describe('Preflight LOCAL query adapter: solo objetos, sin secretos/PG/ACL reales', () => {
  it('default/import son inertes; no PG/.env/artefactos requeridos', () => {
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'cli.cjs')], { encoding: 'utf8', timeout: 10000 });
    expect(r.status).toBe(0); expect(JSON.parse(r.stdout)).toEqual({ status: 'NO_OP', sql: 0, credentialsRead: false });
  });
  it.each([
    ['run'], ['plan'], ['run', '--nonce', nonce, '--expected-pid', '13304', '--ack', 'wrong'],
    ['run', '--nonce', 'samproject_expo', '--expected-pid', '13304', '--ack', P.ACK],
    ['run', '--nonce', nonce, '--expected-pid', '0', '--ack', P.ACK],
    ['run', '--nonce', nonce, '--expected-pid', '13304', '--ack', P.ACK, '--other'],
  ])('rechaza CLI incompleta/scope alternativo: %j', args => {
    const read = jest.spyOn(fs, 'readFileSync');
    expect(() => P.parse(args)).toThrow(); expect(read).not.toHaveBeenCalled(); read.mockRestore();
  });
  it('exige exacta vinculacion nonce/nombre/recibo, no solo prefix test', () => {
    expect(() => P.target(config())).not.toThrow();
    expect(() => P.target({ ...config(), database: 'samproject_query_otro' })).toThrow();
    expect(() => P.target({ ...config(), database: 'samproject_expo' })).toThrow();
    expect(() => P.target({ ...config(), receipt: path.join(P.ROOT, 'alternative.jsonl') })).toThrow();
  });
  it.each([
    ['host', '0.0.0.0'], ['port', 5432], ['database', 'samproject_expo'], ['login', 'other'], ['role', 'other'],
    ['system_id', Number(P.SYSTEM_ID)], ['system_id', '7714437010241724401'], ['data_directory', 'C:\\PostgreSQL\\data'],
    ['oid', 0], ['postmaster_epoch', 'other'],
  ])('identidad rechaza campo %s antes de escritura', (field, value) => {
    expect(() => P.identity({ ...identity(), [field]: value }, config(), 'postgres', 'sandbox_bootstrap')).toThrow();
  });
  it('host(inet_server_addr) exacto no confunde /32 ni pierde precision systemID', () => {
    expect(() => P.identity(identity(), config(), 'postgres', 'sandbox_bootstrap')).not.toThrow();
    expect(() => P.identity({ ...identity(), host: '127.0.0.1/32' }, config(), 'postgres', 'sandbox_bootstrap')).toThrow();
    expect(() => P.identity(identity(), config(), 'postgres', 'sandbox_bootstrap', 6)).toThrow();
  });
  it('rol existente puede crear por CREATEDB o superuser; no inventa grants/roles', () => {
    expect(P.permissions(actor(), [])).toBe('sandbox_bootstrap');
    expect(P.permissions({ ...actor(), rolsuper: false, rolcreatedb: true }, [])).toBe('sandbox_bootstrap');
    expect(() => P.permissions({ ...actor(), rolsuper: false }, [])).toThrow();
    expect(() => P.permissions({ ...actor(), rolcanlogin: false }, [])).toThrow();
    expect(() => P.permissions(actor(), [{ oid: 123 }])).toThrow();
  });
  it('provenancia exige CREATE conocido/OID/nonce/recibo PREVIO, nunca base preexistente', () => {
    const c = config(); const p = { database: c.database, nonce, systemId: P.SYSTEM_ID, oid: 123, owner: 'sandbox_bootstrap', createKnown: true, preCreateReceiptSynced: true };
    expect(() => P.provenance(c, p)).not.toThrow();
    for (const mutation of [{ createKnown: false }, { preCreateReceiptSynced: false }, { database: 'samproject_expo' }, { oid: 0 }, { nonce: 'other' }]) {
      expect(() => P.provenance(c, { ...p, ...mutation })).toThrow();
    }
  });
  it('fallo preflight => sin recibo PASSED ni CREATE (dependencias TEST_ONLY)', async () => {
    const deps = { preflight: jest.fn(async () => { throw new Error('TEST_ONLY'); }), recordBeforeCreate: jest.fn(), create: jest.fn() };
    await expect(P.createAfterPreflight(config(), deps)).rejects.toThrow();
    expect(deps.recordBeforeCreate).not.toHaveBeenCalled(); expect(deps.create).not.toHaveBeenCalled();
  });
  it('false/indefinido no es PASS ni permiso de CREATE', async () => {
    for (const allPassed of [false, undefined]) {
      const deps = { preflight: jest.fn(async () => ({ allPassed })), recordBeforeCreate: jest.fn(), create: jest.fn() };
      await expect(P.createAfterPreflight(config(), deps)).rejects.toThrow(); expect(deps.create).not.toHaveBeenCalled();
    }
  });
  it('recibo denegado => sin CREATE, sin fallback (TEST_ONLY)', async () => {
    const deps = { preflight: jest.fn(async () => ({ allPassed: true })),
      recordBeforeCreate: jest.fn(async () => { throw Object.assign(new Error('TEST_ONLY'), { code: 'EACCES' }); }), create: jest.fn() };
    await expect(P.createAfterPreflight(config(), deps)).rejects.toMatchObject({ code: 'EACCES' });
    expect(deps.recordBeforeCreate).toHaveBeenCalledTimes(1); expect(deps.create).not.toHaveBeenCalled();
  });
  it('orden previo a CREATE y fallo SQL one-shot, sin retry/cleanup (TEST_ONLY)', async () => {
    const calls = []; const deps = { preflight: async () => { calls.push('preflight'); return { allPassed: true }; },
      recordBeforeCreate: async () => { calls.push('receipt'); }, create: jest.fn(async () => { calls.push('create'); throw new Error('TEST_ONLY'); }) };
    await expect(P.createAfterPreflight(config(), deps)).rejects.toThrow();
    expect(calls).toEqual(['preflight', 'receipt', 'create']); expect(deps.create).toHaveBeenCalledTimes(1);
  });
  it('target invalido rechaza ANTES de invocar dependencias', async () => {
    const deps = { preflight: jest.fn(), recordBeforeCreate: jest.fn(), create: jest.fn() };
    await expect(P.createAfterPreflight({ ...config(), database: 'samproject_expo' }, deps)).rejects.toThrow();
    expect(deps.preflight).not.toHaveBeenCalled(); expect(deps.create).not.toHaveBeenCalled();
  });
});
