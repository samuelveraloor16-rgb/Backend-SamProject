export const ATTACHMENT_API = Symbol('ATTACHMENT_API');
export type AttachmentDownload = Readonly<{ binary: true; headers: Record<string, string>; body: Buffer }>;
export function isAttachmentDownload(value: unknown): value is AttachmentDownload {
  return !!value && typeof value === 'object' && (value as { binary?: unknown }).binary === true &&
    typeof (value as { headers?: unknown }).headers === 'object' && Buffer.isBuffer((value as { body?: unknown }).body);
}
export interface AttachmentApi {
  list(task: string, actor: string, query: Record<string, unknown>, body: unknown): Promise<unknown>;
  upload(task: string, actor: string, query: Record<string, unknown>, headers: Record<string, unknown>,
    stream?: AsyncIterable<Uint8Array>): Promise<unknown>;
  content(id: string, actor: string, query: Record<string, unknown>, body: unknown): Promise<unknown>;
  remove(id: string, actor: string, query: Record<string, unknown>, body: unknown, key: unknown): Promise<unknown>;
}