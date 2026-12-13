import { MetricasService } from './metricas.service';
import type { MetricasRepository } from '../../dominio/puertos/metricas.repository';
import type { TareaContable } from '../../dominio/metricas/progreso';

describe('RF22/31 misma instantánea sintética, no llamadas IA ni coherencia entre requests', () => {
  const corte = new Date(2026, 11, 11, 12);
  const ayer = new Date(2026, 11, 10);
  function preparar() {
    const contables: TareaContable[] = [
      { estado: 'HECHA', fechaLimite: ayer },
      { estado: 'PENDIENTE', fechaLimite: ayer },
      { estado: 'EN_CURSO', fechaLimite: corte },
    ];
    const instantanea = {
      proyecto: { id: 'qa', nombre: 'Sintético' }, calculadoEn: corte,
      contables,
      fisicos: { tareasPrincipales: 3, subtareas: 0 },
      resumenProyecto: { espacioId: 'qa-espacio', fechas: { fechaInicio: null, fechaFin: null }, miembros: [] },
      historial: { desde: ayer, coberturaAcreditada: false, evidencia: null, grupos: [] as { inicio: Date; finalizaciones: number }[] },
    };
    const leer = jest.fn<ReturnType<MetricasRepository['leerInstantaneaVisible']>, Parameters<MetricasRepository['leerInstantaneaVisible']>>()
      .mockResolvedValue(instantanea);
    return { instantanea, leer, servicio: new MetricasService({ leerInstantaneaVisible: leer }) };
  }

  it('tres proyecciones copian exactamente corte, población y cifras; una lectura por proyección', async () => {
    const { servicio, leer, instantanea } = preparar();
    const antes = JSON.stringify(instantanea);
    const bare = await servicio.obtener('qa', 'usuario');
    const identificado = await servicio.obtenerResumenIdentificado('qa', 'usuario');
    const resumen = await servicio.obtenerResumenAsistente('qa', 'usuario');
    expect(bare).toEqual({ proyectoId: 'qa', calculadoEn: corte, total: 3, hechas: 1, pendientes: 1,
      enCurso: 1, trabajoPendiente: 2, vencidas: 1, progreso: 33.3,
      tareasPrincipales: 3, subtareas: 0,
      ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
    expect(identificado.metricas).toEqual(bare);
    expect(resumen.metricas).toEqual(bare);
    expect(leer.mock.calls).toEqual([['qa', 'usuario'], ['qa', 'usuario'], ['qa', 'usuario', 'RESUMEN_ASISTENTE']]);
    expect(JSON.stringify(instantanea)).toBe(antes);
  });

  it('eventos abundantes y frontera antigua no publican ritmo sin acreditación', async () => {
    const { servicio, instantanea } = preparar();
    instantanea.historial.desde = new Date('2020-01-01T00:00:00Z');
    instantanea.historial.grupos.push({ inicio: new Date('2026-11-30T00:00:00Z'), finalizaciones: 100 });
    const resultado = await servicio.obtener('qa', 'usuario');
    expect(resultado.ritmo).toEqual({ disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' });
  });

  it('§11 v1.8.2: principales físicas incluyen al padre con hijas; subtareas son todas las hijas; total sigue hojas y no es su suma', async () => {
    const { servicio, leer, instantanea } = preparar();
    // Padre con 2 hijas + una principal suelta. Población contable: 2 hijas + suelta = 3.
    instantanea.contables = [
      { estado: 'HECHA', fechaLimite: ayer },
      { estado: 'PENDIENTE', fechaLimite: ayer },
      { estado: 'PENDIENTE', fechaLimite: null },
    ];
    instantanea.fisicos = { tareasPrincipales: 2, subtareas: 2 };
    const bare = await servicio.obtener('qa', 'usuario');
    const identificado = await servicio.obtenerResumenIdentificado('qa', 'usuario');
    const resumen = await servicio.obtenerResumenAsistente('qa', 'usuario');
    for (const m of [bare, identificado.metricas, resumen.metricas]) {
      expect(m).toEqual(bare);
      expect(m).toMatchObject({ total: 3, hechas: 1, pendientes: 2, enCurso: 0, trabajoPendiente: 2,
        progreso: 33.3, tareasPrincipales: 2, subtareas: 2 });
      // Invariante anterior deprecada: principales físicas + subtareas ≠ total contable.
      expect(m.tareasPrincipales + m.subtareas).toBe(4);
      expect(m.tareasPrincipales + m.subtareas).not.toBe(m.total);
      expect(m.calculadoEn).toEqual(corte);
      expect(m.ritmo).toEqual({ disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' });
    }
    expect(leer).toHaveBeenCalledTimes(3); // una lectura por proyección; una sola instantánea/corte
  });

  it('vacíos y solo subtareas conservan conteos físicos sin inventar principales', async () => {
    const { servicio, instantanea } = preparar();
    instantanea.contables = [];
    instantanea.fisicos = { tareasPrincipales: 0, subtareas: 0 };
    expect(await servicio.obtener('qa', 'usuario')).toMatchObject({ total: 0, progreso: 0, tareasPrincipales: 0, subtareas: 0 });
    instantanea.contables = [{ estado: 'PENDIENTE', fechaLimite: null }];
    instantanea.fisicos = { tareasPrincipales: 0, subtareas: 1 };
    expect(await servicio.obtener('qa', 'usuario')).toMatchObject({ total: 1, progreso: 0, tareasPrincipales: 0, subtareas: 1 });
  });

  it.each(['obtener', 'obtenerResumenIdentificado', 'obtenerResumenAsistente'] as const)('%s no convierte denegación en ceros', async metodo => {
    const { servicio, leer } = preparar();
    leer.mockResolvedValue(null);
    await expect(servicio[metodo]('qa', 'ajeno')).rejects.toMatchObject({ status: 404 });
    expect(leer).toHaveBeenCalledTimes(1);
  });
});
