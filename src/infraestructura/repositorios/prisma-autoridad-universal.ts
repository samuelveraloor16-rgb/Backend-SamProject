import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AlcanceUniversal, AutoridadUniversal, ProyectoUniversal, ResolucionUniversal } from '../../aplicacion/asistente/politica-alcance-universal';
import type { PrismaService } from '../prisma/prisma.service';
import type { EvidenciaUniversal,AutoridadUniversalPort } from '../../aplicacion/asistente/puertos-universal';

export class PrismaAutoridadUniversal implements AutoridadUniversal,AutoridadUniversalPort {
  constructor(private readonly db: PrismaService) {}
  async resolver(usuario: string, alcance: AlcanceUniversal): Promise<ResolucionUniversal> {
    let proyectoTarea: string | undefined;
    if (alcance.tipo === 'TAREA') {
      const t = await this.db.tarea.findFirst({ where: { id: alcance.id, proyecto: { eliminadoEn: null, archivado: false,
        espacio: { membresias: { some: { usuarioId: usuario } } } } }, select: { proyectoId: true } });
      if (!t) throw new NotFoundException('Recurso no encontrado'); proyectoTarea = t.proyectoId;
    }
    const proyectos = await this.db.proyecto.findMany({ where: { eliminadoEn: null, archivado: false,
      ...(alcance.tipo === 'PROYECTO' ? { id: alcance.id } : proyectoTarea ? { id: proyectoTarea } : {}),
      ...(alcance.tipo === 'ESPACIO' ? { espacioId: alcance.id } : {}),
      ...(alcance.tipo === 'SELECCION' ? { id: { in: alcance.proyectoIds } } : {}),
      espacio: { membresias: { some: { usuarioId: usuario } }, ...(['INICIO','MI_DIA'].includes(alcance.tipo)?{asistenteActivo:true}:{}) },
      ...(alcance.tipo === 'MI_DIA' ? { tareas: { some: { responsableId: usuario, estado: { not: 'HECHA' } } } } : {}),
    }, select: { id: true, nombre: true, espacioId: true, espacio: { select: { nombre: true, asistenteActivo: true } } },
    orderBy: { id: 'asc' }, take: 21 });
    if (['PROYECTO','TAREA','ESPACIO','SELECCION'].includes(alcance.tipo) && !proyectos.length) {
      if (alcance.tipo === 'ESPACIO' && await this.db.membresia.findFirst({ where: { usuarioId: usuario, espacioId: alcance.id }, select: { id: true } })) {
        const e = await this.db.espacioDeTrabajo.findUnique({ where: { id: alcance.id }, select: { asistenteActivo: true } });
        if (!e?.asistenteActivo) throw new ForbiddenException('Asistente desactivado');
        return { proyectos: [], completo: true };
      }
      throw new NotFoundException('Recurso no encontrado');
    }
    const acotado = !['INICIO','MI_DIA'].includes(alcance.tipo);
    if (acotado && proyectos.some(p => !p.espacio.asistenteActivo)) throw new ForbiddenException('Asistente desactivado');
    if (alcance.tipo === 'SELECCION' && proyectos.length !== alcance.proyectoIds.length) throw new NotFoundException('Recurso no encontrado');
    const activos = proyectos.filter(p => p.espacio.asistenteActivo);
    return { proyectos: activos.slice(0, 20).map(p => ({ proyectoId: p.id, espacioId: p.espacioId, nombre: p.nombre, espacioNombre: p.espacio.nombre })),
      completo: proyectos.length <= 20 && proyectos.length === activos.length };
  }
  async vigente(usuario: string, alcance: AlcanceUniversal, proyectos: readonly ProyectoUniversal[]) {
    const actual = await this.resolver(usuario, alcance);
    return proyectos.every(p => actual.proyectos.some(a => a.proyectoId === p.proyectoId && a.espacioId === p.espacioId));
  }
  async porNombre(usuario: string, tipo: 'proyecto' | 'espacio', nombre: string) {
    // Caja/acentos resueltos sobre población autorizada acotada; nunca nombre interpolado en SQL/regex.
    const normal = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
    if(tipo==='espacio'){
      const espacios=await this.db.espacioDeTrabajo.findMany({where:{asistenteActivo:true,membresias:{some:{usuarioId:usuario}}},select:{id:true,nombre:true},orderBy:{id:'asc'},take:21});
      if(espacios.length>20)return{aclaracion:'Hay más de veinte espacios activos autorizados. Selecciona el espacio desde su vista.'};
      const opciones=espacios.filter(e=>normal(e.nombre)===normal(nombre));
      return opciones.length===1?{alcance:{tipo:'ESPACIO' as const,id:opciones[0]!.id}}:{aclaracion:opciones.length?'Hay varios contextos autorizados con ese nombre. Selecciona uno desde su vista.':'No encontré ese nombre en tus contextos activos autorizados.'};
    }
    const r = await this.resolver(usuario, { tipo: 'INICIO' });
    if (!r.completo) return { aclaracion: 'La población autorizada supera el límite. Selecciona el espacio o proyecto desde su vista.' };
    const opciones = r.proyectos.filter(p => normal(p.nombre ?? '') === normal(nombre)).map(p => ({ tipo: 'PROYECTO' as const, id: p.proyectoId }));
    return opciones.length === 1 ? { alcance: opciones[0]! } : { aclaracion: opciones.length ? 'Hay varios contextos autorizados con ese nombre. Selecciona uno desde su vista.' : 'No encontré ese nombre en tus contextos activos autorizados.' };
  }
  async revalidarEvidencias(usuario:string, valor:unknown):Promise<boolean>{
    if(!Array.isArray(valor)||valor.length>20)return false;
    for(const raw of valor){
      const e=raw as EvidenciaUniversal;
      if(!e||!Array.isArray(e.tareas)||e.tareas.length>500||!Array.isArray(e.miembros)||!Array.isArray(e.personas))return false;
      const p=await this.db.proyecto.findFirst({where:{id:e.proyectoId,espacioId:e.espacioId,eliminadoEn:null,archivado:false,
        espacio:{asistenteActivo:true,membresias:{some:{usuarioId:usuario}}}},select:{id:true}});
      if(!p)return false;
      if(e.tareas.length){
        const tareas=await this.db.tarea.findMany({where:{id:{in:e.tareas.map(t=>t.id)},proyectoId:e.proyectoId},select:{id:true,tareaPadreId:true,responsableId:true,estado:true,
          tareaPadre:{select:{proyectoId:true,tareaPadreId:true}}}});
        if(tareas.length!==e.tareas.length||e.tareas.some(t=>!tareas.some(a=>a.id===t.id&&a.tareaPadreId===t.tareaPadreId&&
          (t.responsableId===undefined||t.responsableId===a.responsableId)&&(!t.sinHacer||a.estado!=='HECHA')&&
          (!a.tareaPadreId||a.tareaPadre?.proyectoId===e.proyectoId&&a.tareaPadre.tareaPadreId===null))))return false;
      }
      const personas=[...new Set([...e.personas,...e.miembros,...e.tareas.flatMap(t=>t.responsableId?[t.responsableId]:[])])];
      if(personas.length&&await this.db.membresia.count({where:{espacioId:e.espacioId,usuarioId:{in:personas}}})!==personas.length)return false;
      if(e.miembros.length&&await this.db.proyectoMiembro.count({where:{proyectoId:e.proyectoId,usuarioId:{in:e.miembros}}})!==new Set(e.miembros).size)return false;
    }return true;
  }
}
