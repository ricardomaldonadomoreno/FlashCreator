# Requisitos — WA Assist

## Objetivo

Construir una bandeja web ligera para ver y responder mensajes de WhatsApp, parecida en familiaridad a WhatsApp Web, con un asistente de IA visible junto a la conversación y una pantalla de ajustes. Debe poder usar el mismo repositorio FlashCreator conectado a Vercel y guardar datos en Supabase.

## Requisitos funcionales

1. **Bandeja:** lista de conversaciones, búsqueda/filtros básicos, vista de mensajes y estados, selección de conversación y compositor de respuesta.
2. **Copiloto IA:** panel lateral para solicitar un borrador sobre la conversación activa; permitir editar o descartar; el envío exige acción de aprobación humana separada. No se envía IA automáticamente.
3. **Meta:** ajustes para Phone Number ID, Business Account ID, access token, Meta App Secret y webhook verify token. Mostrar la URL de webhook que Meta debe llamar y estado incompleto/conectado.
4. **OpenRouter:** ajustes para la API key y el identificador de modelo; la clave se conserva fuera del navegador y nunca se vuelve a mostrar en claro.
5. **Conversaciones y mensajes:** persistencia en Supabase; entrada por webhook oficial de WhatsApp Business Cloud API; deduplicar mensajes por ID de Meta y mostrar estados sin retroceder ante webhooks atrasados.
6. **Envío:** enviar mensajes de texto al cliente mediante la API oficial, solo después de aprobación manual. Dentro de las 24 horas desde el último mensaje del cliente se admite texto libre; fuera de ventana, mostrar que se necesita plantilla aprobada (el envío por plantillas queda fuera del MVP).
7. **Acceso:** proteger los mensajes y la configuración con Supabase Auth y RLS; no permitir registro público dentro de la aplicación. La cuenta inicial del propietario se crea en Supabase Auth.
8. **Responsivo:** escritorio con bandeja/chat/copiloto simultáneos; móvil con navegación entre vistas y copiloto en panel móvil.

## Requisitos técnicos y de seguridad

- El destino final es el repo existente `ricardomaldonadomoreno/FlashCreator` y el proyecto Vercel asociado. Supabase es la base de datos seleccionada.
- Usar API oficial de WhatsApp Business Platform; no automatizar WhatsApp Web personal y no usar Chatwoot ni n8n.
- Guardar credenciales de Meta/OpenRouter cifradas en servidor antes de persistirlas; nunca incluir secretos en código, bundle del cliente, respuestas de API o logs.
- Mantener deshabilitados los campos secretos hasta confirmar una clave AES válida en servidor; nunca aceptar una clave si no se puede cifrar antes de guardar.
- Verificar el webhook de Meta por challenge y por firma HMAC antes de procesar el cuerpo; los eventos deben ser idempotentes y rápidos.
- Usar SQL/migraciones versionadas para Supabase y RLS por propietario. No guardar datos durable en disco local o memoria del proceso.
- Vercel publica Express como función Node y el frontend Vite como archivos estáticos; `/ajustes` requiere fallback SPA. No depender de workers o servicios persistentes; la bandeja puede actualizarse periódicamente.
- El starter WA Assist de Webdev incluye una MySQL de Manus, pero no será fuente de datos del producto ni se migrará/eliminará nada de esa instancia.
- Las claves que Vercel necesita para Supabase (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WAASSIST_ENCRYPTION_KEY`) deben definirse en el proyecto Vercel. Meta/OpenRouter se ingresan después desde Ajustes.

## Alcance del primer MVP

- Solo mensajes de texto y estados de entrega; multimedia puede aparecer como evento no soportado sin descargar archivos.
- Un negocio/una cuenta de WhatsApp y un propietario.
- Modo demostración con datos explícitamente ficticios para revisar interfaz antes de proporcionar credenciales; ninguna conversación ficticia representa datos reales ni autoriza envío.
- No incluye campañas, múltiples agentes, CRM completo, plantillas de WhatsApp, sincronización con WhatsApp personal, n8n, Chatwoot ni worker de fondo.

## Dependencias y límites externos

- Para recibir/enviar mensajes reales, el usuario necesitará una cuenta/número apto para WhatsApp Business Platform/Cloud API y deberá completar configuración de Meta (URL HTTPS, verify token, firma/App Secret y suscripción al campo `messages`). La coexistencia con WhatsApp Business App requiere un flujo de onboarding elegible de Meta; no se asume automáticamente.
- La integración OpenRouter requiere una API key, un ID de modelo compatible y saldo/capacidad disponible en la cuenta del usuario.
- El repo FlashCreator está público. La conexión Git administrada de Webdev requiere que el repo destino sea privado. No se cambiará su visibilidad ni se publicará a `main` sin autorización específica. Como `main` está conectado a producción Vercel, se validará el build y se confirmará el primer despliegue antes del push final.
- La vista previa actual se ejecuta en Manus y no constituye el despliegue final ni confirma conectividad real con Meta, OpenRouter o Supabase.

## Estado de implementación

- Implementadas rutas de servidor para ajustes, bandeja, mensajes, borradores OpenRouter, envío manual y webhook Meta; autenticación Bearer con Supabase Auth y filtrado por `owner_id`.
- Añadidas migraciones versionadas con tablas, índices y RLS; `wa_integrations` no concede lectura directa a usuarios autenticados.
- El envío real y la generación real solo pueden probarse después de configurar Supabase, Meta y OpenRouter; aún no hay credenciales ni prueba E2E de proveedores.

## Criterios de aceptación del prototipo

- La bandeja presenta datos marcados como demo y permite seleccionar una conversación, editar un borrador de IA simulado y ver explícitamente los pasos de revisión/aprobación; no finge que el mensaje se envió.
- Ajustes muestra las secciones Meta y OpenRouter, estados de conexión/pendiente y el webhook previsto; si falta backend/credenciales, informa la limitación sin guardar falsamente.
- `pnpm check`, pruebas dirigidas y `pnpm build` terminan correctamente; la ruta de salud responde 2xx.
- Hay una ruta de función Express compatible con el reconocimiento de Vercel y variables documentadas; ningún secreto aparece en el build del cliente.
