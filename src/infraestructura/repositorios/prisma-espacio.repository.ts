import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { decidirResolucionInvitacion, normalizarCorreoInvitacion } from '../../dominio/invitaciones/resolucion-invitacion';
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
    // Lectura tipada del SQL nuevo sin regenerar el cliente compartido/LAN.
    return this.prisma.$transaction(async (tx) => {
      const creada = await tx.invitacion.create({ data: datos });
      const [i] = await tx.$queryRaw<InvitacionEntity[]>`SELECT * FROM "invitaciones" WHERE "id" = ${creada.id}`;
      if (!i) throw new Error('Invitación creada no encontrada');
      return i;
    });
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
          ? Prisma.sql`"id" = ${datos.selector.id}`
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
        const [reloj] = await tx.$queryRaw<{ ahora: Date }[]>`SELECT clock_timestamp() AS ahora`;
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
              "aceptadaEn" = CASE WHEN ${datos.resolucion} = 'ACEPTADA' THEN ${reloj.ahora} ELSE NULL END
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

  async actualizarRolMembresia(
    espacioId: string,
    usuarioId: string,
    rol: RolEspacio,
  ): Promise<MembresiaEntity | null> {
    const existente = await this.prisma.membresia.findUnique({
      where: { usuarioId_espacioId: { usuarioId, espacioId } },
    });
    if (!existente) return null;
    const m = await this.prisma.membresia.update({
      where: { usuarioId_espacioId: { usuarioId, espacioId } },
      data: { rol },
    });
    return aMembresia(m);
  }

  async eliminarMembresia(espacioId: string, usuarioId: string): Promise<boolean> {
    const resultado = await this.prisma.membresia.deleteMany({
      where: { espacioId, usuarioId },
    });
    return resultado.count > 0;
  }
}
