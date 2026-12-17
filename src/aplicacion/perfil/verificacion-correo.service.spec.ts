import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CORREO_VERIFICACION_SENDER,
  type CorreoVerificacionSender,
  VERIFICACION_CORREO_REPOSITORY,
  type VerificacionCorreoRepository,
} from '../../dominio/puertos/verificacion-correo.port';
import {
  RESPUESTA_SOLICITUD_VERIFICACION,
  VERIFICACION_CORREO_TTL_MINUTOS,
  VerificacionCorreoService,
} from './verificacion-correo.service';

describe('VerificacionCorreoService RF21', () => {
  let servicio: VerificacionCorreoService;
  let repo: jest.Mocked<VerificacionCorreoRepository>;
  let correo: jest.Mocked<CorreoVerificacionSender>;
  beforeEach(async () => {
    repo = { estado: jest.fn(), reemplazarToken: jest.fn(), consumir: jest.fn(), cambiarCorreoYRevocar: jest.fn() };
    correo = { enviar: jest.fn().mockResolvedValue(true) };
    const modulo = await Test.createTestingModule({ providers: [
      VerificacionCorreoService,
      { provide: VERIFICACION_CORREO_REPOSITORY, useValue: repo },
      { provide: CORREO_VERIFICACION_SENDER, useValue: correo },
    ] }).compile();
    servicio = modulo.get(VerificacionCorreoService);
  });

  it('estado conserva no verificado explícito', async () => {
    repo.estado.mockResolvedValue({ email: 'ana@example.com', verificado: false, verificadoEn: null });
    await expect(servicio.estado('u1')).resolves.toEqual({ email: 'ana@example.com', verificado: false, verificadoEn: null });
  });

  it('solicitud persiste solo SHA-256, usa enlace de 256 bits y respuesta genérica', async () => {
    repo.reemplazarToken.mockResolvedValue({ email: 'ana@example.com', nombre: 'Ana' });
    const respuesta = await servicio.solicitar('u1');
    expect(respuesta).toEqual({ mensaje: RESPUESTA_SOLICITUD_VERIFICACION });
    const [, hash, ttl] = repo.reemplazarToken.mock.calls[0]!;
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(ttl).toBe(VERIFICACION_CORREO_TTL_MINUTOS);
    const enlace = correo.enviar.mock.calls[0]![0].enlace;
    const token = new URL(enlace).searchParams.get('token')!;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(token);
  });

  it('no filtra usuario ausente ni fallo del transporte', async () => {
    repo.reemplazarToken.mockResolvedValueOnce(null).mockResolvedValueOnce({ email: 'ana@example.com', nombre: 'Ana' });
    const ausente = await servicio.solicitar('ausente');
    correo.enviar.mockRejectedValueOnce(new Error('ficticio'));
    const presente = await servicio.solicitar('u1');
    expect(presente).toEqual(ausente);
  });

  it('confirmación consume por hash y rechaza replay/propósito ajeno', async () => {
    repo.consumir.mockResolvedValueOnce(true).mockResolvedValue(false);
    const token = 'a'.repeat(64);
    await expect(servicio.confirmar(token)).resolves.toEqual({ mensaje: 'Correo verificado correctamente' });
    await expect(servicio.confirmar(token)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.confirmar('b'.repeat(64))).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.consumir.mock.calls[0]![0]).toMatch(/^[0-9a-f]{64}$/);
  });
});
