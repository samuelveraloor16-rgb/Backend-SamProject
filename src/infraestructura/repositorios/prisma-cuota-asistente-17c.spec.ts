import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '@prisma/client';
import {
  BaseCuota17C, TransaccionCuota17C, PrismaCuotaAsistente17C,
  lockCuota17C, purgaCuotaSql17C, reservaCuotaSql17C,
} from './prisma-cuota-asistente-17c';
import { CuotaAgotada17C, CuotaIndisponible17C } from '../../dominio/puertos/cuota-asistente-17c.port';
import { AdmisionAsistente17C } from '../../aplicacion/asistente/admision-17c';
import type { PrismaService } from '../prisma/prisma.service';

/** DOBLE compartido: modela serialización y reloj, NO ejecuta/acredita SQL PostgreSQL. */
class BaseFalsa17C implements BaseCuota17C {
  now = Date.parse('2026-11-30T12:00:00Z');
  readonly contadores = new Map<string, number>();
  readonly queries: Prisma.Sql[] = [];
  calls = 0;
  fail: 'lock' | 'query' | 'commit' | undefined;
  rows: unknown = undefined;
  beforeLock?: () => Promise<void>;
  private cola: Promise<void> = Promise.resolve();

  async $transaction<T>(fn: (tx: TransaccionCuota17C) => Promise<T>): Promise<T> {
    this.calls++;
    const anterior = this.cola;
    let liberar!: () => void;
    this.cola = new Promise<void>(r => { liberar = r; });
    await anterior;
    try {
      if (this.beforeLock) await this.beforeLock();
      const tx: TransaccionCuota17C = {
        $executeRaw: async query => {
          this.queries.push(query);
          if (query === lockCuota17C && this.fail === 'lock') throw new Error('privado');
          if (query !== purgaCuotaSql17C) return 0;
          const cutoff = this.dia() - 1;
          let borradas = 0;
          for (const key of this.contadores.keys()) {
            if (Number(key.split('|')[1]) < cutoff) { this.contadores.delete(key); borradas++; }
          }
          return borradas;
        },
        $queryRaw: async <R>(query: Prisma.Sql): Promise<R> => {
          this.queries.push(query);
          if (this.fail === 'query') throw new Error('privado');
          if (this.rows !== undefined) return this.rows as R;
          const key = `${String(query.values[0])}|${this.dia()}`;
          const count = this.contadores.get(key) ?? 0;
          const admitida = count < 20;
          if (admitida) this.contadores.set(key, count + 1);
          return [{ admitida, retryAfterSegundos: Math.max(1, Math.ceil(((this.dia() + 1) * 86400000 - this.now) / 1000)) }] as R;
        },
      };
      const result = await fn(tx);
      if (this.fail === 'commit') throw new Error('commit incierto');
      return result;
    } finally { liberar(); }
  }
  dia() { return Math.floor(this.now / 86400000); }
  consumo(usuario = 'u', dia = this.dia()) { return this.contadores.get(`${usuario}|${dia}`) ?? 0; }
}

