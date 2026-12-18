# Plan de FlashCreator para IA, WhatsApp y múltiples usuarios

FlashCreator debe evolucionar hacia una plataforma multiusuario con un `workspace` por cliente, una conexión propia de WhatsApp Business por workspace y una configuración independiente del proveedor de IA. La primera decisión técnica es migrar el núcleo de datos desde el esquema inicial MySQL/Drizzle que todavía existe en el repositorio hacia PostgreSQL de Supabase. El proyecto Supabase conectado está activo, pero actualmente no tiene tablas ni migraciones aplicadas.

## 1. Decisión de arquitectura

La integración de IA se implementará primero con OpenRouter porque expone una API compatible con Chat Completions y permite elegir modelos mediante un identificador como `provider/model`. La aplicación debe encapsular esa llamada detrás de una interfaz interna de proveedor. Así podremos añadir OpenAI, Anthropic, Gemini u otro proveedor sin cambiar la lógica de conversaciones.

La conexión de WhatsApp tendrá dos modos:

- **Modo inicial:** el usuario introduce sus credenciales y datos de WhatsApp Business en Ajustes. Sirve para validar el flujo con una cuenta controlada.
- **Modo SaaS replicable:** el usuario conecta su cuenta mediante Meta Embedded Signup. El flujo se abre desde FlashCreator, autoriza los activos del cliente y devuelve los identificadores necesarios para guardar una conexión propia.

Para una plataforma destinada a múltiples clientes, Embedded Signup es el camino adecuado. Meta lo describe como una interfaz escalable de autenticación y autorización que puede iniciarse desde el portal del proveedor y que genera o autoriza los activos de WhatsApp del cliente. [1]

## 2. Estado actual que debe corregirse primero

El repositorio contiene una interfaz de Ajustes y componentes que ya mencionan Meta, OpenRouter, webhooks y borradores. Sin embargo, el esquema `drizzle/schema.ts` sigue usando `mysqlTable` y solo define la tabla inicial de usuarios. La carpeta de migraciones de Supabase todavía no está aplicada en el proyecto conectado.

Esto significa que no conviene empezar agregando más campos a la interfaz. Primero hay que definir el modelo PostgreSQL, aplicar una migración base y cambiar el backend para que todas las lecturas y escrituras usen Supabase de forma consistente.

## 3. Modelo de datos multiusuario

El modelo no debe depender únicamente de `owner_id`. Debe separar identidad, organización y conexiones externas. La estructura propuesta es:

- `profiles`: perfil público vinculado a `auth.users.id`.
- `workspaces`: cuenta o negocio dentro de FlashCreator.
- `workspace_members`: relación entre usuarios y workspaces, con roles `owner`, `admin` y `agent`.
- `ai_connections`: proveedor, modelo, instrucciones, estado y secreto cifrado por workspace.
- `meta_connections`: `waba_id`, `phone_number_id`, nombre visible, estado, token cifrado, versión Graph, fecha de validación y datos de onboarding.
- `contacts`: contacto de WhatsApp por workspace, con identificador estable de Meta y teléfono o username cuando estén disponibles.
- `conversations`: conversación por workspace y contacto, con último mensaje, ventana de atención y estado.
- `messages`: mensajes entrantes y salientes, dirección, contenido, estado, `meta_message_id`, timestamps y referencia a la conversación.
- `webhook_events`: eventos recibidos, hash o identificador de deduplicación, payload mínimo necesario, resultado de procesamiento y error.
- `ai_runs`: cada generación de IA, modelo, tokens, costo si está disponible, estado y referencia al mensaje o borrador.
- `drafts`: respuesta propuesta, versión editada, estado `pending`, `approved`, `discarded` o `sent`.
- `audit_logs`: acciones sensibles como conectar Meta, cambiar el modelo, aprobar un envío o desconectar una cuenta.

Cada tabla de negocio debe incluir `workspace_id`. Las restricciones únicas deben incluir ese campo. Por ejemplo, el `meta_message_id` debe ser único por workspace y la combinación `workspace_id + phone_number_id` debe impedir conexiones duplicadas.

## 4. Seguridad y aislamiento

