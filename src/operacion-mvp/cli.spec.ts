import fs from 'node:fs';
import { main } from './cli';
import { AdministracionOperacion } from './aplicacion/administracion-operacion';
import { PrismaOperacionService } from './infraestructura/prisma-operacion.service';
jest.mock('./aplicacion/administracion-operacion');
jest.mock('./infraestructura/prisma-operacion.service');
jest.mock('./infraestructura/claves', () => ({ cargarClavesOperacion: jest.fn() }));
jest.mock('./infraestructura/configuracion', () => ({ cargarConfiguracionOperacion: () => ({ directorioClaves: 'sintetico' }) }));

describe('Flujo CLI con dobles; sin BD ni archivos reales', () => {
  const argvOriginal = process.argv;
  afterAll(() => { process.argv = argvOriginal; });
  const preparar = jest.mocked(AdministracionOperacion.prototype.preparar);
  const confirmar = jest.mocked(AdministracionOperacion.prototype.confirmar);
  beforeEach(() => {
    jest.clearAllMocks();
    process.argv = ['node','cli.js','aprovisionar'];
    preparar.mockResolvedValue({ operadorId:'sintetico',contextoId:'sintetico',uri:'URI-SINTETICA-NO-REAL',expiraEn:new Date() });
    confirmar.mockResolvedValue();
    jest.spyOn(fs,'writeFileSync').mockImplementation(() => undefined);
    jest.spyOn(fs,'existsSync').mockReturnValue(true);
    jest.spyOn(fs,'unlinkSync').mockImplementation(() => undefined);
    jest.spyOn(console,'log').mockImplementation(() => undefined);
    jest.spyOn(console,'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  function entrada(capacidad = '1,2,3,4,5', otp = '123456') {
    const valores = ['VERIFICADO','tecnico-sintetico','REFERENCIA-SINTETICA','a'.repeat(15),'a'.repeat(15),capacidad];
    if (capacidad === '*') valores.push('1');
    valores.push(otp);
    return jest.fn(async () => valores.shift()!);
  }
  it('hasta TOTP/éxito, URI sólo en archivo privado, sin sesión', async () => {
    await main(entrada());
    expect(confirmar).toHaveBeenCalledWith('sintetico','sintetico','123456');
    expect(fs.writeFileSync).toHaveBeenCalledWith(expect.any(String),'URI-SINTETICA-NO-REAL',{flag:'wx',mode:0o600});
    expect(fs.unlinkSync).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(jest.mocked(console.log).mock.calls)).not.toContain('URI-SINTETICA-NO-REAL');
    expect(PrismaOperacionService.prototype.onModuleDestroy).toHaveBeenCalledTimes(1);
  });
  it('recupera sólo capacidades inválidas antes de persistir', async () => {
    await main(entrada('*'));
    expect(preparar).toHaveBeenCalledTimes(1);
    expect(preparar.mock.calls[0]![2]).toEqual(['plataforma:resumen:leer']);
  });
  it('sin VERIFICADO no prepara', async () => {
    await expect(main(async () => 'NO')).rejects.toThrow('AUTORIZACION_REQUERIDA');
    expect(preparar).not.toHaveBeenCalled();
  });
  it('OTP malformado no confirma y elimina archivo', async () => {
    await expect(main(entrada('1','abc'))).rejects.toThrow('TOTP_FORMATO_INVALIDO');
    expect(confirmar).not.toHaveBeenCalled();
    expect(fs.unlinkSync).toHaveBeenCalledTimes(1);
  });
  it('fallo TOTP sanitizado sin reintento automático', async () => {
    confirmar.mockRejectedValueOnce(new Error('privado'));
    await expect(main(entrada())).rejects.toThrow('TOTP_NO_CONFIRMADO');
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(fs.unlinkSync).toHaveBeenCalledTimes(1);
  });
  it.each([
    [['VERIFICADO','\n'], 'IDENTIFICADOR_INVALIDO'],
    [['VERIFICADO','tecnico',''], 'REFERENCIA_REQUERIDA'],
    [['VERIFICADO','tecnico','REF','corta'], 'PASSWORD_INVALIDA'],
    [['VERIFICADO','tecnico','REF','a'.repeat(15),'b'.repeat(15)], 'NO_COINCIDEN'],
  ])('valida campo antes de persistencia (%j)', async (valores, codigo) => {
    const entradas = [...valores];
    await expect(main(async () => entradas.shift()!)).rejects.toThrow(codigo);
    expect(preparar).not.toHaveBeenCalled();
  });
  it('preparación incierta no enumera cuenta ni reintenta', async () => {
    preparar.mockRejectedValueOnce(new Error('dato-privado'));
    await expect(main(entrada())).rejects.toThrow('PREPARACION_NO_CONFIRMADA');
    expect(preparar).toHaveBeenCalledTimes(1);
    expect(confirmar).not.toHaveBeenCalled();
  });
});
