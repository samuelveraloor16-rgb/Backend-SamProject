'use strict';
const fs = require('node:fs');
const path = require('node:path');
const P = require('./preflight.cjs');
const cli = require('./cli.cjs');
const readonly = require('./readonly.cjs');
const { protectClient } = require('./driver-guard.cjs');
const { inspectSql } = require('../../../.artifacts/prisma-consultas-readonly/test/integration/prisma-consultas-local/sql-policy.js');
const config = () => P.parse(['readonly', '--run-id', '1123456789abcdef0123456789abcdef', '--expected-pid', '13304', '--ack', P.READONLY_ACK]);
describe('Ruta read-only existente — SOLO unitarios sin PG, secretos o ACL reales', () => {
  afterEach(() => jest.restoreAllMocks());
  it('import no abre secretos ni construye clientes; target literal ligado a OID/nonce', () => {
    const c = config(); expect(c.database).toBe('samproject_query_d666761695c94cd79e5585b95d5d889e');
    expect(c.oid).toBe(26279); expect(() => P.readonlyTarget(c)).not.toThrow();
    for (const mutation of [{ database: 'samproject_expo' }, { oid: 5 }, { nonce: 'other' }, { runId: P.APPROVED_NONCE }]) {
      expect(() => P.readonlyTarget({ ...c, ...mutation })).toThrow();
    }
  });
  it('ack/parametros arbitrarios no habilitan ruta existente', () => {
    expect(() => P.parse(['readonly', '--run-id', 'x', '--expected-pid', '13304', '--ack', P.READONLY_ACK])).toThrow();
    expect(() => P.parse(['readonly', '--run-id', config().runId, '--expected-pid', '13304', '--ack', P.ACK])).toThrow();
  });
  it('target invalido falla ANTES de archivo/OS/secreto/conexion ni create/seed', async () => {
    const read = jest.spyOn(fs, 'readFileSync'); const open = jest.spyOn(fs, 'openSync');
    const os = jest.spyOn(cli, 'osPreflight'); const secret = jest.spyOn(cli, 'readInfraCredential');
    const create = jest.spyOn(P, 'createAfterPreflight');
    await expect(readonly.run({ ...config(), oid: 0 })).rejects.toThrow();
    for (const spy of [read, open, os, secret, create]) expect(spy).not.toHaveBeenCalled();
  });
  it('denegacion de build STOP sin OS/secreto/SQL ni fallback', async () => {
    jest.spyOn(P, 'artifacts').mockReturnValue({}); jest.spyOn(P, 'historical').mockReturnValue({});
    // Fallo anterior al recibo al verificar build tambien conserva cero efectos.
    jest.spyOn(fs, 'readFileSync').mockImplementation(() => { throw Object.assign(new Error('TEST_ONLY'), { code: 'EACCES' }); });
    const open = jest.spyOn(fs, 'openSync'); const os = jest.spyOn(cli, 'osPreflight'); const secret = jest.spyOn(cli, 'readInfraCredential');
    const create = jest.spyOn(P, 'createAfterPreflight');
    await expect(readonly.run(config())).rejects.toMatchObject({ code: 'EACCES' });
    for (const spy of [open, os, secret, create]) expect(spy).not.toHaveBeenCalled();
  });
  it('denegacion REAL de open wx del recibo no intenta otra ruta ni OS/secreto/SQL', async () => {
    const c = config(); const original = fs.openSync; const attempted = [];
    jest.spyOn(fs, 'openSync').mockImplementation(function (...args) {
      if (args[1] === 'wx') { attempted.push(args[0]); throw Object.assign(new Error('TEST_ONLY'), { code: 'EACCES' }); }
      return original.apply(this, args);
    });
    const os = jest.spyOn(cli, 'osPreflight'); const secret = jest.spyOn(cli, 'readInfraCredential'); const create = jest.spyOn(P, 'createAfterPreflight');
    await expect(readonly.run(c)).rejects.toMatchObject({ code: 'EACCES' });
    expect(attempted).toEqual([c.receipt]);
    for (const spy of [os, secret, create]) expect(spy).not.toHaveBeenCalled();
  });
  it.each(['CREATE TABLE x(id int)', 'INSERT INTO usuarios VALUES (1)', 'UPDATE usuarios SET nombre=1', 'DELETE FROM usuarios',
    'GRANT ALL ON usuarios TO PUBLIC', 'SELECT pg_sleep(1)', 'COMMIT;DROP TABLE usuarios', '/*x*/COMMIT'])('driver rechaza ANTES de original.query %s', sql => {
    const client = { query: jest.fn() }; const ledger = []; protectClient(client, inspectSql, ledger);
    expect(() => client.query(sql)).toThrow(); expect(client.query).not.toBeUndefined();
    expect(ledger[0]).toMatchObject({ pass: false, phase: 'BEFORE_DRIVER' });
  });
  it('driver original NO invocado tras rechazo; fronteras validas preservan driver real', () => {
    const original = jest.fn(); const client = { query: original }; const ledger = []; protectClient(client, inspectSql, ledger);
    expect(() => client.query('COMMIT; SELECT 1')).toThrow(); expect(original).not.toHaveBeenCalled();
    client.query({ text: 'COMMIT', values: [] }); expect(original).toHaveBeenCalledTimes(1);
    expect(() => client.query({ text: 'COMMIT', values: [], name: 'unexpected_prepared' })).toThrow(); expect(original).toHaveBeenCalledTimes(1);
  });
  it('ruta no contiene ni llama SQL de mutacion, migraciones o servicios; no importa compiler fake para run', () => {
    const source = fs.readFileSync(path.join(__dirname, 'readonly.cjs'), 'utf8');
    const run = source.slice(source.indexOf('async function run(c)'));
    expect(run).not.toMatch(/CREATE DATABASE|INSERT INTO|UPDATE .*SET|DELETE FROM|ALTER TABLE|DROP |startTransaction\(.*READ WRITE|\.createAfterPreflight\(|\.prepare\(|compiler-capture|\.capture\(/);
    expect(run).not.toMatch(/pg_ctl|ensure-pg|AppModule|NestFactory/);
  });
  it('historia original continua con su hash, no se acredita PASS retroactivo', () => {
    const bytes = fs.readFileSync(path.join(__dirname, `evidence-${P.APPROVED_NONCE}.jsonl`));
    expect(P.hash(bytes)).toBe(P.HISTORICAL_HASH); expect(JSON.parse(bytes.toString().trimEnd().split('\n').at(-1)).state.status).toBe('STOP');
  });
});
