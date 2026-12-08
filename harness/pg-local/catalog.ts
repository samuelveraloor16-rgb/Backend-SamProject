import { must } from './config';
export interface Db {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}
export interface Inventory {
  enums: Record<string, string[]>;
  tables: Record<string, { columns: Record<string, { type: string; notNull: boolean; default?: null | 'true' | 'false' }>; pk: string[]; pkName: string }>;
  indexes: { name: string; table: string; fields: string[]; unique: boolean }[];
  fks: { name: string; table: string; fields: string[]; foreignTable: string; foreignFields: string[] }[];
  checks?: Record<string, string>;
}
type Expr = string | number | { op: string; args: Expr[] };
/** Parser limitado a los CHECK revisados del delta, NO evaluador SQL. Construye
 * AST conservando precedencia; tolera solo casts/ANY que PG18 imprime para estos
 * tipos. Expresion desconocida => STOP, nunca igualdad por quitar parentesis. */
export function checkAst(input: string): string {
  const text = input.replace(/^CHECK\s*/i, '').trim();
  const tokens: string[] = []; const re = /\s*(::|>=|<=|<>|[=~<>(),[\]]|"(?:[^"]|"")*"|'(?:[^']|'')*'|[A-Za-z_][A-Za-z_0-9]*|[0-9]+)/gy;
  let offset = 0;
  while (offset < text.length) { re.lastIndex = offset; const m = re.exec(text); must(m); tokens.push(m[1]!); offset = re.lastIndex; }
  let i = 0;
  const take = (s: string) => { must(tokens[i]?.toUpperCase() === s); i++; };
  const node = (op: string, args: Expr[]): Expr => ({ op, args });
  const primary = (): Expr => {
    const t = tokens[i++]; must(t);
    let value: Expr;
    if (t === '(') { value = or(); take(')'); }
    else if (t.toUpperCase() === 'ARRAY') {
      take('['); const args: Expr[] = [];
      args.push(primary()); while (tokens[i] === ',') { i++; args.push(primary()); }
      take(']'); value = node('array', args);
    } else if (t.startsWith('"')) value = `column:${t.slice(1,-1)}`;
    else if (t.startsWith("'")) value = `literal:${t.slice(1,-1).replace(/''/g,"'")}`;
    else if (/^\d+$/.test(t)) value = Number(t);
    else { must(/^[a-z_][a-z_0-9]*$/.test(t)); value = `column:${t}`; }
    while (tokens[i] === '::') {
      i++; must(['text','integer','"EstadoIntentoPgLocal"'].includes(tokens[i]!)); i++;
      if (tokens[i] === '[') {
        i++; take(']');
        if (typeof value === 'string' && value.startsWith('literal:{') && value.endsWith('}')) value = node('array', value.slice(9,-1).split(',').map(v => `literal:${v}`));
        must(typeof value === 'object' && value.op === 'array');
      }
    }
    return value;
  };
  const comparison = (): Expr => {
    const left = primary(), op = tokens[i]?.toUpperCase();
    if (op === 'IS') { i++; const not = tokens[i]?.toUpperCase() === 'NOT'; if (not) i++; take('NULL'); return node(not ? 'not-null' : 'null', [left]); }
    if (op === 'IN') {
      i++; take('('); const args: Expr[] = [primary()]; while (tokens[i] === ',') { i++; args.push(primary()); } take(')'); return node('in', [left, ...args]);
    }
    if (op && ['=','>=','<=','>','<','<>','~'].includes(op)) {
      i++;
      if (op === '=' && tokens[i]?.toUpperCase() === 'ANY') {
        i++; take('('); const list = primary(); take(')'); must(typeof list === 'object' && list.op === 'array'); return node('in', [left,...list.args]);
      }
      return node(op,[left,primary()]);
    }
    return left;
  };
  const combine = (op: string, parse: () => Expr): Expr => {
    const args: Expr[] = [parse()]; while (tokens[i]?.toUpperCase() === op) { i++; args.push(parse()); }
    if (args.length === 1) return args[0]!;
    return node(op.toLowerCase(), args.flatMap(a => typeof a === 'object' && a.op === op.toLowerCase() ? a.args : [a]));
  };
  const and = (): Expr => combine('AND', comparison);
  const or = (): Expr => combine('OR', and);
  const expr = or(); must(i === tokens.length); return JSON.stringify(expr);
}

/** Catalogo de SOLO nueve modelos globales, sin reauditar negocio. Verifica
 * tambien indices parciales/expresiones extras y constraints inesperados. */
