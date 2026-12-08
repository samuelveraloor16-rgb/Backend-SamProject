'use strict';
// SOLO prueba local: dobles internos. Nunca importado por el launcher productivo.
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const build = path.resolve(process.argv[2]);
const mode = process.argv[3];
const rounds = mode === 'fixture3' ? 3 : 2;
const compiled = p => require(path.join(build, p));
let sockets = 0, reservas = 0, conexiones = 0, settlement, stage = 'init';
const net = require('node:net');
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  // pg uses Socket.connect(port, host); only the verified fixed sandbox allowed.
  const a = args[0];
  const port = typeof a === 'object' ? a.port : a;
  const host = typeof a === 'object' ? a.host : args[1];
  assert.equal(Number(port), 55432); assert.equal(host, '127.0.0.1');
  return connect.apply(this, args);
};
require('node:tls').connect = () => { throw new Error('NO_TLS'); };
// Entorno íntegramente sintético: no hereda configuración AI ni lee .env.
for (const k of Object.keys(process.env)) if (k.startsWith('AI_') || k.startsWith('IA_')) delete process.env[k];
Object.assign(process.env, { AI_PROVIDER: 'groq', AI_BASE_URL: 'https://api.groq.com/openai/v1', AI_MODEL: 'openai/gpt-oss-20b',
  AI_API_KEY: 'x'.repeat(30), AI_FREE_ACCOUNT_APPROVED: 'true', AI_PRIVACY_APPROVED: 'true', AI_NOTICE_ACCEPTED: 'true',
  AI_RATE_LIMITS_APPROVED: 'true', AI_GROQ_RPM: '30', AI_GROQ_RPD: '1000', AI_GROQ_TPM: '8000',
  AI_GROQ_TPD: '200000', AI_GROQ_MAX_CONCURRENCY: '1', AI_MAX_ROUNDTRIPS: String(rounds) });
