'use strict';

// Opt-in: solo sandbox identificado, sin escribir en tablas ni usar actores reales.
const fs = require('node:fs');
const { Client } = require('pg');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { verificarConexionAplicacion } = require('../scripts/asistente-local-sandbox.cjs');
const { PrismaPresupuestoLocal } = require('../.artifacts/groq-cierre/src/infraestructura/repositorios/prisma-presupuesto-local');

const suite = process.env.SAM_TEST_GROQ_GRANTS === '1' ? describe : describe.skip;
suite('permisos de cuota del rol aplicación en sandbox', () => {
  let client, prisma;
  beforeAll(async () => {
    const a = JSON.parse(fs.readFileSync('.expo-go-sandbox-b679e217/private/app-credentials.json', 'utf8'));
    if (a.host !== '127.0.0.1' || a.port !== 55432 || a.database !== 'samproject_expo' || a.user !== 'samapp_expo') throw Error('DESTINO_INVALIDO');
    client = new Client({host:a.host,port:a.port,database:a.database,user:a.user,password:a.password});
    await client.connect();
    await verificarConexionAplicacion(client);
    const url = `postgresql://${encodeURIComponent(a.user)}:${encodeURIComponent(a.password)}@127.0.0.1:55432/${a.database}`;
    prisma = new PrismaClient({adapter:new PrismaPg(url),log:[]});
  });
  afterAll(async () => { if (prisma) await prisma.$disconnect(); if (client) await client.end(); });
  test('locks reales y privilegios requeridos sin mutaciones', async () => {
    const rows = (await client.query(`SELECT bool_and(has_table_privilege(current_user,t,'SELECT') AND
      has_table_privilege(current_user,t,'INSERT') AND has_table_privilege(current_user,t,'UPDATE')) ok
      FROM unnest(ARRAY['public.cuotas_asistente_diarias','public.asistente_tokens_dia_local','public.asistente_reservas_local']) t`)).rows;
    expect(rows[0].ok).toBe(true);
    await client.query('BEGIN');
    try {
      await client.query(`LOCK TABLE "cuotas_asistente_diarias" IN SHARE ROW EXCLUSIVE MODE`);
      await client.query(`LOCK TABLE "asistente_tokens_dia_local", "asistente_reservas_local" IN SHARE ROW EXCLUSIVE MODE`);
      await client.query(`SELECT version FROM consentimiento_groq WHERE "usuarioId"=$1 FOR SHARE`, ['actor-sintetico-inexistente']);
    } finally { await client.query('ROLLBACK'); }
  });
  test('consulta de consumo implementada usa rol app y SQL real', async () => {
    const q = new PrismaPresupuestoLocal(prisma,
      {consultasDia:10,tokensUsuarioDia:20000,tokensGlobalDia:150000,inputPorLlamada:2150,outputPorLlamada:500},
      {cuentaGroq:{rpm:30,rpd:1000,tpm:8000,tpd:200000,maxConcurrency:1},maxRoundtrips:3,deadlineMs:15000,porLlamada:true,egresoDisponible:()=>true});
    const result = await q.consumo('actor-sintetico-inexistente');
    expect(result.version).toBe('groq-por-llamada-v2');
    expect(result.consultas.consumidas).toBe(0);
    // La reserva histórica incierta sin vínculo durable mantiene bloqueo de ejecución.
    expect(result).toMatchObject({proveedorActivo:true,invocacionDisponible:false,motivo:'ADMISION_LOCAL_NO_DISPONIBLE'});
  });
});
