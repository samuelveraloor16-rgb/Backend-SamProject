import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { PeticionDurable, VentanaConsulta } from '../../../infraestructura/repositorios/prisma-consulta-durable';

/** Doble estricto de driver para regresiones HTTP. Concurrencia/durabilidad solo se acreditan con PG. */
export class DobleConsultaDurable {
  private ventana?:VentanaConsulta;
  private readonly peticiones=new Map<string,PeticionDurable>();
  readonly ahora=new Date('2026-12-10T12:00:00Z');
  constructor(private readonly leer:()=>number,private readonly escribir:(n:number)=>void){}
  query(q:Prisma.Sql):unknown[]|undefined{
    const s=q.sql,v=q.values;
    if(s.includes('relaciones FROM proyectos'))return[{relaciones:{sintetico:true}}];
    if(s==='SELECT clock_timestamp() AS ahora')return[{ahora:this.ahora}];
    if(s.includes('FROM preferencias_zona_usuario'))return[];
    if(s.includes('UPDATE "cuotas_asistente_reservas"')&&s.includes('RETURNING'))return[];
    if(s.startsWith('SELECT timezone('))return[{timezone:new Date('2000-01-01')}];
    if(s.includes('FROM asistente_ventanas')&&s.includes('ORDER BY fin DESC'))return this.ventana?[{...this.ventana,consumidas:this.leer()}]:[];
    if(s.includes('WITH r AS (SELECT')&&s.includes('fechas AS'))return[{inicio:new Date('2026-12-10T00:00:00Z'),fin:new Date('2026-12-11T00:00:00Z'),heredadas:this.leer()}];
    if(s.includes('FROM asistente_peticiones WHERE')){
      const r=this.peticiones.get(`${String(v[0])}:${String(v[1])}`);return r?[{...r}]:[];
    }
    if(s.startsWith('UPDATE asistente_peticiones')){
      if(s.includes('"venceEn"<='))return[];
      const confirmando=s.includes("estado='CONFIRMADA'");
      const offset=confirmando?2:0;
      const r=this.peticiones.get(`${String(v[offset])}:${String(v[offset+1])}`);
      if(!r||r.estado!=='RESERVADA'||r.generacion!==v[offset+2])return[];
      r.estado=confirmando?'CONFIRMADA':'LIBERADA';
      if(confirmando){r.resultado=JSON.parse(String(v[0])) as unknown;r.contexto={...(r.contexto as object),evidencia:JSON.parse(String(v[1])) as unknown};}
      return[{ventana:r.ventana}];
    }
    return undefined;
  }
  execute(q:Prisma.Sql):number|undefined{
    const s=q.sql,v=q.values;
    if(s.includes('INSERT INTO asistente_ventanas')){this.ventana={id:String(v[0]),inicio:v[2] as Date,fin:v[3] as Date,zona:String(v[4]),consumidas:Number(v[5])};return 1;}
    if(s.includes('UPDATE asistente_ventanas SET consumidas=consumidas+1')){this.escribir(this.leer()+1);return 1;}
    if(s.includes('UPDATE asistente_ventanas SET consumidas=consumidas-1')){this.escribir(this.leer()-1);return 1;}
    if(s.includes('INSERT INTO asistente_peticiones')){
      const gratis=s.includes("'CONFIRMADA'");
      const r:PeticionDurable={clave:String(v[1]),huella:String(v[2]),ventana:String(v[3]),generacion:String(v[4]??randomUUID()),
        estado:gratis?'CONFIRMADA':'RESERVADA',venceEn:v[5] as Date,contexto:JSON.parse(String(v[6])) as unknown,resultado:gratis?JSON.parse(String(v[7])) as unknown:null};
      this.peticiones.set(`${String(v[0])}:${r.clave}`,r);return 1;
    }
    return undefined;
  }
}
