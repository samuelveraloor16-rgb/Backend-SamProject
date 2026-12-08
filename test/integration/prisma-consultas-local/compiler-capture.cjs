'use strict';
// SOLO evidencia OFFLINE del compilador existente. Driver DOBLE sin sockets,
// devuelve SIEMPRE error al capturar SQL; NO resultados/mocks de BD en realrun.
// No se importa desde cli/read-only ni desde src. No ejecuta nada al importar.
const path = require('node:path');
async function capture() {
  const { PrismaClient } = require(path.join(__dirname, '../../../.artifacts/operacion-global-prisma/client'));
  const evidence = [];
  let current;
  const driver = { provider: 'postgres', adapterName: 'TEST_ONLY_CAPTURE_NO_IO',
    getConnectionInfo: () => ({ schemaName: 'public', supportsRelationJoins: true }),
    queryRaw: async query => { evidence.push({ label: current, ...query }); throw new Error('TEST_ONLY_CAPTURE_NO_EXECUTION'); },
    executeRaw: async () => { throw new Error('FORBIDDEN_EXECUTE'); },
    startTransaction: async () => { throw new Error('FORBIDDEN_TRANSACTION'); },
    dispose: async () => {},
  };
  const client = new PrismaClient({ adapter: { provider: 'postgres', adapterName: driver.adapterName, connect: async () => driver }, log: [] });
  const date = new Date('2026-12-05T04:37:06.000Z');
  const anchor = new Date('2020-01-01T00:00:00Z');
  const base = { creadoEn: { lte: date } };
  const keyset = { ...base, OR: [{ creadoEn: { gt: anchor } }, { creadoEn: anchor, id: { gt: 'fixture_u02' } }] };
  const orderBy = [{ creadoEn: 'asc' }, { id: 'asc' }];
  const usuario = where => client.usuario.findMany({ where, orderBy, take: 3,
    select: { id: true, creadoEn: true, email: true, _count: { select: { membresias: true } } } });
  const espacio = where => client.espacioDeTrabajo.findMany({ where, orderBy, take: 3,
    select: { id: true, creadoEn: true, esPersonal: true, _count: { select: { membresias: true } } } });
  const jobs = [
    ['stock.users', () => client.usuario.count({ where: base })],
    ['stock.spaces', () => client.espacioDeTrabajo.groupBy({ by: ['esPersonal'], where: base, _count: { _all: true } })],
    ['stock.projects', () => client.proyecto.groupBy({ by: ['archivado', 'esBandejaDeEntrada'], where: { eliminadoEn: null, ...base }, _count: { _all: true } })],
    ['users.base', () => usuario(base)], ['users.keyset', () => usuario(keyset)], ['users.exact', () => usuario({ id: 'fixture_u03', ...base })],
    ['spaces.base', () => espacio(base)],
    ['spaces.keyset', () => espacio({ ...keyset, OR: [{ creadoEn: { gt: anchor } }, { creadoEn: anchor, id: { gt: 'fixture_s02' } }] })],
    ['spaces.type', () => espacio({ ...base, esPersonal: false })],
    ['spaces.exactType', () => espacio({ id: 'fixture_s03', ...base, esPersonal: false })],
    ['spaces.exact', () => espacio({ id: 'fixture_missing', ...base })],
    ['projects.page1', () => client.proyecto.groupBy({ by: ['espacioId', 'esBandejaDeEntrada'], where: { espacioId: { in: ['fixture_s03'] }, eliminadoEn: null }, _count: { _all: true } })],
    ['projects.page2', () => client.proyecto.groupBy({ by: ['espacioId', 'esBandejaDeEntrada'], where: { espacioId: { in: ['fixture_s01', 'fixture_s02'] }, eliminadoEn: null }, _count: { _all: true } })],
  ];
  try {
    for (const [label, job] of jobs) { current = label; const before = evidence.length;
      await job().then(() => { throw new Error('UNEXPECTED_FAKE_RESULT'); }, () => {});
      if (evidence.length !== before + 1) throw new Error('OFFLINE_CAPTURE_MISSING');
    }
  } finally { await client.$disconnect(); }
  return evidence;
}
if (require.main === module) capture().then(rows => console.log(JSON.stringify({ source: 'OFFLINE_REAL_COMPILER_DRIVER_DOUBLE_NO_PG', rows }, null, 2)))
  .catch(() => { console.error('OFFLINE_CAPTURE_FAILED_NO_DB'); process.exitCode = 2; });
module.exports = { capture };