describe('17C cuota durable (solo dobles y estática)', () => {
  let db: BaseFalsa17C;
  let repo: PrismaCuotaAsistente17C;
  beforeEach(() => { db = new BaseFalsa17C(); repo = new PrismaCuotaAsistente17C(db); });

  it('20 reservas confirmadas y rechazo21 con RetryAfter BD', async () => {
    for (let n = 0; n < 20; n++) await repo.reservar('u');
    await expect(repo.reservar('u')).rejects.toMatchObject({ tipo: 'CUOTA_AGOTADA_17C', retryAfterSegundos: 43200 });
    expect(db.consumo()).toBe(20);
  });

  it('dos instancias con doble compartido admiten exactamente20 de80; no acredita concurrencia PG', async () => {
    const otra = new PrismaCuotaAsistente17C(db);
    const results = await Promise.allSettled(Array.from({ length: 80 }, (_, n) => (n % 2 ? repo : otra).reservar('u')));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(20);
    expect(results.filter(r => r.status === 'rejected' && r.reason instanceof CuotaAgotada17C)).toHaveLength(60);
    expect(db.consumo()).toBe(20);
  });

  it('otro usuario tiene su propia cuota; recrear instancia no reinicia', async () => {
    for (let n = 0; n < 20; n++) await repo.reservar('u');
    await expect(new PrismaCuotaAsistente17C(db).reservar('u')).rejects.toBeInstanceOf(CuotaAgotada17C);
    await repo.reservar('v');
    expect(db.consumo('v')).toBe(1);
  });

  it('fronteraUTC: ceil positivo antes de medianoche, nueva ventana sin resetear anterior', async () => {
    db.now = Date.parse('2026-11-30T23:59:59.999Z');
    const ayer = db.dia();
    for (let n = 0; n < 20; n++) await repo.reservar('u');
    await expect(repo.reservar('u')).rejects.toMatchObject({ retryAfterSegundos: 1 });
    db.now++;
    await repo.reservar('u');
    expect(db.consumo()).toBe(1);
    expect(db.consumo('u', ayer)).toBe(20);
  });

  it.each(['lock', 'query', 'commit'] as const)('%s falla cerrado sin reintentar ni exponer causa', async fail => {
    db.fail = fail;
    await expect(repo.reservar('u')).rejects.toEqual(new CuotaIndisponible17C());
    expect(db.calls).toBe(1);
    expect(db.consumo()).toBe(fail === 'commit' ? 1 : 0);
  });

  it.each([[], [{ admitida: false }], [{ admitida: false, retryAfterSegundos: 0 }],
    [{ admitida: false, retryAfterSegundos: 1.2 }], [{ admitida: false, retryAfterSegundos: 86401 }],
    [{ admitida: 'false', retryAfterSegundos: 1 }], [null], null, {},
    [{ admitida: false, retryAfterSegundos: 1 }, { admitida: false, retryAfterSegundos: 1 }]].map(rows => ({ rows })))(
    'resultado sin evidencia válida %# no se inventa429', async ({ rows }) => {
      db.rows = rows;
      await expect(repo.reservar('u')).rejects.toBeInstanceOf(CuotaIndisponible17C);
      expect(db.calls).toBe(1);
    });

  it('purga estricta retiene actual y anterior de todos los usuarios; repetible sin reset', async () => {
    const hoy = db.dia();
    for (const u of ['u', 'v']) for (const d of [hoy - 3, hoy - 2, hoy - 1, hoy]) db.contadores.set(`${u}|${d}`, 20);
    expect(await repo.purgarDiasAnterioresAAyer()).toBe(4);
    expect(await repo.purgarDiasAnterioresAAyer()).toBe(0);
    expect([...db.contadores.values()]).toEqual([20, 20, 20, 20]);
    await expect(repo.reservar('u')).rejects.toBeInstanceOf(CuotaAgotada17C);
  });

  it('espera de lock cruza dos días y purga: reloj se captura después, no resucita fila purgada', async () => {
    const viejo = db.dia();
    db.contadores.set(`u|${viejo}`, 20);
    db.beforeLock = async () => { db.now += 2 * 86400000; db.beforeLock = undefined; };
    const otra = new PrismaCuotaAsistente17C(db);
    const [borradas] = await Promise.all([repo.purgarDiasAnterioresAAyer(), otra.reservar('u')]);
    expect(borradas).toBe(1);
    expect(db.consumo('u', viejo)).toBe(0);
    expect(db.consumo()).toBe(1);
  });

  it('admisión anterior a frontera y purga posterior no borran ayer', async () => {
    db.now = Date.parse('2026-11-30T23:59:59.999Z');
    const ayer = db.dia();
    await repo.reservar('u');
    db.now++;
    await Promise.all([repo.purgarDiasAnterioresAAyer(), new PrismaCuotaAsistente17C(db).reservar('u')]);
    expect(db.consumo('u', ayer)).toBe(1);
    expect(db.consumo()).toBe(1);
  });

  it('purga falla cerrado, sin retry', async () => {
    db.fail = 'lock';
    await expect(repo.purgarDiasAnterioresAAyer()).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(db.calls).toBe(1);
  });

  it('rechazo con commit incierto NO se presenta como429', async () => {
    for (let n = 0; n < 20; n++) await repo.reservar('u');
    db.fail = 'commit';
    await expect(repo.reservar('u')).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(db.consumo()).toBe(20);
    expect(db.calls).toBe(21);
  });

  it('puerto raw acepta PrismaService vigente sin cliente regenerado (chequeo de tipos)', () => {
    const compatible = (prisma: PrismaService): BaseCuota17C => prisma;
    expect(typeof compatible).toBe('function'); // No instancia/conecta Prisma.
  });

  it('SQL parametrizado atomic upsert, reloj materializado UTC y lock primero', async () => {
    const actor = "u'); DROP TABLE usuarios; --";
    const sql = reservaCuotaSql17C(actor);
    expect(sql.values).toEqual([actor]);
    expect(sql.text).not.toContain(actor);
    expect(sql.text).toContain('$1');
    expect(sql.text).toMatch(/ON CONFLICT \("usuarioId", "diaUTC"\) DO UPDATE/);
    expect(sql.text).toMatch(/WHERE "cuotas_asistente_diarias"\."consumidas" < 20/);
    expect(sql.text).toContain('clock_timestamp()');
    expect(sql.text).toContain('AS MATERIALIZED');
    expect(sql.text).not.toMatch(/CURRENT_TIMESTAMP|now\(\)|DELETE|UPDATE "usuarios"/i);
    await repo.reservar('u');
    expect(db.queries.map(q => q.text).slice(0, 4)).toEqual([
      "SET LOCAL lock_timeout = '1000ms'", "SET LOCAL statement_timeout = '2000ms'",
      'SET LOCAL synchronous_commit = on', lockCuota17C.text,
    ]);
    expect(lockCuota17C.text).toContain('SHARE ROW EXCLUSIVE');
    await repo.purgarDiasAnterioresAAyer();
    expect(db.queries[8]).toBe(lockCuota17C);
    expect(db.queries[9]).toBe(purgaCuotaSql17C);
    expect(purgaCuotaSql17C.text).toContain('"diaUTC" < (reloj.instante AT TIME ZONE \'UTC\')::date - 1');
    expect(purgaCuotaSql17C.text).toContain('clock_timestamp()');
  });

  it('migración offline y schema: PK global, DATE, CHECK, FK restrict e índice de purga', () => {
    const migration = readFileSync(resolve('prisma/migrations/20261130180000_asistente_cuota_diaria_17c/migration.sql'), 'utf8');
    expect(migration).toContain('PRIMARY KEY ("usuarioId", "diaUTC")');
    expect(migration).toContain('"diaUTC" DATE NOT NULL');
    expect(migration).toContain('CHECK ("consumidas" BETWEEN 1 AND 20)');
    expect(migration).toContain('CHECK (isfinite("diaUTC"))');
    expect(migration).toContain('REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE RESTRICT');
    expect(migration).toContain('CREATE INDEX "cuota_asistente_retencion"');
    expect(migration).not.toMatch(/CASCADE|ALTER TABLE|DROP TABLE|proyectoId|espacioId/);
    const schema = readFileSync(resolve('prisma/schema.prisma'), 'utf8');
    const model = schema.split('model CuotaAsistenteDiaria {')[1]?.split('}')[0];
    expect(model).toContain('@@id([usuarioId, diaUTC])');
    expect(model).toContain('@db.Date');
    expect(model).not.toMatch(/pregunta|respuesta|proyectoId|espacioId/);
  });
});

