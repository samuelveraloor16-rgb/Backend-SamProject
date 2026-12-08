import { Client } from 'pg';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {verificarConexionAplicacion}=require('../../../scripts/asistente-local-sandbox.cjs') as {verificarConexionAplicacion:(db:{query:(sql:string)=>Promise<{rows:Record<string,unknown>[]}>})=>Promise<unknown>};
describe('Registro LAN: identidad SELECT-only con mínimo privilegio real',()=>{
  test('rechaza destino ajeno antes de abrir guard',async()=>{
    await expect(verificarConexionAplicacion({query:async()=>({rows:[{db:'principal'}]})})).rejects.toThrow('IDENTITY_MISMATCH');
  });
  test('conexión app real sin permiso data_directory conserva sysid/OID/DATA por guard existente',async()=>{
    const a=JSON.parse(readFileSync(resolve('.expo-go-sandbox-b679e217/private/app-credentials.json'),'utf8')) as {host:string;port:number;user:string;password:string;database:string};
    const db=new Client({...a,connectionTimeoutMillis:3000});
    try{
      await db.connect();
      await expect(db.query("SELECT current_setting('data_directory')")).rejects.toMatchObject({code:'42501'});
      await expect(verificarConexionAplicacion(db)).resolves.toEqual({identidadVerificada:true,dataVerificadoPorGuard:true});
      await expect(verificarConexionAplicacion({query:async sql=>({rows:(await db.query(sql)).rows.map(r=>({...r,started:'otro-postmaster'}))})})).rejects.toThrow('IDENTITY_MISMATCH');
    }finally{await db.end();}
  },15000);
});
