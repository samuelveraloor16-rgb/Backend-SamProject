import { BadRequestException } from '@nestjs/common';
import { MiDiaService, validarMiDia } from './mi-dia.service';

describe('Mi día experimental: validación y actor', () => {
  const base = { zona: 'America/Guayaquil', grupo: 'HOY' };
  it('requiere zona/grupo y no infiere zona del servidor', () => {
    expect(() => validarMiDia({ grupo: 'HOY' })).toThrow(BadRequestException);
    expect(() => validarMiDia({ zona: 'UTC' })).toThrow(BadRequestException);
  });
  it.each(['UTC', 'America/New_York', 'Europe/Madrid', 'Pacific/Apia'])('acepta IANA resoluble %s', zona => {
    expect(validarMiDia({ ...base, zona })).toEqual({ zona, grupo: 'HOY', page: 1, pageSize: 20 });
  });
  it.each(['', 'local', 'GMT+5', '+05:00', 'america/guayaquil', 'America/NoExiste', "UTC'; SELECT 1--", ' UTC'])('rechaza zona %s', zona => {
    expect(() => validarMiDia({ ...base, zona })).toThrow(BadRequestException);
  });
  it.each(['actorId', 'responsableId', 'usuarioId', 'proyectoId', 'espacioId', 'corte', 'otro'])('rechaza filtro/actor extra %s', key => {
    expect(() => validarMiDia({ ...base, [key]: 'otro' })).toThrow(BadRequestException);
  });
  it.each([[], ['UTC'], {}, null])('rechaza zona no escalar %p', zona => {
    expect(() => validarMiDia({ ...base, zona })).toThrow(BadRequestException);
  });
  it.each(['0', '-1', '1.1', '1e2', '01', '', ['1'], 1, '9007199254740992'])('rechaza page inválida %p', page => {
    expect(() => validarMiDia({ ...base, page })).toThrow(BadRequestException);
  });
  it('aplica cap100 y límite seguro del offset', () => {
    expect(validarMiDia({ ...base, pageSize: '100', page: '2147483647' }).pageSize).toBe(100);
    expect(() => validarMiDia({ ...base, pageSize: '101' })).toThrow(BadRequestException);
    expect(() => validarMiDia({ ...base, page: '2147483648' })).toThrow(BadRequestException);
  });
  it.each(['hoy', 'TODAS', ['HOY'], null])('rechaza grupo %p', grupo => {
    expect(() => validarMiDia({ ...base, grupo })).toThrow(BadRequestException);
  });
  it('usa exclusivamente identidad autenticada y puerto único', async () => {
    const leer = jest.fn().mockResolvedValue({ items: [] });
    const service = new MiDiaService({ leer });
    await service.listar('yo', base);
    expect(leer).toHaveBeenCalledTimes(1);
    expect(leer).toHaveBeenCalledWith('yo', { ...base, page: 1, pageSize: 20 });
    expect(() => service.listar('yo', { ...base, responsableId: 'otro' })).toThrow();
    expect(leer).toHaveBeenCalledTimes(1);
  });
});
