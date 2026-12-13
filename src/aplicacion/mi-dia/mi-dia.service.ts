import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { MI_DIA, type ConsultaMiDia, type GrupoMiDia, type MiDiaPort } from '../../dominio/puertos/mi-dia.port';

/** Validación estricta incluso sin ValidationPipe; sin defaults de zona del servidor. */
export function validarMiDia(query: Record<string, unknown>): ConsultaMiDia {
  if (Object.keys(query).some(k => !['zona', 'grupo', 'page', 'pageSize'].includes(k))) {
    throw new BadRequestException('Parámetro no permitido');
  }
  const { zona, grupo } = query;
  if (typeof zona !== 'string' || zona.length > 100 ||
      !/^(?:UTC|[A-Z][A-Za-z_]*(?:\/[A-Z][A-Za-z0-9_+.-]*)+)$/.test(zona)) {
    throw new BadRequestException('Zona IANA requerida');
  }
  try { new Intl.DateTimeFormat('en', { timeZone: zona }).format(0); }
  catch { throw new BadRequestException('Zona IANA inválida'); }
  if (!['VENCIDAS', 'HOY', 'PROXIMAS'].includes(grupo as string)) {
    throw new BadRequestException('Grupo inválido');
  }
  const entero = (valor: unknown, defecto: number, max: number) => {
    if (valor === undefined) return defecto;
    if (typeof valor !== 'string' || !/^[1-9]\d*$/.test(valor)) throw new BadRequestException('Paginación inválida');
    const n = Number(valor);
    if (!Number.isSafeInteger(n) || n > max) throw new BadRequestException('Paginación inválida');
    return n;
  };
  return { zona, grupo: grupo as GrupoMiDia, page: entero(query.page, 1, 2147483647),
    pageSize: entero(query.pageSize, 20, 100) };
}

@Injectable()
export class MiDiaService {
  constructor(@Inject(MI_DIA) private readonly lectura: MiDiaPort) {}
  listar(usuarioId: string, query: Record<string, unknown>) {
    return this.lectura.leer(usuarioId, validarMiDia(query));
  }
}
