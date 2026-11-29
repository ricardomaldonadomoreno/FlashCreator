# TODO — Flash Creator

El estado se marca por resultado entregable. La primera versión web y el Side Panel son etapas distintas: no se considera terminada la automatización real de TikTok hasta que exista adaptación y evidencia con cuenta de prueba.

## 1. Plataforma web Vercel y panel de producto — En progreso

- La web será la puerta de entrada a Flash Creator para cuenta, acceso, configuración, tutoriales y futuras herramientas.
- El usuario podrá abrir TikTok Studio en Chrome y ver los controles del agente en el Side Panel en la misma ventana; TikTok no se incrustará en un iframe de Flash Creator.
- La interfaz inicial estará en español y usará índigo `#0b1325`, celadón `#a9cdbe` y dorado `#f2b53a`.
- El estado del agente distinguirá lo que está conectado, configurado, ejecutándose, programado, fallido y pendiente de verificación; la interfaz no afirmará que una publicación terminó si solo se importó o cargó un archivo.

## 2. Biblioteca local de videos — En progreso

- Los videos permanecen en el equipo del usuario; no se suben ni guardan en el backend durante el flujo normal.
- La base local guarda blobs de video y metadatos por separado; listar, ordenar y mostrar elementos no recupera todos los blobs.
- La cola permite seleccionar `.mp4` y `.mov`, validar extensión, MIME y tamaño, reordenar y quitar elementos.
- Los videos permanecen en el equipo hasta que el usuario los borre o reemplace.
- La biblioteca puede manejar errores de cuota de IndexedDB y avisar cuando un archivo desaparece.
- Antes de importar, se avisa de posibles duplicados por nombre normalizado, tamaño y fecha de modificación; el usuario puede conservar las copias u omitirlas.

## 3. Agenda local completa y revisable — En progreso

- La agenda admite intervalo, ventana horaria permitida, días activos, tope diario y variación aleatoria pequeña y configurable.
- Se generan de antemano los horarios para toda la cola; cada horario conserva zona horaria e instante inequívoco y no cambia al reanudar salvo que el usuario solicite recalcular.
- Antes de iniciar, se valida que todos los horarios respeten ventana, días activos, tope y horizonte máximo que permite TikTok Studio para esa cuenta.
- Si el último horario excede el límite conocido o detectado, el inicio queda bloqueado antes de subir el primer video y se ofrecen recalcular la cola o cancelar.
- La vista previa muestra los videos, captions, productos, etiquetas, fecha/hora y zona horaria, junto con advertencias de posibles duplicados.

## 4. Cola recuperable, reintentos seguros e historial local — En progreso

- Se persisten localmente el ID de cola, índice, estado por video, número de intento, horario asignado, zona horaria, configuración y último resultado; los cambios relevantes se guardan antes y después de cada acción externa.
- Al reiniciar el navegador o service worker, se recupera la cola en el índice y horario guardados.
- Si un video estaba en envío o confirmación al cerrarse Chrome, se marca “por verificar”; no se vuelve a enviar automáticamente una acción cuyo resultado puede haber sido exitoso.
- Los errores recuperables ocurridos antes del envío final pueden reintentarse una o dos veces, con pausa incremental y registro del motivo.
- No se hace reintento automático después de pulsar “Programar” cuando TikTok no confirmó el resultado.
- El historial local avisa de posibles duplicados usando nombre, tamaño y fecha de modificación; el usuario decide si omite, revisa o programa de nuevo.

## 5. Beta supervisada de TikTok Studio y permisos mínimos — En progreso

