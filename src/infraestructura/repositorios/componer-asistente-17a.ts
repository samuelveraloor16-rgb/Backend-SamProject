import type { AccesoResumenProyecto, IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import type { PuertoProveedorIA } from '../../dominio/puertos/proveedor-ia-17a.port';
import { CapturaHerramientas17A } from '../../aplicacion/asistente/captura-herramientas-17a';
import { Guarda17A } from '../../aplicacion/asistente/guarda-17a';
import { RegistroHerramientasAsistente } from '../../aplicacion/asistente/registro-herramientas-17a';
import { OrquestadorAsistente17A } from '../../aplicacion/asistente/orquestador-17a';
import { PrismaService } from '../prisma/prisma.service';
import { fuentesRetenidas17A } from './fuentes-retenidas-17a';
import { prismaControlado17A } from './prisma-controlado-17a';
import type { renderRespuesta17A } from '../../aplicacion/asistente/render-respuesta-17a';
import type { NombreTool17A, HerramientasRetenidas17A } from '../../dominio/puertos/lectura-retenida-17a.port';

/** Composición privada explícita, sin registro en AppModule. Identidad/acceso siguen siendo puertos servidor. */
export function componerAsistente17A(prisma: PrismaService, identidad: IdentidadAsistente, acceso: AccesoResumenProyecto,
  contexto: { proyectoId: string; espacioId: string; usuarioId: string }, proveedor: PuertoProveedorIA, config: unknown,
  presentar?: typeof renderRespuesta17A, observarResultado?: (nombre:NombreTool17A,datos:unknown)=>void) {
  // Copiar primitivas de contexto servidor, no retener un objeto mutable del llamador.
  const { proyectoId: p, espacioId: e, usuarioId: u } = contexto;
  return new OrquestadorAsistente17A(proveedor, control => {
    const db = prismaControlado17A(prisma, control);
    const i: IdentidadAsistente = { verificarActual: async () => { control.comprobar();
      const r = await identidad.verificarActual(); control.comprobar(); return r; } };
    const a: AccesoResumenProyecto = { leerActual: async (p, u) => { control.comprobar();
      const r = await acceso.leerActual(p, u); control.comprobar(); return r; } };
    const guarda = new Guarda17A(i, a, p, e, u);
    const captura = new CapturaHerramientas17A(fuentesRetenidas17A(db, p, u, e), i, a, guarda);
    const observada:HerramientasRetenidas17A={ ejecutar:async(nombre,args)=>{
      const r=await captura.ejecutar(nombre,args);if(r.ok)observarResultado?.(nombre,r.datos.datos);return r;
    }};
    return { registro: new RegistroHerramientasAsistente(observada, p),
      verificarActual: () => guarda.verificarActual() };
  }, config, presentar);
}
