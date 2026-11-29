# Host local de Flash Creator

Este componente auxiliar de consola conecta la extensión Chrome con servicios que necesitan ejecutarse localmente. No es una aplicación Electron ni un servidor web público. Chrome inicia el proceso por Native Messaging.

## Alcance actual

- Windows x64 y Chrome: host Native Messaging, configuración de OpenRouter, prueba breve de conexión y borrado de la clave.
- La API key se protege con DPAPI de Windows para el usuario actual y se guarda en `%LOCALAPPDATA%\FlashCreator\agent`.
- El archivo `settings.json` solo contiene proveedor y modelo; nunca contiene la clave.
- La extensión no persiste la clave en `chrome.storage` y la web no participa en las llamadas al proveedor.
- La prueba de conexión envía un mensaje de texto muy breve a OpenRouter. Puede consumir unos pocos tokens y debe ejecutarse con un modelo configurado por el usuario.
- Playwright y la carga/programación de videos aún no están conectados a este host.

## Desarrollo y pruebas

Requiere Node.js 22 o posterior. Desde la raíz del repositorio:

```sh
pnpm agent:test
pnpm --dir native-host test
pnpm --dir native-host build:win
```

La compilación genera `native-host/dist/flashcreator-agent.exe`. El artefacto actual ocupa aproximadamente 55 MB porque empaqueta Node.js; no incluye Chromium y todavía no incorpora Playwright. Ese archivo no se incluye en el control de versiones; se entregará por un instalador/release en una etapa posterior.

## Instalación local de desarrollo en Windows

1. Carga `extension/` como extensión sin empaquetar en `chrome://extensions` y copia su ID de 32 caracteres.
2. Ejecuta PowerShell desde la raíz del proyecto después de compilar:

   ```powershell
   .\native-host\install-windows.ps1 -ExtensionId ID_DE_LA_EXTENSION
   ```

3. Cierra y vuelve a abrir Chrome. En el panel de Flash Creator, abre **Configurar agente de IA**, elige OpenRouter, escribe un ID de modelo y pega tu clave.
4. Guarda y pulsa **Probar conexión**. Si usas una clave nueva, configura un límite de gasto en OpenRouter antes de conectarla.

Para desinstalar el host y borrar la configuración y clave protegida de Flash Creator, ejecuta el script con `-Uninstall`. El script elimina solo el manifiesto de Flash Creator y conserva otros manifiestos de Native Messaging.

## Seguridad y límites

El manifiesto local autoriza únicamente el ID exacto de la extensión cargada. No distribuyas una clave de API en el repositorio. El host acepta operaciones acotadas de configuración y prueba; no acepta código, selectores ni acciones arbitrarias del modelo. La ventana Playwright y el agente TikTok todavía requieren implementación y validación separadas.

## Referencias técnicas

- OpenRouter autentica con `Authorization: Bearer ...`; su endpoint OpenAI-compatible de chat es `/api/v1/chat/completions`: https://openrouter.ai/docs/api_reference/authentication y https://openrouter.ai/docs/api/api-reference/chat/create-a-chat-completion
- El catálogo oficial de modelos se consulta con `GET https://openrouter.ai/api/v1/models`; el host filtra resultados y transmite solo ID, nombre y capacidad de imagen a la extensión: https://openrouter.ai/docs/api/api-reference/models/list-all-models-and-their-properties
- Chrome Native Messaging registra un ejecutable nativo, limita `allowed_origins` a IDs exactos y usa mensajes JSON con longitud de 32 bits little-endian. Chrome admite como máximo 1 MB desde host a extensión y 64 MiB desde extensión al host: https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging
