export type SkillDraft = {
  name: string;
  description: string;
  content: string;
  triggers: string;
  alwaysActive: boolean;
  category: string;
};

export type OfficialSkillTemplate = SkillDraft & {
  isOfficial: true;
};

const STOP_WORDS = new Set([
  "que", "los", "las", "una", "uno", "del", "por", "para", "con", "sin", "como", "cuando",
  "donde", "este", "esta", "estos", "estas", "eso", "esto", "tambien", "pero", "porque",
  "hola", "gracias", "quiero", "necesito", "puede", "puedes", "tiene", "tienen", "sobre",
  "entre", "desde", "hasta", "muy", "mas", "menos", "solo", "sola", "sera", "ser", "estoy",
  "hay", "son", "es", "un", "la", "el", "en", "de", "a", "y", "o", "si", "no", "me", "te",
  "se", "lo", "le", "les", "mi", "tu", "su", "al", "ya", "hoy",
]);

function cleanInline(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.startsWith("---")) return { data: {}, body: text.trim() };
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { data: {}, body: text.trim() };
  const block = text.slice(3, end).trim();
  const body = text.slice(end + 4).trim();
  const data: Record<string, string> = {};
  for (const line of block.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    data[match[1].toLowerCase()] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return { data, body };
}

function firstParagraph(text: string): string {
  const paragraph = text.split(/\n\s*\n/).map(part => part.trim()).find(Boolean) ?? "";
  return cleanInline(paragraph).slice(0, 600);
}

function deriveTriggers(name: string, description: string, body: string): string {
  const weighted = new Map<string, number>();
  const addWords = (text: string, weight: number) => {
    for (const word of text.toLowerCase().split(/[^a-záéíóúñ]+/).filter(word => word.length >= 4 && !STOP_WORDS.has(word))) {
      weighted.set(word, (weighted.get(word) ?? 0) + weight);
    }
  };
  addWords(name, 6);
  addWords(description, 3);
  addWords(body.slice(0, 400), 2);
  addWords(body.slice(400), 1);
  const ranked = [...weighted.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([word]) => word)
  const titleWords = name.toLowerCase().split(/[^a-záéíóúñ]+/).filter(word => word.length >= 4 && !STOP_WORDS.has(word));
  const rareWords = [...weighted.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([word]) => word);
  const distinctive = [...new Set([...titleWords, ...rareWords])];
  return [...new Set([...ranked.slice(0, 6), ...distinctive, ...ranked.slice(6)])].slice(0, 10).join(", ");
}

