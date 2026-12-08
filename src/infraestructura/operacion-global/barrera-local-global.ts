import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { BarreraDurableSeguridadGlobal } from './prisma-seguridad-global.types';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';

export interface CustodiaDirectorioGlobal { verificar(directorio: string): Promise<void> }
export interface SincronizadorDirectorioGlobal { sincronizar(directorio: string): Promise<void> }
/** Implementacion REAL, sin fallback: algunos Windows/filesystems no permiten
 * fsync de directorio. Entonces falla ANTES de PG. No se acredita durabilidad
 * NTFS por rename/close, ni se emulan FlushFileBuffers o ACL con flags JSON. */
export class SyncDirectorioGlobal implements SincronizadorDirectorioGlobal {
  async sincronizar(directorio: string) {
    const h = await fs.open(directorio, constants.O_RDONLY);
    try { await h.sync(); } finally { await h.close(); }
  }
}
export async function validarRutaLocalGlobal(directorio: string) {
  if (!path.isAbsolute(directorio) || path.resolve(directorio) !== directorio || /^\\\\/.test(directorio)) throw new Error();
  for (let p = directorio;; p = path.dirname(p)) {
    const s = await fs.lstat(p);
    if (!s.isDirectory() || s.isSymbolicLink() || path.resolve(await fs.realpath(p)).toLowerCase() !== p.toLowerCase()) throw new Error();
    if (p === path.dirname(p)) break;
  }
}
export function validarAclDirectorioGlobal(m: unknown, directorio: string, escritoresAncestros: readonly string[]) {
  const v = m as { sid: string; chain: { path: string; reparse: boolean; owner: string; protected: boolean;
    rules: { sid: string; type: string; rights: number; inherited: boolean; inheritance: number; propagation: number }[] }[] };
  if (!v || !/^S-1-5-21-\d+-\d+-\d+-\d+$/.test(v.sid) || !Array.isArray(v.chain) || !escritoresAncestros.includes(v.sid)) throw new Error();
  const esperados: string[] = [];
  for (let p = directorio;; p = path.dirname(p)) { esperados.push(p); if (p === path.dirname(p)) break; }
  if (v.chain.length !== esperados.length) throw new Error();
  const escritura = 2 | 4 | 16 | 64 | 256 | 65536 | 262144 | 524288;
  for (const [i, c] of v.chain.entries()) {
    if (!c || c.path.toLowerCase() !== esperados[i]!.toLowerCase() || c.reparse !== false || !Array.isArray(c.rules)
      || !escritoresAncestros.includes(c.owner)) throw new Error();
    for (const r of c.rules) {
      if (!['Allow', 'Deny'].includes(r.type) || !Number.isSafeInteger(r.rights)
        || r.type === 'Allow' && (r.rights & escritura) !== 0 && !escritoresAncestros.includes(r.sid)) throw new Error();
    }
    if (i === 0) {
      const r = c.rules[0];
      if (c.owner !== v.sid || c.protected !== true || c.rules.length !== 1 || !r || r.sid !== v.sid || r.type !== 'Allow'
        || r.rights !== 2032127 || r.inherited !== false || r.inheritance !== 3 || r.propagation !== 0) throw new Error();
    }
  }
}
/** Colector OS de solo lectura. Nunca Set-Acl ni crea directorios. Politica y
 * ruta del script son configuracion confiable explicita, no metadatos cliente. */
