import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { randomUUID, randomInt } from 'node:crypto';
import { AdministracionOperacion } from './aplicacion/administracion-operacion';
import { PrismaOperacionService } from './infraestructura/prisma-operacion.service';
import { cargarConfiguracionOperacion } from './infraestructura/configuracion';
import { base32Decodificar, codigoTotp, pasoActual } from './infraestructura/criptografia';
import { CAPACIDADES_OPERACION_MVP } from './dominio/tipos';

/* eslint-disable @typescript-eslint/no-explicit-any */
const integration = process.env.OPERACION_MVP_INTEGRATION === '1' ? describe : describe.skip;

integration('Bloque3 interfaz same-origin HTTPS real', () => {
  const config = cargarConfiguracionOperacion();
  const ca = fs.readFileSync(path.join(config.directorioTls, 'pki/authorities/local/root.crt'));
  const rutas = ['resumen', 'usuarios', 'espacios', 'proyectos', 'sistema/estado'];
  const grupo = `127.${randomInt(1, 255)}.${randomInt(1, 255)}`;
  let ipn = 2;
  let db: PrismaOperacionService;
  let admin: AdministracionOperacion;
  const operadores: string[] = [];
  const resultados: string[] = [];

  function peticion(
    method: string,
    ruta: string,
    opciones: { headers?: Record<string, string>; body?: string; ip?: string } = {},
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          hostname: 'localhost',
          servername: 'localhost',
          port: 8443,
          path: ruta,
          method,
          ca,
          rejectUnauthorized: true,
          family: 4,
          localAddress: opciones.ip ?? `${grupo}.${ipn++}`,
          lookup: (_h, _o, cb) => cb(null, '127.0.0.1', 4),
          headers: opciones.headers ?? {},
        },
        (res) => {
          let texto = '';
          res.on('data', (b) => (texto += b));
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: texto,
              tls: (res.socket as any)?.authorized !== false,
            }),
          );
        },
      );
      req.on('error', (e: NodeJS.ErrnoException) => reject(new Error('HTTPS_TRANSPORT_FAILED_' + (e.code ?? 'UNKNOWN'))));
      if (opciones.body !== undefined) req.write(opciones.body);
      req.end();
    });
  }

  async function ui(method: string, ruta: string, extra: Record<string, string> = {}): Promise<any> {
    return peticion(method, ruta, {
      headers: {
        'Sec-Fetch-Site': 'same-origin',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Dest': 'document',
        Accept: 'text/html',
        ...extra,
      },
    });
  }

  function clienteApi() {
    const ip = `${grupo}.${ipn++}`;
    let cookie = '';
    return {
      get cookie() {
        return cookie;
      },
      async request(method: string, ruta: string, body?: unknown, csrf?: string, extra: Record<string, string> = {}) {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const r = await peticion(method, '/api/v1/operacion/' + ruta, {
          ip,
          headers: {
            Origin: 'https://localhost:8443',
            'Sec-Fetch-Site': 'same-origin',
            'Sec-Fetch-Mode': 'cors',
            'Sec-Fetch-Dest': 'empty',
            ...(cookie ? { Cookie: cookie } : {}),
            ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
            ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(payload)) } : {}),
            ...extra,
          },
          body: payload,
        });
        for (const c of r.headers['set-cookie'] ?? []) {
          const kv = String(c).split(';')[0]!;
          const nombre = kv.split('=')[0];
          cookie = cookie
            .split('; ')
            .filter((v) => v && !v.startsWith(nombre + '='))
            .concat(kv.endsWith('=') ? [] : [kv])
            .join('; ');
        }
        return { ...r, body: r.body ? JSON.parse(r.body) : null };
      },
    };
  }

  beforeAll(async () => {
    db = new PrismaOperacionService();
    await db.onModuleInit();
    admin = new AdministracionOperacion(db);
  });

  afterAll(async () => {
    try {
      for (const id of operadores) await admin.revocar(id, 'QA-BLOQUE3-CIERRE');
      const activos = await db.prisma.operadorGlobalMvp.count({ where: { identificador: { in: operadores }, activo: true } });
      const sesiones = await db.prisma.sesionOperacionMvp.count({ where: { operador: { identificador: { in: operadores } }, revocadaEn: null } });
      expect(activos).toBe(0);
      expect(sesiones).toBe(0);
      fs.writeFileSync(
        '.expo-go-sandbox-b679e217/operacion-mvp-bloque3-evidencia.json',
        JSON.stringify({ fecha: new Date().toISOString(), resultados, operadores: operadores.length, activos, sesiones, caExplicita: true, rejectUnauthorized: true }, null, 2),
      );
    } finally {
      await db.onModuleDestroy();
    }
  }, 20000);

  it('sirve /operacion y assets, redirige /, 404 limpio y rechaza POST/Authorization sin tocar /api', async () => {
    const raiz = await ui('GET', '/');
    expect(raiz.status).toBe(302);
    expect(raiz.headers.location).toBe('/operacion');

    const html = await ui('GET', '/operacion');
    expect(html.status).toBe(200);
    expect(String(html.headers['content-type'])).toMatch(/^text\/html/);
    expect(html.headers['cache-control']).toBe('no-store');
    expect(html.body).toContain('/assets/');
    expect(html.body).not.toContain('Preparado, no operativo');

    const assets = Array.from(
      new Set([...html.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m: RegExpMatchArray) => m[1]!)),
    );
    expect(assets.length).toBeGreaterThan(0);
    for (const asset of assets) {
      const ext = path.extname(asset).toLowerCase();
      const destino = ext === '.js' ? 'script' : ext === '.css' ? 'style' : 'image';
      const r = await peticion('GET', asset, {
        headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': destino, Accept: '*/*' },
      });
      expect(r.status).toBe(200);
      const tipo = String(r.headers['content-type']);
      if (ext === '.js') expect(tipo).toMatch(/^text\/javascript/);
      else if (ext === '.css') expect(tipo).toMatch(/^text\/css/);
      else if (ext === '.png') expect(tipo).toMatch(/^image\/png/);
      expect(r.body).not.toContain('Preparado, no operativo');
      if (ext === '.js') {
        expect(r.body).toContain('/api/v1/operacion');
        const imagenes = Array.from(
          new Set([...r.body.matchAll(/\/assets\/[A-Za-z0-9._-]+\.(?:png|jpe?g|webp|svg)/g)].map((m: RegExpMatchArray) => m[0]!)),
        );
        for (const imagen of imagenes) {
          const ir = await peticion('GET', imagen, {
            headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'image', Accept: '*/*' },
          });
          expect(ir.status).toBe(200);
          expect(String(ir.headers['content-type'])).toMatch(/^image\//);
        }
      }
    }

    const logo = await peticion('GET', '/logo.png', {
      headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'image' },
    });
    expect(logo.status).toBe(200);
    expect(String(logo.headers['content-type'])).toMatch(/^image\/png/);

    expect((await ui('GET', '/ruta-inexistente')).status).toBe(404);
    expect(
      (
        await peticion('GET', '/assets/%2e%2e%2findex.html', {
          headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script' },
        })
      ).status,
    ).toBe(404);
    expect((await peticion('POST', '/operacion', { headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' } })).status).toBe(405);
    expect((await ui('GET', '/operacion', { Authorization: 'Bearer no-admitido' })).status).toBe(403);
    expect(
      (
        await peticion('GET', '/api/v1/operacion/resumen', {
          headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' },
        })
      ).status,
    ).toBe(403);

    resultados.push('interfaz-200-assets-mime-302-404-405-403-api-sin-html');
  }, 30000);

  it('API sin sesión401, login/MFA real, cinco200 con datos, UI con cabeceras de navegador, logout204 y revocación', async () => {
    const anonimo = clienteApi();
    for (const ruta of rutas) expect((await anonimo.request('GET', ruta)).status).toBe(401);

    const identificador = 'qa-bloque3-' + randomUUID();
    const password = randomUUID() + randomUUID();
    operadores.push(identificador);
    const enrolamiento = await admin.preparar(identificador, password, [...CAPACIDADES_OPERACION_MVP], 'QA-BLOQUE3-AUTORIZADO');
    const secreto = base32Decodificar(new URL(enrolamiento.uri).searchParams.get('secret')!);
    await admin.confirmar(enrolamiento.operadorId, enrolamiento.contextoId, codigoTotp(secreto, pasoActual(Date.now()) - 1));

    const c = clienteApi();
    const bootstrap = await c.request('GET', 'sesion');
    expect(bootstrap.status).toBe(401);
    const inicio = await c.request('POST', 'auth/iniciar', { identificador, contrasena: password }, bootstrap.headers['x-csrf-token']);
    expect(inicio.status).toBe(202);
    const mfa = await c.request(
      'POST',
      'auth/verificar-mfa',
      { desafioId: inicio.body.desafioId, respuestaMfa: codigoTotp(secreto, pasoActual(Date.now())) },
      inicio.headers['x-csrf-token'],
    );
    expect(mfa.status).toBe(200);

    for (const ruta of rutas) {
      const r = await c.request('GET', ruta);
      expect(r.status).toBe(200);
      expect(r.headers['cache-control']).toBe('no-store');
      expect(r.body).toBeTruthy();
    }

    const html = await peticion('GET', '/operacion', {
      ip: `${grupo}.${ipn++}`,
      headers: {
        Cookie: c.cookie,
        'Sec-Fetch-Site': 'same-origin',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Dest': 'document',
        Accept: 'text/html',
      },
    });
    expect(html.status).toBe(200);
    const asset = /(?:src|href)="(\/assets\/[^"]+)"/.exec(html.body);
    expect(asset).not.toBeNull();
    const assetR = await peticion('GET', asset![1]!, {
      ip: `${grupo}.${ipn++}`,
      headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script' },
    });
    expect(assetR.status).toBe(200);

    expect((await c.request('POST', 'auth/salir', undefined, mfa.headers['x-csrf-token'])).status).toBe(204);
    expect((await c.request('GET', 'sesion')).status).toBe(401);
    await admin.revocar(identificador, 'QA-BLOQUE3-CIERRE');
    for (const ruta of rutas) expect((await c.request('GET', ruta)).status).toBe(401);

    resultados.push('cinco401-sin-sesion-login-MFA-cinco200-UI-nav-logout204-revocacion');
  }, 60000);
});
