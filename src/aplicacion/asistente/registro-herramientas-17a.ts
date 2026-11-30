import type { HerramientasRetenidas17A, LecturaRetenida17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { fallo, type Resultado } from './obtener-resumen-proyecto';
import { argumentos17A, schemas17A, validarSchema17A } from './schemas-17a';

export class RegistroHerramientasAsistente {
  constructor(private readonly herramientas: HerramientasRetenidas17A, private readonly proyectoId: string) {}
  async ejecutar(nombre: unknown, argumentos: unknown): Promise<Resultado<LecturaRetenida17A>> {
    let a: ReturnType<typeof argumentos17A>;
    try { a = argumentos17A(nombre, argumentos, this.proyectoId); } catch { return fallo('VALIDACION'); }
    try {
      const r = await this.herramientas.ejecutar(a.nombre, a.argumentos);
      if (!r.ok) return r;
      validarSchema17A(schemas17A[a.nombre].resultado, r.datos.datos);
      return r;
    } catch { return fallo('NO_DISPONIBLE'); }
  }
}
