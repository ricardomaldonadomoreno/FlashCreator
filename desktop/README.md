# Aplicación de escritorio Flash Creator

## Etapa 1: cascarón de Electron y navegador independiente

Esta carpeta contiene Flash Creator Desktop, separado de la web y de la extensión. Electron crea la ventana principal, React muestra la biblioteca local y un preload seguro expone funciones acotadas del proceso principal.

Requiere Node.js 22.12 o posterior y pnpm 11.25. Desde la raíz del repositorio:

```bash
pnpm install --filter flashcreator-desktop
pnpm --filter flashcreator-desktop dev
```

El comando `dev` prepara automáticamente el binario de Electron si aún no está descargado. El primer inicio requiere conexión a Internet y puede tardar mientras baja el runtime; no hace falta cambiar la política de PowerShell ni habilitar scripts globales de instalación.

En **Agente publicador de TikTok**, el botón **Abrir TikTok Studio** abre una ventana visible e independiente de Google Chrome o Microsoft Edge. Debe estar instalado al menos uno de esos navegadores. Flash Creator no descarga otro Chromium. La ventana usa un perfil separado y persistente en `app.getPath("userData")/tiktok-studio-browser-profile`; inicia sesión una sola vez en ese perfil. No comparte el perfil habitual de Chrome/Edge.

Esta etapa solo abre o cierra el navegador y conserva su perfil. No lee datos de TikTok ni hace clics, cargas o publicaciones automáticas. Al salir de Flash Creator, también se cierra la ventana Playwright.

Para comprobar la compilación y los tipos:

```bash
pnpm --filter flashcreator-desktop typecheck
pnpm --filter flashcreator-desktop build
```

La web Next.js, la extensión y `native-host/` siguen siendo proyectos separados y no se han retirado.
