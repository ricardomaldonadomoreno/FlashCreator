export const EXTERNAL_SKILL_PROMPT = `Crea UNA habilidad reutilizable para un agente de atención por WhatsApp de cualquier negocio (no la ates a un producto, rubro, precio ni marca concretos).

Devuelve SOLO un archivo Markdown .md listo para importar, con esta estructura exacta:

---
name: Nombre corto de la habilidad
description: Una o dos frases que digan cuándo debe usarse (esto es lo que el agente lee siempre para decidir si carga la habilidad)
triggers: palabra clave 1, frase natural que un cliente escribiría, sinónimo
always_active: false
---

# Nombre corto de la habilidad

Escribe aquí las reglas completas de comportamiento: objetivo, pasos, tono, qué hacer si falta información, qué nunca debe inventar ni prometer, y cómo cerrar con un siguiente paso claro. Si el tema es extenso, divídelo en secciones con encabezados ## porque la app puede convertir cada sección en una habilidad separada.

Reglas: genérica y editable por cualquier negocio; sin datos inventados; si necesito un dato del negocio, déjalo como [CORCHETE] para completarlo. Nada de texto fuera del Markdown.`;

export const EXTERNAL_BUSINESS_PROMPT = `Crea las fichas de datos de MI negocio para un agente de atención por WhatsApp. No crees habilidades de comportamiento: solo datos de mi negocio, por tema.

Material de mi negocio que te voy a pasar en este chat o en el siguiente mensaje:
1. El link de mi página web.
2. Mis archivos de texto o documentos.
3. Los mensajes que mando a mis clientes, para que uses mi tono, mis palabras y mi contexto real.

Si no te paso alguna de estas tres cosas, o si un dato clave no está en el material, DETENTE y pídemelo antes de crear las fichas. No inventes datos, precios, productos, horarios, condiciones ni promesas. Si te falta algo puntual, pregúntame solo eso y espera mi respuesta.

Cuando tengas el material, devuelve SOLO archivos Markdown .md listos para importar, uno por tema (por ejemplo: Información general, Producto o servicio, Precios, Horarios y ubicación, Pagos y envíos, Preguntas frecuentes). Cada archivo con esta estructura exacta:

---
name: Conocimiento: Nombre corto del tema
description: Una o dos frases que digan cuándo debe usarse esta ficha
triggers: palabra clave 1, frase natural que un cliente escribiría, sinónimo
always_active: false
---

# Nombre corto del tema

Escribe aquí solo los datos reales de mi negocio de este tema, tomados de mi web, mis archivos o mis mensajes a clientes. Si un dato no está en el material que te paso, déjalo como [CORCHETE] para completarlo y avísame al final qué datos faltan. Nada de texto fuera de los Markdown.`;
