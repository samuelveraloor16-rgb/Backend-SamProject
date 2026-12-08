import { ejecutarSmokeGroqOptin, type DependenciasSmokeGroq } from './smoke-groq-optin';
test('arnés OFF no lee config/clave, reserva, tokenizador ni red incluso con confirmaciones', async () => {
  const env = new Proxy({}, { ownKeys: () => { throw new Error('NO LEER ENTORNO'); } });
  const deps: DependenciasSmokeGroq = { env, leerClave: jest.fn(() => { throw new Error('NO LEER CLAVE'); }),
    reservar: jest.fn(), marcarEnvio: jest.fn(), finalizar: jest.fn(), medirEntradaExacta: jest.fn() };
  await expect(ejecutarSmokeGroqOptin(['EGRESO_GROQ_AUTORIZADO', 'SOLO_SINTETICOS', 'FREE_PRIVACIDAD_LIMITES_APROBADOS'], deps))
    .rejects.toThrow('SMOKE_BLOQUEADO_AUTORIZACION');
  expect(deps.leerClave).not.toHaveBeenCalled(); expect(deps.reservar).not.toHaveBeenCalled(); expect(deps.medirEntradaExacta).not.toHaveBeenCalled();
});
