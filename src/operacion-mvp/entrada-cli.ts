import { StringDecoder } from 'node:string_decoder';
import { CAPACIDADES_OPERACION_MVP, type CapacidadOperacionMvp } from './dominio/tipos';

/** Una línea por pregunta; no concatenar campos pegados ni conservar secretos. */
export class LineaCli {
  private readonly decoder = new StringDecoder('utf8');
  private valor = '';
  private ignorarLf = false;
  recibir(bytes: Buffer): string | undefined {
    const texto = this.decoder.write(bytes);
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i]!;
      if (this.ignorarLf) { this.ignorarLf = false; if (c === '\n') continue; }
      if (c === '\u0003') throw new Error('CANCELADO');
      if (c === '\r' || c === '\n') {
        if (!/^[\r\n]*$/.test(texto.slice(i))) throw new Error('PEGADO_MULTILINEA');
        const valor = this.valor;
        this.valor = '';
        this.ignorarLf = c === '\r' && texto.slice(i) === '\r';
        return valor;
      }
      if (c === '\b' || c === '\u007f') this.valor = Array.from(this.valor).slice(0, -1).join('');
      else if (c < ' ') throw new Error('CONTROL_NO_ADMITIDO');
      else this.valor += c;
      if (Buffer.byteLength(this.valor) > 1024) throw new Error('ENTRADA_EXCESIVA');
    }
    return undefined;
  }
}

export function capacidadesCli(entrada: string): CapacidadOperacionMvp[] {
  if (!/^\s*[1-9][0-9]?\s*(,\s*[1-9][0-9]?\s*)*$/.test(entrada)) throw new Error('CAPACIDADES_INVALIDAS');
  const numeros = entrada.split(',').map(v => Number(v.trim()));
  if (new Set(numeros).size !== numeros.length || numeros.some(n => n > CAPACIDADES_OPERACION_MVP.length)) throw new Error('CAPACIDADES_INVALIDAS');
  return numeros.map(n => CAPACIDADES_OPERACION_MVP[n - 1]!);
}

export function errorCli(error: unknown): string {
  const codigo = error instanceof Error ? error.message : '';
  return new Set(['TTY_REQUERIDA','CANCELADO','ENTRADA_EXCESIVA','ENTRADA_EXPIRADA','PEGADO_MULTILINEA','CONTROL_NO_ADMITIDO','AUTORIZACION_REQUERIDA','IDENTIFICADOR_INVALIDO','REFERENCIA_REQUERIDA','PASSWORD_INVALIDA','NO_COINCIDEN','CAPACIDADES_INVALIDAS','TOTP_FORMATO_INVALIDO','TOTP_NO_CONFIRMADO','PREPARACION_NO_CONFIRMADA']).has(codigo)
    ? codigo : 'OPERACION_NO_VERIFICADA: revise autorización y estado con el custodio; no reintente automáticamente';
}
