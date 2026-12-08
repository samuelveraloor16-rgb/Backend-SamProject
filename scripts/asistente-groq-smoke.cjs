'use strict';
// Launcher aislado autónomo. No .env, servicios ni DI/módulos elegidos por argv.
// Defaults deny. Preflight local no reserva, no lee clave y no usa HTTPS real.
const path = require('node:path');
const fs = require('node:fs');
async function main(args) {
  const preflight = args.includes('--preflight-local');
  args = args.filter(x => x !== '--preflight-local');
  const flags = ['--autorizar-ensayo-sintetico-groq', '--confirmar-egreso-groq', '--solo-sinteticos', '--free-privacidad-limites-aprobados'];
  if (!flags.every(x => args.includes(x))) throw new Error('SMOKE_BLOQUEADO_AUTORIZACION');
  const index = args.indexOf('--build-dir');
  if (index < 0 || !args[index + 1]) throw new Error('SMOKE_BLOQUEADO_ARTEFACTO_AISLADO');
  if (args.length !== flags.length + 2) throw new Error('SMOKE_BLOQUEADO_ARGUMENTOS');
  const modulo = require(path.join(path.resolve(args[index + 1]), 'infraestructura/ia/launcher-groq-sintetico.js'));
  return modulo.mainGroqSintetico(args.filter((_, i) => i !== index && i !== index + 1), process.env, preflight);
}
const tools = ['obtener_resumen_proyecto', 'listar_tareas', 'proximos_vencimientos', 'carga_por_persona', 'estimar_termino'];
const numeric = (o, keys) => Object.fromEntries(keys.map(k => [k, typeof o?.[k] === 'number' && Number.isFinite(o[k]) ? o[k] : null]));
const list = x => Array.isArray(x) ? x.slice(0, 3) : [];
const measureKeys = ['harmonyLocal','wireLocal','reservaEntrada','bytesHarmony','bytesWire','inputProveedor','outputProveedor','cache','razonamiento','deltaHarmony','deltaWire'];
/** Whitelist estricta: no serializa errores, valores prompt, IDs, respuestas,
 * config, entorno, headers crudos ni propiedades añadidas por otro código. */
function sanearReporte(r, preflight = false) {
  const confirmed = r?.ok === true && !preflight && r?.liquidacion?.estado === 'FINALIZADA' &&
    Number.isSafeInteger(r.input) && r.input >= 0 && Number.isSafeInteger(r.output) && r.output >= 0 && r.input + r.output <= 7950;
  const saldo = s => s ? { ...numeric(s, ['consultasConsumidas','saldoEfectivo','cargadosOReservados','realesConfirmados','totalReal']), incertidumbre: s.incertidumbre === true } : null;
  const liquidacion = r?.liquidacion && ['RESERVADA','INCIERTA','FINALIZADA','CANCELADA'].includes(r.liquidacion.estado)
    ? { estado: r.liquidacion.estado, ...numeric(r.liquidacion, ['reservados','input','output']) } : null;
  const reporte = { version: 1, model: 'openai/gpt-oss-20b', sintetico: true, produccionOFF: true,
    estado: preflight ? 'PREFLIGHT_LOCAL' : confirmed ? 'CONFIRMADO' : 'NO_CONFIRMADO',
    ok: preflight ? r?.ok === true : confirmed, datosEnviados: preflight ? false : confirmed || list(r?.respuestas).length > 0 ? true : null,
    ...numeric(r, ['llamadas','input','output']),
    consumoRealTotal: confirmed ? r.input + r.output : null,
    reservaMaxima: 7950, reembolsoConfirmado: confirmed ? Math.max(0, 7950 - r.input - r.output) : null,
    mediciones: list(r?.mediciones).map(m => numeric(m, measureKeys)),
    comparaciones: list(r?.comparaciones).map((m, i) => ({ llamada: i + 1, ...numeric(m, measureKeys),
      cache: m.cacheInformada === false ? null : numeric(m, ['cache']).cache,
      razonamiento: m.razonamientoInformado === false ? null : numeric(m, ['razonamiento']).razonamiento,
      fin: ['stop','tool_calls','length','content_filter','function_call'].includes(m.fin) ? m.fin : null,
      totalProveedor: Number.isSafeInteger(m.inputProveedor) && Number.isSafeInteger(m.outputProveedor) ? m.inputProveedor + m.outputProveedor : null,
      inputExcedeReserva: m.inputProveedor > m.reservaEntrada, inputExcedeCap: m.inputProveedor > 2150, outputExcedeCap: m.outputProveedor > 500 })),
    herramientas: list(r?.herramientas).filter(t => tools.includes(t)),
    respuestas: list(r?.respuestas).map(s => ({ ...numeric(s, ['estado']), limites: numeric(s?.limites,
      ['retryAfter','requestsLimit','requestsRemaining','tokensLimit','tokensRemaining','requestsResetSeconds','tokensResetSeconds']) })),
    antes: saldo(r?.antes), despues: saldo(r?.despues), liquidacion,
    renderFactualValidado: confirmed && r.renderFactualValidado === true,
    indisponibilidadCitada: confirmed && r.indisponibilidadCitada === true };
  if (preflight) reporte.cuenta = numeric(r?.cuenta, ['minuto','dia','tokensMinuto','tokensDia','activas','cooldownSegundos']);
  return reporte;
}
module.exports = { main, sanearReporte };
if (require.main === module) {
  const preflight = process.argv.includes('--preflight-local');
  const dir = path.resolve('.artifacts/groq-ensayo');
  const file = path.join(dir, preflight ? 'preflight-local.json' : 'ultimo-resultado.json');
  let autorizado = false;
  const guardar = r => { const safe = sanearReporte(r, preflight); fs.writeFileSync(file, JSON.stringify(safe, null, 2));
    console.log(JSON.stringify({ ok: safe.ok, estado: safe.estado, informe: preflight ? '.artifacts/groq-ensayo/preflight-local.json' : '.artifacts/groq-ensayo/ultimo-resultado.json' }));
    if (!safe.ok) process.exitCode = 1;
  };
  Promise.resolve().then(() => {
    // Un único primer ensayo. Archivo exclusivo ANTES de cualquier intento;
    // si el proceso cae no se borra el marcador para reintentar a ciegas.
    fs.mkdirSync(dir, { recursive: true });
    if (!preflight) fs.writeFileSync(file, JSON.stringify(sanearReporte(null)), { flag: 'wx' });
    autorizado = true;
    return main(process.argv.slice(2));
  }).then(guardar).catch(e => {
    if (autorizado) guardar(e && e.message === 'SMOKE_NO_CONFIRMADO' ? e.reporte : null);
    else { console.error('ENSAYO_YA_REGISTRADO_O_RUTA_NO_DISPONIBLE'); process.exitCode = 1; }
  });
}
