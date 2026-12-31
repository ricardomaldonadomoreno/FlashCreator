export type AgentSkill = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  content: string;
  triggers: string;
  always_active: boolean;
  is_active: boolean;
  position: number;
  source_template_id?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type AgentSkillMetadata = Pick<AgentSkill, "id" | "owner_id" | "name" | "description" | "triggers" | "always_active" | "is_active" | "position">;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.round(text.length / 4));
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const RELATED_TERM_GROUPS = [
  ["precio", "precios", "costo", "costos", "coste", "costes", "cuesta", "cuestan", "valor", "tarifa", "tarifas", "cuanto", "cuanta"],
  ["envio", "envios", "entrega", "entregas", "despacho", "despachos", "domicilio", "domicilios", "llega", "llegan"],
  ["devolucion", "devoluciones", "devolver", "reembolso", "reembolsos", "reembolsar", "retorno", "retornos", "cambio", "cambios"],
  ["horario", "horarios", "hora", "horas", "atencion", "atienden", "abierto", "abierta", "abren", "abre", "cierran", "cerrado", "cerrada", "cuando"],
  ["ubicacion", "ubicaciones", "direccion", "direcciones", "sucursal", "sucursales", "local", "tienda", "donde", "queda"],
  ["pago", "pagos", "pagar", "metodo", "metodos", "tarjeta", "tarjetas", "transferencia", "transferencias", "efectivo"],
  ["disponibilidad", "disponible", "disponibles", "stock", "existencia", "existencias", "hay"],
  ["contacto", "contactar", "telefono", "telefonos", "celular", "correo", "email", "whatsapp"],
] as const;

const RELATED_TERMS = new Map<string, string>();
for (const group of RELATED_TERM_GROUPS) {
  const canonical = group[0];
  for (const alias of group) RELATED_TERMS.set(normalize(alias), canonical);
}

const STOP_WORDS = new Set([
  "que", "los", "las", "una", "uno", "del", "por", "para", "con", "sin", "como", "este", "esta", "estos", "estas",
  "eso", "esto", "tambien", "pero", "porque", "hola", "gracias", "quiero", "necesito", "puede", "puedes", "tiene",
  "tienen", "sobre", "entre", "desde", "hasta", "muy", "mas", "menos", "solo", "sola", "sera", "ser", "estoy",
  "estan", "hay", "son", "es", "un", "la", "el", "en", "de", "a", "y", "o", "si", "no", "me", "te", "se",
  "lo", "le", "les", "mi", "tu", "su", "al", "ya", "hoy", "cual", "quien", "quienes",
]);

function canonicalizeWord(word: string): string {
  const normalized = normalize(word);
  const singular = normalized.length > 4 && normalized.endsWith("s") ? normalized.slice(0, -1) : normalized;
  return RELATED_TERMS.get(normalized) ?? RELATED_TERMS.get(singular) ?? singular;
}

function tokenize(value: string): string[] {
  const tokens = new Set<string>();
  for (const word of normalize(value).split(" ")) {
    if (word.length < 3) continue;
    const canonical = canonicalizeWord(word);
    if (STOP_WORDS.has(word) && canonical === word) continue;
    if (STOP_WORDS.has(canonical)) continue;
    tokens.add(canonical);
  }
  return [...tokens];
}

type TextSkillScore = { score: number; triggerTerms: Set<string>; evidenceTerms: Set<string> };

function scoreSkillText(skill: Pick<AgentSkill, "name" | "description" | "triggers">, text: string): TextSkillScore {
  const normalizedText = normalize(text);
  const queryTerms = new Set(tokenize(text));
  const triggerTerms = new Set<string>();
  const evidenceTerms = new Set<string>();
  if (!queryTerms.size) return { score: 0, triggerTerms, evidenceTerms };

  let score = 0;
  const triggerPhrases = new Map<string, string[]>();
  for (const part of skill.triggers.split(/[,;\n]/)) {
    const terms = [...new Set(tokenize(part))];
    if (terms.length) triggerPhrases.set(terms.join(" "), terms);
  }

  for (const [phraseKey, terms] of triggerPhrases) {
    const matched = terms.filter(term => queryTerms.has(term));
    if (!matched.length) continue;
    matched.forEach(term => {
      triggerTerms.add(term);
      evidenceTerms.add(term);
    });
    const fullPhraseMatched = terms.every(term => queryTerms.has(term));
    const originalPhraseMatched = normalizedText.includes(normalize(phraseKey));
    if (fullPhraseMatched || originalPhraseMatched) score += 6 + Math.min(2, terms.length - 1);
    else score += matched.length * 3;
  }

  const metadataTerms = new Set(tokenize(`${skill.name} ${skill.description}`));
  for (const term of metadataTerms) {
    if (!queryTerms.has(term)) continue;
    score += 1;
    evidenceTerms.add(term);
  }
  return { score, triggerTerms, evidenceTerms };
}

