import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import type { ConfigGroqPreparada } from '../../../infraestructura/ia/config-groq';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { PrismaCuotaAsistente17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { ProveedorNoConfigurado17B2 } from '../../../infraestructura/seguridad/proveedor-no-configurado-17b2';
import { prepararModuloGroqInterno } from './asistente-groq-interno.module';
import { componerFronteraGroq } from './componer-frontera-groq';
import { CONSUMO_LOCAL, type LecturaConsumoPropioLocal } from './consumo-local.controller';
import { FRONTERA_17B2 } from './frontera-17b2';

jest.mock('./componer-frontera-groq', () => ({ componerFronteraGroq: jest.fn() }));

describe('Composición Groq interna, sin publicación ni red', () => {
  const clave = jest.fn(() => { throw new Error('no debe leerse'); });
  const medidor = jest.fn(async () => 1);
  const config = {} as ConfigGroqPreparada;
  afterEach(() => jest.clearAllMocks());

  it.each([undefined, false, 'true', 1, null])('OFF (%p) no construye ni lee dependencias', valor => {
    const m = prepararModuloGroqInterno(valor, { config, leerClave: clave, medirEntradaExacta: medidor });
    expect(m.controllers).toBeUndefined(); expect(m.providers).toBeUndefined();
    expect(clave).not.toHaveBeenCalled(); expect(componerFronteraGroq).not.toHaveBeenCalled();
  });
  it('requiere dependencias explícitas antes de preparar el grafo', () => {
    expect(() => prepararModuloGroqInterno(true)).toThrow('PREPARACION_GROQ_INCOMPLETA');
  });
  it('reutiliza guardas y controladores B1 y conecta ambos endpoints al mismo presupuesto Groq', async () => {
    const leer = jest.fn().mockResolvedValue({ saldo: 2 });
    const frontera = { consultar: jest.fn(), consumoPropio: leer };
    jest.mocked(componerFronteraGroq).mockReturnValue(frontera);
    const jwt = { verifyAsync: jest.fn() };
    const usuarios = {};
    const acceso = {};
    const prisma = {};
    const metadata = prepararModuloGroqInterno(true, { config, leerClave: clave, medirEntradaExacta: medidor });
    const mod = await Test.createTestingModule({ imports: [metadata] })
      .overrideProvider(ConfigService).useValue({ get: () => 'fixture-jwt-only' })
      .overrideProvider(PrismaService).useValue(prisma)
      .overrideProvider(JwtService).useValue(jwt)
      .overrideProvider(USUARIO_REPOSITORY).useValue(usuarios)
      .overrideProvider(PrismaAccesoResumenProyecto).useValue(acceso).compile();
    try {
      expect(mod.get(FRONTERA_17B2)).toBe(frontera);
      const consumo = mod.get<LecturaConsumoPropioLocal>(CONSUMO_LOCAL);
      expect(await consumo.leer('fixture')).toEqual({ saldo: 2 });
      expect(leer).toHaveBeenCalledWith('fixture');
      expect(componerFronteraGroq).toHaveBeenCalledTimes(1);
      expect(componerFronteraGroq).toHaveBeenCalledWith(expect.objectContaining({ prisma, acceso, config, leerClave: clave, medirEntradaExacta: medidor }));
      expect(() => mod.get(PrismaCuotaAsistente17C)).toThrow();
      expect(() => mod.get(ProveedorNoConfigurado17B2)).toThrow();
      expect(clave).not.toHaveBeenCalled(); expect(medidor).not.toHaveBeenCalled();
    } finally { await mod.close(); }
  });
});
