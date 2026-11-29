import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esDetalleAdjunto } from '../../dominio/historial/detalle';

describe('historial ADJUNTO: dominio e inspección SQL offline, NO PostgreSQL', () => {
  const sql = readFileSync(join(process.cwd(), 'prisma/migrations/20261128210000_historial_adjuntos_offline/migration.sql'), 'utf8');
  it('mantiene tres CHECK fail-closed, legacy, actor/version y validador general', () => {
    expect(sql.match(/IS NULL OR COALESCE\(\(/g)).toHaveLength(3);
    expect(sql.match(/\), false\)\);/g)).toHaveLength(3);
    for (const rule of ['"versionHistorial" = 1', '"actorTipo" IN (\'USUARIO\',\'SISTEMA\')',
      '"usuarioId" IS NULL', 'historial_detalle_valido(accion, detalle)',
      '"entidadId" = "tareaId"', '"proyectoId" = "proyectoOrigenId"',
      '"proyectoOrigenId" IS NULL AND "proyectoDestinoId" IS NULL',
      "jsonb_typeof(d->'bytes') IS DISTINCT FROM 'number'", 'ELSE false END, false)']) expect(sql).toContain(rule);
    expect(sql).not.toMatch(/UPDATE |DELETE FROM|EventoFinalizacionTarea/);
  });
  it.each(['ADJUNTO_LISTO','ADJUNTO_ELIMINACION_SOLICITADA','ADJUNTO_ELIMINADO_FISICAMENTE'])(
    '%s acepta exclusivamente identidad real', action => {
      expect(esDetalleAdjunto(action, {adjuntoId:'metadata-real'}, 'metadata-real')).toBe(true);
      expect(esDetalleAdjunto(action, {adjuntoId:'reservation'}, 'metadata-real')).toBe(false);
      expect(esDetalleAdjunto(action, {adjuntoId:'metadata-real', reservaId:'reservation'}, 'metadata-real')).toBe(false);
    });
  it('aceptado exige claves, tipos y rangos exactos', () => {
    const d = {adjuntoId:'metadata-real', mimeType:'application/pdf', bytes:123};
    expect(esDetalleAdjunto('ADJUNTO_ACEPTADO', d, 'metadata-real')).toBe(true);
    for (const delta of [{bytes:null},{bytes:'123'},{bytes:0},{bytes:1.5},{bytes:5242881},
      {mimeType:null},{mimeType:'text/plain'},{adjuntoId:null},{reservaId:'r'}]) {
      expect(esDetalleAdjunto('ADJUNTO_ACEPTADO', {...d,...delta}, 'metadata-real')).toBe(false);
    }
    for (const value of [null,{},[],{adjuntoId:'metadata-real'}]) expect(esDetalleAdjunto('ADJUNTO_ACEPTADO',value,'metadata-real')).toBe(false);
    for (const action of [null,'CREADO','ADJUNTO_INVENTADO']) expect(esDetalleAdjunto(action,d,'metadata-real')).toBe(false);
  });
});
