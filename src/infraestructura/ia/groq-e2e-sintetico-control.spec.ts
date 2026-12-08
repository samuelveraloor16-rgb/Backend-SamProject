import { readFileSync } from 'node:fs';

describe('control del ensayo sintético real', () => {
  const source = readFileSync('scripts/groq-e2e-sintetico-control.cjs', 'utf8');
  it('protege creación y exige consentimiento y preflight antes del egreso', () => {
    expect(source.indexOf('await conectar()')).toBeLessThan(source.indexOf("fs.openSync(marker,'wx'"));
    expect(source.indexOf("fs.openSync(marker,'wx'")).toBeLessThan(source.indexOf("request('POST','/auth/registro'"));
    expect(source).toContain('@example.invalid');
    expect(source).toContain("request('POST','/asistente/consentimiento'");
    expect(source.indexOf("error:'PREFLIGHT_NO_ADMITE'")).toBeLessThan(source.indexOf("/asistente/consultas`"));
  });
  it('no reintenta ni escribe secretos o contenidos del proveedor', () => {
    expect(source).toContain("if(attempt!==0)throw Error('SIN_SEGUNDO_INTENTO')");
    expect(source).not.toMatch(/(?:writeFile|appendFile|writeFileSync)\s*\(/);
    expect(source).not.toMatch(/console\.(?:log|error)\(/);
    expect(source).not.toMatch(/JSON\.stringify\(r\.data\)/);
  });
});
