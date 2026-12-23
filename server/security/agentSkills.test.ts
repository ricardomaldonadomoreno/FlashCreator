import { describe, expect, it } from "vitest";
import { buildSkillsPromptBlock, estimateTokens, selectSkills, skillRelevance, splitInstructionsIntoSkills, type AgentSkill } from "./agentSkills.js";

const skill = (overrides: Partial<AgentSkill>): AgentSkill => ({
  id: overrides.id ?? Math.random().toString(36).slice(2),
  owner_id: "owner-1",
  name: "Ventas",
  description: "Cómo cerrar ventas por WhatsApp",
  content: "Contenido completo de ventas.",
  triggers: "precio, costo, oferta",
  always_active: false,
  is_active: true,
  position: 0,
  ...overrides,
});

describe("agent skills selection", () => {
  it("always includes always-active skills and matches by triggers", () => {
    const base = skill({ id: "a", name: "Base", always_active: true, triggers: "" });
    const sales = skill({ id: "b", name: "Ventas", triggers: "precio" });
    const support = skill({ id: "c", name: "Soporte", description: "Problemas técnicos", triggers: "falla, error", content: "Contenido de soporte." });
    const selection = selectSkills([base, sales, support], "¿Cuál es el precio del curso?");
    expect(selection.alwaysSkills.map(s => s.id)).toEqual(["a"]);
    expect(selection.matchedSkills.map(s => s.id)).toEqual(["b"]);
    expect(selection.indexEntries.map(s => s.name)).toEqual(["Soporte"]);
  });

  it("ignores inactive skills", () => {
    const inactive = skill({ id: "x", is_active: false, triggers: "precio" });
    const selection = selectSkills([inactive], "precio");
    expect(selection.matchedSkills).toHaveLength(0);
    expect(selection.indexEntries).toHaveLength(0);
  });

  it("limits matched skills and estimates tokens", () => {
    const many = [0, 1, 2, 3, 4].map(i => skill({ id: `s${i}`, position: i, triggers: "precio", content: "x".repeat(400) }));
    const selection = selectSkills(many, "precio");
    expect(selection.matchedSkills).toHaveLength(3);
    expect(selection.estimatedTokens).toBeLessThan(selection.estimatedFullTokens);
    expect(estimateTokens("12345678")).toBe(2);
  });

  it("scores trigger phrases above generic word overlap", () => {
    const a = skill({ triggers: "forma de pago" });
    const b = skill({ name: "Pagos", description: "pago", triggers: "" });
    expect(skillRelevance(a, "¿Qué forma de pago aceptan?")).toBeGreaterThan(skillRelevance(b, "¿Qué forma de pago aceptan?"));
  });

  it("builds a prompt block with full content only for included skills", () => {
    const always = skill({ id: "a", name: "Base", content: "REGLA BASE", always_active: true, triggers: "" });
    const extra = skill({ id: "b", name: "Extra", description: "Descripción extra", content: "SECRETO_EXTRA", triggers: "precio" });
    const block = buildSkillsPromptBlock(selectSkills([always, extra], "hola"));
    expect(block).toContain("REGLA BASE");
    expect(block).toContain("Extra");
    expect(block).not.toContain("SECRETO_EXTRA");
  });

  it("splits numbered instructions into editable skills without losing text", () => {
    const text = "Intro general del agente.\n\n1. Visión General y Arquitectura\nTexto de la primera sección con reglas.\n\n2. Manejo de Objeciones y Seguimiento\nTexto de la segunda sección con pasos.\n\n3. Cierre de la Conversación\nTexto final de cierre.";
    const parts = splitInstructionsIntoSkills(text);
    expect(parts.length).toBe(4);
    expect(parts[0].alwaysActive).toBe(true);
    expect(parts[1].name).toContain("Visión General");
    expect(parts.map(p => p.content).join("\n")).toContain("Texto de la segunda sección");
    expect(parts[2].alwaysActive).toBe(false);
  });

  it("keeps unstructured instructions as one always-active skill", () => {
    const parts = splitInstructionsIntoSkills("Responde siempre en español y con amabilidad.");
    expect(parts).toHaveLength(1);
    expect(parts[0].alwaysActive).toBe(true);
    expect(parts[0].content).toContain("español");
  });
});
