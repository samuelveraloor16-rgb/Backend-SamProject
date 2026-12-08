// Solo generacion LOCAL de tipos/cliente inerte. No carga prisma.config.ts/.env,
// no instala paquetes, no conecta, no migra y no toca node_modules/.prisma.
const path = require('node:path');
const { generar } = require('./generate-global-pg-local-client.cjs');
const root = path.resolve(__dirname, '..');
const target = path.join(root, '.artifacts', 'operacion-global-prisma');
generar(root, target, false);
