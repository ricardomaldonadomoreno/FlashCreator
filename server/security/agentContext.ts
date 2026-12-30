import { buildSkillsPromptBlock, type AgentSkill } from "./agentSkills.js";

export type AgentHistoryMessage = { role: "user" | "assistant"; content: string };
export type AgentPromptPurpose = "customer_reply" | "human_review_draft";

type AgentProductContext = {
  title?: string;
  keywords?: string;
  description?: string;
  price?: string;
  currency?: string;
  product_type?: string;
  web_url?: string;
  availability?: string;
  extra_details?: string;
};

export const MAX_AGENT_HISTORY_MESSAGES = 6;
export const MAX_AGENT_HISTORY_CHARS = 2_400;
export const MAX_AGENT_HISTORY_MESSAGE_CHARS = 900;
export const MAX_AGENT_SYSTEM_PROMPT_CHARS = 8_000;

const CONTEXT_STOP_WORDS = new Set([
  "que", "los", "las", "una", "uno", "del", "por", "para", "con", "sin", "como", "cuando", "donde",
  "este", "esta", "estos", "estas", "eso", "esto", "tambien", "pero", "porque", "hola", "gracias", "quiero",
  "necesito", "puede", "puedes", "tiene", "tienen", "sobre", "entre", "desde", "hasta", "muy", "mas", "menos",
  "solo", "sola", "sera", "ser", "estoy", "estan", "hay", "son", "es", "un", "la", "el", "en", "de", "a",
  "y", "o", "si", "no", "me", "te", "se", "lo", "le", "les", "mi", "tu", "su", "al", "ya", "hoy", "cual",
]);

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function words(text: string): Set<string> {
  return new Set(normalize(text).split(" ").filter(word => word.length >= 3 && !CONTEXT_STOP_WORDS.has(word)));
}

function limitText(text: string, maxChars: number): string {
  const trimmed = text.trim();
  return trimmed.length > maxChars ? `${trimmed.slice(0, maxChars).trimEnd()}…` : trimmed;
}

/** Keep only the recent portion of history, bounded both per-message and overall. */
export function limitAgentHistory(history: Array<{ role: string; content: string }>): AgentHistoryMessage[] {
  const recent = (history ?? [])
    .filter((item): item is AgentHistoryMessage =>
      (item?.role === "user" || item?.role === "assistant") && typeof item.content === "string" && item.content.trim().length > 0,
    )
    .slice(-MAX_AGENT_HISTORY_MESSAGES);

  const bounded = new Array<AgentHistoryMessage | undefined>(recent.length);
  let remaining = MAX_AGENT_HISTORY_CHARS;
  for (let index = recent.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const content = recent[index].content.trim().slice(0, MAX_AGENT_HISTORY_MESSAGE_CHARS).slice(0, remaining);
    if (!content) continue;
    bounded[index] = { role: recent[index].role, content };
    remaining -= content.length;
  }
  return bounded.filter((item): item is AgentHistoryMessage => Boolean(item));
}

function selectRelevantKnowledge(knowledge: string, userText: string, maxChars: number): string {
  const source = knowledge.trim();
  if (!source) return "";
  const parts = source.split(/\n+|(?<=[.!?])\s+/).map(text => text.trim()).filter(Boolean);
  if (source.length <= 240 && parts.length <= 1) return source;
  const queryWords = words(userText);
  if (!queryWords.size) return source.length <= 240 ? source : "";
  const ranked = parts.map((text, index) => ({
    text,
    index,
    score: [...words(text)].reduce((total, word) => total + Number(queryWords.has(word)), 0),
  })).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);
  if (!ranked.length) return source.length <= 240 ? source : "";
  const selected = ranked.slice(0, 8).sort((a, b) => a.index - b.index).map(item => item.text).join("\n");
  return limitText(selected, maxChars);
}

function selectRelevantProducts(products: AgentProductContext[], userText: string): AgentProductContext[] {
  if (!products.length) return [];
  const query = words(userText);
  const intent = /\b(producto|productos|servicio|servicios|curso|programa|precio|cuanto|costo|comprar|compra|pagar|pago|catalogo|oferta|plan|disponible|disponibilidad|envio|entrega|venden|vende)\b/.test(normalize(userText));
  const ranked = products.map((product, index) => {
    const labels = words(`${product.title ?? ""} ${product.keywords ?? ""}`);
    const score = [...labels].reduce((total, word) => total + Number(query.has(word)), 0);
    return { product, index, score };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);
  if (ranked.length) return ranked.slice(0, 2).map(item => item.product);
  return intent ? products.slice(0, 1) : [];
}

export function buildAgentSystemPrompt(options: {
  intro: string;
  skills: AgentSkill[];
  legacyInstructions: string;
  generalKnowledge: string;
  products: AgentProductContext[];
  userText: string;
  purpose: AgentPromptPurpose;
}): string {
  const skillsBlock = buildSkillsPromptBlock(options.skills);
  const fallbackInstructions = skillsBlock ? "" : limitText(options.legacyInstructions, 1_600);
  const knowledge = selectRelevantKnowledge(options.generalKnowledge, options.userText, 900);
  const relevantProducts = selectRelevantProducts(options.products ?? [], options.userText);
  const productText = relevantProducts.length ? limitText(JSON.stringify(relevantProducts), 1_200) : "";
  const taskInstruction = options.purpose === "human_review_draft"
    ? "Redacta solo un borrador para revisión humana; no afirmes que el mensaje fue enviado."
    : "Responde directamente a la persona que escribió.";
  const commonOutputRules = "Reglas comunes: responde en español, con claridad y brevedad. Da primero la respuesta directa; añade solo el dato o paso siguiente necesario. Usa como máximo dos párrafos, salvo que una lista corta haga más clara una secuencia. No menciones las skills ni inventes información. Si el conocimiento seleccionado no contiene la respuesta, dilo con honestidad y pregunta solo lo indispensable.";

  return [
    limitText(options.intro, 160),
    skillsBlock || fallbackInstructions || "Sigue las instrucciones generales del agente del negocio.",
    knowledge ? `Conocimiento del negocio pertinente:\n${knowledge}` : "",
    productText ? `Productos pertinentes:\n${productText}` : "",
    taskInstruction,
    commonOutputRules,
  ].filter(Boolean).join("\n\n").slice(0, MAX_AGENT_SYSTEM_PROMPT_CHARS);
}
