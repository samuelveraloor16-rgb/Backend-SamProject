import { createHmac } from 'node:crypto';
import type { ReplayScope } from '../domain/attachment';

/** Instanciar solo en servidor con secreto configurado. Sin fallback ni registro DI. */
export class AttachmentHmac {
  constructor(private readonly secret: string, readonly namespaceVersion: string) {
    if (Buffer.byteLength(secret) < 32 || !namespaceVersion) throw new Error('ADJUNTOS_SECRET_REQUIRED');
  }
  scope(actor: string, operation: ReplayScope['operation'], resource: string,
    key: string, content: readonly (string | number)[]): ReplayScope {
    const digest = (parts: unknown[]) => createHmac('sha256', this.secret).update(JSON.stringify(parts)).digest('hex');
    return { actor, operation, resource, namespaceVersion: this.namespaceVersion,
      keyHmac: digest([this.namespaceVersion, actor, operation, key]),
      contentHmac: digest([this.namespaceVersion, actor, operation, resource, content]) };
  }
  keyHmac(actor: string, operation: ReplayScope['operation'], key: string): string {
    return createHmac('sha256', this.secret).update(JSON.stringify([this.namespaceVersion, actor, operation, key])).digest('hex');
  }
  matchesUpload(scope: ReplayScope, file: { filename: string; mimeType: string; bytes: bigint; digest: string }): boolean {
    if (scope.operation !== 'POST_ADJUNTO' || scope.namespaceVersion !== this.namespaceVersion ||
        file.bytes < 1n || file.bytes > 5242880n) return false;
    return this.scope(scope.actor, scope.operation, scope.resource, '',
      [file.filename, file.mimeType, Number(file.bytes), file.digest]).contentHmac === scope.contentHmac;
  }
}
