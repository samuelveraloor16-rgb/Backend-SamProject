import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaUsuarioRepository } from './prisma-usuario.repository';
import { PrismaVerificacionCorreoRepository } from './prisma-verificacion-correo.repository';

const hash = (v: string) => createHash('sha256').update(v).digest('hex');

describe('verificación de correo PostgreSQL RF21', () => {
  let prisma: PrismaService;
  let repo: PrismaVerificacionCorreoRepository;
  let usuarios: PrismaUsuarioRepository;
  let id: string;
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL requerida para prueba focal');
    prisma = new PrismaService(new ConfigService({ DATABASE_URL: process.env.DATABASE_URL }));
    await prisma.$connect();
    repo = new PrismaVerificacionCorreoRepository(prisma);
    usuarios = new PrismaUsuarioRepository(prisma);
    id = `rf21-${randomUUID()}`;
    await prisma.usuario.create({ data: { id, email: `${id}@example.invalid`, nombre: 'Fixture RF21', passwordHash: 'NO_ES_CREDENCIAL' } });
  });
  afterAll(async () => {
    if (prisma) { await prisma.usuario.deleteMany({ where: { id } }); await prisma.$disconnect(); }
  });

  it('cuenta nueva empieza no verificada y solicitar fija TTL de 30 min sin token claro', async () => {
    await expect(repo.estado(id)).resolves.toMatchObject({ verificado: false, verificadoEn: null });
    const plano = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
    await repo.reemplazarToken(id, hash(plano), 30);
    const fila = await prisma.tokenVerificacionCorreo.findUniqueOrThrow({ where: { usuarioId: id } });
    expect(fila.tokenHash).toBe(hash(plano));
    expect(JSON.stringify(fila)).not.toContain(plano);
    const ttl = await prisma.$queryRaw<[{ segundos: number }]>`SELECT EXTRACT(EPOCH FROM ("expiraEn" - "creadoEn"))::float AS segundos
      FROM "tokens_verificacion_correo" WHERE "usuarioId"=${id}`;
    expect(ttl[0].segundos).toBeCloseTo(1800, 0);
  });

  it('reenviar invalida token anterior y propósitos RF03/RF21 no se cruzan', async () => {
    const anterior = hash('anterior'), vigente = hash('vigente'), reset = hash('reset-rf03');
    await repo.reemplazarToken(id, anterior, 30);
    await repo.reemplazarToken(id, vigente, 30);
    expect(await repo.consumir(anterior)).toBe(false);
    await prisma.usuario.update({ where: { id }, data: { resetTokenHash: reset, resetTokenExpires: new Date(Date.now() + 60_000) } });
    expect(await repo.consumir(reset)).toBe(false);
    expect(await usuarios.buscarPorResetTokenHash(vigente)).toBeNull();
  });

  it('expirado no verifica y consumo concurrente permite exactamente un uso', async () => {
    const expirado = hash('expirado');
    await repo.reemplazarToken(id, expirado, 30);
    await prisma.$executeRaw`UPDATE "tokens_verificacion_correo" SET "expiraEn"=clock_timestamp()-interval '1 millisecond' WHERE "usuarioId"=${id}`;
    expect(await repo.consumir(expirado)).toBe(false);
    const unico = hash('unico');
    await repo.reemplazarToken(id, unico, 30);
    const resultados = await Promise.all([repo.consumir(unico), repo.consumir(unico)]);
    expect(resultados.sort()).toEqual([false, true]);
    await expect(repo.estado(id)).resolves.toMatchObject({ verificado: true });
  });

  it('cambio de correo revoca evidencia y token anterior; RF21 acredita solo correo actual', async () => {
    const viejo = `${id}@example.invalid`, nuevo = `${id}-nuevo@example.invalid`;
    expect(await repo.acredita(id, viejo)).toBe(true);
    const tokenViejo = hash('correo-viejo');
    await repo.reemplazarToken(id, tokenViejo, 30);
    await repo.cambiarCorreoYRevocar(id, nuevo);
    expect(await repo.acredita(id, viejo)).toBe(false);
    expect(await repo.acredita(id, nuevo)).toBe(false);
    expect(await repo.consumir(tokenViejo)).toBe(false);
    await expect(repo.estado(id)).resolves.toEqual({ email: nuevo, verificado: false, verificadoEn: null });
  });
});
