# Aplicación de escritorio Flash Creator

## Etapa 1: cascarón de Electron

Esta carpeta contiene el primer esqueleto independiente de Flash Creator Desktop: Electron crea la ventana, React dibuja la pantalla inicial y un preload seguro expone únicamente las versiones del runtime.

Requiere Node.js 22.12 o posterior y pnpm 11.25. Desde la raíz del repositorio:

```bash
pnpm install --filter flashcreator-desktop
pnpm --filter flashcreator-desktop dev
```

El comando `dev` prepara automáticamente el binario de Electron si aún no está descargado. El primer inicio requiere conexión a Internet y puede tardar mientras baja el runtime; no hace falta cambiar la política de PowerShell ni habilitar scripts globales de instalación.

Para comprobar la compilación y los tipos:

```bash
pnpm --filter flashcreator-desktop typecheck
pnpm --filter flashcreator-desktop build
```

Todavía no incluye Playwright, biblioteca de videos, cola, conexión con TikTok Studio ni instalador. La web Next.js, la extensión y `native-host/` siguen siendo proyectos separados y no se han retirado.
