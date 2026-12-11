export const ATTACHMENT_API = Symbol('ATTACHMENT_API');
export interface AttachmentApi {
  list(task: string, actor: string, query: Record<string, unknown>, body: unknown): Promise<unknown>;
  upload(task: string, actor: string, query: Record<string, unknown>, headers: Record<string, unknown>): Promise<never>;
  content(id: string, actor: string, query: Record<string, unknown>, body: unknown): Promise<never>;
  remove(id: string, actor: string, query: Record<string, unknown>, body: unknown, key: unknown): Promise<never>;
}