Supabase recomienda habilitar RLS en todas las tablas expuestas y usar `auth.uid()` en las políticas. Las políticas de `select`, `insert`, `update` y `delete` deben definirse por separado cuando corresponda. [2]

La aplicación usará `workspace_members` para comprobar pertenencia. Una política típica permitirá leer una fila cuando exista una membresía para el `workspace_id` de esa fila y para el usuario autenticado. El rol del miembro determinará si puede modificar ajustes o solo leer y responder conversaciones.

Los tokens de Meta y las claves de IA no se devolverán al navegador. Se cifrarán en el backend con `WAASSIST_ENCRYPTION_KEY`. La clave secreta de Supabase solo se usará en el servidor o en funciones protegidas. Supabase indica que las secret keys pueden saltarse RLS y nunca deben exponerse en el navegador. [2]

Los roles, permisos y `workspace_id` no deben confiar en `user_metadata`, porque el usuario puede modificar ese campo. Supabase recomienda guardar los datos que el usuario no puede cambiar en un contexto administrado por el servidor o en tablas protegidas. [3]

## 5. Fase de datos y autenticación

1. Crear la migración inicial PostgreSQL con `profiles`, `workspaces` y `workspace_members`.
2. Crear el perfil automáticamente al registrar un usuario en Supabase Auth.
3. Crear el primer workspace para el propietario actual.
4. Migrar el login y el backend para obtener el usuario desde el JWT de Supabase.
5. Crear un helper único `requireWorkspaceAccess()` que valide usuario, workspace y rol.
6. Añadir pruebas RLS para propietario, administrador, agente y usuario de otro workspace.
7. Eliminar la dependencia funcional del esquema MySQL/Drizzle para estas entidades.

El usuario deberá poder invitar a otro usuario a su workspace en una fase posterior. La pertenencia debe ser una fila explícita en `workspace_members`, nunca un campo libre enviado por el navegador.

## 6. Fase de proveedor de IA

1. Crear una interfaz interna `AiProvider` con una operación como `generateDraft(context, settings)`.
2. Implementar `OpenRouterProvider` usando `POST /api/v1/chat/completions`.
3. Guardar la API key cifrada y el modelo por workspace.
4. Enviar a la IA solo el contexto necesario y solo cuando el usuario pulse generar, salvo que active automatización.
5. Usar `workspace_id` como identificador estable del usuario final en la petición cuando sea útil para auditoría.
6. Guardar una fila en `ai_runs` con estado, modelo y uso devuelto por el proveedor.
7. Añadir timeout, reintentos limitados, límite de longitud y mensajes de error seguros.
8. Permitir configurar instrucciones del asistente por workspace.
9. Añadir un selector de proveedor para que OpenRouter sea el primero, no una dependencia estructural.

OpenRouter documenta los endpoints de Responses y Chat Completions, la selección explícita de modelo, el streaming opcional y el campo `usage` para consumo. [4]

La primera versión debe conservar la aprobación humana que ya plantea el producto: la IA prepara un borrador, el usuario lo revisa y solo entonces se envía. La respuesta automática puede añadirse como una política por workspace, con activación explícita, horarios, lista de conversaciones permitidas y registro de cada decisión.

## 7. Fase de WhatsApp para una cuenta

Antes de construir el onboarding multiusuario, se validará una cuenta mediante configuración manual:

1. Guardar `phone_number_id`, `waba_id`, token, App Secret y verify token cifrados.
2. Implementar `GET /api/webhooks/meta` para el challenge de Meta.
3. Implementar `POST /api/webhooks/meta` con validación de `X-Hub-Signature-256`.
4. Resolver el workspace por `phone_number_id` y, si es necesario, por el WABA recibido en el evento.
5. Registrar el evento antes de procesarlo para garantizar idempotencia.
6. Convertir mensajes entrantes en contactos, conversaciones y mensajes.
7. Convertir los eventos `sent`, `delivered`, `read` y `failed` en actualizaciones de estado sin retroceder estados ya avanzados.
8. Enviar texto mediante el endpoint de mensajes de Cloud API.
9. Aplicar la ventana de atención de 24 horas y bloquear texto libre cuando corresponda.
10. Mostrar en Ajustes una prueba de conexión y la fecha de la última recepción.

