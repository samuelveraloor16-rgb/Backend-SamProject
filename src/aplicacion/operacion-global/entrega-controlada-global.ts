/** Exclusivamente para futuro adaptador de transporte aprobado, NO DTO HTTP.
 * El cierre no tiene campos enumerables con secretos, ni los expone al serializar.
 * No guardar/loguear los argumentos de consumirTransporte. Identificadores
 * preauth/sesión solo a transporte HttpOnly futuro; CSRF a canal aprobado.
 */
export interface TransporteControladoGlobal {
  readonly preauth?: string;
  readonly sesion?: string;
  readonly csrf?: string;
}
export interface EntregaControladaGlobal<T> {
  readonly respuesta: T;
  consumirTransporte(destino: (material: TransporteControladoGlobal) => void): void;
  toJSON(): T;
}
export function entregaControlada<T>(respuesta: T, material: TransporteControladoGlobal): EntregaControladaGlobal<T> {
  let pendiente: TransporteControladoGlobal | null = material;
  return Object.freeze({
    respuesta,
    consumirTransporte(destino: (valor: TransporteControladoGlobal) => void) {
      if (!pendiente) throw new Error('Entrega ya consumida');
      const valor = pendiente;
      pendiente = null;
      destino(valor);
    },
    toJSON: () => respuesta,
  });
}
