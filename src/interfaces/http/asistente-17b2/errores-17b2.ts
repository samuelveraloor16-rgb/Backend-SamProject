import {
  BadRequestException, ForbiddenException, HttpException, InternalServerErrorException,
  NotFoundException, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';

// Solo excepciones construidas por esta frontera pueden llegar intactas al filtro real.
const controladas = new WeakSet<HttpException>();
export function controlar17B2<T extends HttpException>(error: T): T {
  controladas.add(error); return error;
}
export function esControlada17B2(error: unknown): error is HttpException {
  return error instanceof HttpException && controladas.has(error);
}
export function dtoInvalido17B2() {
  return controlar17B2(new BadRequestException(['Argumentos no válidos']));
}
export function error17B2(tipo: string): HttpException {
  switch (tipo) {
    case 'VALIDACION': return controlar17B2(new BadRequestException('Argumentos no válidos'));
    case 'NO_AUTENTICADO': return controlar17B2(new UnauthorizedException('Autenticación requerida'));
    case 'NO_ENCONTRADO': return controlar17B2(new NotFoundException('Recurso no encontrado'));
    case 'NO_PERMITIDO': return controlar17B2(new ForbiddenException('Asistente desactivado'));
    case 'CONSENTIMIENTO_REQUERIDO': return controlar17B2(new ForbiddenException('Consentimiento del asistente requerido'));
    case 'NO_DISPONIBLE': return controlar17B2(new ServiceUnavailableException('Servicio no disponible'));
    default: return controlar17B2(new InternalServerErrorException('No se pudo completar la solicitud'));
  }
}

/** No lee ni publica mensajes internos. Forma exacta y sin getters antes de desenvolver. */
function registro(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(valor))) throw error17B2('INTERNO');
  const salida: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const clave of Reflect.ownKeys(valor)) {
    if (typeof clave !== 'string') throw error17B2('INTERNO');
    const d = Object.getOwnPropertyDescriptor(valor, clave);
    if (!d || !Object.hasOwn(d, 'value')) throw error17B2('INTERNO');
    salida[clave] = d.value;
  }
  return salida;
}
export function respuesta17B2(resultado: unknown): { respuesta: string } {
  const r = registro(resultado);
  if (r.ok === true && Object.keys(r).length === 2 && Object.hasOwn(r, 'datos')) {
    const datos = registro(r.datos);
    if (Object.keys(datos).length === 1 && typeof datos.respuesta === 'string' && datos.respuesta.trim()) {
      return { respuesta: datos.respuesta };
    }
  } else if (r.ok === false && Object.keys(r).length === 2 && Object.hasOwn(r, 'error')) {
    const e = registro(r.error);
    if (Object.keys(e).length === 2 && typeof e.mensaje === 'string' && typeof e.tipo === 'string' &&
      ['VALIDACION', 'NO_AUTENTICADO', 'NO_ENCONTRADO', 'NO_PERMITIDO', 'NO_DISPONIBLE', 'INTERNO'].includes(e.tipo)) {
      // La entrada HTTP ya pasó validación estricta antes de invocar 17A.
      // VALIDACION aquí también representa argumentos/salida del modelo o tools;
      // no hay evidencia de que la pregunta del usuario sea inválida.
      throw error17B2(e.tipo === 'VALIDACION' ? 'NO_DISPONIBLE' : e.tipo);
    }
  }
  throw error17B2('INTERNO');
}
