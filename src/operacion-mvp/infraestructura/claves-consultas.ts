import fs from 'node:fs';
import path from 'node:path';
import { ProteccionConsultasGlobal } from '../../infraestructura/operacion-global/proteccion-consultas-global';
import { cargarConfiguracionOperacion } from './configuracion';
import { ErrorOperacion } from '../dominio/errores';

/** Raíz independiente aprovisionada fuera del repositorio; nunca fallback auth/lab. */
export function proteccionConsultasMvp(): ProteccionConsultasGlobal {
  const archivo = path.join(cargarConfiguracionOperacion().directorioClaves, 'consultas.key');
  const texto = fs.readFileSync(archivo, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(texto)) throw ErrorOperacion.noDisponible();
  const material = Buffer.from(texto, 'hex');
  return new ProteccionConsultasGlobal({activa:'mvp-consultas-1', claves:[{id:'mvp-consultas-1', material}]});
}
