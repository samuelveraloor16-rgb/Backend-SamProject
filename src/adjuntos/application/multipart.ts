import { createHash } from 'node:crypto';
import { validFilename } from '../domain/attachment';
import { validateFileMetadata } from './file-preflight';

export const MAX_FILE = 5242880;
export const MAX_BODY = 5308416; // 5 MiB file + 64 KiB framing overhead
export type UploadMime = 'application/pdf' | 'image/png' | 'image/jpeg';
export type ParsedUpload = Readonly<{ filename: string; mimeType: UploadMime; bytes: Buffer; digest: string; length: bigint }>;
export class MultipartError extends Error {
  constructor(readonly status: 400 | 413 | 415 | 422, message: string) { super(message); this.name = 'MultipartError'; }
}
const invalid = () => new MultipartError(400, 'Multipart inválido');
const tooLarge = () => new MultipartError(413, 'Archivo o solicitud demasiado grande');
const badType = () => new MultipartError(415, 'Tipo de archivo no permitido');
const notAccepted = () => new MultipartError(422, 'Archivo no aceptado');

function singleHeader(headers: Record<string, unknown>, name: string): string | undefined {
  const value = headers[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 4096 || /[\r\n\0]/.test(value)) throw invalid();
  return value;
}
export function parseMultipartBoundary(contentType: string): string {
  const match = /^multipart\/form-data;\s*boundary=(?:"([^"\r\n]{1,70})"|([A-Za-z0-9'()+_,./:=?-]{1,70}))$/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary || /[\x00-\x1f\x7f]/.test(boundary) || boundary.endsWith(' ')) throw invalid();
  return boundary;
}
/** Strict transport/header checks before any body ingestion or storage/quota use. */
export function validateUploadHeaders(headers: Record<string, unknown>): { boundary: string; contentType: string } {
  const encoding = singleHeader(headers, 'content-encoding');
  if (encoding !== undefined && encoding.trim().toLowerCase() !== 'identity') throw badType();
  const contentType = singleHeader(headers, 'content-type');
  if (!contentType) throw invalid();
  const boundary = parseMultipartBoundary(contentType);
  const length = singleHeader(headers, 'content-length');
  const transfer = singleHeader(headers, 'transfer-encoding');
  if (length !== undefined && transfer !== undefined) throw invalid();
  if (transfer !== undefined && transfer.trim().toLowerCase() !== 'chunked') throw invalid();
  if (length !== undefined) {
    if (!/^(0|[1-9][0-9]*)$/.test(length)) throw invalid();
    if (Number(length) > MAX_BODY) throw tooLarge();
  }
  return { boundary, contentType };
}

