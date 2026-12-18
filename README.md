# WA Assist

Bandeja ligera para WhatsApp Business Cloud API con un copiloto IA que prepara borradores. Los mensajes y ajustes se guardan en Supabase; las claves se cifran en el backend. No se usa n8n ni Chatwoot, y la IA nunca envía por su cuenta.

## Desarrollo y verificación

- `pnpm install --frozen-lockfile`: instala dependencias.
- `pnpm dev`: ejecuta el servidor Express + Vite de Preview en `PORT` (por defecto 3000).
- `pnpm check`: diagnóstico TypeScript.
- `pnpm test`: pruebas de seguridad e integración heredadas.
- `pnpm build`: compila Vite a `public/` para el CDN de Vercel y el servidor local a `dist/index.js`.
- `pnpm start`: prueba el servidor local de producción después de compilar.

## Configuración inicial de Supabase

1. Crea un proyecto Supabase y una cuenta de Auth para el propietario. WA Assist no ofrece registro público; desactiva el registro de nuevos usuarios en los ajustes de Auth.
2. Ejecuta en orden los archivos `supabase/migrations/*.sql` en el SQL Editor de Supabase.
3. Copia `.env.example` a `.env.local` en desarrollo o define las mismas variables en Vercel. `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` se incluyen en el navegador; las demás variables deben permanecer privadas.
4. Genera una clave maestra con `openssl rand -hex 32` y guárdala como `WAASSIST_ENCRYPTION_KEY`. No la guardes en Git ni pierdas la clave: los secretos cifrados existentes no se podrán recuperar sin ella.
5. Configura en Vercel `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `WAASSIST_ENCRYPTION_KEY` como variables server-side; añade también las dos variables públicas `VITE_SUPABASE_*` antes de compilar.

La primera cuenta del propietario se crea en Supabase Auth Dashboard. Inicia sesión en WA Assist con ese correo y contraseña. Las migraciones habilitan RLS por `auth.uid()`; las escrituras pasan por el backend y la tabla de integraciones no se puede leer directamente desde el navegador.

## Meta y OpenRouter

En **Ajustes** agrega Phone Number ID, WhatsApp Business Account ID, access token, Meta App Secret y un verify token de tu elección. Registra en Meta la URL mostrada, valida el challenge y suscribe el campo `messages`. Para este MVP se implementó texto y estados; archivos multimedia aparecen como evento no compatible. El envío de texto libre solo se habilita durante las 24 horas posteriores al último mensaje entrante; fuera de ventana se requiere una plantilla aprobada (no incluida).

OpenRouter se configura por separado con una API key y un ID de modelo disponible para tu cuenta. El contexto del chat solo se envía cuando se pulsa **Generar respuesta**. El borrador debe aprobarse expresamente para llamar a Meta.

## Vercel

La entrada `index.ts` exporta la aplicación Express como función Node. `vercel.json` ejecuta `pnpm build`, sirve el directorio `public/` y reescribe `/ajustes` al HTML de la SPA; Express conserva las rutas `/api/*`. Vercel entrega los assets de `public/` por CDN. Antes de enlazar o hacer push a `main`, comprueba las variables en el proyecto asociado: el usuario aún no ha autorizado reemplazar el despliegue productivo de FlashCreator.

La bandeja consulta datos cada 10 segundos. Sin variables públicas de Supabase, la interfaz se mantiene en modo de demostración con conversaciones ficticias. Esta implementación no se ha validado contra credenciales reales de Supabase, Meta ni OpenRouter; las pruebas locales cubren compilación, rutas de salud y primitivas de seguridad, no la integración end-to-end con proveedores.
