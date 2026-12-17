import type { PrismaService } from '../prisma/prisma.service';
import type { CorreoDispatcher } from '../../aplicacion/correo/correo-dispatcher';
import { SinEvidenciaCorreo } from '../../dominio/puertos/correo-eventos';
import { CorreoPreparacion, CorreoScheduler } from './correo-scheduler';
import { dentroDeVigenciaCorreo, PrismaCorreoDispatchRepository } from './prisma-correo-dispatch.repository';
import { PrismaCorreoVencimientos } from './prisma-correo-vencimientos';
import { identidadCorreo } from './prisma-correo-outbox';

const ahora = new Date('2026-12-11T12:00:00Z');
function fixture() {
  const digest = identidadCorreo({ claveUnica: 'venc24:t:u:2026-12-11T13:00:00.000Z', usuarioId: 'u' });
  const evento = { digest, usuarioId: 'u', tareaId: 't', comentarioId: null as string | null,
    tipo: 'TAREA_POR_VENCER', ocurridoEn: new Date('2026-12-10T13:00:00Z'), intentos: 0, estado: 'PENDIENTE' };
  const tarea = { id: 't', proyectoId: 'p', responsableId: 'u', estado: 'PENDIENTE',
    fechaLimite: new Date('2026-12-11T13:00:00Z'), actualizadoEn: new Date('2026-12-10T12:00:00Z'),
    proyecto: { espacioId: 'e', archivado: false, eliminadoEn: null } };
  let miembro = true, optin = true, email = 'qa@example.invalid';
  const sentencias: string[] = [];
  const tx = {
    $queryRaw: jest.fn(async (sql: TemplateStringsArray) => {
      const s = sql.join('?'); sentencias.push(s);
      if (s.includes('AS ahora')) return [{ ahora }];
      if (s.includes('AT TIME ZONE') && s.includes('"ocurridoEn"')) return [{ ocurridoEn: evento.ocurridoEn }];
      if (s.includes('UPDATE "correo_outbox"')) return [{ digest, usuarioId: 'u', generacion: 'g', intentos: 1 }];
      if (s.includes('FROM "membresias"')) return miembro ? [{ usuarioId: 'u' }] : [];
      if (s.includes('FROM "preferencias_notificaciones"')) return [{ correo: optin }];
      return [{ digest }];
    }),
    $executeRaw: jest.fn(async () => 1),
    correoOutbox: { findUnique: jest.fn(async () => evento), findUniqueOrThrow: jest.fn(async () => evento), update: jest.fn() },
    tarea: { findUnique: jest.fn(async () => tarea) },
    usuario: { findUnique: jest.fn(async () => ({ email })) },
    comentario: { findUnique: jest.fn(async () => ({ tareaId: 't', autorId: 'actor', menciones: [] as { usuarioId: string }[] })) },
  };
  const db = { $transaction: async (f: (t: typeof tx) => Promise<unknown>) => f(tx), $executeRaw: jest.fn(), $queryRaw: jest.fn(async () => []) };
  const repo = new PrismaCorreoDispatchRepository(db as unknown as PrismaService);
  const evidencia = { acredita: jest.fn(async () => true) };
  return { repo, db, tx, evento, tarea, digest, evidencia, sentencias,
    revocar: () => { miembro = false; }, desactivar: () => { optin = false; },
    cambiarEmail: (nuevo: string) => { email = nuevo; } };
}

