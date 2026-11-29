# Plan de desarrollo — Flash Creator

- **Versión:** 1.3
- **Fecha:** 29 de noviembre de 2026
- **Producto:** Flash Creator. **Auto Poster** es solo la extensión de referencia, no el nombre del producto nuevo.
**Repositorio:** `ricardomaldonadomoreno/FlashCreator` (público, autorizado por el propietario).

## Propósito y resultado esperado

Construir Flash Creator como una plataforma web con una extensión/agente local de Chrome que acompañe TikTok Studio en el Side Panel. La extensión conserva en el equipo del usuario los videos, la cola y el historial; la web administra la cuenta, el acceso comercial y las herramientas futuras. Se preservará el comportamiento útil de la extensión de referencia, pero el código del CRX no se copiará como producto terminado ni se ejecutará sin inspección.

## Arquitectura y alcance

- **Web en Vercel:** Next.js App Router para el sitio, panel de cuenta y futuras páginas. Los Route Handlers alojarán endpoints server-side como webhooks. Ningún secreto privado ni clave de proveedor se incluirá en el JavaScript público.
- **Agente de Chrome Manifest V3:** extensión con Side Panel y service worker. La beta supervisada interactúa con TikTok Studio solo después de una acción explícita, en la pestaña activa y en la ruta de carga admitida. Usa `activeTab` y `scripting`, sin cookies ni hosts persistentes. Chrome exige que `web_accessible_resources.matches` use `/*` y solo considera el origen; por ello el iframe se expone para el origen de TikTok, mientras el adaptador comprueba la ruta exacta. Antes de leer el video local, el iframe consume una autorización aleatoria de un solo uso guardada por el Side Panel en `chrome.storage.session`. El canal `MessageChannel` lleva fragmentos Blob con ACK, no Base64. Cada video requiere confirmación y Flash Creator se detiene antes del clic final de programar. Esto describe el comportamiento técnico, no una aprobación de TikTok. La interfaz local seguirá separada; no se incrustará TikTok en un iframe de la web.
- **Datos locales:** IndexedDB guarda blobs y metadatos en object stores separados; `chrome.storage.local` guarda preferencias pequeñas y estado recuperable. Los videos, captions completos y cookies no se envían al backend en el flujo normal.
- **Backend comercial:** rutas server-side y una base pequeña para identidad verificada, licencia, instalaciones autorizadas, suscripciones y eventos de pago. Se propone Supabase Auth/Postgres para el primer lanzamiento por su integración sencilla con Vercel; no se habilitará acceso real hasta configurar credenciales y políticas. Hotmart será el primer adaptador de pago y se mantendrá una interfaz para agregar otras pasarelas.
- **MVP inicial de este repositorio:** interfaz web de producto y una primera versión del Side Panel que importa videos localmente, mantiene metadatos separados de blobs y genera/visualiza una agenda. La beta del agente conecta con la ruta admitida y ya incluye una transferencia experimental de un video al control de carga, con progreso y estados recuperables. El ensayo real con clips no críticos y la memoria con videos grandes siguen pendientes. La persona debe revisar la página y efectuar la confirmación final de programación.
- **Entrega de la extensión:** desarrollo primero como extensión desempaquetada en Chrome; antes de venderla se preparará el paquete y el flujo de distribución de Chrome Web Store.

## Estructura prevista

```text
app/                     Rutas web, layout y APIs server-side de Next.js
components/              Componentes del panel y elementos visuales
lib/                     Funciones server-side, autenticación y adaptadores
extension/
  manifest.json          Manifiesto MV3 y permisos mínimos
  background.js          Coordinación de cola y service worker
  panel.html/js/css      Side Panel que acompaña TikTok Studio
  content/               Adaptador de interfaz de TikTok Studio, inyectado a petición
  lib/                   IndexedDB local, cola, agenda y resolvedores seguros
  locales/               Textos del agente; i18n cuando el flujo se estabilice
supabase/                Esquema/migraciones del backend, sin datos locales de video
public/                  Iconos y recursos web públicos
scripts/                 Comandos de desarrollo y empaquetado de la extensión
native-host/             Host de consola Native Messaging, almacenamiento DPAPI y futuro agente Playwright
  src/                   Protocolo local, configuración y adaptadores de proveedor
  agent/skills/          Instrucciones versionadas del agente de cola TikTok Studio
  install-windows.ps1    Registro local para el ID exacto de la extensión
```

