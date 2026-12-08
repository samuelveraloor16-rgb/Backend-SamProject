const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const config=require('../.artifacts/operacion-mvp-dist/operacion-mvp/infraestructura/configuracion');
const c=config.cargarConfiguracionOperacion();
if(process.argv.includes('--aprovisionar-consultas')) {
  const archivo=path.join(c.directorioClaves,'consultas.key');
  if(!fs.existsSync(archivo))fs.writeFileSync(archivo,crypto.randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600});
}
const tls=config.leerTlsOperacion(c.directorioTls),x=new crypto.X509Certificate(tls.cert);
console.log(JSON.stringify({validoDesde:x.validFrom,validoHasta:x.validTo,SAN:x.subjectAltName,hostname:x.checkHost('localhost')}));
