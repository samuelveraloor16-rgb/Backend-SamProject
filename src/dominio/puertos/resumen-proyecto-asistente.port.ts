/** Contexto ligado por servidor a una credencial verificada, nunca a argumentos del modelo.
 * Cada invocación debe verificar firma, expiración y revocación actuales, sin caché. */
export interface IdentidadAsistente {
  verificarActual(): Promise<{ usuarioId: string } | null>;
}

/** Lectura actual independiente de la transacción RepeatableRead de métricas. */
export interface AccesoResumenProyecto {
  leerActual(proyectoId: string, usuarioId: string): Promise<{
    espacioId: string;
    asistenteActivo: boolean;
  } | null>;
}

export class LecturaAsistenteNoDisponible extends Error {}
