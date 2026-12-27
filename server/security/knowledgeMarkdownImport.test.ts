import { describe, expect, it } from "vitest";
import { parseKnowledgeMarkdown } from "./knowledgeMarkdownImport.js";

describe("knowledge markdown import parsing", () => {
  it("converts tolerant markdown into general knowledge, products and knowledge skills", () => {
    const markdown = [
      "## Información general",
      "Tienda de cursos. Horario: lunes a viernes, 9:00 a 18:00.",
      "",
      "## Productos u ofertas",
      "### Curso Estatura Xpert",
      "Tipo: Curso",
      "Palabras clave: curso, estatura, crecimiento",
      "Descripción: Programa completo en video.",
      "Precio: 49",
      "Moneda: USD",
      "Enlace: https://example.com/curso",
      "Disponibilidad: Inscripciones abiertas",
      "Detalles extra: Garantía de 7 días.",
      "",
      "## Conocimientos del negocio",
      "### Precio y acceso al curso",
      "Nombre: Conocimiento: Precio y acceso al curso",
      "Descripción: Cuándo el cliente pregunta por precio o cómo entra al curso.",
      "Disparadores: precio, cuánto cuesta, acceso, cómo entro",
      "El curso cuesta 49 USD y el acceso es inmediato tras el pago.",
    ].join("\n");

    const parsed = parseKnowledgeMarkdown(markdown);
    expect(parsed.generalKnowledge).toContain("Tienda de cursos");
    expect(parsed.products).toHaveLength(1);
    expect(parsed.products[0]).toMatchObject({ title: "Curso Estatura Xpert", productType: "Curso", price: "49", currency: "USD", webUrl: "https://example.com/curso" });
    expect(parsed.knowledgeSkills).toHaveLength(1);
    expect(parsed.knowledgeSkills[0]).toMatchObject({ name: "Conocimiento: Precio y acceso al curso", alwaysActive: false, isActive: true });
    expect(parsed.knowledgeSkills[0].content).toContain("acceso es inmediato");
  });

  it("accepts fenced markdown and slightly imperfect text without losing everything", () => {
    const parsed = parseKnowledgeMarkdown("```markdown\n## Información general\nNegocio con atención de lunes a viernes.\n\nTexto adicional útil sobre horarios y pagos que apareció en la fuente.\n```");
    expect(parsed.generalKnowledge).toContain("Negocio con atención");
    expect(parsed.products).toEqual([]);
    expect(parsed.knowledgeSkills).toEqual([]);
  });

  it("treats Ninguno products as no products", () => {
    const parsed = parseKnowledgeMarkdown("## Información general\n\n## Productos u ofertas\nNinguno.\n\n## Conocimientos del negocio\n");
    expect(parsed.products).toEqual([]);
    expect(parsed.knowledgeSkills).toEqual([]);
  });
});
