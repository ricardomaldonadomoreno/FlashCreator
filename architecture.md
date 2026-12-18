# Arquitectura — WA Assist

## Objetivo técnico

WA Assist es una bandeja ligera para WhatsApp Business Platform: lista de conversaciones, chat de texto y copiloto de IA en el mismo espacio, con una pantalla de ajustes para Meta y OpenRouter. El despliegue de destino es el proyecto Vercel conectado a `ricardomaldonadomoreno/FlashCreator`; Supabase se utilizará como almacenamiento persistente. No se usará n8n ni se desplegará Chatwoot.

## Estructura y stack

Se reutiliza el starter React 19 + Vite + TypeScript + Tailwind + Express. La UI permanece en `client/src`; las funciones de dominio y conectores en `server`; SQL/migraciones de Supabase en `supabase/migrations`. El router de cliente tendrá `/` para la bandeja y `/ajustes` para la configuración.

Vercel reconoce la entrada Express raíz (`index.ts`) como función Node. Vite compila el frontend a `public/`, servido por CDN; Express recibe `/api/*`, y `/ajustes` se reescribe a `index.html`. El arranque Express/Vite de Preview se conserva en `server/_core/index.ts`. La bandeja consulta conversaciones cada 10 segundos; no hay proceso persistente ni worker. `pnpm build` también produce `dist/index.js` para probar producción local.

El proyecto Webdev ya tiene aprovisionados server y MySQL de Manus. La base MySQL queda sin uso por decisión de producto: el repositorio tendrá una sola fuente de verdad, Supabase Postgres, con esquema SQL versionado. No se migrarán ni borrarán datos del starter. El sistema no guardará estado durable en memoria ni en el filesystem efímero.

## Persistencia, identidad y aislamiento

Supabase Auth será el inicio de sesión del panel; no habrá registro público de usuarios en la app. El dueño creará su cuenta de Supabase y sus filas estarán aisladas por `auth.uid()` mediante Row Level Security. Tablas previstas: `profiles`/ajustes de integración, `contacts`, `conversations`, `messages` y secretos de integración cifrados. Webhooks sin sesión se asociarán al ajuste activo de Meta por `phone_number_id`.

