import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sql = readFileSync(resolve(__dirname, '../../..',
  'prisma/migrations/20261127203000_adjuntos_bloque2b_offline/migration.sql'), 'utf8');
type Row = { id: string; reservaId?: string | null };
type Reservation = { id: string; tareaId: string; actorId: string; espacioId: string;
  clave: string; generacion: number; estado: string; liberadoEn: null | string };
type Order = Pick<Reservation, 'clave' | 'generacion' | 'espacioId' | 'tareaId'> & { reservaId: string };
const r: Reservation = { id:'reservation', tareaId:'task', actorId:'actor', espacioId:'workspace',
  clave:'private-key', generacion:2, estado:'CUARENTENA', liberadoEn:null };
const order: Order = { reservaId:r.id, clave:r.clave, generacion:r.generacion, espacioId:r.espacioId, tareaId:r.tareaId };

// Specification double ONLY. Does not interpret/execute PL/pgSQL or prove PG semantics.
function rejects(table: string, old: Row, row: Reservation, orders: Order[]): boolean {
  const linked = (table==='adjuntos' && row.id===old.reservaId)
    || (table==='tareas' && row.tareaId===old.id)
    || (table==='proyectos' && old.id==='project' && row.tareaId==='task')
    || (table==='usuarios' && row.actorId===old.id)
    || (table==='espacios_de_trabajo' && row.espacioId===old.id);
  return linked && row.liberadoEn===null && (row.estado!=='ELIMINACION_PENDIENTE' || !orders.some(o =>
    o.reservaId===row.id && o.clave===row.clave && o.generacion===row.generacion
    && o.espacioId===row.espacioId && o.tareaId===row.tareaId));
}

describe('capture guard: offline SQL inspection + specification double, NOT PostgreSQL', () => {
  it('SQL links metadata by nullable reservaId safely for every OLD record type; retains all guards', () => {
    const fn=sql.slice(sql.indexOf('CREATE FUNCTION exigir_captura_adjuntos'), sql.indexOf('CREATE TRIGGER captura_adjuntos_tarea'));
    expect(fn).toContain("TG_TABLE_NAME='adjuntos' AND r.id=to_jsonb(OLD)->>'reservaId'");
    expect(fn).not.toMatch(/OLD\."?reservaId"?/);
    expect(fn).not.toContain("TG_TABLE_NAME='adjuntos' AND r.id=OLD.id");
    for (const guard of ['r."liberadoEn" IS NULL', "r.estado <> 'ELIMINACION_PENDIENTE'", 'o."reservaId"=r.id',
      'o.clave=r.clave', 'o.generacion=r.generacion', 'o."espacioId"=r."espacioId"', 'o."tareaId"=r."tareaId"',
      "ERRCODE='23514'"]) expect(fn).toContain(guard);
    expect(sql).toContain('captura_adjuntos_metadata BEFORE DELETE ON adjuntos');
  });
  it('different metadata/reservation IDs reject before capture; only exact durable order allows deletion', () => {
    const old={id:'metadata-different',reservaId:r.id};
    expect(old.id).not.toBe(r.id);
    expect(rejects('adjuntos',old,r,[])).toBe(true);
    expect(rejects('adjuntos',old,r,[order])).toBe(true);
    const captured={...r,estado:'ELIMINACION_PENDIENTE'};
    expect(rejects('adjuntos',old,captured,[])).toBe(true);
    for (const delta of [{reservaId:'wrong'}, {clave:'wrong'}, {generacion:1}, {espacioId:'wrong'}, {tareaId:'wrong'}]) {
      expect(rejects('adjuntos',old,captured,[{...order,...delta}])).toBe(true);
    }
    expect(rejects('adjuntos',old,captured,[order])).toBe(false);
  });
  it('legacy NULL never links an accidentally equal metadata ID', () => {
    expect(rejects('adjuntos',{id:r.id,reservaId:null},r,[])).toBe(false);
  });
  it.each([['tareas',r.tareaId],['proyectos','project'],['usuarios',r.actorId],['espacios_de_trabajo',r.espacioId]])(
    '%s branch works with OLD lacking reservaId (specification only)', (table,id) => {
      const old={id}; expect('reservaId' in old).toBe(false);
      expect(sql).toContain(`TG_TABLE_NAME='${table}'`);
      expect(rejects(table,old,r,[])).toBe(true);
      expect(rejects(table,old,{...r,estado:'ELIMINACION_PENDIENTE'},[order])).toBe(false);
    });
});
