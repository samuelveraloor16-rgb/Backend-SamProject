import { ErrorOperacion } from '../dominio/errores';
import type { PersistenciaOperacion } from '../dominio/persistencia-operacion.port';
import { proteccionConsultasMvp } from '../infraestructura/claves-consultas';
import { resumenContableGlobal } from '../../aplicacion/metricas/metricas.service';
import { leerTareasContables } from '../../infraestructura/repositorios/tareas-contables';

export const CAPACIDADES_V2 = {
  usuarios: 'plataforma:usuarios:leer-directorio-v2',
  espacios: 'plataforma:espacios:leer-directorio-v2',
  proyectos: 'plataforma:proyectos:leer-metricas-v2',
  resumen: 'plataforma:resumen:leer-indicadores-v2',
  'sistema/estado': 'plataforma:salud:leer-v2',
} as const;
type Ruta = keyof typeof CAPACIDADES_V2;
const FILTROS = { usuarios: ['nombre','correo'], espacios: ['nombre','tipo','usuarioReferencia'], proyectos: ['nombre','espacioReferencia','estado'], resumen: [], 'sistema/estado': [] } as const;
export function validarConsultaV2(ruta: Ruta, entrada: Record<string, unknown>) {
  const directorio = ['usuarios','espacios','proyectos'].includes(ruta);
  const permitidos: readonly string[] = ['version', ...FILTROS[ruta], ...(directorio ? ['limite','cursor','referencia'] : [])];
  if (entrada.version !== '2' || Object.keys(entrada).some(k => !permitidos.includes(k))) throw ErrorOperacion.entrada();
  const filtros: Record<string,string> = {};
  for (const k of [...FILTROS[ruta], ...(directorio ? ['referencia'] : [])]) {
    if (!(k in entrada)) continue;
    const v = entrada[k];
    // eslint-disable-next-line no-control-regex -- rechazo deliberado de controles en filtros
    if (typeof v !== 'string' || /[\u0000-\u001f\u007f]/u.test(v)) throw ErrorOperacion.entrada();
    const normal = ['nombre','correo'].includes(k) ? v.normalize('NFC').trim().toLowerCase() : v;
    if (!normal || normal.length > (k.includes('Referencia') || k === 'referencia' ? 1024 : k === 'correo' ? 320 : 120)) throw ErrorOperacion.entrada();
    if (k === 'tipo' && !['PERSONAL','EQUIPO'].includes(normal)) throw ErrorOperacion.entrada();
    if (k === 'estado' && !['ACTIVO','ARCHIVADO'].includes(normal)) throw ErrorOperacion.entrada();
    filtros[k] = normal;
  }
  const l = entrada.limite ?? '20';
  if (typeof l !== 'string' || !/^[1-9][0-9]{0,2}$/.test(l) || Number(l) > 100) throw ErrorOperacion.entrada();
  if ('cursor' in entrada && (typeof entrada.cursor !== 'string' || !entrada.cursor || entrada.cursor.length > 4096)) throw ErrorOperacion.entrada();
  return { filtros, limite: Number(l), cursor: entrada.cursor as string | undefined };
}
const contiene = (v: string) => ({ contains: v.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' });

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function consultarVersionDos(db: PersistenciaOperacion, ruta: Ruta, query: Record<string,unknown>,
  vinculo: {operadorReferencia:string;sesionReferencia:string}) {
  const entrada = validarConsultaV2(ruta, query);
  const crypto = proteccionConsultasMvp();
  await crypto.verificarDisponibilidad();
  const cursor = entrada.cursor ? crypto.abrirVersionDos(entrada.cursor) : null;
  if (entrada.cursor && !cursor) throw ErrorOperacion.entrada();
  const vinculado = JSON.stringify({ version:2, ruta, capacidad:CAPACIDADES_V2[ruta], vinculo, filtros:entrada.filtros, limite:entrada.limite });
  if (cursor && cursor.vinculado !== vinculado) throw ErrorOperacion.entrada();
  return db.prisma.$transaction(async (tx:any) => {
    const [reloj] = await tx.$queryRawUnsafe('SELECT statement_timestamp() AS corte');
    const ahora:Date = reloj.corte;
    if (cursor && (typeof cursor.emitido !== 'number' || typeof cursor.corte !== 'number'
      || cursor.emitido > ahora.getTime() || cursor.corte > cursor.emitido || ahora.getTime() >= cursor.emitido + 900000
      || typeof cursor.id !== 'string' || typeof cursor.creado !== 'number' || cursor.creado > cursor.corte)) throw ErrorOperacion.entrada();
    const corte = cursor ? new Date(cursor.corte as number) : ahora;
    const asOf = corte.toISOString();
    const definicionVersion = 'global-directorio-v2';
    if (ruta === 'sistema/estado') return {asOf:ahora.toISOString(),definicionVersion,componentes:
      ['API','PERSISTENCIA','AUDITORIA'].map(componente => ({componente,disponibilidad:'DISPONIBLE',ultimaComprobacion:ahora.toISOString()}))};
    const principal = {tipo:'OPERADOR_GLOBAL' as const,operadorReferencia:vinculo.operadorReferencia,
      capacidad:ruta === 'proyectos' ? CAPACIDADES_V2.proyectos : CAPACIDADES_V2.resumen};
    if (ruta === 'resumen') {
      const [usuarios,espaciosPersonales,espaciosEquipo,proyectosActivos,proyectosArchivados,bandejas] = await Promise.all([
        tx.usuario.count(), tx.espacioDeTrabajo.count({where:{esPersonal:true}}), tx.espacioDeTrabajo.count({where:{esPersonal:false}}),
        tx.proyecto.count({where:{eliminadoEn:null,esBandejaDeEntrada:false,archivado:false}}),
        tx.proyecto.count({where:{eliminadoEn:null,esBandejaDeEntrada:false,archivado:true}}),
        tx.proyecto.count({where:{eliminadoEn:null,esBandejaDeEntrada:true}}),
      ]);
      const hojas = await tx.tarea.findMany({where:{proyecto:{eliminadoEn:null},subtareas:{none:{}}},select:{estado:true,fechaLimite:true}});
      const tareas = resumenContableGlobal(principal,hojas,corte);
      return {asOf,definicionVersion,totales:{usuarios,espacios:espaciosPersonales+espaciosEquipo,
        proyectos:proyectosActivos+proyectosArchivados,bandejas,tareasContables:tareas.total},
        distribuciones:{espacios:{personales:espaciosPersonales,equipo:espaciosEquipo},proyectos:{activos:proyectosActivos,archivados:proyectosArchivados},
          tareas:{pendientes:tareas.pendientes,enCurso:tareas.enCurso,hechas:tareas.hechas,vencidas:tareas.vencidas}}};
    }
    const tipo = ruta === 'usuarios' ? 'USUARIO' : ruta === 'espacios' ? 'ESPACIO' : 'PROYECTO';
    const f = entrada.filtros;
    const where:any = {creadoEn:{lte:corte}};
    if (f.referencia) { const id = await crypto.idDesdeReferencia(tipo,f.referencia); if (!id) throw ErrorOperacion.entrada(); where.id=id; }
    if (f.nombre) where.nombre=contiene(f.nombre);
    if (ruta === 'usuarios' && f.correo) where.email=contiene(f.correo);
    if (ruta === 'espacios' && f.tipo) where.esPersonal=f.tipo==='PERSONAL';
    if (ruta === 'espacios' && f.usuarioReferencia) {
      // Membresía real, no propietario inferido, correo ni barrido del directorio.
      const id = await crypto.idDesdeReferencia('USUARIO',f.usuarioReferencia);
      if (!id) throw ErrorOperacion.entrada();
      where.membresias = {some:{usuarioId:id}};
    }
    if (ruta === 'proyectos') {
      where.eliminadoEn=null;
      if (f.estado) where.archivado=f.estado==='ARCHIVADO';
      if (f.espacioReferencia) { const id=await crypto.idDesdeReferencia('ESPACIO',f.espacioReferencia); if (!id) throw ErrorOperacion.entrada(); where.espacioId=id; }
    }
    if (cursor) where.OR=[{creadoEn:{gt:new Date(cursor.creado as number)}},{creadoEn:new Date(cursor.creado as number),id:{gt:cursor.id}}];
    const select = ruta === 'usuarios' ? {id:true,nombre:true,email:true,creadoEn:true,_count:{select:{membresias:true}}}
      : ruta === 'espacios' ? {id:true,nombre:true,esPersonal:true,creadoEn:true,_count:{select:{membresias:true}},proyectos:{where:{eliminadoEn:null},select:{esBandejaDeEntrada:true}}}
      : {id:true,nombre:true,creadoEn:true,archivado:true,esBandejaDeEntrada:true,espacio:{select:{id:true,nombre:true}}};
    const repo = ruta === 'usuarios' ? tx.usuario : ruta === 'espacios' ? tx.espacioDeTrabajo : tx.proyecto;
    const filas = await repo.findMany({where,select,orderBy:[{creadoEn:'asc'},{id:'asc'}],take:entrada.limite+1});
    const datos = await Promise.all(filas.slice(0,entrada.limite).map(async(p:any) => {
      const referencia = await crypto.referencia(tipo,p.id);
      if (ruta === 'usuarios') return {referencia,nombre:p.nombre,correo:p.email,fechaRegistro:p.creadoEn.toISOString(),cantidadEspacios:p._count.membresias};
      if (ruta === 'espacios') return {referencia,nombre:p.nombre,tipo:p.esPersonal?'PERSONAL':'EQUIPO',fechaCreacion:p.creadoEn.toISOString(),
        miembros:p._count.membresias,proyectos:p.proyectos.filter((v:any)=>!v.esBandejaDeEntrada).length,bandejas:p.proyectos.filter((v:any)=>v.esBandejaDeEntrada).length};
      const m = resumenContableGlobal(principal,await leerTareasContables(tx,p.id),corte);
      return {referencia,nombre:p.nombre,espacio:{referencia:await crypto.referencia('ESPACIO',p.espacio.id),nombre:p.espacio.nombre},
        estado:p.archivado?'ARCHIVADO':'ACTIVO',esBandejaDeEntrada:p.esBandejaDeEntrada,cantidadTareas:m.total,progreso:m.progreso,
        tareas:{pendientes:m.pendientes,enCurso:m.enCurso,hechas:m.hechas,vencidas:m.vencidas}};
    }));
    const ultimo = filas[entrada.limite-1];
    const siguienteCursor = filas.length>entrada.limite ? crypto.sellarVersionDos({vinculado,corte:corte.getTime(),emitido:ahora.getTime(),id:ultimo.id,creado:ultimo.creadoEn.getTime()}) : null;
    return {datos,meta:{limite:entrada.limite,siguienteCursor,asOf,definicionVersion}};
  },{isolationLevel:'RepeatableRead'});
}