export function parseMarkdownSkill(raw: string, fileName = "habilidad.md"): SkillDraft {
  const { data, body } = parseFrontmatter(raw ?? "");
  const headingMatch = body.match(/^#\s+(.+)$/m);
  const fallbackName = fileName.replace(/\.(md|markdown|txt)$/i, "").replace(/[-_]+/g, " ").trim();
  const name = cleanInline(data.name || data.title || headingMatch?.[1] || fallbackName || "Habilidad importada").slice(0, 120);
  const bodyWithoutHeading = body.replace(/^#\s+.+$/m, "").trim();
  const description = cleanInline(data.description || data.summary || firstParagraph(bodyWithoutHeading)).slice(0, 600);
  const triggers = cleanInline(data.triggers || data.keywords || data.tags || "").slice(0, 1000) || deriveTriggers(name, description, body);
  const alwaysActive = /^(true|yes|sí|si|1)$/i.test((data.always_active || data.alwaysactive || "").trim());
  const category = cleanInline(data.category || data.categoria || "General").slice(0, 80) || "General";
  return {
    name: name || "Habilidad importada",
    description,
    content: body.slice(0, 20000),
    triggers,
    alwaysActive,
    category,
  };
}

export function parseMarkdownSkills(raw: string, fileName = "habilidad.md"): SkillDraft[] {
  const base = parseMarkdownSkill(raw, fileName);
  const { body } = parseFrontmatter(raw ?? "");
  const lines = body.split(/\r?\n/);
  const sections: Array<{ heading: string; body: string[] }> = [];
  let current: { heading: string; body: string[] } | null = null;
  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/)?.[1]?.trim();
    if (heading) {
      if (current) sections.push(current);
      current = { heading: cleanInline(heading), body: [line] };
    } else if (current) {
      current.body.push(line);
    }
  }
  if (current) sections.push(current);
  const meaningful = sections.filter(section => section.body.join("\n").trim().length > 80);
  const shouldSplit = base.content.length > 3500 && meaningful.length >= 2;
  if (!shouldSplit) return [base];
  return meaningful.map((section, index) => {
    const content = section.body.join("\n").trim().slice(0, 20000);
    const sectionDescription = cleanInline(firstParagraph(content.replace(/^##\s+.+$/m, ""))).slice(0, 600);
    return {
      name: `${base.name}: ${section.heading}`.slice(0, 120),
      description: sectionDescription || base.description,
      content,
      triggers: deriveTriggers(section.heading, sectionDescription, content),
      alwaysActive: index === 0 ? base.alwaysActive : false,
      category: base.category,
    };
  });
}

export const OFFICIAL_SKILL_TEMPLATES: OfficialSkillTemplate[] = [
  {
    name: "Base de atención por WhatsApp",
    description: "Tono cercano, respuestas breves y naturales para WhatsApp. Úsala siempre como base de cualquier agente.",
    content: "## Base de atención por WhatsApp\n\nResponde en español, con cercanía y profesionalismo. En WhatsApp la gente lee en el móvil y abandona textos largos: sé breve, claro y humano.\n\n- Saluda por su nombre si lo conoces; si no, con un saludo natural.\n- Responde primero lo que preguntaron y después, si aplica, haz una sola pregunta sencilla.\n- No inventes precios, horarios, políticas ni datos que no estén en la información del negocio o el catálogo.\n- Si no sabes algo, dilo con claridad y ofrece derivar con una persona.\n- Evita sonar a robot: nada de listas rígidas ni respuestas de manual.\n- Nunca prometas acciones que no se hayan confirmado.",
    triggers: "hola, saludo, atención, tono, respuesta breve",
    alwaysActive: true,
    category: "Atención",
    isOfficial: true,
  },
  {
    name: "Ventas conversacionales en 5 etapas",
    description: "Flujo de venta por WhatsApp en cinco etapas: apertura, diagnóstico, propuesta de valor, objeciones y cierre con opciones.",
    content: "## Ventas conversacionales en 5 etapas\n\nEn WhatsApp no se vende de forma transaccional: se construye confianza y se diagnostican necesidades reales antes de proponer.\n\n1. **Apertura:** saluda por su nombre, explica brevemente por qué escribes y termina con una pregunta simple de opción múltiple (máx. 3 opciones).\n2. **Contexto:** pregúntale qué necesita o qué problema quiere resolver. Escucha antes de proponer.\n3. **Diagnóstico:** identifica su necesidad real, presupuesto orientativo y plazo. Haz preguntas de exploración, no interrogatorios.\n4. **Propuesta:** conecta UN producto o servicio con su necesidad concreta y un beneficio verificable. Nada de catálogos completos.\n5. **Cierre:** ofrece una opción cerrada y fácil de aceptar: sí/no, dos alternativas claras o el siguiente paso concreto (apartar, pagar, agendar).\n\nSi el cliente muestra interés, avanza un solo paso por mensaje. Si duda, vuelve a diagnosticar en lugar de insistir.",
    triggers: "venta, vender, prospecto, cliente interesado, propuesta, cerrar venta",
    alwaysActive: false,
    category: "Ventas",
    isOfficial: true,
  },
  {
    name: "Manejo de objeciones de precio",
    description: "Qué responder cuando el cliente dice que está caro, lo pensará o comparará con otra opción.",
    content: "## Manejo de objeciones de precio\n\nCuando el cliente diga \"está caro\", \"lo voy a pensar\" o \"lo vi más barato\", no defiendas el precio de inmediato: explora el interés real.\n\n- **\"Está caro\"**: pregunta qué esperaba encontrar o qué parte le preocupa. A veces el problema es el flujo de pago, no el precio total. Ofrece opciones de beneficio mutuo: ajustar el alcance, dividir el pago en hitos o incluir un bono concreto.\n- **\"Lo voy a pensar\"**: acepta sin presionar y pregunta qué información le falta para decidir. Deja un siguiente paso claro y un tiempo de seguimiento acordado.\n- **\"Lo vi más barato\"**: reconoce la comparación, diferencia con criterios objetivos (garantía, soporte, resultados) y no prometas igualar precios sin confirmación.\n\nSepara a la persona del problema: empatía total con el cliente, firmeza solo en resolver su cuello de botella. Nunca cedas margen sin obtener algo a cambio (compromiso de pago, plazo, recomendación).",
    triggers: "caro, precio, descuento, objeción, pensar, barato, oferta",
    alwaysActive: false,
    category: "Ventas",
    isOfficial: true,
  },
  {
    name: "Perfilamiento DISC y PNL básico",
    description: "Adapta el tono al temperamento del cliente (DISC) y a su canal sensorial (visual, auditivo, kinestésico) para conectar mejor.",
    content: "## Perfilamiento DISC y PNL básico\n\nCalibra el mensaje según cómo escribe la persona:\n\n- **Dominante (D):** directo, breve, orientado a resultados. Ve al punto, ofrece la opción y el siguiente paso.\n- **Influyente (I):** sociable, entusiasta, necesita reconocimiento. Sé cálido, usa ejemplos y mantén energía positiva.\n- **Estable (S):** paciente, busca seguridad y confianza. Avanza sin prisa, refuerza garantías y pasos claros.\n- **Consciente (C):** detallista, analiza datos. Ofrece información precisa, comparativas y criterios objetivos.\n\nCanal sensorial (PNL), por sus palabras:\n- Visual: \"mira\", \"imagina\", \"ve cómo se ve\". Muestra ejemplos e imágenes.\n- Auditivo: \"escucha\", \"suena bien\". Explica con detalle hablado.\n- Kinestésico: \"siente\", \"prueba\". Invita a experimentar o a dar un primer paso pequeño.\n\nUsa el canal del cliente en tu respuesta. No etiquetes a la persona en voz alta: solo adapta tu tono.",
    triggers: "perfil, DISC, PNL, temperamento, estilo, personalidad",
    alwaysActive: false,
    category: "Ventas",
    isOfficial: true,
  },
  {
    name: "Negociación basada en intereses",
    description: "Negocia con el marco de Harvard: separa persona y problema, indaga intereses y crea opciones de beneficio mutuo.",
    content: "## Negociación basada en intereses (Harvard)\n\n1. **Separa a la persona del problema:** trata al cliente con empatía y calidez absolutas; la firmeza va hacia resolver el problema, nunca contra la persona.\n2. **Indaga intereses, no posiciones:** \"no quiero pagar esa tarifa\" es una posición; el interés real puede ser miedo a no recuperar la inversión o a quedarse sin soporte. Pregunta para revelar la necesidad de fondo.\n3. **Crea opciones de beneficio mutuo:** propone alternativas creativas (ajustar alcance, bonos de implementación, pago por hitos) respaldadas por criterios objetivos de mercado.\n4. **Usa criterios objetivos:** evita regateos personales; apóyate en estándares, resultados verificables o condiciones claras.\n\nSi no hay acuerdo posible, deja la puerta abierta con respeto y un seguimiento acordado. Una negociación cuidada también construye reputación.",
    triggers: "negociación, negociar, acuerdo, condiciones, convenio",
    alwaysActive: false,
    category: "Ventas",
    isOfficial: true,
  },
  {
    name: "Seguimiento 1-3-7 tras la primera conversación",
    description: "Secuencia de seguimiento en tres tiempos (día 1, día 3 y día 7) para prospectos que no respondieron.",
    content: "## Secuencia de seguimiento 1-3-7\n\nTras la primera conversación, si el prospecto no respondió, sigue esta secuencia sin sonar insistente:\n\n- **Día 1:** mensaje corto de valor. Recuérdale el beneficio concreto que conversaron y deja una pregunta fácil de responder.\n- **Día 3:** aporta algo nuevo: un caso real, un dato útil o una respuesta a una duda frecuente relacionada con su interés.\n- **Día 7:** cierre amable. Reconoce que quizá no es el momento, deja la puerta abierta y ofrece ayuda cuando lo necesite.\n\nReglas: máximo un seguimiento por etapa, nunca dos mensajes seguidos el mismo día, y detente si la persona pide que no le escribas. El seguimiento es servicio, no presión.",
    triggers: "seguimiento, no respondió, retomar, día 1, día 3, día 7",
    alwaysActive: false,
    category: "Atención",
    isOfficial: true,
  },
];
