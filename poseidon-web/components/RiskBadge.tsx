type Tone = "high" | "med" | "low" | "neutral";

// The API uses different words for the same three levels: recompete risk says
// HIGH / MEDIUM / LOW, and customer concentration says HIGH RISK / MODERATE /
// HEALTHY.
function riskTone(label: string): Tone {
  const l = label.toUpperCase();
  if (l === "HIGH" || l === "HIGH RISK") return "high";
  if (l === "MEDIUM" || l === "MODERATE") return "med";
  if (l === "LOW" || l === "HEALTHY") return "low";
  return "neutral";
}

// A tinted background with colored text. The label is always written out, so
// color is never the only signal.
const BADGE_CLASS: Record<Tone, string> = {
  high: "bg-risk-high/15 text-risk-high",
  med: "bg-risk-med/15 text-risk-med",
  low: "bg-risk-low/15 text-risk-low",
  neutral: "bg-surface-2 text-muted",
};

export default function RiskBadge({ label }: { label: string }) {
  return (
    <span
      className={`whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${BADGE_CLASS[riskTone(label)]}`}
    >
      {label}
    </span>
  );
}
