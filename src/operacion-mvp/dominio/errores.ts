const NOMBRES: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  429: 'Too Many Requests',
  503: 'Service Unavailable',
  500: 'Internal Server Error',
};

/** Error de dominio con envelope HTTP sanitizado. No refleja entradas. */
export class ErrorOperacion extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly retryAfterSegundos?: number,
  ) {
    super(message);
    this.name = 'ErrorOperacion';
    this.statusCode = statusCode;
  }

  get nombreHttp(): string {
    return NOMBRES[this.statusCode] ?? NOMBRES[500]!;
  }

  static entrada(mensaje = 'Solicitud no válida'): ErrorOperacion {
    return new ErrorOperacion(400, mensaje);
  }
  static noAutenticado(mensaje = 'No autenticado'): ErrorOperacion {
    return new ErrorOperacion(401, mensaje);
  }
  static prohibido(mensaje = 'Origen o CSRF no válido'): ErrorOperacion {
    return new ErrorOperacion(403, mensaje);
  }
  static metodoNoPermitido(mensaje = 'Método no permitido'): ErrorOperacion {
    return new ErrorOperacion(405, mensaje);
  }
  static noEncontrado(mensaje = 'No encontrado'): ErrorOperacion {
    return new ErrorOperacion(404, mensaje);
  }
  static limite(segundos: number): ErrorOperacion {
    return new ErrorOperacion(429, 'Demasiados intentos. Inténtalo más tarde.', segundos);
  }
  static noDisponible(): ErrorOperacion {
    return new ErrorOperacion(503, 'Servicio no disponible');
  }
  static interno(): ErrorOperacion {
    return new ErrorOperacion(500, 'No se pudo completar la solicitud');
  }
}

export function cuerpoError(error: unknown): { statusCode: number; message: string; error: string } {
  const e = error instanceof ErrorOperacion ? error : ErrorOperacion.interno();
  return { statusCode: e.statusCode, message: e.message, error: e.nombreHttp };
}

export function esConflictoDeMarca(error: unknown): boolean {
  return error instanceof Error && error.name === 'ConflictoMarcaOperacion';
}

export class ConflictoMarcaOperacion extends Error {
  constructor() {
    super('Conflicto de concurrencia');
    this.name = 'ConflictoMarcaOperacion';
  }
}
