import { describe, expect, it } from "vitest";
import { buildSkillsPromptBlock, estimateTokens, selectRelevantSkills, skillRelevance, splitInstructionsIntoSkills, type AgentSkill, type AgentSkillMetadata } from "./agentSkills.js";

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

const metadata = (item: AgentSkill): AgentSkillMetadata => ({
  id: item.id,
  owner_id: item.owner_id,
  name: item.name,
  description: item.description,
  triggers: item.triggers,
  always_active: item.always_active,
  is_active: item.is_active,
  position: item.position,
});

describe("agent skills selection", () => {
  it("always includes active base skills and only matched skills", () => {
    const base = skill({ id: "a", name: "Base", always_active: true, triggers: "" });
    const sales = skill({ id: "b", name: "Ventas", triggers: "precio" });
    const support = skill({ id: "c", name: "Soporte", description: "Problemas técnicos", triggers: "falla, error", content: "Contenido de soporte." });
    const selected = selectRelevantSkills([base, sales, support].map(metadata), "¿Cuál es el precio del curso?");
    expect(selected.map(item => item.id)).toEqual(["a", "b"]);
  });

  it("ignores inactive and irrelevant skills", () => {
    const inactive = skill({ id: "x", is_active: false, triggers: "precio" });
    const irrelevant = skill({ id: "y", triggers: "error, falla" });
    expect(selectRelevantSkills([inactive, irrelevant].map(metadata), "hola")).toEqual([]);
  });

  it("does not reuse old context for a greeting", () => {
    const plan = skill({ id: "plan", name: "Plan Oro", triggers: "plan oro" });
    expect(selectRelevantSkills([metadata(plan)], "hola", "Me interesa conocer el Plan Oro.")).toEqual([]);
  });

  it("selects only one card when multiple cards match the same generic topic", () => {
    const many = [0, 1, 2, 3, 4].map(i => skill({ id: `s${i}`, position: i, triggers: "precio" }));
    expect(selectRelevantSkills(many.map(metadata), "precio").map(item => item.id)).toEqual(["s0"]);
  });

  it("can select two cards when the current question clearly mentions distinct topics", () => {
    const pricing = skill({ id: "price", name: "Precios", description: "Costos y tarifas", triggers: "precio, costo", position: 0 });
    const shipping = skill({ id: "shipping", name: "Envíos", description: "Entregas a domicilio", triggers: "envío, entrega", position: 1 });
    const selected = selectRelevantSkills([metadata(pricing), metadata(shipping)], "¿Cuánto cuesta y también hacen envíos?");
    expect(selected.map(item => item.id)).toEqual(["price", "shipping"]);
  });

  it("normalizes common Spanish synonyms and plurals without another model call", () => {
    const shipping = skill({ id: "shipping", name: "Entregas", description: "Costos de entrega", triggers: "precio, entrega" });
    expect(selectRelevantSkills([metadata(shipping)], "¿Cuánto cuestan los envíos?").map(item => item.id)).toEqual(["shipping"]);
  });

  it("uses the current topic first and does not load stale history for a direct new question", () => {
    const pricing = skill({ id: "price", name: "Plan Oro", triggers: "precio, plan oro", position: 0 });
    const location = skill({ id: "location", name: "Ubicación", description: "Dirección de la sucursal", triggers: "dónde, dirección, sucursal", position: 1 });
    const selected = selectRelevantSkills([metadata(pricing), metadata(location)], "¿Dónde está la sucursal?", "Me gustaría saber el precio del Plan Oro.");
    expect(selected.map(item => item.id)).toEqual(["location"]);
  });

  it("uses recent context only to resolve a short follow-up", () => {
    const plan = skill({ id: "plan", name: "Plan Oro", description: "Información del plan Oro", triggers: "plan oro" });
    expect(selectRelevantSkills([metadata(plan)], "¿y eso?", "Me interesa conocer el Plan Oro.").map(item => item.id)).toEqual(["plan"]);
  });

  it("scores trigger phrases above generic word overlap", () => {
    const a = skill({ triggers: "forma de pago" });
    const b = skill({ name: "Pagos", description: "pago", triggers: "" });
    expect(skillRelevance(a, "¿Qué forma de pago aceptan?")).toBeGreaterThan(skillRelevance(b, "¿Qué forma de pago aceptan?"));
  });

  it("includes only selected skill bodies and caps their prompt size", () => {
    const selected = skill({ id: "a", name: "Base", content: "REGLA BASE", always_active: true, triggers: "" });
    const unselected = skill({ id: "b", name: "Extra", description: "Descripción extra", content: "SECRETO_EXTRA", triggers: "precio" });
    const block = buildSkillsPromptBlock([selected]);
    expect(block).toContain("REGLA BASE");
    expect(block).not.toContain("SECRETO_EXTRA");
    expect(buildSkillsPromptBlock([skill({ content: "x".repeat(1000) })], 200).length).toBeLessThanOrEqual(200);
    expect(estimateTokens("12345678")).toBe(2);
    expect(unselected.content).toBe("SECRETO_EXTRA");
  });

  it("splits numbered instructions into editable skills without losing text", () => {
    const text = "Intro general del agente.\n\n1. Visión General y Arquitectura\nTexto de la primera sección con reglas.\n\n2. Manejo de Objeciones y Seguimiento\nTexto de la segunda sección con pasos.\n\n3. Cierre de la Conversación\nTexto final de cierre.";
    const parts = splitInstructionsIntoSkills(text);
    expect(parts.length).toBe(4);
    expect(parts[0].alwaysActive).toBe(true);
    expect(parts[1].name).toContain("Visión General");
    expect(parts.map(part => part.content).join("\n")).toContain("Texto de la segunda sección");
    expect(parts[2].alwaysActive).toBe(false);
  });

  it("keeps unstructured instructions as one always-active skill", () => {
    const parts = splitInstructionsIntoSkills("Responde siempre en español y con amabilidad.");
    expect(parts).toHaveLength(1);
    expect(parts[0].alwaysActive).toBe(true);
    expect(parts[0].content).toContain("español");
  });
});