export class CustodiaWindowsGlobal implements CustodiaDirectorioGlobal {
  constructor(private readonly script: string, private readonly escritoresAncestros: readonly string[]) {}
  async verificar(directorio: string) {
    try {
      if (process.platform !== 'win32' || !path.isAbsolute(this.script)) throw new Error();
      await validarRutaLocalGlobal(directorio);
      const r = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', this.script, '-Directory', directorio],
        { timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true });
      validarAclDirectorioGlobal(JSON.parse(r.stdout.replace(/^\uFEFF/, '')), directorio, this.escritoresAncestros);
    } catch { throw new ErrorSeguridadGlobal(503); }
  }
  async verificarArchivo(archivo: string) {
    try {
      const directorio=path.dirname(archivo);
      if(process.platform!=='win32' || !path.isAbsolute(this.script))throw new Error();
      await validarRutaLocalGlobal(directorio);
      const f=await fs.lstat(archivo);
      if(!f.isFile() || f.isSymbolicLink() || f.nlink!==1 || path.resolve(await fs.realpath(archivo)).toLowerCase()!==archivo.toLowerCase())throw new Error();
      const r=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-File',this.script,'-Directory',directorio,'-LeafFile',path.basename(archivo)],
        {timeout:15000,maxBuffer:1024*1024,windowsHide:true});
      const m=JSON.parse(r.stdout.replace(/^\uFEFF/,''));validarAclDirectorioGlobal(m,directorio,this.escritoresAncestros);
      const leaf=m.file,rule=leaf?.rules?.[0];
      if(!leaf || leaf.path.toLowerCase()!==archivo.toLowerCase() || leaf.reparse!==false || leaf.owner!==m.sid || leaf.rules.length!==1
        || !rule || rule.sid!==m.sid || rule.type!=='Allow' || rule.rights!==2032127 || rule.inheritance!==0 || rule.propagation!==0)throw new Error();
    } catch {throw new ErrorSeguridadGlobal(503);}
  }
}

/** Barrera LOCAL ONE-SHOT conservadora. claim es permanente: otra instancia,
 * proceso o reinicio JAMAS retoma el entorno, incluso tras finalizacion limpia.
 * Solo la instancia viva puede pasar al siguiente callback tras commit conocido
 * + marcadores sincronizados. Sin unlink/rename/TTL/stale recovery/reintentos.
 * Requiere confinamiento a un host y que TODA la superficie use esta barrera. */
export class BarreraLocalGlobal implements BarreraDurableSeguridadGlobal {
  #propietaria = false;
  #cerrada = false;
  #fallida = false;
  #secuencia = 0;
  readonly #ejecucion = randomUUID();
  constructor(private readonly directorio: string, private readonly custodia: CustodiaDirectorioGlobal,
    private readonly sync: SincronizadorDirectorioGlobal) {}
  private async persistir(nombre: string, dato: object) {
    const fichero = path.join(this.directorio, nombre);
    const h = await fs.open(fichero, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0), 0o600);
    try {
      const s = await h.stat(); if (!s.isFile() || s.nlink !== 1) throw new Error();
      await h.writeFile(JSON.stringify(dato) + '\n', 'utf8'); await h.sync();
    } finally { await h.close(); }
    await this.sync.sincronizar(this.directorio);
  }
  async adquirir() {
    if (this.#cerrada || this.#fallida) throw new ErrorSeguridadGlobal(503);
    this.#cerrada = true; // antes de cualquier await, excluye tambien llamadas concurrentes
    try {
      await validarRutaLocalGlobal(this.directorio); await this.custodia.verificar(this.directorio);
      if (!this.#propietaria) {
        // Un resto parcial o claim de otro proceso bloquea; nunca se lee para recuperarlo.
        await this.persistir('one-shot.claim', { version: 1, ejecucion: this.#ejecucion, estado: 'NO_REANUDAR' });
        this.#propietaria = true;
      }
      const secuencia = ++this.#secuencia;
      await this.persistir(`${secuencia}.closed`, { version: 1, ejecucion: this.#ejecucion, secuencia, estado: 'CERRADA' });
      let confirmada = false;
      return { confirmarCommit: async () => {
        try {
          if (confirmada || this.#fallida || !this.#cerrada) throw new Error();
          await this.custodia.verificar(this.directorio);
          await this.persistir(`${secuencia}.commit`, { version: 1, ejecucion: this.#ejecucion, secuencia, estado: 'COMMIT_CONOCIDO' });
          confirmada = true; this.#cerrada = false;
        } catch { this.#fallida = true; throw new ErrorSeguridadGlobal(503); }
      } };
    } catch { this.#fallida = true; throw new ErrorSeguridadGlobal(503); }
  }
}
