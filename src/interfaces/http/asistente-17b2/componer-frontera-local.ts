import type { Request, Response } from 'express';
import type { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import type { IdentidadAsistente, AccesoResumenProyecto } from '../../../dominio/puertos/resumen-proyecto-asistente.port';
import type { LimitesConsumoLocal } from '../../../aplicacion/asistente/politica-local-consumo';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import { PrismaCuotaReservas } from '../../../infraestructura/repositorios/prisma-cuota-reservas';
import { PrismaConsultaDurable } from '../../../infraestructura/repositorios/prisma-consulta-durable';
import { huellaAccesoProyecto } from '../../../infraestructura/repositorios/huella-acceso-proyecto';
import { componerAsistente17A } from '../../../infraestructura/repositorios/componer-asistente-17a';
import { FronteraAsistente17B2 } from './frontera-17b2';
import { ProveedorLocalResponses, type ConfigProveedorLocal } from '../../../infraestructura/ia/proveedor-local-responses';

/** Arnés interno explícito: NO importado por B1/AppModule/bootstrap. Transporte solo inyectado.
 * Crea cuota/proveedor por request, conserva guards/admisión17C/17A y permisos originales.
 */
export function componerFronteraLocal(deps: {
  prisma: PrismaService; identidad(token: string): IdentidadAsistente;
  acceso: AccesoResumenProyecto; limites: LimitesConsumoLocal;
  proveedor: Pick<ConfigProveedorLocal, 'frontera' | 'modelo' | 'medirEntradaExacta'>;
}) {
  return { consultar(req: Request, res: Response, proyectoId: string, body: unknown) {
    const cuota = new PrismaPresupuestoLocal(deps.prisma, deps.limites, undefined, 'CUOTA_EXTERNA');
    const frontera = new FronteraAsistente17B2({ identidad: deps.identidad, acceso: deps.acceso, cuota,
      reservaLocal: new PrismaCuotaReservas(deps.prisma, deps.limites.consultasDia),
      durable: new PrismaConsultaDurable(deps.prisma),
      huellaAcceso:(p,u,e)=>huellaAccesoProyecto(deps.prisma,p,u,e),
      verificarConsentimiento: async () => undefined, // Transporte local explícito, nunca proveedor externo.
      crear: (identidad, contexto, deadlineTotalMs) => ({ ejecutar: async pregunta => {
         let input = 0; let output = 0; let confirmada = false;
         await cuota.reservar(contexto.usuarioId);
         try {
          const proveedor = new ProveedorLocalResponses({ ...deps.proveedor,
            frontera: { enviar: peticion => {
              cuota.marcarEnvio(); return deps.proveedor.frontera.enviar(peticion);
            } },
            proyectoId: contexto.proyectoId, deadlineMs: deadlineTotalMs,
            maxInputTokens: deps.limites.inputPorLlamada, maxOutputTokens: deps.limites.outputPorLlamada,
            registrarUso: uso => { input += uso.input; output += uso.output; } });
          const resultado = await componerAsistente17A(deps.prisma, identidad, deps.acceso,
            contexto, proveedor, { maxIteraciones: 3, deadlineTotalMs }).ejecutar(pregunta);
          confirmada = resultado.ok;
          return resultado;
        } finally {
          // Nada se devuelve al cliente antes de confirmar la finalización; fallo BD => 503.
          await cuota.finalizar(confirmada ? { estado: 'FINALIZADA', input, output } : { estado: 'INCIERTA' });
        }
      } }),
    });
    return frontera.consultar(req, res, proyectoId, body);
  } };
}
