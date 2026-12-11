# Publicación saneada de avances acumulados

Esta entrega conserva en un único commit público los avances funcionales ya
confirmados localmente, sobre la base pública `4e67a8a`. No incorpora cambios de
trabajo sin confirmar. No retira módulos ni cambia el alcance del producto.

## Privacidad y documentación histórica

Los informes técnicos públicos son proyecciones de los originales: se omiten
secciones de custodia, diagnósticos operativos, resultados identificables del
entorno y sus rutas/direcciones/identidades. Los originales y la correspondencia
de los commits acumulados permanecen exclusivamente en el repositorio local.
No se publica su genealogía ni ninguna referencia privada.

Los informes conservan sus limitaciones y precedencias históricas. Publicarlos
no acredita nuevas pruebas funcionales, despliegues, entrega SMTP/push,
validación física ni aceptación integral del asistente de IA. El asistente
permanece de solo lectura; esta publicación no habilita egreso ni otros gates.

## Configuración de herramientas QA aisladas

Se sustituyen únicamente literales de identidad del entorno en herramientas de
QA por configuración explícita, sin modificar las fuentes TypeScript de
producción ni sus reglas de negocio:

- `SAM_QA_ROOT`: raíz previamente provisionada del entorno QA aislado.
- `SAM_QA_SYSTEM_IDENTIFIER`: identidad PostgreSQL esperada, acreditada por el
  operador antes de ejecutar una herramienta contra ese entorno.
- `SAM_QA_SANDBOX_RELATIVE`: ruta relativa al checkout del sandbox autorizado,
  cuando la herramienta de diagnóstico lo requiere.
- `SAM_QA_METRO_PID`: PID previamente verificado, solo para informes diagnósticos
  de las herramientas que lo requieren; no confiere permiso para detenerlo.

Las variables necesarias no tienen valores operativos por defecto: su ausencia
falla cerrada. Se conservan las comprobaciones de identidad, igualdad de rutas,
roles y destino aislado. Configurarlas no provisiona datos, inicia servicios ni
autoriza operaciones. No copiar credenciales, archivos de custodia o informes
privados al repositorio. Las herramientas no se ejecutaron como parte de esta
publicación; requieren su autorización operativa independiente.