describe('17C wrapper privado de admisión', () => {
  it.each(['body', 'JWT', 'proyecto', 'membresia', 'flag', 'throttler'])('precondición %s rechazada no consume', async tipo => {
    const cuota = { reservar: jest.fn() };
    const trabajo = jest.fn();
    const error = new Error(tipo);
    const wrapper = new AdmisionAsistente17C({ verificarActual: async () => { throw error; } }, cuota);
    await expect(wrapper.ejecutar(trabajo)).rejects.toBe(error);
    expect(cuota.reservar).not.toHaveBeenCalled();
    expect(trabajo).not.toHaveBeenCalled();
  });

  it('proyectos y espacios distintos comparten usuario servidor, no reciben clave de cuota cliente', async () => {
    const db = new BaseFalsa17C();
    const repo = new PrismaCuotaAsistente17C(db);
    for (let n = 0; n < 20; n++) {
      // El contexto de proyecto/espacio vive en las precondiciones, NO en repositorio/cuota.
      const contexto = { usuarioId: 'u', proyectoId: `p${n}`, espacioId: `e${n}` };
      const pre = { verificarActual: async () => contexto };
      await new AdmisionAsistente17C(pre, repo).ejecutar(async () => undefined);
    }
    const trabajo = jest.fn();
    await expect(new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: 'u' }) }, repo)
      .ejecutar(trabajo)).rejects.toBeInstanceOf(CuotaAgotada17C);
    expect(trabajo).not.toHaveBeenCalled();
    expect(db.contadores.size).toBe(1);
  });

  it.each(['proveedor no configurado', 'timeout', 'validacion17A', 'interno', 'revocacion', 'desconexion'])('fallo posterior %s conserva consumo sin proveedor real', async causa => {
    const db = new BaseFalsa17C();
    const wrapper = new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: 'u' }) }, new PrismaCuotaAsistente17C(db));
    const error = new Error(causa);
    await expect(wrapper.ejecutar(async () => {
      expect(db.consumo()).toBe(1); // Confirmado antes del trabajo.
      throw error;
    })).rejects.toBe(error);
    expect(db.consumo()).toBe(1);
    expect(db.calls).toBe(1);
  });

  it('commit incierto consume y nunca inicia trabajo ni reintenta', async () => {
    const db = new BaseFalsa17C(); db.fail = 'commit';
    const trabajo = jest.fn();
    const wrapper = new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: 'u' }) }, new PrismaCuotaAsistente17C(db));
    await expect(wrapper.ejecutar(trabajo)).rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(trabajo).not.toHaveBeenCalled();
    expect(db.consumo()).toBe(1);
    expect(db.calls).toBe(1);
  });

  it('espera confirmación de transacción antes del trabajo', async () => {
    let confirmar!: () => void;
    let committed = false;
    const cuota = { reservar: jest.fn(async () => { await new Promise<void>(r => { confirmar = r; }); committed = true; }) };
    const trabajo = jest.fn(async () => { expect(committed).toBe(true); return 'ok'; });
    const wrapper = new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: 'u' }) }, cuota);
    const pending = wrapper.ejecutar(trabajo);
    await Promise.resolve(); await Promise.resolve();
    expect(trabajo).not.toHaveBeenCalled();
    confirmar();
    await expect(pending).resolves.toBe('ok');
    expect(cuota.reservar).toHaveBeenCalledWith('u');
  });

  it('dos ejecuciones manuales idénticas consumen dos: no replay ni deduplicación', async () => {
    const db = new BaseFalsa17C();
    const wrapper = new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: 'u' }) }, new PrismaCuotaAsistente17C(db));
    const trabajo = jest.fn(async () => 'misma respuesta');
    await wrapper.ejecutar(trabajo);
    await wrapper.ejecutar(trabajo);
    expect(db.consumo()).toBe(2);
    expect(trabajo).toHaveBeenCalledTimes(2);
  });

  it('identidad vacía y dependencia desconocida son indisponibles, no429', async () => {
    const reservar = jest.fn(async () => { throw new Error('secret'); });
    const trabajo = jest.fn();
    await expect(new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: '' }) }, { reservar }).ejecutar(trabajo))
      .rejects.toBeInstanceOf(CuotaIndisponible17C);
    expect(reservar).not.toHaveBeenCalled();
    await expect(new AdmisionAsistente17C({ verificarActual: async () => ({ usuarioId: 'u' }) }, { reservar }).ejecutar(trabajo))
      .rejects.toEqual(new CuotaIndisponible17C());
    expect(trabajo).not.toHaveBeenCalled();
  });
});
