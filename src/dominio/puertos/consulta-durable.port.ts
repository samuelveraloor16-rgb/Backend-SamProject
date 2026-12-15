export class ConflictoConsulta extends Error {}
export class ConsultaDurableIndisponible extends Error {}
export interface VentanaConsulta { id:string; inicio:Date; fin:Date; zona:string; consumidas:number }
export interface PeticionDurable {
  clave:string; huella:string; ventana:string; generacion:string;
  estado:'RESERVADA'|'LIBERADA'|'CONFIRMADA'; contexto:unknown; resultado:unknown; venceEn:Date;
}
export type NuevaPeticionDurable=Omit<PeticionDurable,'estado'>&{estado:'NUEVA'};
export type ResultadoOperacionDurable={pendiente:true;retryAfterSegundos:number}|{pendiente:false;resultado:unknown;repetida:boolean};
export interface SesionDurable { id:string;revision:number;alcance:unknown }
export interface ConsumoDurable {limite:number;consumidas:number;saldo:number;zona:string;inicio:string;refillEn:string;retryAfterSegundos:number}
/** Puerto de admisión/recuperación. Implementación PostgreSQL fuera del caso de uso. */
export interface ConsultaDurablePort {
  buscar(usuario:string,clave:string,huella:string):Promise<PeticionDurable|null>;
  iniciar(usuario:string,clave:string,huella:string,contexto:unknown):Promise<PeticionDurable|NuevaPeticionDurable>;
  gratuita(usuario:string,clave:string,huella:string,contexto:unknown,resultado:unknown):Promise<ResultadoOperacionDurable>;
  liberar(usuario:string,r:Pick<PeticionDurable,'clave'|'generacion'>):Promise<void>;
  confirmar(usuario:string,r:Pick<PeticionDurable,'clave'|'generacion'>,resultado:unknown,sesion?:SesionDurable,evidencia?:unknown):Promise<void>;
  sesion(usuario:string,id:string):Promise<{alcance:unknown;revision:number}|null>;
  historial(usuario:string,id:string,antes?:number):Promise<Array<{pregunta:string;resultado:unknown;evidencia:unknown}>>;
  consumo(usuario:string):Promise<ConsumoDurable>;
  zona(usuario:string):Promise<string>;
  configurarZona(usuario:string,zona:string):Promise<{zonaSolicitada:string;zonaEfectiva:string;aplicaDesde:string|null}>;
}
