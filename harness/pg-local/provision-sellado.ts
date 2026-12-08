import type { Prisma, RaizAeadGlobal, UsoAeadGlobal } from '../../.artifacts/operacion-global-pg-local-prisma/client';
import { ErrorSeguridadGlobal } from '../../src/aplicacion/operacion-global/error-seguridad-global';
import type { ClaveSelladoGlobal, PermisoSelladoGlobal, ReservaDurableAeadGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { NucleoProtocoloPgLocal, type TxPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import type { TransaccionSeguridadGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';

/** Fila sintética de ENSAYO. No es provisión operativa, acto administrativo ni
 * material real: solo permite que la fixture reserve antes de sellar. */
export interface DatosProvisionSellado {
  readonly operador: string;
  readonly ahora: Date;
  readonly aliasResumen: string;
}

/** Delegados mínimos que la provisión sintética escribe. Se mantiene estructural
 * para reutilizar la MISMA `reservarUsoAeadEnT1` de src, sin segunda lógica. */
export interface TxProvisionSellado {
  raizAeadGlobal: {
    findUnique(args: Omit<Prisma.RaizAeadGlobalFindUniqueArgs, 'select' | 'include' | 'omit'>): Promise<RaizAeadGlobal | null>;
    create(args: { data: Prisma.RaizAeadGlobalUncheckedCreateInput }): Promise<unknown>;
  };
  usoAeadGlobal: {
    findUnique(args: Omit<Prisma.UsoAeadGlobalFindUniqueArgs, 'select' | 'include' | 'omit'>): Promise<UsoAeadGlobal | null>;
    updateMany(args: Prisma.UsoAeadGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
    createMany(args: { data: Prisma.UsoAeadGlobalCreateManyInput[] }): Promise<Prisma.BatchPayload>;
  };
  admisionAuthGlobal: {
    create(args: { data: Prisma.AdmisionAuthGlobalUncheckedCreateInput }): Promise<unknown>;
  };
  plazaIpAuthGlobal: {
    create(args: { data: Prisma.PlazaIpAuthGlobalUncheckedCreateInput }): Promise<unknown>;
  };
}

/** Cuatro filas por raíz más singleton/plaza. Ningún default/upsert operativo:
 * provisión owner previa al claim app; no reserva usos ni concede permisos. */
export interface FilasProvisionSellado {
  readonly raiz: Prisma.RaizAeadGlobalUncheckedCreateInput;
  readonly usos: Prisma.UsoAeadGlobalCreateManyInput[];
  readonly admision: Prisma.AdmisionAuthGlobalUncheckedCreateInput;
  readonly plaza: Prisma.PlazaIpAuthGlobalUncheckedCreateInput;
}

export function filasProvisionSelladoSinteticas(datos: DatosProvisionSellado): FilasProvisionSellado {
  return {
    raiz: { posicion: 1, claveReferencia: 'ram-fixture', claveVersion: 'v1', retiradaEn: null },
    usos: [
      { raizPosicion: 1, dominio: 'PREAUTH', usados: 0, version: 1 },
      { raizPosicion: 1, dominio: 'DESAFIO_MFA', usados: 0, version: 1 },
      { raizPosicion: 1, dominio: 'SESION', usados: 0, version: 1 },
      { raizPosicion: 1, dominio: 'TOTP', usados: 0, version: 1 },
    ],
    admision: { id: 1, version: 1, observadoEn: datos.ahora, solicitudesEn: [], emisionesEn: [], operadores: [datos.operador] },
    plaza: { posicion: 1, version: 1, aliasResumenes: [datos.aliasResumen], observadoEn: datos.ahora,
      solicitudesEn: [], emisionesEn: [], retenidaHasta: datos.ahora, enVuelo: 0 },
  };
}

/** Escribe raíz antes que usos (FK) y deja singleton/plaza en la MISMA llamada.
 * El runner lo ejecuta en la TX de provisión owner, antes de crear la unidad app.
 * También se conserva el adaptador interno de T1 para pruebas del protocolo. */
export async function provisionarSelladoSintetico(tx: TxProvisionSellado, datos: DatosProvisionSellado): Promise<void> {
  const filas = filasProvisionSelladoSinteticas(datos);
  await tx.raizAeadGlobal.create({ data: filas.raiz });
  await tx.usoAeadGlobal.createMany({ data: filas.usos });
  await tx.admisionAuthGlobal.create({ data: filas.admision });
  await tx.plazaIpAuthGlobal.create({ data: filas.plaza });
}

/** Reserva de fixture sobre el protocolo COMPARTIDO. Provisión, gate, intención
 * y CAS ocurren en la MISMA T1 Serializable. ACK permite retener el permiso;
 * únicamente T2 con lock/epoch/intención revalidados permite cifrar. Si ACK es incierto, el
 * contador puede haber quedado aplicado en el modelo, pero aquí NO se concede
 * permiso y no existe reintento. No fabrica permisos ni usa reloj RAM. */
export class ReservaAeadProvision<Tx extends TxPgLocal = TxPgLocal> implements ReservaDurableAeadGlobal {
  #provisionar: ((tx: Tx) => Promise<void>) | null = null;
  #iniciada = false;

  constructor(private readonly protocolo: NucleoProtocoloPgLocal<Tx>) {}

  definirProvision(provisionar: (tx: Tx) => Promise<void>): void {
    if (this.#iniciada || this.#provisionar) throw new ErrorSeguridadGlobal(503);
    this.#provisionar = provisionar;
  }

  async reservarConfirmada(clave: ClaveSelladoGlobal, cantidad: number, permiso?: PermisoSelladoGlobal): Promise<void> {
    const provisionar = this.#provisionar;
    if (this.#iniciada || !provisionar || !permiso || permiso.clase !== 'RESERVA_AEAD_CONFIRMADA') throw new ErrorSeguridadGlobal(503);
    this.#iniciada = true; // Incluso ACK incierto: no repetir provisión/reserva.
    await this.protocolo.reservarProvision(clave, cantidad, permiso, provisionar);
  }

  permisoVigente(permiso: PermisoSelladoGlobal): boolean {
    return this.protocolo.permisoVigente(permiso);
  }
  ejecutar<T>(trabajo: (puertos: TransaccionSeguridadGlobal, tx: Tx) => Promise<T>, permiso: PermisoSelladoGlobal) {
    return this.protocolo.ejecutarEnTx(trabajo, permiso);
  }
}

/** Alias HMAC del origen sintético de la fixture, con la misma forma que usa la
 * admisión (`[esquemaVersion, resumen]`). No acredita peer/proxy real. */
export function aliasSelladoSintetico(resumen: { readonly esquemaVersion: string; readonly resumen: string }): string {
  return JSON.stringify([resumen.esquemaVersion, resumen.resumen]);
}
