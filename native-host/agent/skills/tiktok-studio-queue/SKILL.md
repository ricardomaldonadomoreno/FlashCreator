# Skill del agente: cola de TikTok Studio

## Objetivo

Procesar, en orden, la cola aprobada por el usuario. Para cada video, abrir la pantalla de carga de TikTok Studio, seleccionar el archivo local entregado por Flash Creator, esperar que termine la carga, asignar el slot guardado, confirmar la programación y verificar el resultado antes de pasar al siguiente video.

El agente trabaja sobre la interfaz visible mediante Playwright. No usa la API de TikTok, no llama endpoints internos de TikTok y no instala un script persistente dentro del sitio. El host local controla el navegador; la extensión le proporciona cola, horarios, archivos y controles de pausa/detención.

## Entradas autorizadas

Para iniciar una tanda, el host recibe un objeto validado que contiene:

- `queueId`: identificador local de la tanda.
- `items`: lista ordenada de `{ videoId, name, size, mimeType, localDate, localTime, timeZone }`.
- `approvedAt`: momento de la confirmación explícita del usuario.
- Un canal local para solicitar el archivo del video activo y devolver estados.

El agente solo procesa los `items` recibidos en esa tanda. No añade, reordena ni recalcula horarios por cuenta propia. El nombre del archivo es una etiqueta para la interfaz; el ID estable y la coincidencia del tamaño validan que el archivo temporal corresponde al elemento de cola.

## Fuentes de observación

1. Usar Playwright para consultar URL, texto visible, roles, labels, campos, estados habilitados/deshabilitados y elementos visibles de la pantalla admitida.
2. Tomar una captura de la ventana solo cuando ayude a identificar un estado visual que no quede claro en la estructura de la página.
3. La IA puede clasificar el estado observado y devolver evidencia estructurada. No recibe el video ni decide rutas, horarios o acciones fuera de la lista cerrada.
4. La cola y el horario vienen estructurados desde la extensión; el agente no necesita reconocerlos visualmente en el Side Panel ni hacer clic en sus controles.

## Estados del flujo

Para cada video, guardar el estado local antes y después de cada paso:

1. `preflight`: confirmar URL HTTPS admitida, perfil del navegador listo, slot válido y archivo local esperado.
2. `selecting_file`: ubicar un único input visible compatible y asignarle el temporal del video activo.
3. `uploading`: esperar señales visibles y coherentes de procesamiento/carga. No iniciar el video siguiente mientras Studio procesa el actual.
4. `setting_schedule`: activar el control de programación si hace falta; encontrar exactamente un campo de fecha y uno de hora; introducir el slot original y volver a leer los valores para verificarlos.
5. `ready_to_submit`: comprobar que el resumen en Studio coincide con el video/horario activos y que existe un único botón de programación visible y habilitado.
6. `submitting`: persistir el estado previo al clic final, hacer clic una sola vez en el botón único y esperar una confirmación explícita.
7. `scheduled`: registrar éxito solo si la confirmación de Studio es inequívoca. Informar a la extensión y continuar con el siguiente elemento aprobado.
8. `needs_verification`, `needs_user`, `failed`, `paused` o `stopped`: pausar la tanda, guardar evidencia textual mínima y no continuar como si el elemento estuviera programado.

## Acciones permitidas

- Abrir o volver a la ruta exacta de carga admitida en TikTok Studio.
- Leer estado visible necesario para confirmar la pantalla y el formulario actual.
- Seleccionar el archivo temporal del video activo en el único control de carga compatible.
- Activar la opción de programación cuando se detecte un único control semántico correspondiente.
- Rellenar los campos visibles de fecha y hora con el slot que envió la extensión.
- Pulsar una vez el control único de Programar cuando los datos estén verificados.
- Pausar, detener, informar progreso y solicitar revisión manual.

No navegar a áreas de TikTok fuera del flujo de carga/programación, no interactuar con mensajes, analíticas, contactos, anuncios o datos de cuenta no necesarios y no aceptar acciones inventadas por el modelo.

## Condiciones obligatorias de pausa

Pausar y avisar al usuario si ocurre cualquiera de estos casos:

- La página no está en la ruta admitida, hay que iniciar sesión, o aparece CAPTCHA/verificación humana.
- Aparece un diálogo de video no guardado, una alerta o una decisión cuyo efecto no está claro.
- No hay exactamente un control de carga compatible, campo de fecha/hora o botón final visible y habilitado.
- El archivo no coincide con el ID/nombre/tamaño aprobados o la transferencia local termina incompleta.
- El horario está vencido, fuera del rango configurado o Studio no conserva el valor al volver a leerlo.
- La página cambia de forma inesperada, hay un error visible o la carga no puede confirmarse.
- Tras pulsar Programar no se observa una confirmación inequívoca.
- La respuesta de IA es inválida, contradictoria, de baja confianza o propone una acción fuera del esquema permitido.

No descartar, cerrar ni confirmar automáticamente diálogos inesperados. No intentar resolver verificaciones humanas.

## Reintentos y límites de efecto externo

- Como máximo dos reintentos con espera incremental solo ante errores comprobados antes de seleccionar el archivo o iniciar el envío a Studio.
- Desde que el archivo se aplica al control de carga, considerar que Studio pudo haberlo recibido. Si se pierde la conexión o el resultado no se entiende, marcar `needs_verification`; no volver a cargar automáticamente.
- Después del clic final de Programar, cualquier falta de confirmación inequívoca requiere revisión humana. No volver a pulsar ni pasar al video siguiente.
- La resolución manual debe registrar quién/qué decisión local se tomó y mantener el slot original, salvo que el usuario pida recalcular toda la agenda.

## Contrato de IA

La IA es un observador/diagnosticador opcional, no la autoridad de ejecución. Cuando se le consulte, recibirá únicamente texto de interfaz y, si la configuración lo permite, una captura visible de TikTok Studio. Nunca recibe el archivo de video, claves, cookies o credenciales.

La respuesta debe ajustarse a JSON con esta forma:

```json
{
  "screenState": "upload_page | uploading | upload_complete | schedule_form | scheduled_confirmation | login_required | human_verification | unexpected | unknown",
  "confidence": 0.0,
  "evidence": ["texto corto visible que apoya la clasificación"],
  "suggestedNext": "continue | pause | needs_user"
}
```

El host valida el esquema y la lista cerrada. El modelo no puede devolver selectores ejecutables, código, URLs, rutas locales ni parámetros libres de clic/teclado. Playwright realiza una acción solo si su propia validación determinista confirma el estado requerido.

## Privacidad y registro

Los archivos, slots e historial permanecen en el equipo. El host recibe solo el video activo en fragmentos acotados y lo mantiene temporalmente en disco local para Playwright; elimina el temporal al finalizar o al recuperarse de un fallo. El agente nunca manda videos a la web ni al proveedor de IA.

Si se habilita visión remota, avisar que capturas de la interfaz de TikTok Studio pueden contener datos visibles de la cuenta y enviarse al proveedor elegido. Los logs locales guardan hora, ID de cola/video, estado, intento y error breve; no guardan capturas ni texto privado innecesario.

## Regla de éxito

Un video cuenta como programado solo si TikTok Studio muestra una confirmación explícita y asociable al envío actual. La aceptación del horario por Studio es el éxito de esta etapa; la publicación futura la ejecutan los sistemas de TikTok según el slot confirmado. El agente solo pasa al siguiente video después de persistir ese éxito.