## Mejoras comprometidas

### Cola, reintentos, historial y memoria

- Guardar identificador de cola, índice, estado, intento, horario asignado, zona horaria, configuración y resultado. Confirmar el guardado antes y después de las acciones externas importantes.
- Al reiniciar navegador o service worker, reanudar la cola desde su estado persistido. Un video que estaba en envío/confirmación se marca “por verificar” en vez de repetir una acción que quizá ya tuvo éxito.
- Reintentar una o dos veces únicamente fallos recuperables previos al envío final, con pausa incremental. No repetir automáticamente si TikTok recibió la orden de programar y no confirmó el resultado.
- Guardar historial local para advertir de posibles duplicados usando nombre, tamaño y fecha de modificación. Permitir omitir, revisar o volver a programar con decisión del usuario.
- Mantener los blobs de video separados de sus metadatos; listar, ordenar y mostrar elementos sin cargar los blobs. Permitir quitar y reordenar videos.
- Eliminar Base64 del intercambio de archivos. La primera iteración usa fragmentos Blob de 4 MiB con ACK y libera referencias tras completar; aún se deben medir Chrome y TikTok Studio con videos de varios tamaños antes de prometer compatibilidad con cientos de MB.

### Agenda y seguridad del flujo

- Configurar intervalo, ventana horaria permitida, días activos, tope por día y variación aleatoria pequeña.
- Calcular y persistir de antemano los slots de toda la cola, con zona horaria explícita; reanudar sin cambiar horarios automáticamente.
- Validar antes de comenzar que todos los slots respetan ventana, tope y horizonte que permita TikTok Studio para la cuenta. No asumir que un límite visible en una cuenta es universal.
- El acceso a TikTok Studio comienza solo tras una acción explícita en el Side Panel y se limita a la pestaña activa cuya URL sea exactamente la ruta HTTPS de carga compatible. La primera etapa solo confirma conexión y presencia de un control de carga; no lee perfil, cookies, mensajes ni analíticas.
- Para la beta supervisada, usar `activeTab` y `scripting` para inyectar el adaptador bajo demanda. No pedir `cookies`, `tabs` ni permisos persistentes de host; no ejecutar scripts en segundo plano ni en otras rutas. El usuario verifica manualmente que su sesión esté abierta.
- La etapa de preparación del formulario debe mostrar el video y el horario, y detenerse para revisión humana. No pulsar automáticamente la acción final de programar en esta beta; una automatización final requerirá una fase separada y consentimiento explícito.
- El resolvedor de enlaces acepta solo HTTPS/HTTP en hostnames de TikTok incluidos en allowlist, valida cada salto de redirección y rechaza protocolos, dominios y hosts falsificados.

### Producto, acceso y evolución

