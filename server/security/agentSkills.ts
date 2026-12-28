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

function tokenize(value: string): string[] {
  return normalize(value).split(" ").filter(word => word.length >= 3);
}

const STOP_WORDS = new Set([
  "que", "los", "las", "una", "uno", "del", "por", "para", "con", "sin", "como", "cuando",
  "donde", "este", "esta", "estos", "estas", "eso", "esto", "tambien", "pero", "porque",
  "hola", "gracias", "quiero", "necesito", "puede", "puedes", "tiene", "tienen", "sobre",
  "entre", "desde", "hasta", "muy", "mas", "menos", "solo", "sola", "sera", "ser", "estoy",
  "esta", "están", "estan", "hay", "son", "es", "un", "la", "el", "en", "de", "a", "y", "o",
  "si", "no", "me", "te", "se", "lo", "le", "les", "mi", "tu", "su", "al", "ya", "hoy",
]);

export function skillRelevance(skill: AgentSkill, userText: string, recentText = ""): number {
  const text = normalize(`${userText} ${recentText}`);
  if (!text) return 0;
  let score = 0;
  const triggerPhrases = skill.triggers.split(/[,;\n]/).map(part => normalize(part)).filter(part => part.length >= 3);
  for (const phrase of triggerPhrases) {
    if (text.includes(phrase)) score += 5;
  }
  const nameWords = new Set(tokenize(`${skill.name} ${skill.description}`));
  const textWords = new Set(tokenize(text));
  for (const word of nameWords) {
    if (STOP_WORDS.has(word)) continue;
    if (textWords.has(word)) score += 1;
  }
  return score;
}

export type SkillSelection = {
  alwaysSkills: AgentSkill[];
  matchedSkills: AgentSkill[];
  indexEntries: Array<{ name: string; description: string }>;
  estimatedTokens: number;
  estimatedFullTokens: number;
};

export function selectSkills(skills: AgentSkill[], userText: string, recentText = "", maxMatched = 3): SkillSelection {
  const active = (skills ?? []).filter(skill => skill.is_active);
  const alwaysSkills = active.filter(skill => skill.always_active);
  const scored = active
    .filter(skill => !skill.always_active)
    .map(skill => ({ skill, score: skillRelevance(skill, userText, recentText) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.skill.position - b.skill.position)
    .slice(0, maxMatched)
    .map(entry => entry.skill);
  const included = [...alwaysSkills, ...scored];
  const includedIds = new Set(included.map(skill => skill.id));
  const indexEntries = active
    .filter(skill => !includedIds.has(skill.id))
    .map(skill => ({ name: skill.name, description: skill.description }));
  const includedText = included.map(skill => `${skill.name}\n${skill.content}`).join("\n");
  const fullText = active.map(skill => `${skill.name}\n${skill.content}`).join("\n");
  return {
    alwaysSkills,
    matchedSkills: scored,
    indexEntries,
    estimatedTokens: estimateTokens(includedText),
    estimatedFullTokens: estimateTokens(fullText),
  };
}

export function buildSkillsPromptBlock(selection: SkillSelection): string {
  const parts: string[] = [];
  const included = [...selection.alwaysSkills, ...selection.matchedSkills];
  if (included.length) {
    parts.push("Habilidades activas para esta conversación:\n" + included.map(skill => `## ${skill.name}\n${skill.content}`).join("\n\n"));
  }
  if (selection.indexEntries.length) {
    parts.push(
      "Tienes disponibles estas habilidades adicionales. Si la conversación necesita una, dilo con naturalidad y podrás usar su contenido en el siguiente mensaje:\n" +
      selection.indexEntries.map(entry => `- ${entry.name}: ${entry.description}`).join("\n")
    );
  }
  return parts.join("\n\n");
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
