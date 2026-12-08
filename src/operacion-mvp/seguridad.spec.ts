import { randomBytes } from 'node:crypto';
import { aadCanonica, cifrarAead, descifrarAead, codigoTotp, generarOpaco256, hash256 } from './infraestructura/criptografia';
import { passwordAltaValida, passwordLoginValido, tokenCanonico, evaluarLimite } from './dominio/validacion';
import { exigirTransporteInterfaz, exigirTransporteOperacion } from './interfaces/politica-http';
import { esRutaApi } from './interfaces/interfaz-estatica';
import type { Request } from 'express';

describe('MVP controles focales', () => {
  it('password Unicode sin truncar ni normalizar', () => {
    expect(passwordAltaValida('😀'.repeat(15))).toBe(true);
    expect(passwordAltaValida('😀'.repeat(19))).toBe(false);
    expect(passwordAltaValida('a'.repeat(14))).toBe(false);
    expect(passwordLoginValido('a'.repeat(73))).toBe(false);
    expect(passwordLoginValido('\ud800')).toBe(false);
  });
  it('TOTP SHA1 vectores RFC6238 seis dígitos', () => {
    const secret=Buffer.from('12345678901234567890');
    for(const [time,code] of [[59,'287082'],[1111111109,'081804'],[1111111111,'050471'],[1234567890,'005924'],[2000000000,'279037']] as const) expect(codigoTotp(secret,Math.floor(time/30))).toBe(code);
  });
  it('AEAD propósito, keyId, nonce nuevo y autenticación', () => {
    const k=randomBytes(32),aad=aadCanonica(['TOTP','kid','op','factor','1']);
    const a=cifrarAead(k,'privado',aad),b=cifrarAead(k,'privado',aad);
    expect(a).not.toBe(b); expect(descifrarAead(k,a,aad)).toBe('privado');
    expect(()=>descifrarAead(k,a,aadCanonica(['TOTP','kid','otro','factor','1']))).toThrow();
    expect(()=>descifrarAead(randomBytes(32),a,aad)).toThrow();
    expect(()=>descifrarAead(k,a.slice(0,-1)+'!',aad)).toThrow();
  });
  it('opaco256 canónico y hash separado', () => {
    const t=generarOpaco256();expect(tokenCanonico(t)).toBe(true);expect(hash256(t)).toMatch(/^[a-f0-9]{64}$/);expect(tokenCanonico(t+'=')).toBe(false);
  });
  it('cuarta fallida no prohíbe quinta válida tras atraso', () => {
    const now=new Date('2026-12-06T00:00:00Z'),fallos=[1,2,3,4].map(i=>new Date(now.getTime()-i*1000));
    expect(evaluarLimite(fallos,null,now,900000,5).bloqueado).toBe(false);
    expect(evaluarLimite([...fallos,now],null,now,900000,5).bloqueado).toBe(true);
  });
  it('TLS/Host/Metadata/Origin exactos, sin proxy confiable ni JWT', () => {
    const req={method:'GET',socket:{encrypted:true},headers:{host:'localhost:8443','sec-fetch-site':'same-origin','sec-fetch-mode':'cors','sec-fetch-dest':'empty'},rawHeaders:[]} as unknown as Request;
    expect(()=>exigirTransporteOperacion(req)).not.toThrow();
    for(const update of [{host:'localhost:8443.evil'},{'sec-fetch-site':'cross-site'},{'sec-fetch-mode':'navigate'},{origin:'https://localhost:8443.evil'},{authorization:'Bearer ordinario'}]) expect(()=>exigirTransporteOperacion({...req,headers:{...req.headers,...update}} as Request)).toThrow();
    expect(()=>exigirTransporteOperacion({...req,method:'POST'} as Request)).toThrow();
    expect(()=>exigirTransporteOperacion({...req,socket:{encrypted:false}} as unknown as Request)).toThrow();
  });
  it('interfaz permite navegación/assets, exige GET/HEAD y separa /api', () => {
    const base={method:'GET',socket:{encrypted:true},headers:{host:'localhost:8443'},rawHeaders:[]} as unknown as Request;
    expect(()=>exigirTransporteInterfaz(base)).not.toThrow();
    expect(()=>exigirTransporteInterfaz({...base,headers:{host:'localhost:8443','sec-fetch-mode':'navigate','sec-fetch-dest':'document'}} as Request)).not.toThrow();
    expect(()=>exigirTransporteInterfaz({...base,headers:{host:'localhost:8443','sec-fetch-mode':'no-cors','sec-fetch-dest':'script'}} as Request)).not.toThrow();
    expect(()=>exigirTransporteInterfaz({...base,method:'POST'} as Request)).toThrow();
    expect(()=>exigirTransporteInterfaz({...base,headers:{host:'localhost:8443',authorization:'Bearer x'}} as Request)).toThrow();
    expect(()=>exigirTransporteInterfaz({...base,headers:{host:'evil:8443'}} as Request)).toThrow();
    expect(()=>exigirTransporteInterfaz({...base,socket:{encrypted:false}} as unknown as Request)).toThrow();
    expect(esRutaApi({path:'/api/v1/operacion'} as Request)).toBe(true);
    expect(esRutaApi({path:'/api'} as Request)).toBe(true);
    expect(esRutaApi({path:'/operacion'} as Request)).toBe(false);
    expect(esRutaApi({path:'/apiario'} as Request)).toBe(false);
  });
});
