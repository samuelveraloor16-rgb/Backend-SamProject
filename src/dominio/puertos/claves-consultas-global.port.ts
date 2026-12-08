/** Material suministrado por composición SERVIDOR confiable. No configuración
 * cliente, JWT, env fallback, almacén BD ni generador de claves. Custodia y
 * provisionamiento reales NO implementados por este contrato de inyección. */
export interface AnilloClavesConsultasGlobal {
  readonly activa: string;
  /** Allowlist explícita (1..8 versiones); cada raíz dedicada a consultas
   * globales tiene exactamente 32 bytes. Mantener antiguas solo para lectura
   * durante la ventana aprobada de rotación; retirar = invalidar tokens. */
  readonly claves: readonly { readonly id: string; readonly material: Uint8Array }[];
}
