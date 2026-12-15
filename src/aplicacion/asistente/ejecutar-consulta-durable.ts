import { ConflictoConsulta, type ConsultaDurablePort } from '../../dominio/puertos/consulta-durable.port';

/** Solo respuestas ya renderizadas por el motor; nunca persiste secretos/testigos/closures. */
export async function ejecutarConsultaDurable(repo: ConsultaDurablePort,
  args: { usuario: string; clave: string; huella: string; contexto: unknown },
  ejecutar: () => Promise<unknown>, verificar: (resultado?: unknown) => Promise<void>,
  sesion?: { id: string; revision: number; alcance: unknown }, evidencia?:()=>unknown) {
  await verificar();
  const r = await repo.iniciar(args.usuario, args.clave, args.huella, args.contexto);
  if (r.estado === 'CONFIRMADA') { await verificar(r.resultado); return { pendiente: false as const, resultado: r.resultado, repetida: true }; }
  if (r.estado !== 'NUEVA') return { pendiente: true as const, retryAfterSegundos: 1 };
  let resultado: unknown;
  try { await verificar(); resultado = await ejecutar(); await verificar(resultado); }
  catch (e) { await repo.liberar(args.usuario, r); throw e; }
  try { await repo.confirmar(args.usuario, r, resultado, sesion, evidencia?.()); }
  catch (e) {
    // Un conflicto de revisión es un rollback acreditado, no un commit de resultado incierto.
    if (e instanceof ConflictoConsulta) await repo.liberar(args.usuario, r);
    throw e;
  }
  await verificar(resultado);
  return { pendiente: false as const, resultado, repetida: false };
}