- Interfaz inicial en español; i18n con `chrome.i18n` y cobertura del motor después de estabilizar selectores y mensajes.
- MVP con `.mp4` y `.mov`, comprobación anticipada de extensión/MIME/tamaño, modo de prueba y vista previa final de cuenta, clips, captions, productos, etiquetas, fechas y advertencias.
- Hotmart enviará eventos a un endpoint server-side que valide `X-HOTMART-HOTTOK`, procese idempotentemente el ID de evento y actualice la política de acceso. Reembolso, contracargo, cancelación y fechas de renovación se tratarán de manera distinta según la política; no se revocará acceso indiscriminadamente ante cualquier cancelación.
- Vincular compra con cuenta mediante correo verificado o código temporal; nunca activar por un email escrito sin verificación. La extensión usará tokens de acceso de vida limitada y no contendrá secretos maestros.
- Persistir solo datos necesarios para cuentas, acceso, instalaciones y recibos de webhooks. No persistir videos ni enviar archivos al backend.
- OpenRouter dispone de una configuración inicial desde el host local de consola; la clave personal se protege en el equipo con DPAPI y no se guarda en el frontend ni en `chrome.storage`. Los proveedores adicionales y el uso remoto de visión quedan pendientes y requerirán consentimiento y límites claros. Las credenciales de servicios de Flash Creator seguirán exclusivamente del lado servidor.
- La Content Posting API oficial de TikTok se evaluará por separado. Requiere aprobación del producto y scope aplicable, autorización del creador y cumplimiento de sus lineamientos de UX/auditoría. No se asumirá que sustituye TikTok Studio ni que admite programación futura hasta verificarlo en documentación oficial vigente y aprobación de TikTok.

## Decisiones de diseño

Tres direcciones consideradas: **consola de creador** (0.08), **editorial suave** (0.05) y **estudio neo-dorado** (0.07). Se elige consola de creador porque el producto combina archivos, cola y señales operativas. La paleta fue definida por el usuario: índigo `#0b1325` como base de confianza y foco, celadón `#a9cdbe` para progreso y controles activos, y dorado `#f2b53a` para decisiones, alertas y acciones importantes.

- **Movimiento visual:** consola editorial contemporánea inspirada en herramientas de postproducción, con un lenguaje sobrio y expresivo.
- **Principios:** jerarquía de estado inmediata; medios en primer plano; seguridad antes de automatizar; controles claros y reversibles.
- **Layout:** navegación vertical compacta, espacio de trabajo asimétrico para agenda y cola, y una línea de estado persistente. El Side Panel usa una columna estrecha y prioriza pasos cortos.
- **Motivos distintivos:** marca “FC” como dos marcos de video enlazados; líneas de tiempo finas en celadón; acentos dorados puntuales sobre fondos índigo.
- **Interacción:** cualquier acción que cambie estado muestra alcance, progreso y opción de detener. La programación se presenta primero como vista previa; los estados inciertos se nombran explícitamente.
- **Animación:** transiciones breves de 160–220 ms para paneles, progreso no bloqueante y pequeños desplazamientos de timeline; sin loops decorativos ni animaciones que sugieran que un video se publicó cuando solo se cargó.
- **Tipografía:** sans-serif de sistema para interfaz y cifras, con una serif editorial opcional en titulares cortos. Los metadatos y horarios usan números tabulares.
- **Esencia de marca:** “El estudio local que convierte una cola de videos en una agenda clara para creadores”. Personalidad: enfocado, confiable, ágil.
- **Voz:** concreta, calmada y accionable. Ejemplos: “Tu agenda, antes de subir.” y “Revisa cada horario; Flash Creator conserva tu cola en este equipo.”
- **Wordmark:** monograma geométrico “FC” construido con dos marcos verticales de video y una línea de timeline; no depender de texto de fuente predeterminada para el símbolo.
- **Color insignia:** celadón `#a9cdbe` como señal propia de preparación y continuidad sobre la base índigo.

## Fases

1. **Base del producto:** estructura Next.js y agente lateral, paleta, importación local, metadatos/blobs separados y agenda preliminar.
2. **Núcleo robusto:** persistencia de cola e índice, historial, reintentos seguros, transferencia binaria, reordenamiento y cálculo completo de horarios.
3. **Beta supervisada de TikTok Studio:** conexión explícita a la pestaña activa de carga; transferencia local y preparación visible del formulario. La versión actual se detiene antes de la acción final y requiere clic manual; no se presenta como aprobada por TikTok.
4. **Agente local con Playwright:** validar el host Native Messaging y DPAPI en Windows; abrir navegador visible con perfil local; implementar pasos secuenciales de carga, horario, verificación y pausa ante incertidumbre; probar en página simulada antes de una sesión real supervisada. La Content Posting API queda como alternativa separada.
5. **Cuenta y pagos:** login verificado, política de acceso, esquema de base, token temporal de extensión, webhook Hotmart idempotente y adaptador de pagos.
6. **Beta y distribución:** validación con cuentas de prueba, reinicios, red irregular, cuotas locales, zonas horarias y límites; preparar privacidad, soporte y distribución Web Store.
7. **Evolución:** localización, formatos nuevos como `.webm` solo tras comprobar compatibilidad, proveedores de IA adicionales y otros proveedores de pago.

