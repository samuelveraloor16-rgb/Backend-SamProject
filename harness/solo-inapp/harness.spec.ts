import { assertTarget, runOnce, type Manifest, type Receipt } from './harness';
import { createDouble, event, now } from './double';

describe('Funciones REALES del harness con almacenamiento DOBLE, sin PostgreSQL', () => {
  it('un aviso e identidad, repetición en otro coordinador sin modificar outbox/claims/attempts', async () => {
    const s = createDouble();
    const first = await runOnce(s.db, s.snapshot, event, now);
    const repeated = await runOnce(s.db, s.snapshot, { ...event, alreadyPersisted: true }, now);
    expect(first.after.notifications).toHaveLength(1);
    expect(first.after.identities).toHaveLength(1);
    expect(repeated.after).toEqual(first.after);
    expect(s.audit).toEqual([]);
  });
  it.each(['outbox', 'claims', 'attempts'] as const)('rechaza diferencias incluso si contador es correcto: %s', async key => {
    const s = createDouble(); let reads = 0;
    await expect(runOnce(s.db, async () => {
      if (++reads === 2) s.state[key].push({ fuga: true });
      return s.snapshot();
    }, event, now)).rejects.toThrow('Cambio externo');
  });
  it('no acredita éxito si desaparece identidad durable', async () => {
    const s = createDouble(); let reads = 0;
    await expect(runOnce(s.db, async () => {
      if (++reads === 2) s.state.identities = [];
      return s.snapshot();
    }, event, now)).rejects.toThrow('identidad durable');
  });
  it('sin comando, DEFAULT, create/seed/run/verify CLI quedan cerrados sin importar build', async () => {
    const { main } = require('./cli.cjs') as { main(args: string[]): Promise<void> };
    for (const args of [[], ['DEFAULT'], ['create'], ['seed'], ['run'], ['verify'], ['--double', 'run']]) {
      await expect(main(args)).rejects.toThrow('NO implementada');
    }
  });
});

describe('Guardas puras futuras: NO son autorización ni provenancia acreditada', () => {
  const nonce = 'a'.repeat(32);
  const manifest: Manifest = { testId: 'prueba-ficticia', nonce, allowlistTarget: {
    cluster: 'ficticio-cluster', endpoint: 'ficticio-endpoint', database: `samproject_solo_inapp_${nonce}`, role: 'ficticio-runtime', schema: 'public',
  } };
  const receipt: Receipt = { testId: manifest.testId, nonce, target: manifest.allowlistTarget, createdByHarness: true, creationId: 'ficticio-ledger' };
  it('create solo acepta nombre exclusivo que no exista', () => {
    expect(() => assertTarget(manifest, manifest.allowlistTarget, 'create', [])).not.toThrow();
    expect(() => assertTarget(manifest, manifest.allowlistTarget, 'create', [manifest.allowlistTarget.database])).toThrow('existente');
  });
  it.each(['samproject_expo', 'samproject_restore', 'otra_existente'])('nunca acepta %s', database => {
    const m = { ...manifest, allowlistTarget: { ...manifest.allowlistTarget, database } };
    expect(() => assertTarget(m, m.allowlistTarget, 'create', [database])).toThrow();
  });
  it.each(['seed', 'run', 'verify'] as const)('%s exige recibo, no basta prefijo', phase => {
    expect(() => assertTarget(manifest, manifest.allowlistTarget, phase, [])).toThrow('provenancia');
    expect(() => assertTarget(manifest, manifest.allowlistTarget, phase, [], receipt)).not.toThrow();
    expect(() => assertTarget(manifest, manifest.allowlistTarget, phase, [], { ...receipt, testId: 'ajeno' })).toThrow();
  });
  it.each(['cluster', 'endpoint', 'database', 'role', 'schema'] as const)('rechaza identidad divergente: %s', key => {
    expect(() => assertTarget(manifest, { ...manifest.allowlistTarget, [key]: 'ajeno' }, 'run', [], receipt)).toThrow();
  });
});
