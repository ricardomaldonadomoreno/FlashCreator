import { describe, expect, it } from "vitest";
import { buildAgentSystemPrompt, limitAgentHistory, MAX_AGENT_HISTORY_CHARS, MAX_AGENT_HISTORY_MESSAGES, MAX_AGENT_SYSTEM_PROMPT_CHARS } from "./agentContext.js";
import type { AgentSkill } from "./agentSkills.js";

const skill = (content: string): AgentSkill => ({
  id: "skill-1",
  owner_id: "owner-1",
  name: "Ventas",
  description: "Información de ventas",
  content,
  triggers: "precio, plan",
  always_active: true,
  is_active: true,
  position: 0,
});

const promptOptions = (overrides: Partial<Parameters<typeof buildAgentSystemPrompt>[0]> = {}) => ({
  intro: "Eres el agente.",
  skills: [skill("Usa solo información confirmada.")],
  legacyInstructions: "INSTRUCCIONES_LEGACY_LARGAS",
  generalKnowledge: "El horario de atención es de lunes a viernes. El plan Oro cuesta 49 USD y se paga mensualmente.",
  products: [
    { title: "Plan Oro", keywords: "oro premium", description: "Membresía mensual", price: "49" },
    { title: "Café molido", keywords: "café", description: "Bolsa de café", price: "12" },
  ],
  userText: "¿Cuál es el precio del plan Oro?",
  purpose: "customer_reply" as const,
  ...overrides,
});

describe("shared agent context", () => {
  it("caps history by count, per-message size, and total characters", () => {
    const history = Array.from({ length: 10 }, (_, index) => ({
      role: index % 2 ? "assistant" : "user",
      content: `${index}: ${"x".repeat(1_500)}`,
    }));
    const bounded = limitAgentHistory(history);
    expect(bounded.length).toBeLessThanOrEqual(MAX_AGENT_HISTORY_MESSAGES);
    expect(bounded.reduce((total, item) => total + item.content.length, 0)).toBeLessThanOrEqual(MAX_AGENT_HISTORY_CHARS);
    expect(bounded.every(item => item.content.length <= 900)).toBe(true);
    expect(bounded.at(-1)?.content).toContain("9:");
  });

  it("selects relevant business knowledge and products instead of dumping the full catalog", () => {
    const prompt = buildAgentSystemPrompt(promptOptions());
    expect(prompt).toContain("plan Oro cuesta 49 USD");
    expect(prompt).toContain("Plan Oro");
    expect(prompt).not.toContain("Café molido");
    expect(prompt).not.toContain("El horario de atención");
    expect(prompt).not.toContain("INSTRUCCIONES_LEGACY_LARGAS");
  });

  it("uses a common concise response contract and preserves draft-only behavior", () => {
    const customerPrompt = buildAgentSystemPrompt(promptOptions());
    const draftPrompt = buildAgentSystemPrompt(promptOptions({ purpose: "human_review_draft" }));
    const commonRules = "Reglas comunes: responde en español, con claridad y brevedad.";
    expect(customerPrompt).toContain(commonRules);
    expect(draftPrompt).toContain(commonRules);
    expect(draftPrompt).toContain("solo un borrador para revisión humana");
    expect(customerPrompt).not.toContain("no afirmes que el mensaje fue enviado");
  });

  it("caps total system prompt size even with oversized account content", () => {
    const prompt = buildAgentSystemPrompt(promptOptions({
      skills: [skill("S".repeat(20_000))],
      generalKnowledge: "Dato relevante para este plan. ".repeat(2_000),
      legacyInstructions: "L".repeat(20_000),
      products: Array.from({ length: 20 }, (_, index) => ({ title: `Plan ${index}`, keywords: "plan oro", description: "D".repeat(1000) })),
    }));
    expect(prompt.length).toBeLessThanOrEqual(MAX_AGENT_SYSTEM_PROMPT_CHARS);
  });

  it("uses legacy instructions only as a fallback when no skill is selected", () => {
    const prompt = buildAgentSystemPrompt(promptOptions({ skills: [], generalKnowledge: "", products: [], legacyInstructions: "REGLA_LEGACY" }));
    expect(prompt).toContain("REGLA_LEGACY");
  });
});
