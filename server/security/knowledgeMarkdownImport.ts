export type ImportedKnowledgeProduct = {
  title: string;
  productType: string;
  keywords: string;
  description: string;
  price: string;
  currency: string;
  webUrl: string;
  availability: string;
  extraDetails: string;
};

export type ImportedKnowledgeSkill = {
  name: string;
  description: string;
  content: string;
  triggers: string;
  alwaysActive: false;
  isActive: true;
};

export type ParsedKnowledgeMarkdown = {
  generalKnowledge: string;
  products: ImportedKnowledgeProduct[];
  knowledgeSkills: ImportedKnowledgeSkill[];
};

const cleanLine = (value: string) => value.replace(/^[-*•]\s*/, "").replace(/\*\*/g, "").trim();
const isHeading = (line: string, level: number) => new RegExp(`^#{${level}}\\s+`).test(line.trim());
const headingText = (line: string) => line.trim().replace(/^#{1,6}\s*/, "").replace(/\*\*/g, "").trim();
const normalizeKey = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

function stripCodeFence(raw: string): string {
  const text = raw.replace(/^\uFEFF/, "").trim();
  const fenced = text.match(/```(?:markdown|md)?\s*\n([\s\S]*?)\n```/i);
  return (fenced?.[1] ?? text).trim();
}

function sectionKey(heading: string): string | null {
  const key = normalizeKey(heading);
  if (key.includes("conocimientodelnegocio") || key.includes("conocimientos") || key === "conocimiento") return "knowledgeSkills";
  if (key.includes("productos") || key.includes("producto") || key.includes("ofertas") || key.includes("serviciosofrecidos")) return "products";
  if (key.includes("informaciongeneral") || key.includes("sobretunegocio") || key.includes("fichadelnegocio") || key === "general" || key.includes("resumengeneral")) return "generalKnowledge";
  return null;
}

type RawSection = { heading: string; lines: string[] };

function splitTopSections(markdown: string): RawSection[] {
  const sections: RawSection[] = [];
  let current: RawSection | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    if (isHeading(line, 2)) {
      if (current) sections.push(current);
      current = { heading: headingText(line), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);
  return sections;
}

function splitBlocks(lines: string[], level: 3 | 4): RawSection[] {
  const blocks: RawSection[] = [];
  let current: RawSection | null = null;
  for (const line of lines) {
    if (isHeading(line, level)) {
      if (current) blocks.push(current);
      current = { heading: headingText(line), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

function fieldValue(lines: string[], aliases: string[]): string {
  const wanted = aliases.map(normalizeKey);
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^\s*(?:[-*•]\s*)?([^:\n]+?)\s*:\s*(.*)$/);
    if (!match) continue;
    const fieldName = match[1].replace(/\*\*/g, "").trim();
    if (!wanted.includes(normalizeKey(fieldName))) continue;
    const parts = [match[2].trim()];
    for (let next = index + 1; next < lines.length; next += 1) {
      const candidate = lines[next];
      if (/^\s*(?:[-*•]\s*)?[^:\n]+?\s*:/.test(candidate) || isHeading(candidate, 3) || isHeading(candidate, 4)) break;
      if (candidate.trim()) parts.push(candidate.trim());
    }
    return parts.join("\n").trim();
  }
  return "";
}

function bodyLines(lines: string[]): string {
  const kept: string[] = [];
  for (const line of lines) {
    if (/^\s*(?:[-*•]\s*)?\*\*?[^:*]+?\*\*?\s*:/.test(line) && normalizeKey(line.split(":")[0].replace(/[*#-]/g, "")) !== "") {
      const key = normalizeKey(line.split(":")[0]);
      if (["nombre", "titulo", "name", "title", "descripcion", "description", "disparadores", "palabrasclave", "keywords", "triggers", "tipo", "producttype", "precio", "price", "moneda", "currency", "enlace", "url", "weburl", "disponibilidad", "availability"].includes(key)) continue;
    }
    kept.push(line);
  }
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function cleanUrl(value: string): string {
  const match = value.match(/https?:\/\/[^\s)>\]]+/i)?.[0] ?? "";
  return /^https:\/\//i.test(match) ? match.slice(0, 1000) : "";
}

export function parseKnowledgeMarkdown(raw: string): ParsedKnowledgeMarkdown {
  const markdown = stripCodeFence(raw ?? "");
  const topSections = splitTopSections(markdown);
  let generalKnowledge = "";
  let products: ImportedKnowledgeProduct[] = [];
  let knowledgeSkills: ImportedKnowledgeSkill[] = [];

  for (const section of topSections) {
    const kind = sectionKey(section.heading);
    if (kind === "generalKnowledge") {
      generalKnowledge = section.lines.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 12_000);
    } else if (kind === "products") {
      const blocks = splitBlocks(section.lines, 3);
      const usable = blocks.length ? blocks : section.lines.some(line => line.trim() && !/ninguno/i.test(line)) ? [{ heading: "", lines: section.lines }] : [];
      products = usable.slice(0, 3).map(block => {
        const lines = block.lines;
        const title = (fieldValue(lines, ["titulo", "title", "nombre", "name"]) || block.heading || cleanLine(lines.find(line => line.trim()) ?? "")).replace(/^#+\s*/, "").trim().slice(0, 160);
        const description = (fieldValue(lines, ["descripcion", "description", "detalle", "details"]) || bodyLines(lines)).trim().slice(0, 4000);
        return {
          title,
          productType: (fieldValue(lines, ["tipo", "producttype", "tipo de producto"]) || "Producto").trim().slice(0, 80),
          keywords: fieldValue(lines, ["palabrasclave", "keywords", "disparadores", "triggers"]).trim().slice(0, 500),
          description,
          price: fieldValue(lines, ["precio", "price"]).trim().slice(0, 80),
          currency: (fieldValue(lines, ["moneda", "currency"]) || "USD").trim().slice(0, 12) || "USD",
          webUrl: cleanUrl(fieldValue(lines, ["enlace", "url", "weburl", "link"]) || lines.join("\n")),
          availability: fieldValue(lines, ["disponibilidad", "availability"]).trim().slice(0, 500),
          extraDetails: fieldValue(lines, ["detallesextra", "extradetails", "garantia", "entrega", "condiciones"]).trim().slice(0, 4000),
        };
      }).filter(product => product.title);
    } else if (kind === "knowledgeSkills") {
      const blocks = splitBlocks(section.lines, 3);
      const usable = blocks.length ? blocks : [{ heading: "", lines: section.lines }];
      knowledgeSkills = usable.slice(0, 6).map(block => {
        const lines = block.lines;
        const rawName = (fieldValue(lines, ["nombre", "titulo", "name", "title"]) || block.heading).trim().slice(0, 120);
        const name = /^conocimiento:/i.test(rawName) ? rawName : `Conocimiento: ${rawName}`;
        const content = bodyLines(lines).trim().slice(0, 8_000);
        return {
          name,
          description: fieldValue(lines, ["descripcion", "description"]).trim().slice(0, 600),
          content,
          triggers: fieldValue(lines, ["disparadores", "palabrasclave", "keywords", "triggers"]).trim().slice(0, 1_000),
          alwaysActive: false as const,
          isActive: true as const,
        };
      }).filter(skill => skill.name.replace(/^Conocimiento:\s*/i, "").trim() && skill.content);
    }
  }

  if (!generalKnowledge && !products.length && !knowledgeSkills.length) {
    const fallback = markdown.replace(/^#{1,6}\s+.*$/gm, "").trim();
    if (fallback.length >= 30) generalKnowledge = fallback.slice(0, 12_000);
  }

  return { generalKnowledge, products, knowledgeSkills };
}

export const KNOWLEDGE_MARKDOWN_INSTRUCTIONS = `Responde SOLO en Markdown de texto plano (puedes envolverlo en un bloque \`\`\`markdown, pero sin JSON). Usa exactamente estas secciones de nivel 2, en este orden:

## Información general
La ficha mínima del negocio: descripción breve, horarios, ubicación, pagos, envíos, políticas o preguntas frecuentes que SÍ aparezcan en la fuente. Si no hay información general, deja esta sección vacía. No repitas aquí los detalles de los productos.

## Productos u ofertas
Máximo 3 productos o servicios claramente ofrecidos. Cada producto es un encabezado de nivel 3 con su título, y debajo escribe campos simples con dos puntos, uno por línea, solo si el dato aparece en la fuente:
### Título del producto
Tipo: Curso / Servicio / Producto
Palabras clave: palabras que un cliente usaría para pedirlo
Descripción: qué incluye y para quién es
Precio: solo si aparece
Moneda: USD (u otra si aparece)
Enlace: solo si la fuente trae el enlace de esa oferta
Disponibilidad: solo si aparece
Detalles extra: garantía, formato, entrega o condiciones, solo si aparecen
Si de verdad no se ofrece nada concreto, escribe "Ninguno." en esta sección.

## Conocimientos del negocio
Entre 1 y 6 conocimientos privados, cada uno sobre UN solo tema útil (un producto concreto, precio/garantía/acceso, temario, horarios, pagos, envíos, políticas o preguntas frecuentes). Cada conocimiento es un encabezado de nivel 3 y debajo, primero estos campos simples y después los datos condensados de ese tema:
### Tema concreto
Nombre: Conocimiento: Tema concreto
Descripción: una o dos frases para saber cuándo usarlo
Disparadores: palabras y frases naturales que un cliente escribiría para preguntar por ese tema, separadas por comas, con sinónimos
Datos condensados de este tema, sin inventar nada.
Los detalles extensos van aquí, NO en Información general. Si un tema no aparece en la fuente, no lo crees.`;
