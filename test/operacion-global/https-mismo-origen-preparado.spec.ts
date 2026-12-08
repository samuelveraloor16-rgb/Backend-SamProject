import { readFileSync } from 'node:fs';

/** Solo inspección textual del ejemplo NO ACTIVO. No parser Caddy/provisioning,
 * procesos, TLS, socket, lectura de sandbox/private o config usada. */
describe('ejemplo HTTPS denegado NO ACTIVO — invariantes textuales', () => {
  const texto = readFileSync('docs/ejemplos/operacion-mismo-origen-denegado.caddyfile.example', 'utf8');
  const config = texto.split('\n').filter(l => !l.trimStart().startsWith('#')).join('\n');
  test('defaults protectores, storage pendiente explícito y un solo origen/bind IPv4 loopback', () => {
    for (const opcion of ['admin off', 'persist_config off', 'auto_https disable_redirects', 'skip_install_trust',
      'storage file_system {$SAMPROJECT_CADDY_STORAGE_PRIVADO_APROBADO}', 'protocols h1 h2', 'tls internal']) expect(config).toContain(opcion);
    expect(config.match(/https:\/\/[^\s{]+/g)).toEqual(['https://localhost:8443']);
    expect(config.match(/bind\s+[^\s]+/g)).toEqual(['bind 127.0.0.1']);
    expect(config).not.toMatch(/0\.0\.0\.0|\[?::|trusted_proxies|client_ip_headers|h3|import\s|log\s/);
  });
  test('autoridad exacta y TODO API404 antes del único proxy UI, jamás backend/global', () => {
    expect(config).toContain('route {');
    const autoridad = config.indexOf('respond @autoridadNoAprobada 404');
    const matcher = config.indexOf('@api path /api /api/*');
    const denegar = config.indexOf('respond @api 404');
    const proxy = config.indexOf('reverse_proxy 127.0.0.1:5173');
    expect(config).toContain('{http.request.hostport} != "localhost:8443"');
    expect(autoridad).toBeGreaterThan(0); expect(matcher).toBeGreaterThan(autoridad);
    expect(denegar).toBeGreaterThan(matcher); expect(proxy).toBeGreaterThan(denegar);
    expect(config.match(/reverse_proxy\s+[^\s{]+/g)).toEqual(['reverse_proxy 127.0.0.1:5173']);
    expect(config).not.toMatch(/3000|3001|handle_path|file_server|try_files|Access-Control|method\s/);
  });
  test('UI ilustra saneamiento sin confiar forwarded entrante, no declara adapter operativo', () => {
    for (const linea of ['header Cache-Control no-store', 'header_up Host localhost:8443', 'header_up -Forwarded',
      'header_up X-Forwarded-Host localhost:8443', 'header_up X-Forwarded-Proto https', 'header_up X-Forwarded-For {remote_host}']) expect(config).toContain(linea);
    const doc = readFileSync('docs/HTTPS_MISMO_ORIGEN_PREPARADO.md', 'utf8');
    expect(doc).toContain('no hay implementación operativa'); expect(doc).toContain('NTFS');
    expect(doc).toContain('no puerto aprobado, reservado'); expect(doc).toContain('no se reclama');
    for (const p of ['src/main.ts', 'src/app.module.ts']) expect(readFileSync(p, 'utf8')).not.toMatch(/operacion-mismo-origen-denegado|prepararHttpGlobalPrivado/);
  });
});
