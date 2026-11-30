import type { EntradaProveedor17A, PuertoProveedorIA } from '../../src/dominio/puertos/proveedor-ia-17a.port';
/** Exclusivamente tests; ningún módulo src importa este archivo. */
export class ProveedorFalso17A implements PuertoProveedorIA {
  readonly entradas: EntradaProveedor17A[] = [];
  constructor(private readonly pasos: Array<(e: EntradaProveedor17A) => unknown | Promise<unknown>>) {}
  async responder(e: EntradaProveedor17A): Promise<unknown> {
    this.entradas.push(e);
    const paso = this.pasos[this.entradas.length - 1];
    if (!paso) throw new Error('No hay paso de test');
    return paso(e);
  }
}
export function diferido17A<T>() {
  let resolver!: (x: T) => void; let rechazar!: (e: unknown) => void;
  const promesa = new Promise<T>((resolve, reject) => { resolver = resolve; rechazar = reject; });
  return { promesa, resolver, rechazar };
}
