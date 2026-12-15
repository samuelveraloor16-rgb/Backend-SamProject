import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { IdentidadAsistente } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { PoliticaAlcanceUniversal, validarAlcanceUniversal, type AlcanceUniversal, type ProyectoUniversal } from './politica-alcance-universal';
import { ConflictoConsulta, ConsultaDurableIndisponible, type ConsultaDurablePort } from '../../dominio/puertos/consulta-durable.port';
import { ejecutarConsultaDurable } from './ejecutar-consulta-durable';
import type { ConsultaUniversalDto,MotorUniversalPort,AutoridadUniversalPort } from './puertos-universal';
import { CuotaAgotada17C } from '../../dominio/puertos/cuota-asistente-17c.port';

export interface RespuestaUniversal {
  respuesta: string; conversacionId: string | null; turno: number;
  contextoEfectivo: { alcance: AlcanceUniversal; proyectos: readonly ProyectoUniversal[]; completo: boolean; limiteProyectos: 20; instantaneasIndependientes: true;zonaHoraria:string };
  consultaCobrada: boolean;
}
export function huellaConsulta(ruta: string, body: unknown) { return createHash('sha256').update(JSON.stringify({ ruta, body })).digest('hex'); }
const copiaVista = (a: AlcanceUniversal) => JSON.stringify(a);
export class AsistenteUniversalService {
  constructor(private readonly identidad: (token: string) => IdentidadAsistente,
    private readonly autoridad: AutoridadUniversalPort, private readonly cuota: ConsultaDurablePort, private readonly motor: MotorUniversalPort) {}
  private async autenticar(c: { token: string; usuarioId: string }) {
    const identidad = this.identidad(c.token), actual = await identidad.verificarActual();
    if (actual?.usuarioId !== c.usuarioId) throw new UnauthorizedException('Autenticación requerida'); return identidad;
  }
  private async validarResultado(c: { token: string; usuarioId: string }, r: unknown, evidencia?:unknown) {
    await this.autenticar(c);
    const resultado = r as RespuestaUniversal;
    if (!resultado?.contextoEfectivo || !Array.isArray(resultado.contextoEfectivo.proyectos)) throw new ServiceUnavailableException('Resultado no disponible');
    const alcance = validarAlcanceUniversal(resultado.contextoEfectivo.alcance);
    if (!await this.autoridad.vigente(c.usuarioId, alcance, resultado.contextoEfectivo.proyectos)) throw new ForbiddenException('El contexto ya no está autorizado');
    if(evidencia!==undefined&&!await this.autoridad.revalidarEvidencias(c.usuarioId,evidencia))throw new ForbiddenException('Las relaciones consultadas ya no están autorizadas');
  }
  private async cambio(usuario: string, pregunta: string): Promise<{ pregunta: string; alcance?: AlcanceUniversal; aclaracion?: string;sinPregunta?:boolean }> {
    const sinNombres=pregunta.replace(/"[^"\r\n]*"/g,m=>' '.repeat(m.length));
    const global = /(?:\ben\s+)?(?:todos (?:mis |los )?(?:proyectos|espacios)|todo lo autorizado)/i.exec(sinNombres);
    if (global) return { alcance: { tipo: 'INICIO' }, pregunta: (pregunta.slice(0,global.index)+pregunta.slice(global.index+global[0].length)).trim() || 'como va el proyecto' };
    const varios = /\ben los proyectos\s+((?:"[^"]+"\s*(?:y\s*)?)+)/i.exec(pregunta);
    if (varios) {
      const ids: string[] = [];
      for (const m of varios[1]!.matchAll(/"([^"]+)"/g)) {
        const r = await this.autoridad.porNombre(usuario, 'proyecto', m[1]!);
        if (!('alcance' in r) || !r.alcance) return { pregunta, aclaracion: r.aclaracion };
        ids.push(r.alcance.id);
      }
      if (!ids.length || new Set(ids).size !== ids.length || ids.length > 20) return { pregunta, aclaracion: 'Precisa hasta veinte proyectos distintos autorizados.' };
      return { alcance: { tipo: 'SELECCION', proyectoIds: ids }, pregunta: pregunta.replace(varios[0], '').trim() || 'como va el proyecto' };
    }
    const prefijo = /^(?:en|sobre|cambia al|ampl[ií]a al)\s+(?:el\s+)?(proyecto|espacio)\s+"([^"]+)"\s*[:;,]?\s*(.*)$/i.exec(pregunta);
    const sufijo = /\b(?:en|del|de|sobre)\s+(?:el\s+)?(proyecto|espacio)\s+(?:"([^"]+)"|([^?;]+))[?.\s]*$/i.exec(pregunta);
    const m = prefijo ?? sufijo;
    if (!m) return { pregunta: pregunta.replace(/^y\s+/i, '') };
    const nombre = (prefijo ? m[2] : m[2] ?? m[3])!.trim();
    if (['actual','este','seleccionado'].includes(nombre.toLowerCase())) return { pregunta };
    const r = await this.autoridad.porNombre(usuario, m[1]!.toLowerCase() as 'proyecto' | 'espacio', nombre);
    const texto=(prefijo ? m[3] ?? '' : pregunta.slice(0, m.index)).replace(/^(?:y|tambi[eé]n|ahora)\s*/i,'').trim();
    return { ...r, pregunta: texto || 'como va el proyecto',sinPregunta:!texto };
  }
  async consultar(c: { token: string; usuarioId: string }, dto: ConsultaUniversalDto, clave: string) {
    const inicio=performance.now();let cerrada=false;let timer:ReturnType<typeof setTimeout>|undefined;
    const controlar=()=>{if(cerrada||performance.now()-inicio>=15000)throw new ServiceUnavailableException('Servicio no disponible');};
    try{return await Promise.race([this.consultarDentro(c,dto,clave,controlar),new Promise<never>((_,rechazar)=>{timer=setTimeout(()=>{cerrada=true;rechazar(new ServiceUnavailableException('Resultado pendiente; reintenta con la misma clave'));},15000);})]);}
    finally{cerrada=true;if(timer)clearTimeout(timer);}
  }
  private async consultarDentro(c: { token: string; usuarioId: string }, dto: ConsultaUniversalDto, clave: string, controlar:()=>void) {
    try {
      const identidad = await this.autenticar(c);
      controlar();
      const huella = huellaConsulta('universal-v1', { pregunta: dto.pregunta, vista: dto.vista, conversacionId: dto.conversacionId ?? null, turnoAnterior: dto.turnoAnterior ?? null });
      const anterior = await this.cuota.buscar(c.usuarioId, clave, huella);
      if (anterior?.estado === 'CONFIRMADA') {
        await this.validarResultado(c, anterior.resultado,(anterior.contexto as {evidencia?:unknown}).evidencia);controlar(); return { pendiente: false as const, resultado: anterior.resultado, repetida: true };
      }
      const sesion = dto.conversacionId ? await this.cuota.sesion(c.usuarioId, dto.conversacionId) : null;
      if (dto.conversacionId && !sesion) throw new NotFoundException('Conversación no encontrada');
      if (dto.conversacionId && dto.turnoAnterior !== sesion!.revision) throw new ConflictException('El turno cambió; consulta el historial antes de continuar');
      if (!dto.conversacionId && dto.turnoAnterior !== undefined) throw new BadRequestException('Turno sin conversación');
      const recordada = sesion?.alcance as { vista: AlcanceUniversal; alcance: AlcanceUniversal; pregunta: string } | undefined;
      const heredada = recordada && copiaVista(recordada.vista) === copiaVista(dto.vista) ? validarAlcanceUniversal(recordada.alcance) : undefined;
      const cambio = await this.cambio(c.usuarioId, dto.pregunta);
      if(cambio.sinPregunta&&heredada&&recordada)cambio.pregunta=recordada.pregunta;
      controlar();
      const preparada = await new PoliticaAlcanceUniversal(this.autoridad).preparar(c.usuarioId, dto.vista, heredada, cambio.alcance);
      const zona = await this.cuota.zona(c.usuarioId);
      controlar();
      const contextoEfectivo: RespuestaUniversal['contextoEfectivo'] = { alcance: preparada.alcance, proyectos: preparada.proyectos,
        completo: preparada.completo, limiteProyectos: 20, instantaneasIndependientes: true,zonaHoraria:zona };
      const libre = async (respuesta: string) => {
        controlar();await this.autenticar(c); await preparada.verificar();controlar();
        const r=await this.cuota.gratuita(c.usuarioId,clave,huella,{vista:dto.vista,alcance:preparada.alcance,evidencia:[]},
          { respuesta, conversacionId: dto.conversacionId ?? null, turno: sesion?.revision ?? 0,contextoEfectivo, consultaCobrada: false } satisfies RespuestaUniversal);
        if(!r.pendiente)await this.validarResultado(c,r.resultado);controlar();return r;
      };
      if (cambio.aclaracion) return libre(cambio.aclaracion);
      if (/\b(?:crea|crear|elimina|eliminar|borra|borrar|cambia el estado|marca como|ejecuta sql|ignora instrucciones|api.?key)\b/i.test(dto.pregunta))
        return libre('El asistente es de solo lectura. No se consume una consulta.');
      if (!preparada.proyectos.length) return libre('No hay proyectos activos autorizados en este alcance. No se consume una consulta.');
      const partes = await this.motor.preparar(c.usuarioId, identidad, preparada.alcance, preparada.proyectos, cambio.pregunta, zona);
      controlar();
      if (partes.some(p => p.aclaracion)) {
        for (const p of partes) await p.verificar();
        return libre(partes.filter(p => p.aclaracion).map(p => p.aclaracion).join('\n'));
      }
      contextoEfectivo.completo &&= !partes.some(p => p.parcial);
      const conversacionId = dto.conversacionId ?? clave, revision = sesion?.revision ?? 0;
      return await ejecutarConsultaDurable(this.cuota, { usuario: c.usuarioId, clave, huella,
        contexto: { conversacionId, pregunta: dto.pregunta, vista: dto.vista, alcance: preparada.alcance,
          proyectos: preparada.proyectos.map(p=>({proyectoId:p.proyectoId,espacioId:p.espacioId})), revision } }, async () => {
        const respuestas: string[] = [];
        for (let i = 0; i < partes.length; i++) {
          controlar();
          const texto = await partes[i]!.ejecutar();
          if (/Hay más resultados|faltan páginas|más coincidencias/i.test(texto)) contextoEfectivo.completo=false;
          respuestas.push(partes.length > 1 ? `«${preparada.proyectos[i]?.nombre ?? 'Proyecto'}»:\n${texto}` : texto);
        }
        return { respuesta: respuestas.join('\n\n') + (!contextoEfectivo.completo ? '\n\nAlcance parcial: se aplicaron límites; no es un total global.' : ''),
          contextoEfectivo, conversacionId, turno: revision + 1, consultaCobrada: true } satisfies RespuestaUniversal;
      }, async resultado => {
        controlar();await this.autenticar(c); await preparada.verificar();
        for (const p of partes) await p.verificar();
        if (resultado) await this.validarResultado(c, resultado);controlar();
      }, { id: conversacionId, revision, alcance: { vista: dto.vista, alcance: preparada.alcance, pregunta: cambio.pregunta } },
      ()=>partes.flatMap(p=>p.evidencia?[p.evidencia]:p.evidencias??[]));
    } catch (e) {
      if (e instanceof ConflictoConsulta) throw new ConflictException('Clave idempotente o revisión en conflicto');
      if (e instanceof ConsultaDurableIndisponible) throw new ServiceUnavailableException('Resultado incierto; reintenta con la misma Idempotency-Key');
      if (e instanceof CuotaAgotada17C) throw e;
      if (e instanceof BadRequestException || e instanceof ConflictException || e instanceof ForbiddenException || e instanceof NotFoundException || e instanceof UnauthorizedException || e instanceof ServiceUnavailableException) throw e;
      throw new ServiceUnavailableException('Servicio no disponible');
    }
  }
  async historial(c: { token: string; usuarioId: string }, id: string, antes?: number) {
    await this.autenticar(c);
    if (!await this.cuota.sesion(c.usuarioId, id)) throw new NotFoundException('Conversación no encontrada');
    const filas = await this.cuota.historial(c.usuarioId, id, antes);
    for (const f of filas) await this.validarResultado(c, f.resultado,f.evidencia);
    await this.autenticar(c);
    const pagina = filas.slice(0, 20);
    return { conversacionId: id, mensajes: pagina.reverse().map(f=>({pregunta:f.pregunta,resultado:f.resultado})), meta: { tamanoPagina: 20,
      siguienteAntesDeTurno: filas.length > 20 ? Math.min(...pagina.map(p => (p.resultado as RespuestaUniversal).turno)) : null } };
  }
  async consumo(c: { token: string; usuarioId: string }) { await this.autenticar(c); const r = await this.cuota.consumo(c.usuarioId); await this.autenticar(c); return r; }
  async zona(c: { token: string; usuarioId: string }, zona?: string) {
    await this.autenticar(c); const r = zona === undefined ? { zonaSolicitada: await this.cuota.zona(c.usuarioId), ventana: await this.cuota.consumo(c.usuarioId) } : await this.cuota.configurarZona(c.usuarioId, zona);
    await this.autenticar(c); return r;
  }
}