Meta documenta que los webhooks de mensajes entrantes incluyen una matriz `messages` y que los estados de mensajes salientes incluyen una matriz `statuses`. También documenta identificadores BSUID, que deben conservarse porque un usuario puede no tener un número disponible. [5]

## 8. Fase de onboarding Meta Embedded Signup

Para hacer la conexión replicable por cada usuario:

1. Crear o revisar la aplicación de Meta con el producto WhatsApp.
2. Configurar el flujo Embedded Signup en Meta.
3. Implementar el botón “Conectar WhatsApp” en Ajustes.
4. Recibir el código o resultado del flujo en un endpoint de callback protegido.
5. Intercambiar el código por un business token asociado al cliente.
6. Consultar los WABA y números autorizados.
7. Guardar la conexión en `meta_connections` vinculada al workspace correcto.
8. Suscribir el WABA al webhook común de FlashCreator.
9. Ejecutar una prueba de lectura y una prueba de envío controlada.
10. Mostrar el estado de la conexión y permitir desconectar o renovar.

Meta indica que los business tokens están asociados a clientes onboarded y deben usarse para acceder a sus cuentas, números y mensajería. También indica que el onboarding oficial de clientes requiere permisos adecuados y App Review con Advanced Access para los permisos que correspondan. [1]

La URL del webhook será única para la plataforma. El enrutamiento no se hará por usuario autenticado, porque Meta llamará al webhook sin una sesión del navegador. Se hará por `phone_number_id`, `waba_id` y los identificadores registrados en `meta_connections`.

## 9. Fase de bandeja en tiempo real

Después de persistir los mensajes correctamente, se añadirá Supabase Realtime para actualizar conversaciones sin depender únicamente del polling de 10 segundos. Las suscripciones deben filtrar por `workspace_id` y las políticas RLS deben impedir que un usuario reciba eventos de otro workspace.

La bandeja deberá mostrar la fuente del mensaje, el estado de entrega, si la respuesta fue generada por IA y quién aprobó el envío. Los eventos duplicados no deben crear mensajes duplicados.

## 10. Pruebas y despliegue por etapas

Cada fase tendrá un entorno de prueba separado o una rama de base de datos cuando esté disponible. El orden de validación será:

1. `pnpm check`.
2. Pruebas unitarias de cifrado, autorización y deduplicación.
3. Pruebas RLS en Supabase.
4. `pnpm build`.
5. Prueba con un usuario y un workspace.
6. Prueba con dos usuarios y dos workspaces, verificando aislamiento.
7. Prueba manual de webhook con payloads reales y repetidos.
8. Prueba de generación IA sin exponer la clave.
9. Prueba de aprobación y envío real a un número controlado.
10. Revisión de logs, límites y errores antes de abrir el onboarding a terceros.

No se debe activar el autoenvío como comportamiento predeterminado. Primero se debe demostrar que cada workspace recibe únicamente sus propios mensajes, que cada token se usa con la cuenta correcta y que el usuario puede detener la automatización.

## Orden recomendado para implementar en el repositorio

La primera entrega de código debe contener solamente la migración PostgreSQL, el modelo multiusuario, RLS, autenticación y un workspace inicial. La segunda debe conectar la configuración cifrada de OpenRouter y generar borradores reales. La tercera debe completar el webhook y el envío manual de Meta con una cuenta. La cuarta debe implementar Embedded Signup. La quinta puede añadir automatización configurable, Realtime, métricas y facturación.

Este orden reduce el riesgo porque prueba primero el aislamiento de datos. Después prueba IA. Luego prueba mensajería real. Finalmente expone el flujo replicable para múltiples clientes.

## Referencias

[1]: https://developers.facebook.com/docs/whatsapp/solution-providers/ "Meta WhatsApp Business Platform solution providers and client onboarding"
[2]: https://supabase.com/docs/guides/database/postgres/row-level-security "Supabase Row Level Security"
[3]: https://supabase.com/docs/guides/auth/managing-user-data "Supabase user management and profiles"
[4]: https://openrouter.ai/docs/api-reference/overview "OpenRouter API reference"
[5]: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components "Meta WhatsApp messages webhook reference"
