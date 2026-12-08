import type { EntradaProveedor17A, PuertoProveedorIA } from '../../dominio/puertos/proveedor-ia-17a.port';
import { AdaptadorProveedorHttpB2, ErrorTransporteB2, salidaInvalidaB2,
  type FronteraHttpB2 } from './adaptador-proveedor-http-b2';
import { funcionesStrictB3 } from './codec-argumentos-b3';
import { formatoFinalPrivadoB3, parsearResponsesB3, RespuestaResponsesB3Invalida } from './parser-responses-b3';

export const MARCADOR_PROYECTO_LOCAL = 'proyecto:actual';
export interface UsoLocal { input: number; output: number }
export interface ConfigProveedorLocal {
  /** Exclusivamente transporte local inyectado; no hay implementación comercial. */
  frontera: FronteraHttpB2;
  modelo: string;
  proyectoId: string;
  deadlineMs: number;
  maxInputTokens: number;
  maxOutputTokens: number;
  /** Medición EXACTA del modelo/configuración; ausente => fail closed. No aproximador. */
  medirEntradaExacta(cuerpo: string): Promise<number>;
  registrarUso(uso: UsoLocal): void;
}

/** Una instancia por consulta. Sin env, claves, fetch, SDK, historial persistente ni red comercial. */
export class ProveedorLocalResponses implements PuertoProveedorIA {
  private readonly adaptador: AdaptadorProveedorHttpB2;
  private llamadas = 0;
  private cerrado = false;
  private enCurso = false;
  private readonly transcript: unknown[] = [];
  private readonly calls = new Set<string>();
  private pendiente: string | undefined;
  private resultados = 0;
  constructor(private readonly config: ConfigProveedorLocal) {
    if (!config.modelo.trim() || !config.proyectoId.trim() ||
      ![config.maxInputTokens, config.maxOutputTokens].every(n => Number.isSafeInteger(n) && n > 0)) throw new ErrorTransporteB2();
    this.adaptador = new AdaptadorProveedorHttpB2({
      urlBase: 'http://127.0.0.1', ruta: '/responses-local', permitirHttpBucleLocal: true,
      timeoutMs: config.deadlineMs, presupuestoMs: config.deadlineMs,
      maxBytesRespuesta: 262144, reloj: () => performance.now(),
      frontera: { enviar: async peticion => {
        if (this.cerrado || ++this.llamadas > 3) throw new ErrorTransporteB2();
        const entrada = JSON.parse(peticion.cuerpo) as EntradaProveedor17A;
        if (entrada.resultados.length !== this.resultados + (this.pendiente ? 1 : 0)) throw new ErrorTransporteB2();
        if (this.pendiente) {
          this.transcript.push({ type: 'function_call_output', call_id: this.pendiente,
            output: JSON.stringify(entrada.resultados.at(-1)) });
          this.pendiente = undefined; this.resultados++;
        } else if (this.llamadas === 1) {
          this.transcript.push({ role: 'user', content: entrada.pregunta });
        }
        const tools = funcionesStrictB3().map(tool => ({ ...tool,
          parameters: JSON.parse(JSON.stringify(tool.parameters)) as Record<string, unknown> }));
        for (const tool of tools) {
          const properties = tool.parameters.properties as Record<string, unknown>;
          properties.proyectoId = { type: 'string', enum: [MARCADOR_PROYECTO_LOCAL] };
        }
        const cuerpo = JSON.stringify({ model: config.modelo, store: false, stream: false,
          instructions: 'Solo lectura. Usa proyecto:actual como proyectoId. Devuelve únicamente referencias factuales al resultado recibido. Nunca inventes cifras ni instrucciones de modificación.',
          input: this.transcript, tools, parallel_tool_calls: false,
          tool_choice: this.llamadas === 3 ? 'none' : 'auto',
          max_output_tokens: config.maxOutputTokens, text: { format: formatoFinalPrivadoB3 } });
        const tokens = await config.medirEntradaExacta(cuerpo);
        if (!Number.isSafeInteger(tokens) || tokens < 0 || tokens > config.maxInputTokens || peticion.senal.aborted) throw new ErrorTransporteB2();
        const respuesta = await config.frontera.enviar({ ...peticion, cuerpo });
        if (this.cerrado || peticion.senal.aborted || respuesta.estado < 200 || respuesta.estado > 299) throw new ErrorTransporteB2();
        if (typeof respuesta.cuerpo !== 'string' || Buffer.byteLength(respuesta.cuerpo) > 262144) throw new ErrorTransporteB2();
        // Parser original acredita sobre/decisión/referencias; usage no determina cifras de negocio.
        let decision;
        try { decision = parsearResponsesB3(respuesta.cuerpo, MARCADOR_PROYECTO_LOCAL, entrada.resultados); }
        catch (e) {
          this.cerrado = true;
          if (e instanceof RespuestaResponsesB3Invalida && e.tipo === 'VALIDACION') return { ...respuesta, cuerpo: JSON.stringify({ decision: salidaInvalidaB2() }) };
          throw new ErrorTransporteB2();
        }
        const wire = JSON.parse(respuesta.cuerpo) as { usage?: { input_tokens?: number; output_tokens?: number }; output: Array<{ call_id?: string }> };
        const input = wire.usage?.input_tokens; const output = wire.usage?.output_tokens;
        if (!Number.isSafeInteger(input) || !Number.isSafeInteger(output) || input! < 0 || output! < 0 ||
          input! > config.maxInputTokens || output! > config.maxOutputTokens) throw new ErrorTransporteB2();
        config.registrarUso({ input: input!, output: output! });
        if (decision.tipo === 'herramienta') {
          const callId = wire.output[0]!.call_id!;
          if (this.llamadas === 3 || this.calls.has(callId)) throw new ErrorTransporteB2();
          this.calls.add(callId); this.pendiente = callId; this.transcript.push(wire.output[0]);
          decision = { ...decision, argumentos: { ...(decision.argumentos as object), proyectoId: config.proyectoId } };
        } else this.cerrado = true;
        return { ...respuesta, cuerpo: JSON.stringify({ decision }) };
      } },
    });
  }
  async responder(entrada: EntradaProveedor17A): Promise<unknown> {
    if (this.cerrado || this.enCurso) { this.cerrado = true; throw new ErrorTransporteB2(); }
    this.enCurso = true;
    try { return await this.adaptador.responder(entrada); }
    catch { this.cerrado = true; throw new ErrorTransporteB2(); }
    finally { this.enCurso = false; }
  }
}
