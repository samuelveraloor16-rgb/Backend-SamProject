import { disponibilidadGroqLocal } from './disponibilidad-groq-local';

describe('disponibilidad local Groq no es salud remota ni autorización por proyecto', () => {
  const l = { rpm:30, rpd:1000, tpm:8000, tpd:200000, maxConcurrency:1 };
  const r = { minuto:0, dia:0, tokensMinuto:0n, tokensDia:0n, activas:0, inciertas:0 };
  it('egreso cerrado prevalece incluso con saldo', () => {
    expect(disponibilidadGroqLocal(false, 7, 2650, l, r)).toMatchObject({proveedorActivo:false,invocacionDisponible:false,motivo:'PROVEEDOR_OFF'});
  });
  it('indica únicamente admisión inicial local posible', () => {
    expect(disponibilidadGroqLocal(true, 7, 2650, l, r)).toEqual({proveedorActivo:true,invocacionDisponible:true,motivo:'ADMISION_LOCAL_POSIBLE'});
  });
  it('bolsa agotada no promete admisión', () => {
    expect(disponibilidadGroqLocal(true, 0, 2650, l, r)).toMatchObject({proveedorActivo:true,invocacionDisponible:false,motivo:'PRESUPUESTO_AGOTADO'});
  });
  it.each([
    { ...r, activas:1 }, { ...r, inciertas:1 }, { ...r, minuto:10 }, { ...r, dia:333 },
    { ...r, tokensMinuto:5351n }, { ...r, tokensDia:197351n },
  ])('rate, concurrencia o incertidumbre bloquea %#', rates => {
    expect(disponibilidadGroqLocal(true, 7, 2650, l, rates).invocacionDisponible).toBe(false);
  });
  it('límite opcional separado se conserva', () => {
    expect(disponibilidadGroqLocal(true, 7, 2650, {...l,itpm:3000,otpm:3000}, {...r,tokensMinuto:351n}).invocacionDisponible).toBe(false);
  });
});
