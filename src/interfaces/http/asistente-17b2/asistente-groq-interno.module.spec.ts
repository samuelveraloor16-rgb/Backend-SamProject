import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import type { ConfigGroqPreparada } from '../../../infraestructura/ia/config-groq';
import { prepararModuloGroqInterno } from './asistente-groq-interno.module';

describe('Composición Groq universal privada, sin publicación histórica ni red',()=>{
  const opciones={config:{} as ConfigGroqPreparada,leerClave:jest.fn(()=>{throw Error('NO_LEER');}),medirEntradaExacta:jest.fn(async()=>1),
    exigirEgresoPrivado:jest.fn(),fallbackAutomatico:jest.fn(()=>false)};
  afterEach(()=>jest.restoreAllMocks());
  test.each([undefined,false,'true',1,null])('OFF %p no construye dependencias',valor=>{
    const m=prepararModuloGroqInterno(valor,opciones);expect(m.controllers).toBeUndefined();expect(m.providers).toBeUndefined();
  });
  test('ON publica únicamente consentimiento y registra el fallback que consume el universal',async()=>{
    const metadata=prepararModuloGroqInterno(true,opciones);
    expect(metadata.controllers?.map(c=>c.name)).toEqual(['ConsentimientoGroqController']);
    expect(JSON.stringify(metadata.controllers)).not.toMatch(/AsistenteGroq|ConsumoLocal/);
    const prisma={};
    const mod=await Test.createTestingModule({imports:[metadata]})
      .overrideProvider(ConfigService).useValue({get:()=> 'JWT_FIXTURE'})
      .overrideProvider(JwtService).useValue({verifyAsync:jest.fn()})
      .overrideProvider(PrismaService).useValue(prisma).compile();
    try{expect(opciones.leerClave).not.toHaveBeenCalled();expect(opciones.medirEntradaExacta).not.toHaveBeenCalled();}
    finally{await mod.close();}
  });
});
