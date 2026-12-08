import { MinimizacionGroq, redactarPreguntaGroq } from './minimizacion-groq';
import { renderRespuesta17A } from '../../aplicacion/asistente/render-respuesta-17a';
describe('Minimización allowlist solo copia proveedor; backend factual intacto', () => {
  const ahora = '2026-12-07T00:00:00.000Z';
  test('sin nombres/IDs/títulos originales; conserva filas, métricas, fechas y referencias', () => {
    const min = new MinimizacionGroq('proyecto-privado');
    const original = { proyectoId: 'proyecto-privado', calculadoEn: ahora, metricas: { proyectoId: 'proyecto-privado',
      calculadoEn: ahora, total: 10, hechas: 2, pendientes: 5, enCurso: 3, trabajoPendiente: 8, vencidas: 3, progreso: 20,
      ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } }, fechas: { fechaInicio: null, fechaFin: ahora },
      miembros: [{ id: 'id-privado', nombre: 'Nombre Privado' }] };
    const p = min.resultado('obtener_resumen_proyecto', original) as typeof original;
    expect(p.metricas.progreso).toBe(20); expect(p.metricas.proyectoId).toBe('proyecto:actual'); expect(p.miembros).toHaveLength(1);
    expect(JSON.stringify(p)).not.toMatch(/proyecto-privado|Nombre Privado|id-privado/);
    expect(original.miembros[0]!.nombre).toBe('Nombre Privado');
    const tarea = { datos: [{ id: 'tarea-id', titulo: 'Título con correo@privado.test', proyectoId: 'proyecto-privado',
      tareaPadreId: 'padre-privado', responsable: original.miembros[0], estado: 'PENDIENTE', prioridad: 'ALTA', fechaLimite: ahora, vencida: true }],
      meta: { pagina: 1, tamanoPagina: 20, total: 1, totalPaginas: 1 } };
    const pt = min.resultado('listar_tareas', tarea) as typeof tarea;
    expect(pt.datos[0]!.responsable?.id).toBe(p.miembros[0]!.id); expect(pt.meta).toEqual(tarea.meta);
    expect(pt.datos[0]!.vencida).toBe(true); expect(JSON.stringify(pt)).not.toMatch(/tarea-id|padre-privado|Título|correo@/);
    expect(min.argumentos('listar_tareas', { proyectoId: 'proyecto:actual', responsableId: p.miembros[0]!.id })).toEqual({ proyectoId: 'proyecto-privado', responsableId: 'id-privado' });
    const refs = [{ resultado: 0, ruta: ['metricas', 'progreso'] }];
    expect(renderRespuesta17A(refs, [{ nombre: 'obtener_resumen_proyecto', datos: original }])).toContain(': 20');
    expect(min.pregunta('Carga de Nombre Privado')).toBe('Carga de [PERSONA OMITIDA]');
  });
  test('carga conserva categorías y pendientes; estimación nunca disponible', () => {
    const min = new MinimizacionGroq('p'); const carga = { calculadoEn: ahora, personas: [{ miembro: { id: 'u', nombre: 'Persona' }, countsPendientes: 2, vencidas: 1 }],
      categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 1, vencidas: 0 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] };
    const p = min.resultado('carga_por_persona', carga) as typeof carga;
    expect(p.categorias).toEqual(carga.categorias); expect(p.personas[0]!.countsPendientes).toBe(2); expect(p.personas[0]!.miembro.nombre).toBe('persona:1');
    expect(min.resultado('estimar_termino', { proyectoId: 'p', calculadoEn: ahora, tareasRestantes: 2,
      estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } })).toMatchObject({ estimacion: { disponible: false } });
    expect(() => min.resultado('estimar_termino', { proyectoId: 'p', calculadoEn: ahora, tareasRestantes: 2, estimacion: { disponible: true } })).toThrow();
  });
  test('extra fields/PII fuera de contrato, proyecto ajeno o responsable no emitido fallan', () => {
    const m = new MinimizacionGroq('p');
    expect(() => m.resultado('estimar_termino', { email: 'privado', proyectoId: 'p' })).toThrow();
    expect(() => m.resultado('estimar_termino', { proyectoId: 'ajeno', calculadoEn: ahora, tareasRestantes: 2,
      estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } })).toThrow();
    expect(() => m.argumentos('listar_tareas', { proyectoId: 'proyecto:actual', responsableId: 'id-privado' })).toThrow();
  });
  test.each(['gsk_sintetico0123456789', 'sk-sintetico0123456789', 'Bearer ficticio', 'password=secreto-falso',
    'api_key: secreto-falso', 'eyJabc.def.ghi', '-----BEGIN PRIVATE KEY-----\nficticio\n-----END PRIVATE KEY-----', 'persona@example.test'])('redacta patrón sin enviar original %s', s => {
    expect(redactarPreguntaGroq(`Consulta ${s}`)).not.toContain(s);
  });
  test('no promete anonimizar semántica/nombres desconocidos del texto libre', () => {
    expect(redactarPreguntaGroq('¿Qué hace Alicia?')).toContain('Alicia');
  });
});