function isLikelyFollowUp(userText: string): boolean {
  const text = normalize(userText);
  if (/^(y|tambien|ademas|entonces|en ese caso)\b/.test(text)) return true;
  if (/\b(eso|ese|esa|esos|esas|aquello|aquella|mismo|misma|anterior|ahi|alli)\b/.test(text)) return true;
  const terms = tokenize(userText);
  if (terms.length !== 1) return false;
  return /^(cuanto|cuanta|como|cuando|donde|cual|que|quien)(?:\s+(cuesta|vale|es|queda|puedo|aceptan))?$/.test(text);
}

function scoreSkill(skill: Pick<AgentSkill, "name" | "description" | "triggers">, userText: string, recentText = "") {
  const current = scoreSkillText(skill, userText);
  let score = current.score;
  if (recentText.trim() && isLikelyFollowUp(userText)) {
    const context = scoreSkillText(skill, recentText);
    score += Math.min(5, Math.round(context.score * 0.35));
  }
  return { ...current, score, currentScore: current.score };
}

export function skillRelevance(skill: Pick<AgentSkill, "name" | "description" | "triggers">, userText: string, recentText = ""): number {
  return scoreSkill(skill, userText, recentText).score;
}

export function selectRelevantSkills(skills: AgentSkillMetadata[], userText: string, recentText = "", maxMatched = 2): AgentSkillMetadata[] {
  const active = (skills ?? []).filter(skill => skill.is_active);
  const alwaysSkills = active.filter(skill => skill.always_active);
  const limit = Math.max(0, Math.min(2, maxMatched));
  const candidates = active
    .filter(skill => !skill.always_active)
    .map(skill => ({ skill, ...scoreSkill(skill, userText, recentText) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.skill.position - b.skill.position);

  const matched: typeof candidates = [];
  const coveredTerms = new Set<string>();
  for (const candidate of candidates) {
    if (matched.length >= limit) break;
    if (!matched.length) {
      matched.push(candidate);
      candidate.evidenceTerms.forEach(term => coveredTerms.add(term));
      continue;
    }
    const hasDistinctCurrentSignal = candidate.currentScore >= 3
      && [...candidate.evidenceTerms].some(term => !coveredTerms.has(term));
    if (!hasDistinctCurrentSignal) continue;
    matched.push(candidate);
    candidate.evidenceTerms.forEach(term => coveredTerms.add(term));
  }

  return [...alwaysSkills, ...matched.map(entry => entry.skill)];
}

export function buildSkillsPromptBlock(skills: AgentSkill[], maxChars = 4_800): string {
  const heading = "Skills pertinentes seleccionadas para esta consulta:";
  let remaining = Math.max(0, maxChars - heading.length - 1);
  const included: string[] = [];
  for (const skill of skills) {
    if (remaining <= 0) break;
    const prefix = `## ${skill.name}\n`;
    if (remaining <= prefix.length) break;
    const content = skill.content.slice(0, remaining - prefix.length);
    included.push(`${prefix}${content}`);
    remaining -= prefix.length + content.length + 2;
  }
  return included.length ? `${heading}\n${included.join("\n\n")}` : "";
}

export function splitInstructionsIntoSkills(instructions: string): Array<{ name: string; description: string; content: string; triggers: string; alwaysActive: boolean }> {
  const text = (instructions ?? "").trim();
  if (!text) return [];
  const headerPattern = /^\s*(\d+)\.\s+(.+)$/;
  const lines = text.split(/\r?\n/);
  const sections: Array<{ heading: string; body: string[] }> = [];
  let current: { heading: string; body: string[] } | null = null;
  for (const line of lines) {
    const match = line.match(headerPattern);
    const isTopLevelHeading = match && match[2].trim().length >= 8 && match[2].trim().length <= 90 && !/[.!?:]$/.test(match[2].trim());
    if (isTopLevelHeading) {
      if (current) sections.push(current);
      current = { heading: `${match[1]}. ${match[2].trim()}`, body: [] };
    } else if (current) {
      current.body.push(line);
    } else {
      current = { heading: "Fundamentos del agente", body: [line] };
    }
  }
  if (current) sections.push(current);
  const meaningful = sections.filter(section => section.body.join("\n").trim().length > 0 || section.heading === "Fundamentos del agente");
  if (meaningful.length <= 1) {
    return [{ name: "Instrucciones principales", description: "Reglas generales de comportamiento del agente.", content: text, triggers: "", alwaysActive: true }];
  }
  return meaningful.map((section, index) => {
    const body = section.body.join("\n").trim();
    const firstSentence = body.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/)[0]?.trim() ?? "";
    const name = section.heading.replace(/^\d+\.\s*/, "").trim() || `Sección ${index + 1}`;
    const description = firstSentence ? firstSentence.slice(0, 220) : `Sección ${index + 1} de las instrucciones del agente.`;
    const titleWords = name.toLowerCase().split(/[^a-záéíóúñ]+/).filter(word => word.length >= 4 && !STOP_WORDS.has(word)).slice(0, 4).join(", ");
    return {
      name,
      description,
      content: body ? `${section.heading}\n${body}` : section.heading,
      triggers: titleWords,
      alwaysActive: index === 0,
    };
  });
}