El navegador usa solamente `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (valores públicos) para Auth. `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` son solo de servidor. El cliente service-role permanece en backend; las rutas de producto validan el JWT y filtran por `owner_id`. RLS permanece activa; no hay permiso de lectura para `authenticated` sobre `wa_integrations` (contiene ciphertext de secretos).

Las credenciales de Meta y OpenRouter ingresadas en Ajustes se cifrarán en el backend con AES-256-GCM y `WAASSIST_ENCRYPTION_KEY`, antes de persistir el ciphertext en Supabase. La clave maestra no estará en la UI, en el bundle ni en la base de datos. Los formularios mostrarán el estado de configuración, nunca devolverán el secreto guardado y admitirán reemplazarlo explícitamente. No se pedirán tokens por el chat ni se escribirán en logs.

## Integración Meta y OpenRouter

- Webhook público: `GET/POST /api/webhooks/meta`. GET valida `hub.verify_token` y devuelve `hub.challenge`; POST verifica `X-Hub-Signature-256` usando el App Secret sobre el cuerpo HTTP crudo antes de parsear JSON. Se aceptarán eventos de `messages` y estados; el guardado será idempotente por ID `wamid`, y los estados no retrocederán.
- Configuración Meta: WhatsApp Phone Number ID, WhatsApp Business Account ID, access token, Meta App Secret y webhook verify token. El usuario termina el alta y la suscripción a `messages` en Meta Developer Dashboard. Esta integración se refiere a WhatsApp Business Platform/Cloud API, no a automatizar la sesión personal de WhatsApp Web.
- Enviar: backend llama a `POST /{Version}/{Phone-Number-ID}/messages` de Graph API con credenciales descifradas en memoria; errores de proveedor se reportan sin secretos. El valor de versión de WhatsApp por defecto es `v25.0` (la versión más nueva que aparece en el selector de la referencia específica de Message API revisada), configurable por `META_GRAPH_VERSION`. Para mensajes de texto libres se respeta la ventana de 24 horas desde el mensaje del cliente. Fuera de ventana se informa que hace falta una plantilla aprobada; plantillas no son parte del primer alcance.
- IA: al pedirlo expresamente, el backend manda a OpenRouter el contexto de la conversación seleccionada y las instrucciones configuradas. La IA devuelve un borrador editable. No se invoca al recibir cada webhook y nunca se envía una respuesta sin aprobación humana explícita.

## Seguridad y límites

- Las rutas de datos y ajustes requieren Supabase Auth; webhooks son los únicos endpoints públicos de producto y verifican token/firma.
- Las solicitudes de escritura autentican usuario y, cuando aplique, validan origen/CSRF. Mensajes, contactos y ajustes se consultan por usuario propietario.
- No registrar `Authorization`, access tokens, API keys, contenido de secrets, cuerpo crudo del webhook ni prompts con contenido privado. Usar códigos de error acotados.
- El webhook responde rápido y no espera llamadas a OpenRouter. El asistente solo se ejecuta al pulsar el usuario, evitando worker, cola persistente y dependencia de procesos residentes.
- Los adjuntos multimedia no se descargan ni se previsualizan en el MVP; se priorizan mensajes de texto y estados.

## Experiencia visual

**Movimiento de diseño:** consola editorial de operaciones inspirada en la familiaridad de WhatsApp Web, con superficies cálidas y una identidad verde sobria.

- **Principios:** densidad legible; jerarquía por conversación y estado; el asistente está visible sin quitar control al operador; estados de conexión y de envío son inequívocos.
- **Color:** fondo marfil/gris cálido para lectura prolongada, verde profundo para navegación, verde hoja como acento propio y aprobación, ámbar/rojo solo para atención y error.
- **Distribución:** panel operativo de tres zonas: navegación compacta, lista de chats con búsqueda/filtros, conversación central y copiloto lateral. En móvil se prioriza una vista por vez y el copiloto pasa a panel deslizable.
- **Motivos:** separadores finos; burbujas de mensaje con contraste suave; chip de estado temporal de atención; tarjeta de borrador con acciones «Editar», «Descartar» y «Aprobar y enviar».
- **Interacciones/animación:** foco y selección instantáneos; transiciones breves (120–180 ms) solo para cambios de panel y menús; respetar `prefers-reduced-motion`; no usar animaciones que simulen actividad falsa.
- **Tipografía:** una sans de sistema de alta legibilidad (`Inter` si ya está disponible, fallback `ui-sans-serif, system-ui`); escala compacta para lista y mayor para mensajes; timestamps secundarios.
- **Esencia de marca:** “Tu WhatsApp de trabajo, con IA al lado y tú al mando”. Personalidad: clara, serena, útil.
- **Voz:** breve, directa y en español. Ejemplos: «La IA preparó un borrador. Revísalo antes de enviar.» / «La conexión todavía no está completa.»
- **Marca:** wordmark “wa assist” en minúsculas con símbolo lineal de conversación + destello; verde WA Assist `#1FAF72` como acento exclusivo, sin reutilizar un logo externo descargado.

## Variables y despliegue

`.env.example` documentará únicamente nombres y valores ficticios no válidos:

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — configuración pública del cliente.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — acceso privado de servidor.
- `WAASSIST_ENCRYPTION_KEY` — clave maestra AES de 32 bytes/64 hex.

La configuración base y ejemplos están en `README.md`; las migraciones SQL están bajo `supabase/migrations`. Las pruebas de seguridad unitarias cubren AES-GCM, firma HMAC, verify token, progresión de estados y regla de 24 horas. No se afirma E2E hasta probar con credenciales reales de Supabase, Meta y OpenRouter.

El dominio del webhook se configurará en Meta después de desplegar a Vercel. El repo FlashCreator es público y la conexión Git administrada de Webdev solo admite destinos privados existentes; no se cambiará visibilidad ni se empujará código a producción sin confirmación explícita. Vercel auto-despliega `main`, por lo que el primer push final debe hacerse solo tras revisar el build, variables requeridas y efecto en `https://flash-creator-three.vercel.app`.
