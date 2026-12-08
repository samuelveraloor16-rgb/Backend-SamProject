'use strict';
// Solo testinfra. Rechaza ANTES de invocar pg.Client.query; no fake driver ni
// interceptacion global, no modifica pg/Nest/clientes compartidos.
function protectClient(client, inspect, ledger) {
  const original = client.query;
  client.query = function (...input) {
    const config = input[0];
    const sql = typeof config === 'string' ? config : config?.text;
    const values = Array.isArray(input[1]) ? input[1] : typeof config === 'object' ? config?.values ?? [] : [];
    const result = typeof sql === 'string' ? inspect(sql, values) : { pass: false, rule: 'QUERY_CONFIG', category: 'unknown' };
    if (typeof config === 'object' && config?.name !== undefined) { result.pass = false; result.rule = 'UNEXPECTED_PREPARED_NAME'; }
    ledger.push({ ...result, phase: 'BEFORE_DRIVER' });
    if (!result.pass) throw Object.assign(new Error('READONLY_DRIVER_GUARD_STOP'), { safe: {
      field: result.rule, expected: result.expected ?? 'reviewed single read-only statement', observed: 'rejected BEFORE driver', sqlSha256: result.sqlSha256 } });
    return original.apply(this, input);
  };
}
module.exports = { protectClient };