## Riesgos y límites

- Cambios en TikTok Studio pueden invalidar selectores; el adaptador debe ser reemplazable y fallar con explicación, no hacer clic a ciegas.
- Una confirmación perdida después de enviar es un riesgo de duplicación; el resultado debe quedar “por verificar”.
- La PC y Chrome deben seguir activos mientras el agente carga y programa. Cuando TikTok confirme que cada publicación futura quedó programada en sus servidores, apagar la PC no debe cancelar esas publicaciones ya aceptadas.
- La documentación global de TikTok incluye restricciones sobre scripts automatizados que interactúan con sus servicios; la beta local se construirá bajo decisión explícita del propietario, con acciones visibles, permisos mínimos y confirmación manual final. La implementación no equivale a autorización oficial ni garantiza que TikTok apruebe el uso comercial. Ver `docs/tiktok-studio-compatibility-review.md`.
- La disponibilidad de funciones de TikTok Studio puede variar por cuenta, país o versión. No prometer compatibilidad universal sin pruebas autorizadas.
- El control de licencia protege el servicio, pero no vuelve imposible inspeccionar/modificar una extensión ejecutada localmente; la autoridad de acceso y secretos permanecen server-side.

## Referencias técnicas consultadas

- [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [Next.js en Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)
- [TikTok Content Posting API](https://developers.tiktok.com/doc/content-posting-api-get-started)
- [Hotmart Purchase Webhook](https://developers.hotmart.com/docs/en/2.0.0/webhook/purchase-webhook/)
- [Restricciones y diseño del puente de transferencia local](docs/chrome-file-transfer-design.md)


## Actualización 2026-11-29 — Conector de IA y host local

La ruta de implementación aprobada mantiene la web y la extensión; no retoma Electron. La cola, los horarios y los videos permanecen locales en IndexedDB/`chrome.storage.local`. El Side Panel entrega los horarios como datos estructurados al host; no se requiere que la IA reconozca visualmente sus controles.

La extensión incluye el permiso `nativeMessaging` y una sección para configurar OpenRouter. Un host nativo de consola recibe la clave mediante el protocolo local, la protege con DPAPI de Windows, obtiene el catálogo de modelos y ejecuta una prueba de texto breve. La clave no se guarda en `chrome.storage` ni se incluye en la web. Esta versión inicial solo incluye OpenRouter; proveedores compatibles con OpenAI quedan como siguiente mejora.

Playwright vivirá en ese mismo host Node empaquetado como un ejecutable de consola sin Electron. La primera opción técnica es que el host abra una ventana de navegador visible, con perfil local persistente y sesión iniciada manualmente por el usuario. La IA podrá clasificar texto de página y, si el usuario lo habilita, capturas visibles de TikTok Studio; nunca recibirá el video ni credenciales. El host opera únicamente mediante interfaz visible y no consulta APIs de TikTok.

Estado del trabajo: la especificación del agente está en `native-host/agent/skills/tiktok-studio-queue/SKILL.md`; el formulario de IA, el protocolo, el almacenamiento DPAPI, el catálogo OpenRouter, las pruebas y el script de registro de Windows ya tienen una primera implementación. El paquete Windows se genera desde `native-host/`; falta validar el `.exe` y el registro con Chrome en un equipo Windows. Playwright, el flujo de carga-programación-confirmación y la prueba real siguen pendientes. No se afirma que la automatización de programación ya funcione.