function decodeUtf8(bytes: Buffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw invalid(); }
}
function parseDisposition(value: string): { name: string; filename: string } {
  const semi = value.indexOf(';');
  if (semi < 0 || value.slice(0, semi).trim().toLowerCase() !== 'form-data') throw invalid();
  const params = new Map<string, string>();
  let rest = value.slice(semi + 1);
  while (rest.trim().length) {
    const m = /^\s*([A-Za-z][A-Za-z0-9_-]*)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]+))\s*(;|$)/.exec(rest);
    if (!m) throw invalid();
    const key = m[1]!.toLowerCase();
    if (params.has(key)) throw invalid();
    let decoded = m[2] !== undefined ? m[2].replace(/\\(["\\])/g, '$1') : m[3]!;
    if (key === 'name' || key === 'filename') decoded = decodeUtf8(Buffer.from(decoded, 'utf8'));
    params.set(key, decoded);
    rest = rest.slice(m[0].length);
    if (m[4] === ';') rest = rest; else break;
  }
  if ([...params.keys()].some(k => !['name', 'filename'].includes(k))) throw invalid();
  const name = params.get('name'); const filename = params.get('filename');
  if (name !== 'archivo' || filename === undefined) throw invalid();
  return { name, filename };
}
function matchesMagic(bytes: Buffer, mime: UploadMime): boolean {
  if (mime === 'application/pdf') return bytes.length >= 5 && bytes.subarray(0, 5).toString('latin1') === '%PDF-';
  if (mime === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}
/** Single-file multipart parser with bounded memory (<= 5 MiB + 64 KiB), one
 * binary part named archivo, no fields/preamble/epilogue, strict part headers. */
export async function parseSingleFileUpload(body: AsyncIterable<Uint8Array>, contentType: string): Promise<ParsedUpload> {
  const boundary = parseMultipartBoundary(contentType);
  const chunks: Buffer[] = []; let total = 0;
  for await (const chunk of body) {
    if (!chunk || typeof chunk.byteLength !== 'number') throw invalid();
    if (total + chunk.byteLength > MAX_BODY) throw tooLarge();
    chunks.push(Buffer.from(chunk));
    total += chunk.byteLength;
  }
  if (!total) throw invalid();
  const raw = Buffer.concat(chunks, total);
  const opening = Buffer.from(`--${boundary}\r\n`, 'latin1');
  if (raw.length < opening.length || !raw.subarray(0, opening.length).equals(opening)) throw invalid();
  const headerStart = opening.length;
  const headerEnd = raw.indexOf(Buffer.from('\r\n\r\n', 'latin1'), headerStart);
  if (headerEnd < 0 || headerEnd - headerStart > 8192) throw invalid();
  const headerBytes = raw.subarray(headerStart, headerEnd);
  if (headerBytes.length > 8192) throw invalid();
  const headerText = decodeUtf8(headerBytes);
  if (!headerText.length || headerText.startsWith(' ') || headerText.startsWith('\t')) throw invalid();
  const lines = headerText.split('\r\n');
  const headers = new Map<string, string>();
  for (const line of lines) {
    if (!line || line.startsWith(' ') || line.startsWith('\t')) throw invalid();
    const colon = line.indexOf(':');
    if (colon <= 0) throw invalid();
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (!/^[a-z-]+$/.test(key) || headers.has(key)) throw invalid();
    headers.set(key, val);
  }
  for (const key of headers.keys()) {
    if (!['content-disposition', 'content-type'].includes(key)) throw invalid();
  }
  const disposition = headers.get('content-disposition');
  if (!disposition) throw invalid();
  const parsed = parseDisposition(disposition);
  if (!parsed.filename || !validFilename(parsed.filename)) throw notAccepted();
  const partMimeRaw = headers.get('content-type');
  if (!partMimeRaw) throw badType();
  const mimeType = partMimeRaw.trim().toLowerCase();
  if (!['application/pdf', 'image/png', 'image/jpeg'].includes(mimeType)) throw badType();
  try { validateFileMetadata(parsed.filename, mimeType); }
  catch { throw notAccepted(); }
  const contentStart = headerEnd + 4;
  const delimiter = Buffer.from(`\r\n--${boundary}`, 'latin1');
  const delimAt = raw.indexOf(delimiter, contentStart);
  if (delimAt < contentStart) throw invalid();
  const content = raw.subarray(contentStart, delimAt);
  const suffix = raw.subarray(delimAt + delimiter.length);
  if (suffix.length < 2 || suffix[0] !== 0x2d || suffix[1] !== 0x2d) throw invalid(); // more than one part
  const epilogue = suffix.subarray(2);
  if (epilogue.length !== 0 && !(epilogue.length === 2 && epilogue[0] === 0x0d && epilogue[1] === 0x0a)) throw invalid();
  if (content.length > MAX_FILE) throw tooLarge();
  if (content.length === 0) throw notAccepted();
  const uploadMime = mimeType as UploadMime;
  if (!matchesMagic(content, uploadMime)) throw notAccepted();
  const bytes = Buffer.from(content);
  return { filename: parsed.filename, mimeType: uploadMime, bytes, length: BigInt(bytes.length),
    digest: createHash('sha256').update(bytes).digest('hex') };
}