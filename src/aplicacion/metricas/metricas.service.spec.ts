import { MetricasService } from './metricas.service';
import type { MetricasRepository } from '../../dominio/puertos/metricas.repository';

describe('RF22/31 misma instantánea sintética, no llamadas IA ni coherencia entre requests', () => {
  const corte = new Date(2026, 11, 11, 12);
  const ayer = new Date(2026, 11, 10);
  function preparar() {
    const instantanea = {
      proyecto: { id: 'qa', nombre: 'Sintético' }, calculadoEn: corte,
      contables: [
        { estado: 'HECHA' as const, fechaLimite: ayer },
        { estado: 'PENDIENTE' as const, fechaLimite: ayer },
        { estado: 'EN_CURSO' as const, fechaLimite: corte },
      ],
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

  it.each(['obtener', 'obtenerResumenIdentificado', 'obtenerResumenAsistente'] as const)('%s no convierte denegación en ceros', async metodo => {
    const { servicio, leer } = preparar();
    leer.mockResolvedValue(null);
    await expect(servicio[metodo]('qa', 'ajeno')).rejects.toMatchObject({ status: 404 });
    expect(leer).toHaveBeenCalledTimes(1);
  });
});