export async function verifyCatalog(db: Db, inv: Inventory) {
  const tables = Object.keys(inv.tables), same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const cols = await db.query(`SELECT c.relname AS tabla,a.attname AS columna,pg_catalog.format_type(a.atttypid,a.atttypmod) AS tipo,
    a.attnotnull AS required, pg_catalog.pg_get_expr(d.adbin,d.adrelid) AS defecto
    FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
    WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND a.attnum>0 AND NOT a.attisdropped`, [tables]);
  must(cols.rowCount === Object.values(inv.tables).reduce((n,t) => n + Object.keys(t.columns).length,0));
  const normal = (s: string) => s.replace('timestamp(3) with time zone','TIMESTAMPTZ(3)').replace(/\btext\b/g,'TEXT').replace(/\binteger\b/g,'INTEGER').replace(/\bboolean\b/g,'BOOLEAN');
  for (const f of cols.rows) {
    const e = inv.tables[String(f.tabla)]?.columns[String(f.columna)]; must(e && normal(String(f.tipo)) === e.type && f.required === e.notNull && f.defecto === (e.default ?? null));
  }
  const enums = await db.query(`SELECT t.typname,e.enumlabel FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
    JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid WHERE n.nspname='public' AND t.typname=ANY($1::text[]) ORDER BY t.typname,e.enumsortorder`,[Object.keys(inv.enums)]);
  for (const [name,values] of Object.entries(inv.enums)) must(same(enums.rows.filter(r => r.typname === name).map(r => r.enumlabel),values));
  const indices = await db.query(`SELECT ci.relname AS nombre,ct.relname AS tabla,i.indisunique AS unico,i.indisprimary AS primaria,i.indisvalid AS valida,
    i.indpred IS NOT NULL AS parcial,i.indexprs IS NOT NULL AS expresion,
    ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(att,ord) LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid=ct.oid AND a.attnum=k.att ORDER BY k.ord) AS campos
    FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class ci ON ci.oid=i.indexrelid JOIN pg_catalog.pg_class ct ON ct.oid=i.indrelid
    JOIN pg_catalog.pg_namespace n ON n.oid=ct.relnamespace WHERE n.nspname='public' AND ct.relname=ANY($1::text[])`,[tables]);
  must(indices.rowCount === inv.indexes.length + tables.length && indices.rows.every(f => f.valida === true && f.parcial === false && f.expresion === false));
  for (const [table,t] of Object.entries(inv.tables)) must(indices.rows.some(f => f.nombre === t.pkName && f.tabla === table && f.primaria === true && f.unico === true && same(f.campos,t.pk)));
  for (const e of inv.indexes) must(indices.rows.some(f => f.nombre === e.name && f.tabla === e.table && f.unico === e.unique && f.primaria === false && same(f.campos,e.fields)));
  const constraints = await db.query(`SELECT con.conname AS nombre,cl.relname AS tabla,ref.relname AS destino,con.contype,con.convalidated,con.condeferrable,con.confdeltype,con.confupdtype,
    pg_catalog.pg_get_constraintdef(con.oid,true) AS definicion,
    ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(att,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=cl.oid AND a.attnum=k.att ORDER BY k.ord) AS campos,
    ARRAY(SELECT a.attname::text FROM unnest(con.confkey) WITH ORDINALITY k(att,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=ref.oid AND a.attnum=k.att ORDER BY k.ord) AS referencias
    FROM pg_catalog.pg_constraint con JOIN pg_catalog.pg_class cl ON cl.oid=con.conrelid JOIN pg_catalog.pg_namespace n ON n.oid=cl.relnamespace
    LEFT JOIN pg_catalog.pg_class ref ON ref.oid=con.confrelid WHERE n.nspname='public' AND cl.relname=ANY($1::text[]) AND con.contype IN ('f','c')`,[tables]);
  const fks = constraints.rows.filter(r => r.contype === 'f'), checks = constraints.rows.filter(r => r.contype === 'c');
  must(fks.length === inv.fks.length && checks.length === Object.keys(inv.checks ?? {}).length && constraints.rows.every(f => f.convalidated === true && f.condeferrable === false));
  for (const e of inv.fks) must(fks.some(f => f.nombre === e.name && f.tabla === e.table && f.destino === e.foreignTable && f.confdeltype === 'r' && f.confupdtype === 'r' && same(f.campos,e.fields) && same(f.referencias,e.foreignFields)));
  for (const [name,expression] of Object.entries(inv.checks ?? {})) {
    const c = checks.find(r => r.nombre === name);
    must(c && c.tabla===(name.startsWith('gate_')?'gate_ensayo_pg_local':'intentos_ensayo_pg_local') && checkAst(String(c.definicion)) === checkAst(expression));
  }
}
