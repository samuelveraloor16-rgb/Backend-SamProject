import { DynamicModule, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { USUARIO_REPOSITORY, type UsuarioRepository } from '../../../dominio/puertos/usuario.repository';
import type { ConfigGroqPreparada } from '../../../infraestructura/ia/config-groq';
import { PrismaModule } from '../../../infraestructura/prisma/prisma.module';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaUsuarioRepository } from '../../../infraestructura/repositorios/prisma-usuario.repository';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { registrarFallbackUniversal } from '../../../infraestructura/ia/registro-fallback-universal';
import { JwtStrategy } from '../jwt.strategy';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { ConsentimientoGroqController, CONSENTIMIENTO_GROQ } from './consentimiento-groq.controller';
import { ConsentimientoGroq } from './consentimiento-groq';
import { crearFallbackUniversalGroq } from './fallback-universal-groq';

const GROQ_INTERNO = Symbol('GROQ_INTERNO');
type Opciones = {config:ConfigGroqPreparada;leerClave():string;medirEntradaExacta(cuerpo:string):Promise<number>;exigirEgresoPrivado():void;
  fallbackAutomatico():boolean;validarDestino?:(prisma:PrismaService)=>Promise<void>};
@Module({}) class AsistenteGroqUniversalInternoModule {}

class RegistroGroqUniversal implements OnModuleDestroy {
  constructor(readonly identidad:(token:string)=>JwtIdentidadAsistente,private readonly retirar:()=>void){}
  onModuleDestroy(){this.retirar();}
}

/** El host privado solo añade consentimiento y el adaptador del endpoint universal.
 * No publica la ruta Groq histórica ni crea otra cuota/conversación. */
export function prepararModuloGroqInterno(habilitado:unknown=false,opciones?:Opciones):DynamicModule {
  if(habilitado!==true)return{module:AsistenteGroqUniversalInternoModule};
  if(!opciones||typeof opciones.leerClave!=='function'||typeof opciones.medirEntradaExacta!=='function'||typeof opciones.exigirEgresoPrivado!=='function'||typeof opciones.fallbackAutomatico!=='function')throw new Error('PREPARACION_GROQ_INCOMPLETA');
  return{module:AsistenteGroqUniversalInternoModule,
    imports:[ConfigModule,PrismaModule,PassportModule.register({defaultStrategy:'jwt'}),JwtModule.registerAsync({imports:[ConfigModule],inject:[ConfigService],useFactory:(c:ConfigService)=>({secret:c.get<string>('JWT_SECRET')})})],
    controllers:[ConsentimientoGroqController],providers:[JwtStrategy,Jwt17B2Guard,PrismaUsuarioRepository,{provide:USUARIO_REPOSITORY,useExisting:PrismaUsuarioRepository},
      {provide:GROQ_INTERNO,inject:[PrismaService,JwtService,USUARIO_REPOSITORY],useFactory:async(prisma:PrismaService,jwt:JwtService,usuarios:UsuarioRepository)=>{
        await opciones.validarDestino?.(prisma);
        const identidad=(token:string)=>new JwtIdentidadAsistente(jwt,usuarios,()=>token);
        const retirar=registrarFallbackUniversal(prisma,crearFallbackUniversalGroq({prisma,...opciones}));
        return new RegistroGroqUniversal(identidad,retirar);
      }},
      {provide:CONSENTIMIENTO_GROQ,inject:[PrismaService,GROQ_INTERNO],useFactory:(prisma:PrismaService,g:RegistroGroqUniversal)=>{
        const store=new ConsentimientoGroq(prisma);return{verificar:async(token:string,id:string)=>(await g.identidad(token).verificarActual())?.usuarioId===id,
          vigente:(id:string)=>store.vigente(id),aceptar:(id:string)=>store.aceptar(id),retirar:(id:string)=>store.retirar(id)};
      }}]};
}
