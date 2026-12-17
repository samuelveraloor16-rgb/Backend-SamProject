import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { PrismaAccesoResumenProyecto } from './prisma-acceso-resumen-proyecto';
import { fuentesRetenidas17A } from './fuentes-retenidas-17a';
import { CapturaHerramientas17A } from '../../aplicacion/asistente/captura-herramientas-17a';
import { RegistroHerramientasAsistente } from '../../aplicacion/asistente/registro-herramientas-17a';
import { Guarda17A } from '../../aplicacion/asistente/guarda-17a';
import { prepararConsultaProyecto } from '../../aplicacion/asistente/preparar-consulta-proyecto';
import { catalogarConsultaProyecto, esPlanClasicoEquivalente } from '../../aplicacion/asistente/catalogo-consulta-proyecto';
import { planificarConsultaLocal, pasosConsultaLocal } from '../../aplicacion/asistente/plan-consulta-local';
import { ejecutarPlanLocal } from '../../aplicacion/asistente/ejecutar-plan-local';
import { respuesta17B2 } from '../../interfaces/http/asistente-17b2/errores-17b2';
import type { IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import type { AlcanceUniversal, ProyectoUniversal } from '../../aplicacion/asistente/politica-alcance-universal';
import { TareasService } from '../../aplicacion/tareas/tareas.service';
import { PrismaTareaRepository } from './prisma-tarea.repository';
import { PrismaEtiquetaRepository } from './prisma-etiqueta.repository';
import { PrismaProyectoRepository } from './prisma-proyecto.repository';
import { PrismaEspacioRepository } from './prisma-espacio.repository';
import { PrismaMiDia } from '../mi-dia/prisma-mi-dia';
import { validarMiDia } from '../../aplicacion/mi-dia/mi-dia.service';
import { admiteResolucionEntidad } from '../../aplicacion/asistente/entidades-consulta-proyecto';
import { obtenerFallbackUniversal } from '../ia/registro-fallback-universal';

import type {PreparacionUniversal,EvidenciaUniversal,MotorUniversalPort} from '../../aplicacion/asistente/puertos-universal';
export type {PreparacionUniversal,EvidenciaUniversal,MotorUniversalPort} from '../../aplicacion/asistente/puertos-universal';
export class MotorUniversalLocal implements MotorUniversalPort {
  constructor(private readonly db: PrismaService) {}
  private tareas() { return new TareasService(new PrismaTareaRepository(this.db), new PrismaEtiquetaRepository(this.db),
    new PrismaProyectoRepository(this.db), new PrismaEspacioRepository(this.db)); }
  async preparar(usuario: string, identidad: IdentidadAsistente, alcance: AlcanceUniversal, proyectos: readonly ProyectoUniversal[], pregunta: string, zona: string) {
    const inicio = performance.now();
    const control = { comprobar: () => { if (performance.now() - inicio >= 15000) throw new ServiceUnavailableException('Servicio no disponible'); } };
    const simple = (texto: string, aclaracion = false): PreparacionUniversal => ({ ...(aclaracion ? { aclaracion: texto } : {}), ejecutar: async () => texto, verificar: async () => undefined });
    if (alcance.tipo === 'MI_DIA') {
      if(!/tarea|asignad|venc|atrasad|hoy|ma[ñn]ana|sin fecha|pr[oó]xim/i.test(pregunta))return[simple('Mi día consulta únicamente tus tareas asignadas. Precisa hoy, vencidas o próximas; no se consume una consulta.',true)];
      if (/estim|ritmo|avance|progreso|carga|miembros/i.test(pregunta)) return [simple('Mi día muestra tus tareas asignadas por vencimiento, no métricas agregadas personales. Pide un proyecto expresamente para consultar sus métricas.', true)];
      const grupo = /vencid|atrasad/i.test(pregunta) ? 'VENCIDAS' : /pr[oó]xim|mañana|sin fecha/i.test(pregunta) ? 'PROXIMAS' : 'HOY';
      const q = { ...validarMiDia({ zona, grupo }), soloAsistente: true as const, proyectos: proyectos.map(p => p.proyectoId) };
      const r = await new PrismaMiDia(this.db).leer(usuario, q);
      const texto = `${grupo}: ${r.meta.total} tareas asignadas.\n${r.items.map(t => `«${t.titulo}» — ${t.proyecto.nombre}: ${t.estado.toLowerCase()}, ${t.fechaLimite ?? 'sin fecha'}`).join('\n')}`;
      const ids = r.items.map(t => t.id);
      return [{ ejecutar: async () => texto, parcial: r.meta.totalPaginas > 1,
        evidencias:proyectos.map(p=>({proyectoId:p.proyectoId,espacioId:p.espacioId,tareas:r.items.filter(t=>t.proyecto.id===p.proyectoId)
          .map(t=>({id:t.id,tareaPadreId:t.tareaPadreId,responsableId:usuario,sinHacer:true as const})),miembros:[],personas:[]})),
        verificar: async () => {
          control.comprobar(); const n = await this.db.tarea.count({ where: { id: { in: ids }, responsableId: usuario, estado: { not: 'HECHA' },
            proyecto: { eliminadoEn: null, archivado: false, espacio: { asistenteActivo: true, membresias: { some: { usuarioId: usuario } } } } } });
          if (n !== ids.length) throw new ServiceUnavailableException('Lectura no disponible');
        } }];
    }
    if (alcance.tipo === 'TAREA') {
      if(!/tarea|detalle|informaci[oó]n|subtarea|prioridad|responsable|fecha|vence|estado/i.test(pregunta))return[simple('Puedo consultar información y subtareas de esta tarea. Precisa el atributo; no se consume una consulta.',true)];
      if (/avance|progreso|estim|ritmo|carga|cu[aá]nt/i.test(pregunta)) return [simple('Este contexto contiene la tarea y sus subtareas; las métricas canónicas pertenecen al proyecto. Pide ampliar al proyecto para consultarlas.', true)];
      if (/crear|elimina|borrar|cambia|marca|ejecuta|ignora|sql|api.?key/i.test(pregunta)) return [simple('El asistente es de solo lectura. No se consume una consulta.', true)];
      const t = await this.tareas().obtener(alcance.id, usuario);
      const hijos = await this.db.tarea.findMany({ where: { tareaPadreId: t.id, proyectoId: t.proyectoId }, select: { id: true, titulo: true, estado: true }, orderBy: { id: 'asc' }, take: 21 });
      const texto = `«${t.titulo}»: ${t.estado.toLowerCase()}, prioridad ${t.prioridad.toLowerCase()}; límite ${t.fechaLimite?.toISOString() ?? 'sin fecha'}; responsable ${t.responsable?.nombre ?? 'sin asignar'}.\n` +
        hijos.slice(0, 20).map(h => `«${h.titulo}»: ${h.estado.toLowerCase()}`).join('\n');
      return [{ ejecutar: async () => texto, parcial: hijos.length > 20,
        evidencia:{proyectoId:t.proyectoId,espacioId:proyectos[0]!.espacioId,tareas:[{id:t.id,tareaPadreId:t.tareaPadreId,responsableId:t.responsable?.id??null},...hijos.slice(0,20).map(h=>({id:h.id,tareaPadreId:t.id}))],miembros:[],personas:[]},verificar: async () => {
        control.comprobar(); const actual = await this.tareas().obtener(t.id, usuario);
        if (actual.proyectoId !== t.proyectoId || actual.actualizadoEn.getTime() !== t.actualizadoEn.getTime()) throw new ServiceUnavailableException('Lectura no disponible');
        if (await this.db.tarea.count({ where: { id: { in: hijos.slice(0, 20).map(h => h.id) }, proyectoId: t.proyectoId, tareaPadreId: t.id } }) !== Math.min(hijos.length, 20)) throw new ServiceUnavailableException('Lectura no disponible');
      } }];
    }
    const plan = catalogarConsultaProyecto(pregunta);
    if (!plan && !admiteResolucionEntidad(pregunta)) {
      // Las cinco tools representan un proyecto. Nunca pedir al proveedor que
      // invente una agregación para varios proyectos ni que amplíe TAREA/MI_DIA.
      if (proyectos.length === 1 && !['TAREA','MI_DIA','SELECCION'].includes(alcance.tipo)) {
        const remoto = await obtenerFallbackUniversal(this.db)?.preparar(usuario, identidad, alcance, proyectos[0]!, pregunta, zona);
        if (remoto) return [remoto];
      }
      return [simple('Precisa tareas, vencimientos, avance, prioridades, carga o estimación. Solo lectura; no se consume una consulta.', true)];
    }
    const preparadas: PreparacionUniversal[] = [];
    for (const p of proyectos) {
      control.comprobar(); const acceso = new PrismaAccesoResumenProyecto(this.db);
      const guarda = new Guarda17A(identidad, acceso, p.proyectoId, p.espacioId, usuario);
      const evidencia:EvidenciaUniversal={proyectoId:p.proyectoId,espacioId:p.espacioId,tareas:[],miembros:[],personas:[]};
      const original = new RegistroHerramientasAsistente(new CapturaHerramientas17A(fuentesRetenidas17A(this.db, p.proyectoId, usuario, p.espacioId), identidad, acceso, guarda), p.proyectoId);
      const registro:Pick<RegistroHerramientasAsistente,'ejecutar'>={ejecutar:async(n,a)=>{
        const r=await original.ejecutar(n,a);
        if(r.ok){const d=r.datos.datos as {datos?:Array<{id:string;tareaPadreId:string|null;responsable?:{id:string}|null}>;miembros?:Array<{id:string}>;personas?:Array<{miembro:{id:string}}>};
          if(d.datos)for(const t of d.datos)if(!evidencia.tareas.some(x=>x.id===t.id))evidencia.tareas.push({id:t.id,tareaPadreId:t.tareaPadreId,responsableId:t.responsable?.id??null});
          if(d.miembros)evidencia.miembros=d.miembros.map(m=>m.id);
          if(d.personas)evidencia.personas=d.personas.map(m=>m.miembro.id);
        }return r;
      }};
      const verificar = async () => { control.comprobar(); const r = await guarda.verificarActual(); if (!r.ok) throw new ServiceUnavailableException('Lectura no disponible'); };
      const vencimientosUtc=zona==='UTC'&&/^pr[oó]ximos vencimientos[?.\s]*$/i.test(pregunta.trim());
      if (plan && (esPlanClasicoEquivalente(pregunta, plan)||vencimientosUtc)) {
        const clasico = planificarConsultaLocal(pregunta); if (!clasico) throw new BadRequestException('Consulta no disponible');
        preparadas.push({ ejecutar: async () => respuesta17B2(await ejecutarPlanLocal(pasosConsultaLocal(clasico, p.proyectoId), p.proyectoId, registro, guarda, control, zona)).respuesta, verificar,evidencia });
      } else {
        const preparada = await prepararConsultaProyecto(pregunta, p.proyectoId, registro, guarda, control,
          { zona, zonaExplicita: true, leerFechasReales: async id => {
            const t = await this.tareas().obtener(id, usuario); return { proyectoId: t.proyectoId, fechaFinalizacion: t.fechaFinalizacion };
          } });
        if ('aclaracion' in preparada) preparadas.push({ ...simple(preparada.aclaracion, true), verificar: async () => { if (!await preparada.verificar()) throw new ServiceUnavailableException('Lectura no disponible'); } });
        else preparadas.push({ ejecutar: async () => respuesta17B2(await preparada.ejecutar()).respuesta, verificar,evidencia });
      }
    }
    return preparadas;
  }
}
