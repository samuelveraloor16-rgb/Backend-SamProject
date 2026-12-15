import type { IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import type { AlcanceUniversal,AutoridadUniversal,ProyectoUniversal } from './politica-alcance-universal';
export interface ConsultaUniversalDto {pregunta:string;vista:AlcanceUniversal;conversacionId?:string;turnoAnterior?:number}
export interface EvidenciaUniversal {proyectoId:string;espacioId:string;tareas:Array<{id:string;tareaPadreId:string|null;responsableId?:string|null;sinHacer?:true}>;miembros:string[];personas:string[]}
export interface PreparacionUniversal {aclaracion?:string;ejecutar():Promise<string>;verificar():Promise<void>;parcial?:boolean;evidencia?:EvidenciaUniversal;evidencias?:EvidenciaUniversal[]}
export interface MotorUniversalPort {
  preparar(usuario:string,identidad:IdentidadAsistente,alcance:AlcanceUniversal,proyectos:readonly ProyectoUniversal[],pregunta:string,zona:string):Promise<PreparacionUniversal[]>;
}
export interface AutoridadUniversalPort extends AutoridadUniversal {
  porNombre(usuario:string,tipo:'proyecto'|'espacio',nombre:string):Promise<{alcance:{tipo:'PROYECTO'|'ESPACIO';id:string};aclaracion?:undefined}|{aclaracion:string;alcance?:undefined}>;
  revalidarEvidencias(usuario:string,evidencia:unknown):Promise<boolean>;
}