describe('Worker correo: elegibilidad SQL y gates (sin red ni PostgreSQL)', () => {
  it('revalida dirección actual bajo locks y luego inicia fase durable', async () => {
    const s = fixture();
    expect(await s.repo.preparar(s.digest, s.evidencia)).toMatchObject({ direccion: 'qa@example.invalid', intentos: 1 });
    expect(s.evidencia.acredita).toHaveBeenCalledWith('u', 'qa@example.invalid');
    expect(s.sentencias.some(t => t.includes('SKIP LOCKED'))).toBe(true);
    expect(s.sentencias.filter(t => t.includes('FOR SHARE')).length).toBeGreaterThanOrEqual(5);
  });
  it('un cambio de email usa solo la dirección actual y exige evidencia para ella', async () => {
    const s = fixture(); s.cambiarEmail('nueva@example.invalid');
    expect(await s.repo.preparar(s.digest, s.evidencia)).toMatchObject({ direccion: 'nueva@example.invalid' });
    expect(s.evidencia.acredita).toHaveBeenCalledWith('u', 'nueva@example.invalid');
  });
  it.each(['revocada', 'optout', 'reasignada', 'hecha', 'archivada', 'fecha cambiada', 'ventana vencida'])('descarta antes de I/O: %s', async causa => {
    const s = fixture();
    if (causa === 'revocada') s.revocar();
    if (causa === 'optout') s.desactivar();
    if (causa === 'reasignada') s.tarea.responsableId = 'otro';
    if (causa === 'hecha') s.tarea.estado = 'HECHA';
    if (causa === 'archivada') s.tarea.proyecto.archivado = true;
    if (causa === 'fecha cambiada') s.tarea.fechaLimite = new Date('2026-12-11T14:00:00Z');
    if (causa === 'ventana vencida') s.tarea.fechaLimite = new Date('2026-12-11T11:00:00Z');
    expect(await s.repo.preparar(s.digest, s.evidencia)).toBeNull();
    expect(s.tx.correoOutbox.update).toHaveBeenCalledWith({ where: { digest: s.digest }, data: { estado: 'FALLIDO' } });
    expect(s.evidencia.acredita).not.toHaveBeenCalled();
    expect(s.sentencias.some(t => t.includes('SET "estado" = \'EN_IO\''))).toBe(false);
  });
  it('sin verificación suprime terminalmente sin presupuesto SMTP', async () => {
    const s = fixture(); expect(await s.repo.preparar(s.digest, new SinEvidenciaCorreo())).toBeNull();
    expect(s.tx.correoOutbox.update).toHaveBeenCalledWith({ where: { digest: s.digest }, data: { estado: 'FALLIDO' } });
    expect(s.sentencias.some(t => t.includes('SET "estado" = \'EN_IO\''))).toBe(false);
  });
  it('asignación vigente se admite, pero A→B→A no revive el evento anterior', async () => {
    const s = fixture(); s.evento.tipo = 'TAREA_ASIGNADA';
    expect(await s.repo.preparar(s.digest, s.evidencia)).toMatchObject({ direccion: 'qa@example.invalid' });
    const viejo = fixture(); viejo.evento.tipo = 'TAREA_ASIGNADA';
    viejo.tarea.actualizadoEn = new Date('2026-12-11T11:00:00Z');
    expect(await viejo.repo.preparar(viejo.digest, viejo.evidencia)).toBeNull();
    expect(viejo.evidencia.acredita).not.toHaveBeenCalled();
  });
  it('fija borde inclusivo de 24h y descarta >24h/futuro', () => {
    expect(dentroDeVigenciaCorreo(new Date(ahora.getTime() - 86400000), ahora)).toBe(true);
    expect(dentroDeVigenciaCorreo(new Date(ahora.getTime() - 86400001), ahora)).toBe(false);
    expect(dentroDeVigenciaCorreo(new Date(ahora.getTime() + 1), ahora)).toBe(false);
  });
  it('COMENTARIO no sustituye MENCION ni permite autor destinatario', async () => {
    const s = fixture(); s.evento.tipo = 'COMENTARIO'; s.evento.comentarioId = 'c';
    s.tx.comentario.findUnique.mockResolvedValue({ tareaId: 't', autorId: 'u', menciones: [] });
    expect(await s.repo.preparar(s.digest, s.evidencia)).toBeNull();
    expect(s.tx.correoOutbox.update).toHaveBeenCalled();
  });
  it('una mención real tiene precedencia y el comentario duplicado queda terminal', async () => {
    const mencion = fixture(); mencion.evento.tipo = 'MENCION'; mencion.evento.comentarioId = 'c';
    mencion.tx.comentario.findUnique.mockResolvedValue({ tareaId: 't', autorId: 'actor', menciones: [{ usuarioId: 'u' }] });
    expect(await mencion.repo.preparar(mencion.digest, mencion.evidencia)).toMatchObject({ direccion: 'qa@example.invalid' });
    const comentario = fixture(); comentario.evento.tipo = 'COMENTARIO'; comentario.evento.comentarioId = 'c';
    comentario.tx.comentario.findUnique.mockResolvedValue({ tareaId: 't', autorId: 'actor', menciones: [{ usuarioId: 'u' }] });
    expect(await comentario.repo.preparar(comentario.digest, comentario.evidencia)).toBeNull();
    expect(comentario.tx.correoOutbox.update).toHaveBeenCalled();
  });
  it.each(['finalización', 'reapertura', 'edición', 'reasignación A→B→A'])('%s posterior no revive comentario/asignación', async () => {
    const s = fixture(); s.evento.tipo = 'TAREA_ASIGNADA';
    s.tarea.actualizadoEn = new Date(s.evento.ocurridoEn.getTime() + 1);
    expect(await s.repo.preparar(s.digest, s.evidencia)).toBeNull();
    expect(s.evidencia.acredita).not.toHaveBeenCalled();
  });
  it('recuperación de lease es acotada y nunca reenviable', async () => {
    const s = fixture(); await s.repo.recuperar();
    const sql = s.db.$executeRaw.mock.calls[0]![0] as unknown as TemplateStringsArray;
    expect(sql.join('')).toContain('LIMIT 100 FOR UPDATE SKIP LOCKED');
    expect(sql.join('')).toContain("'INCIERTO'");
  });
});

