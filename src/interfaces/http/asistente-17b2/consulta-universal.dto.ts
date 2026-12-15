import { validarAlcanceUniversal } from '../../../aplicacion/asistente/politica-alcance-universal';
import { dtoInvalido17B2 } from './errores-17b2';

import type {ConsultaUniversalDto} from '../../../aplicacion/asistente/puertos-universal';
export type {ConsultaUniversalDto} from '../../../aplicacion/asistente/puertos-universal';

/** La vista es solo una sugerencia: no confiere identidad, membresía ni autorización. */
export function validarConsultaUniversal(body: unknown): ConsultaUniversalDto {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(body))) throw dtoInvalido17B2();
  const keys = Reflect.ownKeys(body);
  if (keys.some(k => typeof k !== 'string' || !['pregunta', 'vista', 'conversacionId', 'turnoAnterior'].includes(k)) ||
      !Object.hasOwn(body, 'pregunta') || !Object.hasOwn(body, 'vista')) throw dtoInvalido17B2();
  const pregunta = Object.getOwnPropertyDescriptor(body, 'pregunta');
  const vista = Object.getOwnPropertyDescriptor(body, 'vista');
  const conversacion = Object.getOwnPropertyDescriptor(body, 'conversacionId');
  const turno = Object.getOwnPropertyDescriptor(body, 'turnoAnterior');
  if(!!conversacion!==!!turno)throw dtoInvalido17B2();
  if (turno && (!Object.hasOwn(turno, 'value') || !Number.isSafeInteger(turno.value) || turno.value < 1)) throw dtoInvalido17B2();
  if (!pregunta || !Object.hasOwn(pregunta, 'value') || typeof pregunta.value !== 'string' ||
      !pregunta.value.trim() || pregunta.value.length > 2000 || !vista || !Object.hasOwn(vista, 'value') ||
      (conversacion && (!Object.hasOwn(conversacion, 'value') || typeof conversacion.value !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(conversacion.value))))
    throw dtoInvalido17B2();
  try {
    if(vista.value&&typeof vista.value==='object'&&Object.getOwnPropertyDescriptor(vista.value,'tipo')?.value==='SELECCION')throw dtoInvalido17B2();
    const alcance = validarAlcanceUniversal(vista.value);
    if (alcance.tipo === 'SELECCION') throw dtoInvalido17B2(); // Solo resolución de nombres emitida por servidor.
    return conversacion ? { pregunta: pregunta.value, vista: alcance, conversacionId: conversacion.value, ...(turno ? { turnoAnterior: turno.value as number } : {}) } :
      { pregunta: pregunta.value, vista: alcance };
  } catch { throw dtoInvalido17B2(); }
}
