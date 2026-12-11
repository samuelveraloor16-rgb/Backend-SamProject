import { Inject, Injectable } from '@nestjs/common';
import { ConsultasGlobales } from '../../aplicacion/operacion-global/consultas-operacion-global';
import { PrismaConsultasOperacionGlobal } from '../../infraestructura/operacion-global/prisma-consultas-operacion-global';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';
import { DEFINICION_STOCK_GLOBAL } from '../../dominio/operacion-global/consultas-globales';
import { ErrorOperacion } from '../dominio/errores';
import { PERSISTENCIA_OPERACION, type PersistenciaOperacion } from '../dominio/persistencia-operacion.port';
import type { CapacidadOperacionMvp, ContextoSolicitudOperacion } from '../dominio/tipos';
import type { EstadoCursorGlobal } from '../../dominio/puertos/consultas-operacion-global.port';
import { proteccionConsultasMvp } from '../infraestructura/claves-consultas';
import { OperacionMvpService } from './operacion-mvp.service';
import { CAPACIDADES_V2, CAPACIDADES_V3, consultarVersionDos } from './consultas-v2';

const CAPACIDADES = {
  resumen:'plataforma:resumen:leer', usuarios:'plataforma:usuarios:leer-mascarado',
  espacios:'plataforma:espacios:leer-estructura', proyectos:'plataforma:proyectos:leer-estructura',
  'sistema/estado':'plataforma:salud:leer',
} as const;
export type RutaConsultaMvp = keyof typeof CAPACIDADES_V3;

