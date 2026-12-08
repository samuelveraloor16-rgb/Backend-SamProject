import { readFileSync } from 'node:fs';

describe('actor sintético: salvaguardas de ejecución', () => {
  const script = readFileSync('scripts/actor-groq-sintetico-autorizado.cjs', 'utf8');
  test('identidad antes de escritura y marcador exclusivo antes del registro', () => {
    expect(script.indexOf('await conectar()')).toBeLessThan(script.indexOf("fs.openSync(marker,'wx'"));
    expect(script.indexOf("fs.openSync(marker,'wx'")).toBeLessThan(script.indexOf("request('POST','/auth/registro'"));
    expect(script).toContain("@example.invalid");
    expect(script).toContain("request('POST','/asistente/consentimiento'");
    expect(script).not.toContain('/asistente/consultas');
  });
  test('solo se imprime envelope de estados, no credenciales o respuesta cruda', () => {
    expect(script).toContain('console.log(JSON.stringify(out))');
    expect(script).not.toMatch(/console\.(?:log|error)\([^\n]*(?:jwt|email|contrasena|r\.data)/);
    expect(script).not.toMatch(/(?:writeFile|appendFile|writeFileSync)\s*\(/);
  });
});
