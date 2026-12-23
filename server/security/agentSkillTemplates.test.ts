import { describe, expect, it } from "vitest";
import { OFFICIAL_SKILL_TEMPLATES, parseMarkdownSkill, parseMarkdownSkills } from "./agentSkillTemplates.js";

describe("Markdown skill import", () => {
  it("reads name, description, triggers and always-active from frontmatter", () => {
    const md = `---\nname: Manejo de objeciones\ndescription: Responde cuando el precio parece caro.\ntriggers: caro, precio, descuento\nalways_active: true\ncategory: Ventas\n---\n# Manejo de objeciones\n\nContenido completo de la habilidad.`;
    const draft = parseMarkdownSkill(md, "objeciones.md");
    expect(draft.name).toBe("Manejo de objeciones");
    expect(draft.description).toContain("precio parece caro");
    expect(draft.triggers).toContain("caro");
    expect(draft.alwaysActive).toBe(true);
    expect(draft.category).toBe("Ventas");
    expect(draft.content).toContain("Contenido completo");
    expect(draft.content).not.toContain("---");
  });

  it("falls back to the first heading and paragraph without frontmatter", () => {
    const md = `# Cierre de ventas\n\nAyuda a cerrar con opciones claras y un siguiente paso concreto para el cliente.\n\n- Paso uno\n- Paso dos`;
    const draft = parseMarkdownSkill(md);
    expect(draft.name).toBe("Cierre de ventas");
    expect(draft.description).toContain("cerrar con opciones");
    expect(draft.triggers.length).toBeGreaterThan(0);
    expect(draft.alwaysActive).toBe(false);
  });

  it("uses the file name when the document has no heading", () => {
    const draft = parseMarkdownSkill("Solo texto plano sobre envíos y horarios de entrega.", "envios-y-horarios.md");
    expect(draft.name).toContain("envios");
    expect(draft.content).toContain("envíos");
  });

  it("accepts aliases used by common skill formats", () => {
    const md = `---\ntitle: Atención al cliente\ndescription: Tono amable y respuestas breves.\nkeywords: hola, gracias, ayuda\n---\n## Reglas\n\nSé amable.`;
    const draft = parseMarkdownSkill(md);
    expect(draft.name).toBe("Atención al cliente");
    expect(draft.triggers).toContain("hola");
  });

  it("splits a large Markdown skill by level-two sections", () => {
    const filler = "Regla importante para atender clientes con claridad y sin inventar datos. ".repeat(30);
    const md = `---\nname: Especificación grande\ndescription: Documento completo de ventas.\ncategory: Ventas\n---\n# Especificación grande\n\n## Apertura\n${filler}\n\n## Objeciones\n${filler} precio caro descuento\n\n## Cierre\n${filler} siguiente paso`;
    const drafts = parseMarkdownSkills(md, "grande.md");
    expect(drafts.length).toBe(3);
    expect(drafts[0].name).toContain("Apertura");
    expect(drafts[1].name).toContain("Objeciones");
    expect(drafts[1].content).toContain("## Objeciones");
    expect(drafts[1].triggers).toContain("precio");
    expect(drafts.every(draft => draft.category === "Ventas")).toBe(true);
  });

  it("keeps a normal Markdown skill as one skill", () => {
    const drafts = parseMarkdownSkills("# Corta\n\nContenido breve.");
    expect(drafts).toHaveLength(1);
    expect(drafts[0].name).toBe("Corta");
  });
});

describe("official skill gallery templates", () => {
  it("ships installable templates without seeding user accounts", () => {
    expect(OFFICIAL_SKILL_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    for (const template of OFFICIAL_SKILL_TEMPLATES) {
      expect(template.isOfficial).toBe(true);
      expect(template.name.trim().length).toBeGreaterThan(3);
      expect(template.content.trim().length).toBeGreaterThan(50);
      expect(template.category.trim().length).toBeGreaterThan(0);
    }
    expect(OFFICIAL_SKILL_TEMPLATES.filter(template => template.alwaysActive)).toHaveLength(1);
  });
});
