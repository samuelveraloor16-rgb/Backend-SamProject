import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { JwtIdentidadAsistente } from './jwt-identidad-asistente';
import type { UsuarioEntity } from '../../dominio/puertos/usuario.repository';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';

describe('16B identidad servidor con JWT real, usuarios dobles sin SQL', () => {
  const jwt = new JwtService({ secret: 'solo-test-interno-16b' });
  const firmar = (payload: object = { sub: 'u1', tokenVersion: 0 }, segundos = 60) => jwt.sign(payload, { expiresIn: segundos });
  let token: string | undefined;
  let buscarPorId: jest.Mock;
  let identidad: JwtIdentidadAsistente;
  beforeEach(() => {
    token = firmar(); buscarPorId = jest.fn(async () => ({ id: 'u1', tokenVersion: 0 } as UsuarioEntity));
    identidad = new JwtIdentidadAsistente(jwt, { buscarPorId }, () => token);
  });
  it('firma/expiración y versión vigente; no cachea payload ni usuario entre guardas', async () => {
    expect(await identidad.verificarActual()).toEqual({ usuarioId: 'u1' });
    buscarPorId.mockResolvedValue({ id: 'u1', tokenVersion: 1 });
    expect(await identidad.verificarActual()).toBeNull(); expect(buscarPorId).toHaveBeenCalledTimes(2);
  });
  it.each(['ausente', 'malformado', 'otraFirma', 'expirado', 'sinSub', 'sinVersion', 'versionString', 'sinExp'])(
    'rechaza %s incluso en invocación directa sin identidad arbitraria', async caso => {
      if (caso === 'ausente') token = undefined;
      if (caso === 'malformado') token = 'actor-u1';
      if (caso === 'otraFirma') token = new JwtService({ secret: 'otra' }).sign({ sub: 'u1', tokenVersion: 0 }, { expiresIn: 60 });
      if (caso === 'expirado') token = firmar(undefined, -1);
      if (caso === 'sinSub') token = firmar({ tokenVersion: 0 });
      if (caso === 'sinVersion') token = firmar({ sub: 'u1' });
      if (caso === 'versionString') token = firmar({ sub: 'u1', tokenVersion: '0' });
      if (caso === 'sinExp') token = jwt.sign({ sub: 'u1', tokenVersion: 0 });
      expect(await identidad.verificarActual()).toBeNull(); expect(buscarPorId).not.toHaveBeenCalled();
    });
  it('cuenta eliminada y cambio de token entre verificaciones no se ocultan por caché', async () => {
    expect(await identidad.verificarActual()).toEqual({ usuarioId: 'u1' });
    buscarPorId.mockResolvedValue(null); expect(await identidad.verificarActual()).toBeNull();
    token = firmar(undefined, -1); expect(await identidad.verificarActual()).toBeNull();
    expect(buscarPorId).toHaveBeenCalledTimes(2);
  });
  it('dependencia caída no equivale a cuenta inexistente', async () => {
    buscarPorId.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('privado', { code: 'P1001', clientVersion: 'test' }));
    await expect(identidad.verificarActual()).rejects.toBeInstanceOf(LecturaAsistenteNoDisponible);
  });
});
