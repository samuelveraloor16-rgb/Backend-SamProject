import 'reflect-metadata';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { LineaCli, capacidadesCli, errorCli } from './entrada-cli';
import { identificadorValido, passwordAltaValida, mfaValido } from './dominio/validacion';
import { AdministracionOperacion } from './aplicacion/administracion-operacion';
import { PrismaOperacionService } from './infraestructura/prisma-operacion.service';
import { cargarClavesOperacion } from './infraestructura/claves';
import { cargarConfiguracionOperacion } from './infraestructura/configuracion';
import { CAPACIDADES_OPERACION_MVP, type CapacidadOperacionMvp } from './dominio/tipos';

/** Entrada local sin eco: nunca contraseña, OTP ni URI en argv/stdout. */
const linea = new LineaCli();
function preguntar(texto: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('TTY_REQUERIDA');
  process.stdout.write(texto + ': ');
  process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise((resolve, reject) => {
    const fin = () => { clearTimeout(timer); process.stdin.off('data', data); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); };
    const data = (b: Buffer) => {
      try {
        const valor = linea.recibir(b);
        if (valor !== undefined) { fin(); resolve(valor); }
      } catch (error) { fin(); reject(error); }
    };
    const timer = setTimeout(() => { fin(); reject(new Error('ENTRADA_EXPIRADA')); }, 600000);
    process.stdin.on('data', data);
  });
}

export async function main(pedir: (texto: string) => Promise<string> = preguntar): Promise<void> {
  const accion = process.argv[2];
  if (process.argv.length !== 3 || !['aprovisionar','revocar','recuperar','agregar-capacidades'].includes(accion ?? '')) throw new Error('USO: cli.js aprovisionar|revocar|recuperar|agregar-capacidades (sin otros argumentos)');
  console.log('Custodio local: verifique identidad/autorización por canal administrativo independiente antes de continuar. Sin concesión automática ni recuperación HTTP.');
  if (await pedir('Escriba VERIFICADO tras esa verificación') !== 'VERIFICADO') throw new Error('AUTORIZACION_REQUERIDA');
  const identificador = await pedir('Identificador exacto');
  if (!identificadorValido(identificador)) throw new Error('IDENTIFICADOR_INVALIDO');
  const referencia = await pedir('Referencia de autorización independiente (sin datos personales)');
  if (!referencia || referencia.length > 256) throw new Error('REFERENCIA_REQUERIDA');
  let password: string | null = null;
  let capacidades: CapacidadOperacionMvp[] = [];
  if (accion === 'aprovisionar') {
    password = await pedir('Contraseña nueva (15 puntos de código mínimo; 72 bytes UTF-8 máximo)');
    if (!passwordAltaValida(password)) throw new Error('PASSWORD_INVALIDA');
    if (password !== await pedir('Repita contraseña')) throw new Error('NO_COINCIDEN');
  }
  if (accion === 'aprovisionar' || accion === 'agregar-capacidades') {
    console.log('Selección explícita. Agregar conserva todas las capacidades existentes; invalida sesiones/desafíos, no cambia contraseña ni TOTP.');
    console.log(CAPACIDADES_OPERACION_MVP.map((c, i) => `${i + 1}. ${c}`).join('\n'));
    for (;;) {
      try { capacidades = capacidadesCli(await pedir('Números autorizados separados por coma (ejemplo: 1,2; ninguna preselección)')); break; }
      catch (error) { if (!(error instanceof Error) || error.message !== 'CAPACIDADES_INVALIDAS') throw error; console.error(`CAPACIDADES_INVALIDAS: use números únicos de 1 a ${CAPACIDADES_OPERACION_MVP.length} separados por coma.`); }
    }
  }
  const db = new PrismaOperacionService();
  cargarClavesOperacion(cargarConfiguracionOperacion().directorioClaves, accion === 'aprovisionar');
  await db.onModuleInit();
  try {
    const admin = new AdministracionOperacion(db);
    if (accion === 'agregar-capacidades') { await admin.agregarCapacidades(identificador, capacidades, referencia); console.log('Unión de capacidades confirmada y auditada. Inicie sesión nuevamente si hubo cambios; TOTP y contraseña conservados.'); return; }
    if (accion === 'revocar') { await admin.revocar(identificador, referencia); console.log('Revocación confirmada y auditada.'); return; }
    const e = await admin.preparar(identificador, password, capacidades, referencia, accion === 'recuperar').catch(() => {
      throw new Error('PREPARACION_NO_CONFIRMADA');
    });
    password = null;
    const archivo = path.join(os.homedir(), '.samproject-operacion-mvp', `enrolamiento-${randomUUID()}.txt`);
    try {
      fs.writeFileSync(archivo, e.uri, { flag: 'wx', mode: 0o600 });
      console.log(`Abra localmente el archivo privado ${archivo}; no lo comparta. Se elimina al finalizar. Enrolamiento 10min, un uso.`);
      const codigo = await pedir('Código TOTP para confirmar');
      if (!mfaValido(codigo)) throw new Error('TOTP_FORMATO_INVALIDO');
      try { await admin.confirmar(e.operadorId, e.contextoId, codigo); }
      catch { throw new Error('TOTP_NO_CONFIRMADO'); }
      console.log('Enrolamiento confirmado y auditado. No se emitió sesión HTTP.');
    } finally { if (fs.existsSync(archivo)) fs.unlinkSync(archivo); }
  } finally { await db.onModuleDestroy(); }
}

if (require.main === module) void main().catch((error: unknown) => { console.error(`CLI_NO_COMPLETADA: ${errorCli(error)}; sin emisión de sesión.`); process.exitCode = 1; });
