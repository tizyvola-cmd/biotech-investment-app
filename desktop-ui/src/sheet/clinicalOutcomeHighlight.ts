/**
 * Spot efficacy / trial-outcome sentences in paper digests and color them
 * green (success) or red (failure) in the UI.
 */

export type OutcomePolarity = "positive" | "negative" | "neutral";

export type OutcomeSpan = {
  text: string;
  polarity: OutcomePolarity;
};

const NEGATIVE_RE =
  /\b(?:did not (?:improve|meet|achieve|demonstrate|show|reach|reduce|prolong)|failed to|no (?:statistically )?(?:significant )?(?:improvement|benefit|difference|effect)|not (?:statistically )?(?:superior|significant)|missed (?:the )?primary|primary endpoint (?:was )?not met|inferior to|worse than|discontinued for futility|increased (?:the )?risk|non (?:ha|hanno) migliorato|non (?:ha|hanno) raggiunto|fallit[oa]|endpoint primario non (?:raggiunto|soddisfatto)|senza (?:miglioramento|beneficio) significativo)\b/i;

const POSITIVE_RE =
  /\b(?:significantly (?:improved|reduced|prolonged|increased)|met (?:the )?primary|achieved (?:the )?primary|superior to|demonstrated (?:significant )?efficacy|statistically significant (?:improvement|benefit|reduction|increase)|primary endpoint (?:was )?met|reduced (?:the )?risk of|prolonged (?:overall )?survival|improved (?:exercise duration|progression[- ]free|overall survival|PFS|OS)|ha raggiunto l['’]?endpoint primario|miglioramento significativo|superiore (?:a|al|alla)|efficacia dimostrata)\b/i;

export function outcomePolarityOfSentence(sentence: string): OutcomePolarity {
  const s = String(sentence || "").trim();
  if (!s) return "neutral";
  // Failure beats success when both fire (e.g. "improved X but did not meet primary").
  if (NEGATIVE_RE.test(s)) return "negative";
  if (POSITIVE_RE.test(s)) return "positive";
  return "neutral";
}

/** Split on sentence boundaries; keep the trailing punctuation on each piece. */
export function splitOutcomeSentences(text: string): string[] {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return [];
  const parts = raw.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
  if (!parts) return [raw];
  return parts.map((p) => p.trim()).filter(Boolean);
}

export function annotateClinicalOutcomeText(text: string): OutcomeSpan[] {
  const sentences = splitOutcomeSentences(text);
  if (!sentences.length) return [{ text: String(text || ""), polarity: "neutral" }];
  return sentences.map((sentence) => ({
    text: sentence,
    polarity: outcomePolarityOfSentence(sentence),
  }));
}
