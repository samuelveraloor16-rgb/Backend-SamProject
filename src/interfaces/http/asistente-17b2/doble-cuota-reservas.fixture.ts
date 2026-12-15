import type { Prisma } from '@prisma/client';

/** Doble SQL estricto del ledger; no sustituye las pruebas de carreras PostgreSQL. */
export class DobleCuotaReservas {
  private readonly filas = new Map<string, { usuario: string; estado: string }>();
  constructor(private readonly leer: () => number, private readonly escribir: (n: number) => void) {}
  query(q: Prisma.Sql): unknown[] | undefined {
    const s = q.sql;
    if (s.includes('WITH reloj AS MATERIALIZED (SELECT clock_timestamp() AS instante)') && s.includes('SELECT instante,'))
      return [{ instante: new Date('2026-12-10T12:00:00Z'), dia: '2026-12-10' }];
    if (s.includes('UPDATE "cuotas_asistente_reservas"') && s.includes('RETURNING')) return [];
    if (s.includes('FROM "cuotas_asistente_reservas"') && s.includes('AS expirada')) {
      const [id, usuario] = q.values as string[];
      const f = this.filas.get(id!);
      return f && f.usuario === usuario ? [{ estado: f.estado, dia: '2026-12-10', expirada: false }] : [];
    }
    if (s.includes('SELECT "consumidas" FROM')) return [{ consumidas: this.leer() }];
    if (s.includes('INSERT INTO "cuotas_asistente_diarias"')) {
      const admitida = this.leer() < 10;
      if (admitida) this.escribir(this.leer() + 1);
      return [{ admitida, retryAfterSegundos: 10 }];
    }
    return undefined;
  }
  execute(q: Prisma.Sql): number | undefined {
    const s = q.sql;
    if (s.includes('INSERT INTO "cuotas_asistente_reservas"')) {
      const [id, usuario] = q.values as string[];
      if (this.filas.has(id!)) throw new Error('DOBLE_RESERVA_DUPLICADA');
      this.filas.set(id!, { usuario: usuario!, estado: 'RESERVADA' }); return 1;
    }
    if (s.includes('UPDATE "cuotas_asistente_reservas"')) {
      const [id, usuario] = q.values as string[]; const f = this.filas.get(id!);
      if (!f || f.usuario !== usuario || f.estado !== 'RESERVADA') return 0;
      f.estado = s.includes("'CONFIRMADA'") ? 'CONFIRMADA' : 'LIBERADA'; return 1;
    }
    if (s.includes('DELETE FROM "cuotas_asistente_diarias"')) { this.escribir(0); return 1; }
    if (s.includes('UPDATE "cuotas_asistente_diarias" SET "consumidas"="consumidas"-')) {
      this.escribir(this.leer() - Number(q.values[0])); return 1;
    }
    return undefined;
  }
}
