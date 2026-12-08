'use strict';
// Parser deliberadamente limitado a ESTE DDL aditivo. No Prisma CLI, DB ni eval.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const MODELS = ['OperadorGlobal','ConcesionGlobal','FactorTotpGlobal','SesionOperacionGlobal','ContextoTemporalGlobal','LimiteGlobal','EventoAuditoriaOperacionGlobal'];
const ENUMS = ['CapacidadOperacionGlobal','ClaseContextoTemporalGlobal','ClaseLimiteGlobal','OperacionAuditoriaGlobal','CategoriaAuditoriaGlobal','ResultadoAuditoriaGlobal'];
const columns = s => [...s.matchAll(/"([^"]+)"/g)].map(m => m[1]);
const defaultName = (table, fields, suffix) => `${[table,...fields].join('_').slice(0,63-suffix.length)}${suffix}`;
function inspect(schema, sql) {
  const expected = { enums:{}, tables:{}, indexes:[], fks:[] };
  const models = new Map(MODELS.map(name => {
    const b = schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`));
    if (!b) throw Error('Missing model');
    return [name, { body:b[1], table:b[1].match(/@@map\("([^"]+)"\)/)[1] }];
  }));
  for (const name of ENUMS) {
    const b = schema.match(new RegExp(`enum ${name} \\{([\\s\\S]*?)\\n\\}`));
    if (!b) throw Error('Missing enum');
    expected.enums[name] = b[1].split('\n').map(s=>s.trim()).filter(Boolean).map(s=>s.match(/@map\("([^"]+)"\)/)?.[1] || s.split(/\s/)[0]);
  }
  for (const {body,table} of models.values()) {
    const t = { columns:{}, pk:[] }; expected.tables[table] = t;
    for (const line of body.split('\n').map(s=>s.trim()).filter(s=>s && !s.startsWith('//'))) {
      const f = line.match(/^(\w+)\s+(\w+)(\?|\[\])?(.*)$/);
      if (!f || models.has(f[2])) continue;
      const [,field,type,modifier,attrs] = f;
      const sqlType = ({String:'TEXT',Int:'INTEGER',Boolean:'BOOLEAN',DateTime:'TIMESTAMPTZ(3)'})[type] || `"${type}"`;
      if (type==='DateTime' && !attrs.includes('@db.Timestamptz(3)')) throw Error('Unsupported time');
      const d = attrs.match(/@default\((.*?)\)/);
      if (d && !attrs.includes('@default(cuid())')) throw Error('Unexpected SQL/client default');
      t.columns[field] = {type:sqlType+(modifier==='[]'?'[]':''), notNull:modifier!=='?' && modifier!=='[]', default:null};
      if (attrs.includes('@id')) t.pk=[field];
      if (attrs.includes('@unique')) expected.indexes.push({name:defaultName(table,[field],'_key'),table,fields:[field],unique:true});
    }
    for (const m of body.matchAll(/@@(id|index|unique)\(\[([^\]]+)\]\)/g)) {
      const fields=m[2].split(',').map(s=>s.trim());
      if (m[1]==='id') t.pk=fields;
      else expected.indexes.push({name:defaultName(table,fields,m[1]==='unique'?'_key':'_idx'),table,fields,unique:m[1]==='unique'});
    }
    t.pkName=`${table}_pkey`;
    for (const m of body.matchAll(/\w+\s+(\w+)\s+@relation\(fields: \[([^\]]+)\], references: \[([^\]]+)\], onDelete: (\w+), onUpdate: (\w+)\)/g)) {
      const fields=m[2].split(',').map(s=>s.trim());
      expected.fks.push({name:defaultName(table,fields,'_fkey'),table,fields,foreignTable:models.get(m[1]).table,
        foreignFields:m[3].split(',').map(s=>s.trim()),onDelete:m[4].toUpperCase(),onUpdate:m[5].toUpperCase()});
    }
  }
  const actual={enums:{},tables:{},indexes:[],fks:[]};
  let rest=sql.replace(/--[^\n]*/g,'');
  rest=rest.replace(/CREATE TYPE "([^"]+)" AS ENUM \(([^;]+)\);/g,(_,name,items)=>{actual.enums[name]=[...items.matchAll(/'([^']+)'/g)].map(m=>m[1]);return '';});
  rest=rest.replace(/CREATE TABLE "([^"]+)" \(([\s\S]*?)\n\);/g,(_,table,body)=>{
    const t={columns:{},pk:[],pkName:''};actual.tables[table]=t;
    for(const line of body.split('\n').map(s=>s.trim().replace(/,$/, '')).filter(Boolean)){
      const p=line.match(/^CONSTRAINT "([^"]+)" PRIMARY KEY \((.+)\)$/);
      if(p){t.pkName=p[1];t.pk=columns(p[2]);continue;}
      const c=line.match(/^"([^"]+)" (.+?)( NOT NULL)?$/);if(!c)throw Error('Unsupported column');
      t.columns[c[1]]={type:c[2],notNull:!!c[3],default:null};
    }return '';
  });
  rest=rest.replace(/CREATE (UNIQUE )?INDEX "([^"]+)" ON "([^"]+)"\(([^;]+)\);/g,(_,u,name,table,f)=>{actual.indexes.push({name,table,fields:columns(f),unique:!!u});return '';});
  rest=rest.replace(/ALTER TABLE "([^"]+)" ADD CONSTRAINT "([^"]+)" FOREIGN KEY \(([^)]+)\) REFERENCES "([^"]+)"\(([^)]+)\) ON DELETE (\w+) ON UPDATE (\w+);/g,
    (_,table,name,f,foreignTable,ff,onDelete,onUpdate)=>{actual.fks.push({name,table,fields:columns(f),foreignTable,foreignFields:columns(ff),onDelete,onUpdate});return '';});
  if(rest.trim())throw Error('Unrecognized SQL');
  const sorted=o=>Array.isArray(o)?o.map(sorted):o && typeof o==='object'?Object.fromEntries(Object.keys(o).sort().map(k=>[k,sorted(o[k])])):o;
  for(const o of [expected,actual])for(const k of ['indexes','fks'])o[k].sort((a,b)=>a.name.localeCompare(b.name));
  if(JSON.stringify(sorted(expected))!==JSON.stringify(sorted(actual)))throw Error('Schema/DDL mismatch');
  return actual;
}
function load(root){
  const file=path.join(root,'docs/borradores/G2_4_operacion_global.NO_EJECUTAR.sql');
  const sql=fs.readFileSync(file,'utf8'); const schema=fs.readFileSync(path.join(root,'prisma/schema.prisma'),'utf8');
  return {sql,inventory:inspect(schema,sql),sha256:crypto.createHash('sha256').update(sql).digest('hex')};
}
/** Manifest AUTH de preparación, NO recibo SQL ni parser del nuevo delta.
 * No cambiar inspect/load históricos ni vender regex como validador PostgreSQL. */
function authManifest(root) {
  const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
  const fuentes = ['prisma/schema.prisma', 'prisma/auth-global-privado.prisma', 'prisma/ensayo-pg-local.prisma',
    'scripts/global-private-auth-schema.cjs', 'scripts/generate-global-private-client.cjs', 'scripts/generate-global-pg-local-client.cjs',
    'docs/borradores/G2_4_operacion_global.NO_EJECUTAR.sql', 'docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql',
    'docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql'];
  const hashFile = file => ({ file, sha256: digest(fs.readFileSync(path.join(root, file))) });
  const familia = dir => {
    const recorrer = sub => fs.readdirSync(path.join(root, sub), { withFileTypes: true }).flatMap(e =>
      e.isDirectory() ? recorrer(`${sub}/${e.name}`) : [`${sub}/${e.name}`]);
    const archivos = recorrer(dir).sort().map(hashFile);
    return { directorio: dir, cantidad: archivos.length, sha256Inventario: digest(JSON.stringify(archivos)), archivos };
  };
  return { version: 'B1_B_AUTH_PREPARACION_PARCIAL_V1', sqlAplicado: false, operativo: false,
    ordenSoloRevision: fuentes.slice(6), fuentes: fuentes.map(hashFile), familias: [
      familia('.artifacts/operacion-global-prisma'), familia('.artifacts/operacion-global-pg-local-prisma')] };
}
module.exports={inspect,load,authManifest};
