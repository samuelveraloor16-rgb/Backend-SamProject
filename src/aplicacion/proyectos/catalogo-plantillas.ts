import { createHash } from 'crypto';

// Experimento: los títulos de este catálogo son la única fuente de la previsualización y creación.
const plantillas = [
  { id: 'proyecto-universitario', nombre: 'Proyecto universitario', tareas: ['Definir el tema', 'Investigar fuentes', 'Preparar el informe', 'Preparar la presentación'] },
  { id: 'tesis', nombre: 'Tesis', tareas: ['Definir la pregunta de investigación', 'Revisar la literatura', 'Diseñar la metodología', 'Redactar la tesis'] },
  { id: 'desarrollo-software', nombre: 'Desarrollo de software', tareas: ['Definir requisitos', 'Diseñar la solución', 'Implementar funcionalidades', 'Probar la aplicación'] },
  { id: 'organizacion-eventos', nombre: 'Organización de eventos', tareas: ['Definir objetivo y presupuesto', 'Seleccionar lugar y fecha', 'Invitar participantes', 'Confirmar logística'] },
] as const;

export const VERSION_CATALOGO = createHash('sha256').update(JSON.stringify(plantillas)).digest('hex');

export function catalogoPlantillas() {
  return { version: VERSION_CATALOGO, plantillas: plantillas.map(p => ({ ...p, tareas: [...p.tareas] })) };
}

export function buscarPlantilla(id: string) {
  return plantillas.find(p => p.id === id);
}
