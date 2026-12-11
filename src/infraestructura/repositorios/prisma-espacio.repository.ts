import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { decidirResolucionInvitacion, normalizarCorreoInvitacion, INVITACION_TTL_MS } from '../../dominio/invitaciones/resolucion-invitacion';
import { appendHistorial } from './prisma-historial-append';
import type {
  EspacioRepository,
  EspacioEntity,
  EspacioConMembresia,
  MembresiaEntity,
  InvitacionEntity,
  DatosCrearInvitacion,
  RolEspacio,
  SelectorInvitacion,
  ResolucionInvitacion,
  ResultadoResolverInvitacion,
  InvitacionPendientePublica,
  MiembroEspacioPublico,
  GestionMembresia,
} from '../../dominio/puertos/espacio.repository';
import { PrismaService } from '../prisma/prisma.service';

function aEspacio(e: {
  id: string;
  nombre: string;
  esPersonal: boolean;
  asistenteActivo: boolean;
  creadoEn: Date;
  actualizadoEn: Date;
}): EspacioEntity {
  return { ...e };
}

function aMembresia(m: {
  id: string;
  usuarioId: string;
  espacioId: string;
  rol: string;
  creadoEn: Date;
}): MembresiaEntity {
  return { ...m, rol: m.rol as RolEspacio };
}