export function entradaHttpConsulta(query: Record<string, unknown>): Record<string, unknown> {
  const entrada = Object.fromEntries(Object.entries(query));
  if ('limite' in entrada) {
    if(typeof entrada.limite !== 'string' || !/^[1-9][0-9]{0,2}$/.test(entrada.limite)) throw ErrorOperacion.entrada();
    entrada.limite = Number(entrada.limite);
  }
  if ('esPersonal' in entrada) {
    if(entrada.esPersonal !== 'true' && entrada.esPersonal !== 'false') throw ErrorOperacion.entrada();
    entrada.esPersonal = entrada.esPersonal === 'true';
  }
  return entrada;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
@Injectable()
export class ConsultasMvpService {
  constructor(@Inject(PERSISTENCIA_OPERACION) private readonly db: PersistenciaOperacion,
    private readonly auth: OperacionMvpService) {}

  async consultar(ctx: ContextoSolicitudOperacion, token: string | undefined, ruta: RutaConsultaMvp, query: Record<string, unknown>) {
    if ('version' in query && query.version !== '2' && query.version !== '3') throw ErrorOperacion.entrada();
    if (!(ruta in CAPACIDADES) && query.version !== '3') throw ErrorOperacion.entrada();
    const historica = ruta as keyof typeof CAPACIDADES;
    return this.auth.conLectura(ctx, token, query.version === '3' ? CAPACIDADES_V3[ruta] : query.version === '2' ? CAPACIDADES_V2[historica] : CAPACIDADES[historica], '/api/v1/operacion/'+ruta, async vinculo => {
      try {
        if (query.version === '3') return await consultarVersionDos(this.db,ruta,query,vinculo,true);
        if (query.version === '2') return await consultarVersionDos(this.db,ruta,query,vinculo);
        const entrada = entradaHttpConsulta(query);
        const crypto = proteccionConsultasMvp();
        const consultas = new PrismaConsultasOperacionGlobal(
          // Ambos clientes aíslan las mismas cuatro tablas/proyecciones, sin cliente móvil.
          this.db.prisma as unknown as ConstructorParameters<typeof PrismaConsultasOperacionGlobal>[0],
          {ahora: async (tx:any) => this.reloj(tx)}, crypto);
        const casos = new ConsultasGlobales({consultas, cursor:crypto, minimizacion:crypto,
          autorizacion:{conLecturaAutorizada: async (_c,_t,leer) => leer(vinculo)}});
        if(ruta === 'resumen') return await casos.obtenerResumen(entrada);
        if(ruta === 'usuarios') return await casos.listarUsuarios(entrada);
        if(ruta === 'espacios') return await casos.listarEspacios(entrada);
        if(ruta === 'sistema/estado') {
          if(Object.keys(entrada).length) throw ErrorOperacion.entrada();
          // La auditoría final confirmada por conLectura acredita AUDITORIA.
          return await this.db.prisma.$transaction(async(tx:any) => ({asOf:(await this.reloj(tx)).toISOString(),
            componentes:[{componente:'API',estado:'DISPONIBLE'},{componente:'PERSISTENCIA',estado:'DISPONIBLE'},
              {componente:'AUDITORIA',estado:'DISPONIBLE'}]}),{isolationLevel:'RepeatableRead'});
        }
        if(Object.keys(entrada).some(k=>!['limite','cursor','referencia'].includes(k))) throw ErrorOperacion.entrada();
        const limite = entrada.limite ?? 20;
        if(typeof limite !== 'number' || !Number.isInteger(limite) || limite<1 || limite>100) throw ErrorOperacion.entrada();
        for(const k of ['cursor','referencia']) if(k in entrada && (typeof entrada[k]!=='string' || !entrada[k] || (entrada[k] as string).length>(k==='cursor'?4096:1024))) throw ErrorOperacion.entrada();
        await crypto.verificarDisponibilidad();
        const referencia = entrada.referencia as string | undefined;
        const id = referencia ? await crypto.idDesdeReferencia('PROYECTO',referencia) : null;
        if(referencia && !id) throw ErrorOperacion.entrada();
        const cursor = entrada.cursor ? await crypto.abrir(entrada.cursor as string) : null;
        if(entrada.cursor && !cursor) throw ErrorOperacion.entrada();
        return await this.db.prisma.$transaction(async(tx:any) => {
          const ahora = await this.reloj(tx);
          const capacidad: CapacidadOperacionMvp = CAPACIDADES.proyectos;
          if(cursor && (cursor.vinculo.operadorReferencia!==vinculo.operadorReferencia || cursor.vinculo.sesionReferencia!==vinculo.sesionReferencia
            || cursor.capacidad!==capacidad || cursor.ruta!=='/api/v1/operacion/proyectos' || cursor.limite!==limite
            || cursor.filtros.referencia!==(referencia??null) || cursor.filtros.esPersonal!==null
            || cursor.emitidoEn>ahora || ahora.getTime()>=cursor.emitidoEn.getTime()+900000)) throw ErrorOperacion.entrada();
          const corte = cursor?.corte ?? ahora;
          const filas = await tx.proyecto.findMany({where:{eliminadoEn:null,creadoEn:{lte:corte},...(id?{id}:{}),
            ...(cursor?{OR:[{creadoEn:{gt:cursor.posicion.creadoEn}},{creadoEn:cursor.posicion.creadoEn,id:{gt:cursor.posicion.id}}]}:{})},
            orderBy:[{creadoEn:'asc'},{id:'asc'}],take:limite+1,
            select:{id:true,creadoEn:true,espacioId:true,archivado:true,esBandejaDeEntrada:true}});
          const datos = await Promise.all(filas.slice(0,limite).map(async(p:any)=>({referencia:await crypto.referencia('PROYECTO',p.id),
            espacioReferencia:await crypto.referencia('ESPACIO',p.espacioId),archivado:p.archivado,esBandejaDeEntrada:p.esBandejaDeEntrada})));
          const ultima=filas[limite-1];
          const estado: EstadoCursorGlobal | null = filas.length>limite ? {vinculo,capacidad,ruta:'/api/v1/operacion/proyectos',
            filtros:{referencia:referencia??null,esPersonal:null},limite,corte,emitidoEn:ahora,posicion:{id:ultima.id,creadoEn:ultima.creadoEn}} : null;
          return {datos,meta:{limite,siguienteCursor:estado?await crypto.sellar(estado):null,asOf:corte.toISOString(),definicionVersion:DEFINICION_STOCK_GLOBAL}};
        },{isolationLevel:'RepeatableRead'});
      } catch(e) {
        if(e instanceof ErrorOperacion) throw e;
        if(e instanceof ErrorSeguridadGlobal && e.codigo===400) throw ErrorOperacion.entrada();
        throw ErrorOperacion.noDisponible();
      }
    });
  }
  private async reloj(tx:any): Promise<Date> {
    const filas=await tx.$queryRawUnsafe('SELECT (extract(epoch FROM clock_timestamp())*1000)::bigint::text ms');
    const d=new Date(Number(filas[0].ms));
    if(!Number.isFinite(d.getTime())) throw ErrorOperacion.noDisponible();
    return d;
  }
}
