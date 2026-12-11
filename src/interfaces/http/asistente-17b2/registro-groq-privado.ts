import { leerConfigGroq } from '../../../infraestructura/ia/config-groq';
import { obtenerMedidorGroqLocal } from '../../../infraestructura/ia/tokenizer-groq-local';
import { prepararModuloGroqInterno } from './asistente-groq-interno.module';
import { VERSION_AVISO_GROQ } from './aviso-groq';
import { resolve } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';

const requisitos=['SAM_GROQ_DATOS_REALES_APROBADOS','SAM_GROQ_MEDICION_CONSERVADORA_APROBADA','SAM_GROQ_PREFLIGHT_APROBADO'];
/** Punto futuro de import servidor, NO llamado por AppModule. Registro y egreso
 * independientes; sin lectura de clave/DPAPI al preparar. Ningún DTO habilita gates. */
export function prepararRegistroGroqPrivado(env:Readonly<Record<string,string|undefined>>, directorioBackend=process.cwd()) {
  const flag=(k:string)=>Object.getOwnPropertyDescriptor(env,k)?.value==='true';
  if(!flag('SAM_GROQ_REGISTRO_APROBADO')) return prepararModuloGroqInterno(false);
  if(requisitos.some(k=>!flag(k)) || env.SAM_GROQ_AVISO_VERSION!==VERSION_AVISO_GROQ) throw new Error('ACTIVACION_GROQ_NO_APROBADA');
  const configEnv:Record<string,string|undefined>={};
  for(const key of Object.keys(env)) if(key.startsWith('AI_') || key.startsWith('IA_')) {
    const d=Object.getOwnPropertyDescriptor(env,key);if(!d || !Object.hasOwn(d,'value')) throw new Error('ACTIVACION_GROQ_NO_APROBADA');
    // La configuración solo necesita PRESENCIA. No copia el valor de la clave.
    configEnv[key]=key==='AI_API_KEY'?undefined:d.value as string|undefined;
  }
  const config=leerConfigGroq(configEnv);if(config.provider!=='groq') throw new Error('ACTIVACION_GROQ_NO_APROBADA');
  if(config.limites.inputPorLlamada>2150 || config.limites.outputPorLlamada>500 || config.rateLimits.maxConcurrency!==1 || config.rateLimits.rpm>30 || config.rateLimits.rpd>1000 ||
    config.rateLimits.tpm>8000 || config.rateLimits.tpd>200000) throw new Error('ACTIVACION_GROQ_NO_APROBADA');
   const medirEntradaExacta=obtenerMedidorGroqLocal(undefined,directorioBackend);
   // La configuración operativa NO secreta existente es reversible y se relee:
   // cerrar en disco tiene efecto en próximas peticiones, no cambia cuotas ni custodia.
   const archivoOperacion = resolve(directorioBackend, '.expo-go-sandbox-b679e217/mvp-groq-launch.json');
   const fallbackAutomatico = () => {
     if (!existsSync(archivoOperacion)) return false;
     try {
       const c: unknown = JSON.parse(readFileSync(archivoOperacion, 'utf8'));
       if (!c || typeof c !== 'object' || Array.isArray(c)) return false;
       const o = c as Record<string, unknown>;
       return Object.keys(o).length === 3 && o.version === 'groq-lan-v1' && o.habilitado === true && o.egreso === true && flag('SAM_GROQ_EGRESO_APROBADO');
     } catch { return false; }
   };
   const exigirEgresoPrivado=()=>{
     if(!flag('SAM_GROQ_REGISTRO_APROBADO') || !fallbackAutomatico() || requisitos.some(k=>!flag(k)) ||
      env.SAM_GROQ_AVISO_VERSION!==VERSION_AVISO_GROQ) throw new Error('EGRESO_GROQ_OFF');
  };
   return prepararModuloGroqInterno(true,{config,medirEntradaExacta,exigirEgresoPrivado,fallbackAutomatico,
    validarDestino:async prisma=>{
      // Mismo guard fijo, aplicado a la conexión REAL del módulo; no basta un flag
      // ni que otro proceso haya comprobado un DSN distinto. SQL fijo sin secretos.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const guard=require(resolve(directorioBackend,'scripts/asistente-local-sandbox.cjs')) as {verificarConexionAplicacion(c:{query(sql:string):Promise<{rows:unknown}>}):Promise<unknown>};
      await guard.verificarConexionAplicacion({query:async sql=>({rows:await prisma.$queryRawUnsafe(sql)})});
    }, leerClave:()=>{
    exigirEgresoPrivado();const d=Object.getOwnPropertyDescriptor(env,'AI_API_KEY');
    if(!d || !Object.hasOwn(d,'value') || typeof d.value!=='string' || !/^[A-Za-z0-9_-]{20,256}$/.test(d.value)) throw new Error('CUSTODIA_GROQ_NO_DISPONIBLE');
    return d.value as string;
  }});
}
