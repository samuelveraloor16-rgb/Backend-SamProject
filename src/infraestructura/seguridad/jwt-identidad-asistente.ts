import { JwtService } from '@nestjs/jwt';
import type { IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import type { UsuarioRepository } from '../../dominio/puertos/usuario.repository';
import { errorLecturaAsistente } from '../repositorios/error-lectura-asistente';

/** Composición interna por servidor, fuera de los argumentos de herramienta.
 * La credencial no se publica al modelo. Sin caché de payload ni de usuario. */
export class JwtIdentidadAsistente implements IdentidadAsistente {
  constructor(private readonly jwt: JwtService,
    private readonly usuarios: Pick<UsuarioRepository, 'buscarPorId'>,
    private readonly credencialServidor: () => string | undefined) {}

  async verificarActual() {
    const token = this.credencialServidor();
    if (!token) return null;
    let payload: { sub?: unknown; tokenVersion?: unknown; exp?: unknown };
    try { payload = await this.jwt.verifyAsync(token); }
    catch { return null; }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      typeof payload.sub !== 'string' || !payload.sub || !Number.isInteger(payload.tokenVersion) ||
      typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
    try {
      const usuario = await this.usuarios.buscarPorId(payload.sub);
      if (!usuario || usuario.id !== payload.sub || usuario.tokenVersion !== payload.tokenVersion) return null;
      return { usuarioId: usuario.id };
    } catch (error) { errorLecturaAsistente(error); }
  }
}