if (mode === 'tokenizer') {
  // Only negative gate injection. Positive fixture NEVER mocks the tokenizer.
  compiled('infraestructura/ia/tokenizer-groq-local.js').obtenerMedidorGroqLocal = () => {
    throw new Error('SMOKE_BLOQUEADO_TOKENIZER_TEMPLATE_NO_ACREDITADOS');
  };
}
require('node:https').request = (options, callback) => {
  sockets++;
  assert.equal(options.hostname, 'api.groq.com');
  const req = new EventEmitter(); req.destroy = () => {};
  req.end = body => {
    assert.ok(!body.includes('ACTOR_NUNCA_TRANSMITIR'));
    assert.ok(!body.includes(process.env.AI_API_KEY));
    const w = JSON.parse(body);
    assert.equal(w.max_completion_tokens, 500);
    if (sockets < rounds) assert.equal(w.tools.length, 5);
    else { assert.ok(w.response_format); assert.equal(w.tools, undefined); }
    const { codificarArgumentosB3 } = compiled('infraestructura/ia/codec-argumentos-b3.js');
    const message = sockets < rounds ? { role: 'assistant', content: null, tool_calls: [{ id: `c${sockets}`, type: 'function',
      function: { name: 'estimar_termino', arguments: JSON.stringify(codificarArgumentosB3('estimar_termino',
        { proyectoId: 'proyecto:actual' }, 'proyecto:actual')) } }] }
      : { role: 'assistant', content: JSON.stringify({ tipo: 'final', referencias: [{ resultado: 0, ruta: [] }] }) };
    const response = Readable.from([Buffer.from(JSON.stringify({ id: `chat-${sockets}`, object: 'chat.completion', created: 1,
      model: 'openai/gpt-oss-20b', usage: mode === 'missing' ? undefined : { prompt_tokens: mode === 'excess' ? 2100 : 20, completion_tokens: 10, total_tokens: mode === 'excess' ? 2110 : 30,
        prompt_tokens_details: { cached_tokens: 5 }, completion_tokens_details: { reasoning_tokens: 3 } },
       choices: [{ index: 0, finish_reason: mode === 'length' ? 'length' : sockets < rounds ? 'tool_calls' : 'stop', message }] }))]);
    response.statusCode = mode === 'rate' ? 429 : 200;
    response.complete = true;
    response.headers = { 'content-type': 'application/json', 'x-ratelimit-limit-requests': '1000',
      'x-ratelimit-remaining-requests': '999', 'x-ratelimit-limit-tokens': '8000', 'x-ratelimit-remaining-tokens': '7000',
      'x-ratelimit-reset-requests': '1s', 'x-ratelimit-reset-tokens': '1s' };
    queueMicrotask(() => callback(response));
  };
  return req;
};
const flags = ['--autorizar-ensayo-sintetico-groq', '--confirmar-egreso-groq', '--solo-sinteticos', '--free-privacidad-limites-aprobados'];
const { main } = require('../scripts/asistente-groq-smoke.cjs');
(async () => {
  let owner, actor, habilitada = false;
  try {
    if (mode === 'preflight') {
      const guard = require('../scripts/asistente-local-sandbox.cjs');
      const { client } = await guard.conectar();
      try {
        const counts = () => client.query(`SELECT (SELECT count(*) FROM cuotas_asistente_diarias)::int c,
          (SELECT count(*) FROM asistente_tokens_dia_local)::int t,(SELECT count(*) FROM asistente_reservas_local)::int r`);
        const before = (await counts()).rows;
        const r = await main(['--build-dir', build, '--preflight-local', ...flags]);
        assert.equal(r.estado, 'PREFLIGHT_LOCAL'); assert.equal(r.datosEnviados, false);
        assert.equal(r.reserva, 7950); assert.equal(r.mediciones.length, 2);
        assert.ok(r.mediciones.every(m => m.reservaEntrada <= 2150));
        assert.deepEqual((await counts()).rows, before); assert.equal(sockets, 0);
      } finally { await client.end(); }
      console.log(JSON.stringify({ mode, ok: true, socketsDobles: 0, reservas: 0 })); return;
    }
    if (['fixture', 'fixture3', 'excess', 'rate', 'missing', 'length'].includes(mode)) {
      const guard = require('../scripts/asistente-local-sandbox.cjs');
      stage = 'connect'; owner = (await guard.conectar()).client;
      await owner.query('SELECT pg_advisory_lock(17171731)');
      const counts = await owner.query(`SELECT (SELECT count(*) FROM cuotas_asistente_diarias)::int c,
        (SELECT count(*) FROM asistente_tokens_dia_local)::int t,(SELECT count(*) FROM asistente_reservas_local)::int r`);
      assert.deepEqual(counts.rows[0], { c: 0, t: 0, r: 0 });
      actor = (await owner.query('SELECT id FROM usuarios ORDER BY id LIMIT 1')).rows[0].id;
      habilitada = true;
    }
    stage = 'main'; const r = await main(['--build-dir', build, ...(mode === 'deny' ? [] : flags)]);
    stage = 'assert-result';
    assert.ok(['fixture', 'fixture3'].includes(mode)); assert.equal(r.ok, true); assert.equal(r.llamadas, rounds);
    assert.equal(r.input, rounds * 20); assert.equal(r.output, rounds * 10); assert.equal(r.comparaciones.length, rounds);
    assert.deepEqual(r.herramientas, Array(rounds - 1).fill('estimar_termino'));
    assert.equal(r.renderFactualValidado, true); assert.equal(r.indisponibilidadCitada, true);
    assert.equal(r.antes.cargadosOReservados, 0); assert.equal(r.antes.saldoEfectivo, 2);
    assert.equal(r.despues.cargadosOReservados, rounds * 30); assert.equal(r.despues.consultasConsumidas, 1);
    assert.deepEqual(r.liquidacion, { estado: 'FINALIZADA', reservados: 7950, input: rounds * 20, output: rounds * 10 });
    for (const m of r.comparaciones) {
      assert.ok(m.harmonyLocal > 0); assert.ok(m.wireLocal > 0); assert.ok(m.reservaEntrada > m.harmonyLocal);
      assert.equal(m.inputProveedor, 20); assert.equal(m.cache, 5); assert.equal(m.razonamiento, 3);
      assert.equal(m.deltaHarmony, 20 - m.harmonyLocal);
    }
    stage = 'assert-sql'; settlement = (await owner.query(`SELECT estado,"inputReal","outputReal",tokens FROM asistente_reservas_local WHERE "usuarioId"=$1`, [actor])).rows[0];
    assert.deepEqual(settlement, { estado: 'FINALIZADA', inputReal: String(rounds * 20), outputReal: String(rounds * 10), tokens: '7950' });
    assert.equal(sockets, rounds); reservas = 1;
  } catch (e) {
    if (['fixture', 'fixture3'].includes(mode)) throw e;
    if (['excess', 'rate', 'missing', 'length'].includes(mode)) {
      assert.equal(e.message, 'SMOKE_NO_CONFIRMADO'); assert.equal(sockets, 1);
      assert.equal(e.reporte.consumoRealTotal, null);
      assert.equal(e.reporte.comparaciones.length, ['excess', 'length'].includes(mode) ? 1 : 0);
      if (mode === 'length') assert.equal(e.reporte.comparaciones[0].fin, 'length');
      assert.equal(e.reporte.despues.cargadosOReservados, 7950);
      assert.equal(e.reporte.despues.incertidumbre, true);
      assert.equal(e.reporte.liquidacion.estado, 'INCIERTA');
      // Preflight sobre ledger INCIERTA NO borra/reembolsa ni crea otra consulta.
      const blocked = await main(['--build-dir', build, '--preflight-local', ...flags]);
      assert.equal(blocked.ok, false); assert.ok(blocked.cuenta.cooldownSegundos > 86400);
      assert.equal(blocked.antes.cargadosOReservados, 7950); assert.equal(sockets, 1);
      settlement = (await owner.query(`SELECT estado,"inputReal","outputReal",tokens FROM asistente_reservas_local WHERE "usuarioId"=$1`, [actor])).rows[0];
      assert.deepEqual(settlement, { estado: 'INCIERTA', inputReal: null, outputReal: null, tokens: '7950' });
      reservas = 1;
    } else {
    const expected = mode === 'deny' ? 'SMOKE_BLOQUEADO_AUTORIZACION' : 'SMOKE_BLOQUEADO_TOKENIZER_TEMPLATE_NO_ACREDITADOS';
    assert.equal(e.message, expected); assert.equal(sockets, 0); assert.equal(reservas, 0); assert.equal(conexiones, 0);
    }
  } finally {
    if (owner) {
      try {
        if (habilitada) {
          await owner.query('BEGIN');
          await owner.query('DELETE FROM asistente_reservas_local WHERE "usuarioId"=$1', [actor]);
          await owner.query(`DELETE FROM asistente_tokens_dia_local WHERE (ambito='USUARIO' AND clave=$1) OR (ambito='GLOBAL' AND clave='*')`, [actor]);
          await owner.query('DELETE FROM cuotas_asistente_diarias WHERE "usuarioId"=$1', [actor]);
          await owner.query('COMMIT');
          const counts = await owner.query(`SELECT (SELECT count(*) FROM cuotas_asistente_diarias)::int c,
            (SELECT count(*) FROM asistente_tokens_dia_local)::int t,(SELECT count(*) FROM asistente_reservas_local)::int r`);
          assert.deepEqual(counts.rows[0], { c: 0, t: 0, r: 0 });
        }
      } finally { await owner.query('SELECT pg_advisory_unlock(17171731)'); await owner.end(); }
    }
  }
  console.log(JSON.stringify({ mode, ok: true, socketsDobles: sockets, reservas }));
})().catch(e => { console.error('FIXTURE_FAILED', stage, e.name, e.code ?? '', String(e.stack).split('\n').filter(l => l.trim().startsWith('at ')).slice(0, 3).join('\n')); process.exitCode = 1; });
