// Helpers for showing the AI memo's text, which arrives as plain strings with a
// little markdown in them ("- " bullets and **bold**).

// One list item per non-empty line, with any bullet marker removed.
export function parseBullets(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim().replace(/^([-*•]|\d+[.)])\s+/, "").trim())
    .filter((line) => line.length > 0);
}

export type TextPart = { text: string; bold: boolean };

// Splits "**Debt:** high" into a bold part and a plain part. An unmatched "**"
// stays as written rather than swallowing the rest of the text.
export function splitBold(text: string): TextPart[] {
  return text
    .split(/\*\*(.+?)\*\*/)
    .map((part, i) => ({ text: part, bold: i % 2 === 1 }))
    .filter((part) => part.text.length > 0);
}

export type Verdict = "PROCEED" | "PROCEED WITH CAUTION" | "PASS";

// The model is asked to start its recommendation with PASS or PROCEED, then
// give a reason. It sometimes writes "PROCEED WITH CAUTION". Returns null for
// the verdict when the text starts with anything else, so the reason is still
// shown in full.
export function parseRecommendation(text: string): {
  verdict: Verdict | null;
  reason: string;
} {
  const trimmed = text.trim();
  const match = trimmed.match(/^\**\s*(PROCEED WITH CAUTION|PROCEED|PASS)\b\**/i);
  if (!match) return { verdict: null, reason: trimmed };

  const verdict = match[1].toUpperCase() as Verdict;
  // Drop the separator after the verdict: "PASS — reason" or "PASS: reason".
  const reason = trimmed
    .slice(match[0].length)
    .replace(/^[\s:—–-]+/, "")
    .trim();
  return { verdict, reason };
}