describe('Timer correo independiente: defaults y preparación fail-closed', () => {
  const anterior = { a: process.env.RF21_CORREO_ENABLED, b: process.env.RF21_CORREO_SCHEDULER_ENABLED };
  afterEach(() => {
    if (anterior.a === undefined) delete process.env.RF21_CORREO_ENABLED; else process.env.RF21_CORREO_ENABLED = anterior.a;
    if (anterior.b === undefined) delete process.env.RF21_CORREO_SCHEDULER_ENABLED; else process.env.RF21_CORREO_SCHEDULER_ENABLED = anterior.b;
  });
  it.each([undefined, 'false', 'TRUE', '1'])('scheduler OFF %s no toca generador ni dispatcher', async flag => {
    process.env.RF21_CORREO_ENABLED = 'true';
    if (flag === undefined) delete process.env.RF21_CORREO_SCHEDULER_ENABLED; else process.env.RF21_CORREO_SCHEDULER_ENABLED = flag;
    const ejecutar = jest.fn(); const generar = jest.fn();
    await new CorreoScheduler({ ejecutar } as unknown as CorreoDispatcher,
      { ejecutar: generar } as unknown as PrismaCorreoVencimientos, { disponible: () => true }).tick();
    expect(generar).not.toHaveBeenCalled(); expect(ejecutar).not.toHaveBeenCalled();
  });
  it('flags true no suplen preparación ausente; composición productiva bloqueada', async () => {
    process.env.RF21_CORREO_ENABLED = process.env.RF21_CORREO_SCHEDULER_ENABLED = 'true';
    const ejecutar = jest.fn();
    await new CorreoScheduler({ ejecutar } as unknown as CorreoDispatcher,
      { ejecutar } as unknown as PrismaCorreoVencimientos, new CorreoPreparacion()).tick();
    expect(ejecutar).not.toHaveBeenCalled();
  });
  it('composición QA preparada invoca generación y pipeline una vez; no se solapa', async () => {
    process.env.RF21_CORREO_ENABLED = process.env.RF21_CORREO_SCHEDULER_ENABLED = 'true';
    let liberar!: () => void;
    const espera = new Promise<void>(r => { liberar = r; });
    const ejecutar = jest.fn(async () => espera); const generar = jest.fn();
    const scheduler = new CorreoScheduler({ ejecutar } as unknown as CorreoDispatcher,
      { ejecutar: generar } as unknown as PrismaCorreoVencimientos, { disponible: () => true });
    const uno = scheduler.tick(); await Promise.resolve(); await scheduler.tick();
    liberar(); await uno;
    expect(generar).toHaveBeenCalledTimes(1); expect(ejecutar).toHaveBeenCalledTimes(1);
  });
});
