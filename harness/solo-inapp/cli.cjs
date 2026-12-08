'use strict';
// No env/.env/credential/target reads. No implicit command or real adapter.
async function main(args) {
  if (args.length !== 1 || args[0] !== '--double') throw new Error('Solo --double autorizado; integración real NO implementada');
  const Module = require('node:module');
  const load = Module._load;
  let leaks = 0;
  Module._load = function (name, ...rest) {
    if (/^(?:node:)?(?:net|tls|http|https|http2|dgram|child_process)$/.test(name) ||
      /^(?:pg(?:\/|$)|@prisma\/|nodemailer|@aws-sdk\/|@nestjs\/(?:core|schedule))/.test(name) ||
      /(?:prisma[\\/]prisma.service|app.module|[\\/]main)(?:\.js)?$/.test(name)) {
      leaks++; throw new Error('Import externo prohibido');
    }
    return load.call(this, name, ...rest);
  };
  try {
    const { runDoubleOnce } = require('../../.artifacts/solo-inapp-harness/harness/solo-inapp/double.js');
    const report = await runDoubleOnce();
    if (leaks !== 0) throw new Error('Import externo atrapado');
    console.log(JSON.stringify({ mode: report.mode, result: report.result, notifications: report.after.notifications.length,
      identities: report.after.identities.length, forbiddenCalls: report.forbiddenCalls, forbiddenImports: leaks }));
  } finally { Module._load = load; }
}
if (require.main === module) main(process.argv.slice(2)).catch(() => {
  console.error('Harness detenido (sin conexión): comando no autorizado, build ausente o evidencia fallida.');
  process.exitCode = 1;
});
module.exports = { main };
