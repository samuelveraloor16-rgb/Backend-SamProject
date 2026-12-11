import { DynamicModule } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { USUARIO_REPOSITORY, type UsuarioRepository } from '../../../dominio/puertos/usuario.repository';
import type { ConfigGroqPreparada } from '../../../infraestructura/ia/config-groq';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { PrismaCuotaAsistente17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { ProveedorNoConfigurado17B2 } from '../../../infraestructura/seguridad/proveedor-no-configurado-17b2';
import { prepararModuloInternoAsistenteB1 } from './asistente-b1.module';
import { componerFronteraGroq } from './componer-frontera-groq';
import { CONSUMO_LOCAL } from './consumo-local.controller';
import { FRONTERA_17B2 } from './frontera-17b2';
import { AsistenteGroqController } from './asistente-groq.controller';
import { ConsentimientoGroqController, CONSENTIMIENTO_GROQ } from './consentimiento-groq.controller';
import { ConsentimientoGroq } from './consentimiento-groq';

const GROQ_INTERNO = Symbol('GROQ_INTERNO');
type Opciones = { config: ConfigGroqPreparada; leerClave(): string; medirEntradaExacta(cuerpo: string): Promise<number>; exigirEgresoPrivado?:()=>void;
  fallbackAutomatico?:()=>boolean;
  validarDestino?:(prisma:PrismaService)=>Promise<void> };

/** Grafo privado sin registro de bootstrap. true NO abre el gate de egreso ni publica rutas. */
export function prepararModuloGroqInterno(habilitado: unknown = false, opciones?: Opciones): DynamicModule {
  if (habilitado !== true) return prepararModuloInternoAsistenteB1(false);
  if (!opciones || typeof opciones.leerClave !== 'function' || typeof opciones.medirEntradaExacta !== 'function') {
    throw new Error('PREPARACION_GROQ_INCOMPLETA');
  }
  const base = prepararModuloInternoAsistenteB1(true);
  const providers = base.providers!.filter(p => p !== PrismaCuotaAsistente17C && p !== ProveedorNoConfigurado17B2 &&
    !(typeof p === 'object' && 'provide' in p && [FRONTERA_17B2, CONSUMO_LOCAL, PrismaCuotaAsistente17C].includes(p.provide as never)));
  return { ...base, controllers:[AsistenteGroqController, ConsentimientoGroqController, ...base.controllers!.filter(c=>c.name!=='Asistente17B2Controller')], providers: [...providers,
    { provide: GROQ_INTERNO, inject: [PrismaService, JwtService, USUARIO_REPOSITORY, PrismaAccesoResumenProyecto],
      useFactory: async (prisma: PrismaService, jwt: JwtService, usuarios: UsuarioRepository, acceso: PrismaAccesoResumenProyecto) => {
        await opciones.validarDestino?.(prisma);
        const identidad = (token: string) => new JwtIdentidadAsistente(jwt, usuarios, () => token);
        return { identidad, frontera: componerFronteraGroq({ prisma, identidad, acceso, ...opciones }) };
      } },
    { provide: FRONTERA_17B2, inject: [GROQ_INTERNO], useFactory: (g: GrafoGroq) => g.frontera },
    { provide: CONSUMO_LOCAL, inject: [GROQ_INTERNO], useFactory: (g: GrafoGroq) => ({
      verificar: async (token: string, usuarioId: string) => (await g.identidad(token).verificarActual())?.usuarioId === usuarioId,
      leer: (usuarioId: string) => g.frontera.consumoPropio(usuarioId),
    }) },
    { provide: CONSENTIMIENTO_GROQ, inject:[PrismaService,GROQ_INTERNO], useFactory:(prisma:PrismaService,g:GrafoGroq)=>{
      const store=new ConsentimientoGroq(prisma);
      return { verificar:async(token:string,id:string)=>(await g.identidad(token).verificarActual())?.usuarioId===id,
        vigente:(id:string)=>store.vigente(id), aceptar:(id:string)=>store.aceptar(id), retirar:(id:string)=>store.retirar(id) };
    } },
  ] };
}

type GrafoGroq = { identidad:(token:string)=>JwtIdentidadAsistente; frontera:ReturnType<typeof componerFronteraGroq> };
