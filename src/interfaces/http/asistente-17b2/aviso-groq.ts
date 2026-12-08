import { validarConsulta17B2 } from './consulta-17b2.dto';
import { dtoInvalido17B2 } from './errores-17b2';

export const VERSION_AVISO_GROQ = 'groq-aviso-v1.0';
/** Compatibilidad de sintaxis: aceptar el body antiguo nunca guarda ni acredita consentimiento. */
export function validarConsultaGroqPersistente(body:unknown):{pregunta:string} {
  return body && typeof body === 'object' && Object.hasOwn(body,'aceptacion')
    ? validarConsultaGroq(body) : validarConsulta17B2(body);
}
/** Aceptación explícita POR PETICIÓN. No acredita lectura humana ni consentimiento almacenado. */
export function validarConsultaGroq(body: unknown): { pregunta: string } {
  if(!body || typeof body!=='object' || Array.isArray(body) || ![Object.prototype,null].includes(Object.getPrototypeOf(body)) ||
    Reflect.ownKeys(body).length!==2) throw dtoInvalido17B2();
  const p=Object.getOwnPropertyDescriptor(body,'pregunta'); const a=Object.getOwnPropertyDescriptor(body,'aceptacion');
  if(!p || !a || !Object.hasOwn(p,'value') || !Object.hasOwn(a,'value')) throw dtoInvalido17B2();
  const v=a.value as object;
  if(!v || typeof v!=='object' || Array.isArray(v) || ![Object.prototype,null].includes(Object.getPrototypeOf(v)) || Reflect.ownKeys(v).length!==2) throw dtoInvalido17B2();
  const version=Object.getOwnPropertyDescriptor(v,'version');const acepto=Object.getOwnPropertyDescriptor(v,'acepto');
  if(!version || !acepto || !Object.hasOwn(version,'value') || !Object.hasOwn(acepto,'value') ||
    version.value!==VERSION_AVISO_GROQ || acepto.value!==true) throw dtoInvalido17B2();
  return validarConsulta17B2({pregunta:p.value});
}
