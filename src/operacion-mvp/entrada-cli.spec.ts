import { LineaCli, capacidadesCli, errorCli } from './entrada-cli';
import { CAPACIDADES_OPERACION_MVP } from './dominio/tipos';
import { identificadorValido, passwordAltaValida } from './dominio/validacion';

describe('Entrada CLI sintética (sin terminal ni BD)', () => {
  it.each(['\r','\n','\r\n'])('acepta paste de una línea terminado %j', fin => {
    expect(new LineaCli().recibir(Buffer.from('1,2,3,4,5'+fin))).toBe('1,2,3,4,5');
  });
  it('decodifica UTF8 partido, retroceso dentro del chunk y CRLF partido', () => {
    const l = new LineaCli(), b = Buffer.from('á');
    expect(l.recibir(b.subarray(0,1))).toBeUndefined();
    expect(l.recibir(Buffer.concat([b.subarray(1),Buffer.from('x\b!\r')]))).toBe('á!');
    expect(l.recibir(Buffer.from('\n'))).toBeUndefined();
    expect(l.recibir(Buffer.from('otro\r'))).toBe('otro');
  });
  it.each(['uno\r\ndos\r','uno\u001b[200~','uno\u0003','x'.repeat(1025)+'\r'])('rechaza sin revelar entrada', valor => {
    expect(() => new LineaCli().recibir(Buffer.from(valor))).toThrow();
  });
  it('mapea únicamente números explícitos al menú existente', () => {
    expect(capacidadesCli('1,2,3,4,5')).toEqual(CAPACIDADES_OPERACION_MVP.slice(0,5));
    expect(capacidadesCli('6,7,8,9,10,11,12')).toEqual(CAPACIDADES_OPERACION_MVP.slice(5,12));
    expect(capacidadesCli('13,14,15')).toEqual(CAPACIDADES_OPERACION_MVP.slice(12));
    expect(capacidadesCli(' 2, 4 ')).toEqual([CAPACIDADES_OPERACION_MVP[1],CAPACIDADES_OPERACION_MVP[3]]);
  });
  it.each(['','*','0','16','1,1','1,','1;2','1 2','01',CAPACIDADES_OPERACION_MVP.join(',')])('rechaza capacidades inválidas %j', valor => {
    expect(() => capacidadesCli(valor)).toThrow('CAPACIDADES_INVALIDAS');
  });
  it('mantiene política contraseña e identificador sin normalización', () => {
    expect(passwordAltaValida('a'.repeat(14))).toBe(false);
    expect(passwordAltaValida('á'.repeat(37))).toBe(false);
    expect(passwordAltaValida('á'.repeat(15))).toBe(true);
    expect(identificadorValido('a\n')).toBe(false);
  });
  it('errores por campo allowlist sin stack ni datos persistentes', () => {
    expect(errorCli(new Error('PASSWORD_INVALIDA'))).toBe('PASSWORD_INVALIDA');
    expect(errorCli(new Error('dato-privado'))).not.toContain('dato-privado');
  });
});