@Injectable()
export class PrismaEspacioRepository implements EspacioRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listarDeUsuario(usuarioId: string): Promise<EspacioConMembresia[]> {
    const membresias = await this.prisma.membresia.findMany({
      where: { usuarioId },
      include: { espacio: true },
    });
    const espacioIds = membresias.map((m) => m.espacioId);
    const conteos = await this.prisma.membresia.groupBy({
      by: ['espacioId'],
      where: { espacioId: { in: espacioIds } },
      _count: { _all: true },
    });
    const totalPorEspacio = new Map(conteos.map((c) => [c.espacioId, c._count._all]));
    return membresias.map((m) => ({
      espacio: aEspacio(m.espacio),
      miRol: m.rol as RolEspacio,
      totalMiembros: totalPorEspacio.get(m.espacioId) ?? 1,
    }));
  }

  async buscarPorId(id: string): Promise<EspacioEntity | null> {
    const e = await this.prisma.espacioDeTrabajo.findUnique({ where: { id } });
    return e ? aEspacio(e) : null;
  }

  async obtenerMembresia(espacioId: string, usuarioId: string): Promise<MembresiaEntity | null> {
    const m = await this.prisma.membresia.findUnique({
      where: { usuarioId_espacioId: { usuarioId, espacioId } },
    });
    return m ? aMembresia(m) : null;
  }

  async crearConAdmin(datos: { nombre: string; creadorId: string }): Promise<EspacioEntity> {
    const espacio = await this.prisma.$transaction(async (tx) => {
      const nuevo = await tx.espacioDeTrabajo.create({
        data: { nombre: datos.nombre, esPersonal: false },
      });
      await tx.membresia.create({
        data: { usuarioId: datos.creadorId, espacioId: nuevo.id, rol: 'ADMINISTRADOR' },
      });
      const bandeja = await tx.proyecto.create({
        data: { nombre: 'Bandeja de entrada', esBandejaDeEntrada: true, espacioId: nuevo.id },
      });
      await appendHistorial(tx, { entidad: 'PROYECTO', entidadId: bandeja.id, proyectoId: bandeja.id, espacioId: nuevo.id, usuarioId: datos.creadorId }, 'CREADO');
      return nuevo;
    });
    return aEspacio(espacio);
  }

  async actualizar(
    id: string,
    datos: { nombre?: string; asistenteActivo?: boolean },
  ): Promise<EspacioEntity> {
    const e = await this.prisma.espacioDeTrabajo.update({
      where: { id },
      data: {
        ...(datos.nombre !== undefined ? { nombre: datos.nombre } : {}),
        ...(datos.asistenteActivo !== undefined ? { asistenteActivo: datos.asistenteActivo } : {}),
      },
    });
    return aEspacio(e);
  }

  contarMiembros(espacioId: string): Promise<number> {
    return this.prisma.membresia.count({ where: { espacioId } });
  }

  contarAdministradores(espacioId: string): Promise<number> {
    return this.prisma.membresia.count({ where: { espacioId, rol: 'ADMINISTRADOR' } });
  }

  async buscarUsuarioPorEmail(email: string): Promise<{ id: string; email: string } | null> {
    const u = await this.prisma.usuario.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
    return u;
  }

  async crearInvitacion(datos: DatosCrearInvitacion): Promise<InvitacionEntity> {
    // Mismo protocolo usuario(s) -> espacio que la resolución preparada. El lock
    // de espacio serializa dos emisiones y el consumo, sin índices de tiempo volátiles.
    return this.prisma.$transaction(async (tx) => {
      if (!datos.invitadoPorId) throw new ForbiddenException('Se requiere el rol de administrador del espacio');
      const email = normalizarCorreoInvitacion(datos.email);
      const candidatos = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "usuarios" WHERE lower(btrim("email")) = ${email}`;
      const ids = [...new Set([datos.invitadoPorId,...candidatos.map(u=>u.id)])].sort();
      const usuarios = await tx.$queryRaw<{id:string;email:string}[]>`SELECT "id", "email" FROM "usuarios" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR KEY SHARE`;
      const [espacio] = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "espacios_de_trabajo" WHERE "id" = ${datos.espacioId} FOR UPDATE`;
      if (!espacio) throw new NotFoundException('Espacio no encontrado');
      const [admin] = await tx.$queryRaw<{rol:RolEspacio}[]>`SELECT "rol" FROM "membresias" WHERE "espacioId" = ${espacio.id} AND "usuarioId" = ${datos.invitadoPorId} FOR SHARE`;
      if (!admin) throw new NotFoundException('Espacio no encontrado');
      if (admin.rol !== 'ADMINISTRADOR') throw new ForbiddenException('Se requiere el rol de administrador del espacio');
      const receptores = usuarios.filter(u=>normalizarCorreoInvitacion(u.email)===email);
      if (receptores.length !== 1) throw new BadRequestException('No hay un destinatario registrado disponible para ese correo');
      if (receptores[0]!.id === datos.invitadoPorId) throw new ConflictException('No puedes invitarte a tu propio espacio');
      const [miembro] = await tx.$queryRaw<{existe:boolean}[]>`SELECT EXISTS (SELECT 1 FROM "membresias" m JOIN "usuarios" u ON u."id" = m."usuarioId" WHERE m."espacioId" = ${espacio.id} AND lower(btrim(u."email")) = ${email}) AS existe`;
      if (miembro?.existe) throw new ConflictException('El usuario ya es miembro del espacio');
      // adapter-pg instalado normaliza timestamptz perdiendo su offset. Entregar
      // timestamp UTC explícito antes de decodificarlo como Date (sin cambiar TZ).
      const [reloj] = await tx.$queryRaw<{ahora:Date}[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora`;
      if (!reloj) throw new Error('Reloj de invitación no disponible');
      const [pendiente] = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "invitaciones" WHERE "espacioId" = ${espacio.id} AND lower(btrim("email")) = ${email} AND "resultado" = 'PENDIENTE' AND "aceptadaEn" IS NULL AND "resueltaEn" IS NULL AND "resueltoPorUsuarioId" IS NULL AND "expiraEn" > ${reloj.ahora} LIMIT 1`;
      if (pendiente) throw new ConflictException('Ya existe una invitación pendiente para ese correo en el espacio');
      const creada = await tx.invitacion.create({ data: {...datos,email,expiraEn:new Date(reloj.ahora.getTime()+INVITACION_TTL_MS)} });
      const [i] = await tx.$queryRaw<InvitacionEntity[]>`SELECT * FROM "invitaciones" WHERE "id" = ${creada.id}`;
      if (!i) throw new Error('Invitación creada no encontrada');
      return i;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async listarInvitacionesPendientes(usuarioId:string, tipo:'RECIBIDAS'|'ENVIADAS', page:number, pageSize:number):Promise<{datos:InvitacionPendientePublica[];total:number}> {
    return this.prisma.$transaction(async tx=>{
      const [usuario] = await tx.$queryRaw<{email:string}[]>`SELECT "email" FROM "usuarios" WHERE "id" = ${usuarioId} FOR KEY SHARE`;
      if (!usuario) throw new NotFoundException('Usuario no encontrado');
      const [reloj] = await tx.$queryRaw<{ahora:Date}[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora`;
      if (!reloj) throw new Error('Reloj de listado no disponible');
      const alcance = tipo==='RECIBIDAS'
        ? Prisma.sql`lower(btrim(i."email")) = ${normalizarCorreoInvitacion(usuario.email)}`
        : Prisma.sql`i."invitadoPorId" = ${usuarioId} AND EXISTS (SELECT 1 FROM "membresias" m WHERE m."espacioId" = i."espacioId" AND m."usuarioId" = ${usuarioId} AND m."rol" = 'ADMINISTRADOR')`;
      const filtro = Prisma.sql`${alcance} AND i."resultado" = 'PENDIENTE' AND i."aceptadaEn" IS NULL AND i."resueltaEn" IS NULL AND i."resueltoPorUsuarioId" IS NULL AND i."expiraEn" > ${reloj.ahora}`;
      const [conteo] = await tx.$queryRaw<{total:number}[]>(Prisma.sql`SELECT count(*)::int total FROM "invitaciones" i JOIN "espacios_de_trabajo" e ON e."id" = i."espacioId" WHERE ${filtro}`);
      const filas = await tx.$queryRaw<Array<{id:string;email:string;rol:RolEspacio;espacioId:string;espacioNombre:string;expiraEn:Date;creadoEn:Date}>>(Prisma.sql`SELECT i."id",i."email",i."rol",e."id" AS "espacioId",e."nombre" AS "espacioNombre",i."expiraEn",i."creadoEn" FROM "invitaciones" i JOIN "espacios_de_trabajo" e ON e."id" = i."espacioId" WHERE ${filtro} ORDER BY i."creadoEn" DESC,i."id" ASC LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}`);
      return {total:conteo?.total??0,datos:filas.map(i=>({id:i.id,email:i.email,rol:i.rol,estado:'PENDIENTE' as const,espacio:{id:i.espacioId,nombre:i.espacioNombre},expiraEn:i.expiraEn,creadoEn:i.creadoEn}))};
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }

  async buscarInvitacionPorTokenHash(tokenHash: string): Promise<InvitacionEntity | null> {
    const [i] = await this.prisma.$queryRaw<InvitacionEntity[]>`SELECT * FROM "invitaciones" WHERE "tokenHash" = ${tokenHash}`;
    return i ?? null;
  }

  async resolverInvitacion(datos: {
    selector: SelectorInvitacion;
    usuarioId: string;
    resolucion: ResolucionInvitacion;
  }): Promise<ResultadoResolverInvitacion> {
    try {
      return await this.prisma.$transaction(async (tx): Promise<ResultadoResolverInvitacion> => {
        // Orden estable: usuario -> espacio -> invitación. READ COMMITTED relee tras esperar.
        // El lock usuario impide cambiar email durante la comprobación/consumo.
        const [usuario] = await tx.$queryRaw<{ id: string; email: string }[]>`
          SELECT "id", "email" FROM "usuarios" WHERE "id" = ${datos.usuarioId} FOR UPDATE`;
        if (!usuario) return { error: 'USUARIO_NO_ENCONTRADO' };
        const filtro = datos.selector.id !== undefined
          ? Prisma.sql`"id" = ${datos.selector.id} AND lower(btrim("email")) = ${normalizarCorreoInvitacion(usuario.email)}`
          : Prisma.sql`"tokenHash" = ${datos.selector.tokenHash}`;
        const [referencia] = await tx.$queryRaw<{ espacioId: string }[]>`
          SELECT "espacioId" FROM "invitaciones" WHERE ${filtro}`;
        if (!referencia) return { error: 'INVALIDA' };
        // Serializa también invitaciones duplicadas del mismo espacio, sin fusionar roles.
        const [espacio] = await tx.$queryRaw<{ id: string; nombre: string }[]>`
          SELECT "id", "nombre" FROM "espacios_de_trabajo" WHERE "id" = ${referencia.espacioId} FOR UPDATE`;
        if (!espacio) return { error: 'ESPACIO_NO_ENCONTRADO' };
        const [i] = await tx.$queryRaw<InvitacionEntity[]>`SELECT * FROM "invitaciones" WHERE ${filtro} FOR UPDATE`;
        if (!i || i.espacioId !== espacio.id) return { error: 'INVALIDA' };
        // Tiempo real después de adquirir locks: no aceptar por hora anterior a la espera.
        const [reloj] = await tx.$queryRaw<{ ahora: Date }[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS ahora`;
        if (!reloj) throw new Error('Reloj de resolución no disponible');
        const decision = decidirResolucionInvitacion(i, usuario, datos.resolucion, reloj.ahora);
        if (decision !== 'CONSUMIR' && decision !== 'REPETIR') return { error: decision };
        const actual = await tx.membresia.findUnique({
          where: { usuarioId_espacioId: { usuarioId: usuario.id, espacioId: espacio.id } },
        });
        if (datos.resolucion === 'ACEPTADA') {
          if (decision === 'CONSUMIR' && actual) return { error: 'YA_MIEMBRO' };
          if (decision === 'REPETIR' && !actual) return { error: 'CONFLICTO' };
          if (decision === 'CONSUMIR') {
            // Correo normalizado puede corresponder a usuarios legacy con distinta caja.
            // Una invitación duplicada anterior a un consumo no acredita reingreso/ascenso.
            const email = normalizarCorreoInvitacion(usuario.email);
            const [duplicados] = await tx.$queryRaw<{ miembroDelCorreo: boolean; consumoAnterior: boolean }[]>`
              SELECT EXISTS (
                SELECT 1 FROM "membresias" m JOIN "usuarios" u ON u."id" = m."usuarioId"
                WHERE m."espacioId" = ${espacio.id} AND lower(btrim(u."email")) = ${email}
              ) AS "miembroDelCorreo", EXISTS (
                SELECT 1 FROM "invitaciones" otra
                WHERE otra."espacioId" = ${espacio.id} AND otra."id" <> ${i.id}
                  AND lower(btrim(otra."email")) = ${email}
                  AND (otra."aceptadaEn" IS NOT NULL OR otra."resultado" = 'ACEPTADA')
                  AND COALESCE(otra."resueltaEn", otra."aceptadaEn") >= ${i.creadoEn}
              ) AS "consumoAnterior"`;
            if (!duplicados) throw new Error('Comprobación de duplicados no disponible');
            if (duplicados.miembroDelCorreo) return { error: 'YA_MIEMBRO' };
            if (duplicados.consumoAnterior) return { error: 'CONFLICTO' };
          }
        }
        if (decision === 'REPETIR') {
          return { resultado: datos.resolucion, espacio, membresia: actual ? aMembresia(actual) : null };
        }
        const consumidas = await tx.$executeRaw`
          UPDATE "invitaciones"
          SET "resultado" = CAST(${datos.resolucion} AS "ResultadoInvitacion"),
              "resueltoPorUsuarioId" = ${usuario.id}, "resueltaEn" = ${reloj.ahora},
              "aceptadaEn" = CASE WHEN ${datos.resolucion} = 'ACEPTADA' THEN CAST(${reloj.ahora} AS timestamp(3)) ELSE NULL END
          WHERE "id" = ${i.id} AND "resultado" = 'PENDIENTE' AND "aceptadaEn" IS NULL
            AND "resueltoPorUsuarioId" IS NULL AND "resueltaEn" IS NULL AND "expiraEn" > ${reloj.ahora}`;
        if (consumidas !== 1) return { error: 'CONFLICTO' };
        const nueva = datos.resolucion === 'ACEPTADA'
          ? await tx.membresia.create({ data: { usuarioId: usuario.id, espacioId: espacio.id, rol: i.rol } })
          : null;
        return { resultado: datos.resolucion, espacio, membresia: nueva ? aMembresia(nueva) : null };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    } catch (error) {
      // Una creación concurrente externa al protocolo revierte también el consumo.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { error: 'YA_MIEMBRO' };
      throw error;
    }
  }

  async listarMiembros(espacioId: string, actorId: string, page: number, pageSize: number): Promise<{ datos: MiembroEspacioPublico[]; total: number; totalAdministradores: number }> {
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id" = ${actorId} FOR KEY SHARE`;
      const [espacio] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "espacios_de_trabajo" WHERE "id" = ${espacioId} FOR SHARE`;
      if (!espacio) throw new NotFoundException('Espacio no encontrado');
      // Una sola sentencia: autorización, conteos SIN paginar y página comparten
      // snapshot SQL, incluso si la página queda vacía. El lock de espacio sigue
      // serializando esta lectura con las mutaciones RF07/invitaciones.
      const [fila] = await tx.$queryRaw<Array<{ autorizado: boolean; datos: MiembroEspacioPublico[]; total: number; totalAdministradores: number }>>`
        WITH autorizacion AS MATERIALIZED (
          SELECT 1 FROM "membresias" WHERE "espacioId"=${espacioId} AND "usuarioId"=${actorId}
        ), miembros AS MATERIALIZED (
          SELECT m."usuarioId",u."nombre",u."email",m."rol",m."creadoEn"
          FROM "membresias" m JOIN "usuarios" u ON u."id"=m."usuarioId"
          WHERE m."espacioId"=${espacioId} AND EXISTS (SELECT 1 FROM autorizacion)
        )
        SELECT EXISTS (SELECT 1 FROM autorizacion) AS autorizado,
          count(*)::int AS total,
          (count(*) FILTER (WHERE "rol"='ADMINISTRADOR'))::int AS "totalAdministradores",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('usuarioId',p."usuarioId",'nombre',p."nombre",'email',p."email",'rol',p."rol") ORDER BY p."creadoEn" ASC,p."usuarioId" ASC)
            FROM (SELECT * FROM miembros ORDER BY "creadoEn" ASC,"usuarioId" ASC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}) p),'[]'::jsonb) AS datos
        FROM miembros`;
      if (!fila?.autorizado) throw new NotFoundException('Espacio no encontrado');
      return { datos: fila.datos, total: fila.total, totalAdministradores: fila.totalAdministradores };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async gestionarMembresia(datos: GestionMembresia): Promise<MembresiaEntity | null> {
    return this.prisma.$transaction(async tx => {
      // Mismo orden que invitaciones: usuarios ordenados -> espacio -> membresías.
      const ids = [...new Set([datos.actorId, datos.objetivoId])].sort();
      await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR UPDATE`;
      const [espacio] = await tx.$queryRaw<{ id: string; esPersonal: boolean }[]>`SELECT "id","esPersonal" FROM "espacios_de_trabajo" WHERE "id" = ${datos.espacioId} FOR UPDATE`;
      if (!espacio) throw new NotFoundException('Espacio no encontrado');
      const miembros = await tx.$queryRaw<MembresiaEntity[]>`SELECT * FROM "membresias" WHERE "espacioId" = ${espacio.id} ORDER BY "usuarioId" FOR UPDATE`;
      const actor = miembros.find(m => m.usuarioId === datos.actorId);
      if (!actor) throw new NotFoundException('Espacio no encontrado');
      if (datos.accion !== 'SALIR' && actor.rol !== 'ADMINISTRADOR') throw new ForbiddenException('Se requiere el rol de administrador del espacio');
      if (datos.accion === 'SALIR' && datos.objetivoId !== datos.actorId) throw new ForbiddenException('Solo puedes salir con tu propia membresía');
      const objetivo = miembros.find(m => m.usuarioId === datos.objetivoId);
      if (!objetivo) throw new NotFoundException('Miembro no encontrado');
      const pierdeAdmin = objetivo.rol === 'ADMINISTRADOR' && (datos.accion !== 'ROL' || datos.rol === 'MIEMBRO');
      if (pierdeAdmin && miembros.filter(m => m.rol === 'ADMINISTRADOR').length <= 1) throw new ConflictException('Debe quedar al menos un administrador en el espacio. Transfiere el rol antes.');
      if (datos.accion === 'QUITAR' && datos.objetivoId !== datos.actorId && objetivo.rol === 'ADMINISTRADOR') throw new ConflictException('Primero cambia su rol a miembro');
      if (datos.accion === 'ROL') {
        if (objetivo.rol === datos.rol) return objetivo;
        return aMembresia(await tx.membresia.update({ where: { id: objetivo.id }, data: { rol: datos.rol } }));
      }
      // Quitar membresía no elimina Usuario, tareas ni ProyectoMiembro; no existe
      // FK de estas entidades a Membresia. Se conserva la política previa.
      await tx.membresia.delete({ where: { id: objetivo.id } });
      return null;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