- Flash Creator no llama a la Content Posting API. El agente usa la pestaña y la sesión del navegador del usuario; no solicita ni almacena sus credenciales, cookies, mensajes o analíticas.
- El Side Panel abre TikTok Studio a petición y solo conecta con una pestaña activa HTTPS que coincida con `www.tiktok.com/tiktokstudio/upload` y sus parámetros de consulta. Si la ruta o el host no coinciden, la operación se detiene sin inyectar el adaptador.
- La inyección del adaptador ocurre únicamente tras una acción explícita del usuario. El adaptador confirma la ruta y candidatos de control de video; no infiere si el usuario inició sesión.
- Usar `activeTab` y `scripting` para acceso temporal. No solicitar `cookies`, `tabs`, permisos permanentes de host ni ejecutar el adaptador en rutas distintas a la de carga.
- El llenado/carga se implementa en pasos visibles, con estado y errores en el Side Panel. Antes de transferir un video, el usuario revisa qué clip va a enviar y confirma la acción; los archivos se leen desde el almacén local y no pasan por un servidor de Flash Creator.
- Después de preparar los metadatos y el horario en TikTok Studio, la beta se detiene. El usuario revisa el formulario en la página de TikTok y pulsa manualmente la acción final para programar; no se hace clic automáticamente en “Programar”.
- Si la pestaña se cierra o el resultado de una acción externa queda incierto, el elemento pasa a “por verificar”; no se repite automáticamente una carga o programación que pudo haber sido aceptada.
- No se declara que TikTok haya autorizado o aprobado esta automatización. El comportamiento local, los permisos mínimos y la confirmación manual no equivalen por sí solos a permiso comercial o garantía de conformidad.
- No se incorpora el antiguo host de licencias `sslip.io`.
- La Content Posting API oficial se conserva como opción independiente, documentada en `docs/tiktok-content-posting-api-enablement.md`; no se mezcla con la beta del navegador ni se presenta como vía de programación futura.

## 6. Transferencia de archivos grandes — En progreso

- Se eliminó el uso de Base64 para el archivo. La primera transferencia experimental pasa `Blob.slice()` de 4 MiB por un `MessageChannel` en un iframe de extensión dentro de un Shadow DOM cerrado, con nonce, ACK por fragmento y progreso visible.
- El panel guarda el estado antes de asignar el `File` al input. Una interrupción antes de esa frontera puede reintentarse solo de forma manual; después de ella el estado requiere revisión humana y nunca se reenvía automáticamente.
- Se mantiene el tamaño máximo de biblioteca de 2 GiB, pero esto no constituye una promesa de compatibilidad de transferencia para archivos tan grandes. Deben probarse clips no críticos de varios tamaños en Chrome y observar errores/presión de memoria.
- El protocolo evita convertir el video en un `ArrayBuffer` o Base64 completo; aun así, el comportamiento interno de memoria del navegador y la respuesta de TikTok Studio no se garantizan hasta completar pruebas en cuentas autorizadas.
- La selección del input requiere exactamente un candidato de video. Si no hay ninguno o hay varios, se detiene para evitar elegir un control ambiguo.

## 7. Resolución segura de enlaces de producto TikTok Shop — Pendiente

- El resolvedor acepta enlaces HTTP(S) solo si el hostname coincide exactamente con un dominio de TikTok permitido o un subdominio comprobado mediante límites de hostname.
- Se rechazan protocolos distintos de HTTP(S), dominios similares/falsificados y dominios no autorizados antes de hacer `fetch`.
- Cada redirección se valida para impedir que el enlace termine en un host ajeno a TikTok.
- Se conserva el apoyo a IDs numéricos de producto válidos sin ejecutar una petición de red.

## 8. Acceso, identidad verificada y Hotmart — Pendiente

- El usuario vincula una compra con una cuenta por correo verificado, enlace de un solo uso o código temporal; no se activa acceso por confiar en un email escrito sin verificación.
- El backend conserva solo los datos necesarios para identidad, plan, estado, fechas de acceso, instalaciones y recibos/eventos webhook; no guarda archivos de video ni captions completos.
- El endpoint de Hotmart valida `X-HOTMART-HOTTOK` únicamente en servidor; el secreto nunca se expone a frontend, extensión ni repositorio.
- Los eventos se procesan de forma idempotente por ID de evento y se guarda recepción/resultado para investigar reintentos.
- Compra aprobada, reembolso, contracargo, cancelación y eventos relevantes de suscripción aplican una política de acceso explícita con periodo de gracia y fecha efectiva de fin.
- Se implementa conciliación para cubrir webhooks perdidos o retrasados; no se revoca acceso indiscriminadamente por recibir una cancelación cuyo periodo de acceso aún no termina.
- Se mantiene una interfaz interna `BillingProvider` para añadir otra pasarela sin reescribir la lógica de permisos.

## 9. Conexión autenticada entre web y extensión — Pendiente

- La extensión solicita al backend un token de acceso de duración limitada, con expiración, revocación y revalidación periódica.
- No se almacenan credenciales maestras en la extensión ni se confía en datos del frontend como autoridad de licencia.
- Se define el comportamiento local durante periodos sin conexión sin convertir la licencia en un permiso permanente ilimitado.
- Los registros técnicos no contienen videos, captions, cookies ni claves.

## 10. Internacionalización y funciones futuras — Pendiente

- La interfaz inicial está en español; cuando los selectores y mensajes se estabilicen, los textos del panel y del motor se moverán a `chrome.i18n` con traducción mantenible.
- Solo se añadirán formatos como `.webm` después de confirmar compatibilidad real en la ruta de TikTok escogida.
- OpenRouter ya tiene un adaptador inicial desde el host local; faltan otros proveedores compatibles y el uso de capacidades de visión, que requerirá consentimiento específico.
- La Content Posting API oficial de TikTok se evalúa como una vía distinta; no se asume que reemplaza la programación de Studio antes de verificar scopes, aprobación, límites y experiencia de usuario.

## 11. Privacidad, seguridad y distribución — Pendiente

- La PC y Chrome permanecen activos mientras el agente sube y programa los videos; tras la confirmación de TikTok de que una publicación futura quedó programada en sus servidores, apagar la PC no cancela esa programación aceptada.
- La extensión se prueba en cuentas de prueba con cierres/reinicios, red irregular, archivos grandes, almacenamiento local lleno, distintas zonas horarias y límites visibles de agenda.
- Antes de abrir ventas, se publican privacidad, condiciones, contacto, soporte y procedimiento de eliminación de cuenta.
- Se revisan políticas de Chrome Web Store y condiciones aplicables de TikTok antes de distribuir públicamente.
- La licencia controla el acceso al servicio, pero no se presenta como protección infalible contra modificaciones de código que corre localmente.


## 12. Conector de IA, host local y Playwright — En progreso

- [x] Añadir al Side Panel una sección para OpenRouter, con selector de modelos, marcador de capacidad de imagen, prueba de conexión y borrado de clave.
- [x] Añadir un botón visible para reintentar la conexión del host y limpiar el campo de clave incluso si falla el guardado.
- [x] Implementar protocolo Native Messaging, controlador de configuración, almacén separado de credenciales y pruebas con claves simuladas.
- [x] Proteger la clave en Windows mediante DPAPI del usuario actual; los ajustes de texto no contienen la clave y la extensión no la persiste en `chrome.storage`.
- [x] Añadir script PowerShell para registrar el host con el ID exacto de la extensión en el registro de usuario de Chrome.
- [x] Hacer que la desinstalación borre el almacén de credenciales y elimine solo el manifiesto de Flash Creator, preservando otros hosts Native Messaging.
- [x] Definir el contrato del agente en `native-host/agent/skills/tiktok-studio-queue/SKILL.md`.
- [ ] Validar en Windows que el ejecutable empaquetado arranca desde Chrome Native Messaging y que DPAPI cifra, recupera y elimina la clave.
- [ ] Añadir API compatibles con OpenAI además de OpenRouter, manteniendo endpoints HTTPS y secretos solo en el host.
- [ ] Integrar Playwright en el host y abrir una ventana visible con perfil local persistente; el usuario inicia sesión manualmente y verifica la cuenta correcta.
- [ ] Transferir un video activo desde IndexedDB al host mediante fragmentos acotados y archivo temporal local; no usar Base64 completo ni enviar videos a la IA.
- [ ] Implementar la máquina de estados de carga, espera, slot de fecha/hora, validación, clic único de Programar, confirmación inequívoca y avance secuencial.
- [ ] Pausar ante CAPTCHA, sesión vencida, diálogos inesperados, controles ambiguos, confirmación ausente o posible efecto externo duplicado.
- [ ] Probar primero con página simulada; luego hacer una prueba real supervisada con la cuenta de prueba y documentar el resultado observado.
- [ ] Antes de enviar capturas a un modelo remoto, mostrar consentimiento y explicar que pueden incluir datos visibles de TikTok Studio; mantener desactivado ese envío hasta que el usuario lo habilite.
