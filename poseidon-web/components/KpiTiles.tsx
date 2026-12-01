import type { CompanyNode, GraphData } from "@/lib/api";
import { formatUsd } from "@/lib/format";

type Props = {
  // The graph currently on screen; null while it is still loading.
  data: GraphData | null;
  className?: string;
};

type Tile = {
  label: string;
  value: string;
  detail: string;
  // The risk tiles carry a dot next to the label, alongside the text.
  riskDot?: boolean;
};

// Shown (with dashes for values) before the data arrives, so the row keeps its
// height and the page doesn't jump.
const PLACEHOLDER: Tile[] = [
  { label: "Companies shown", value: "—", detail: " " },
  { label: "Total awarded", value: "—", detail: " " },
  { label: "High recompete risk", value: "—", detail: " ", riskDot: true },
  {
    label: "High customer concentration",
    value: "—",
    detail: " ",
    riskDot: true,
  },
];

// Counts and sums over the companies on screen. No averages: an average HHI
// would depend on how companies are weighted.
function buildTiles(data: GraphData): Tile[] {
  const companies = data.nodes.filter(
    (n): n is CompanyNode => n.type === "company",
  );
  const count = companies.length;
  const totalAwarded = companies.reduce((sum, c) => sum + c.total_value, 0);
  const highRecompete = companies.filter(
    (c) => c.recompete_label.toUpperCase() === "HIGH",
  ).length;
  const highConcentration = companies.filter(
    (c) => c.hhi_label.toUpperCase() === "HIGH RISK",
  ).length;

  return [
    {
      label: "Companies shown",
      value: String(count),
      detail: "top by total awarded",
    },
    {
      label: "Total awarded",
      value: formatUsd(totalAwarded),
      detail: "across the companies shown",
    },
    {
      label: "High recompete risk",
      value: String(highRecompete),
      detail: `of ${count} companies`,
      riskDot: true,
    },
    {
      label: "High customer concentration",
      value: String(highConcentration),
      detail: `of ${count} companies`,
      riskDot: true,
    },
  ];
}

export default function KpiTiles({ data, className = "" }: Props) {
  const tiles = data ? buildTiles(data) : PLACEHOLDER;

  return (
    <ul
      aria-label="Summary of the companies shown"
      className={`grid grid-cols-2 gap-4 lg:grid-cols-4 ${className}`}
    >
      {tiles.map((tile) => (
        <li
          key={tile.label}
          className="rounded-sm border border-border bg-surface px-4 py-3"
        >
          <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
            {tile.riskDot && (
              <span
                aria-hidden
                className="inline-block size-2 shrink-0 rounded-full bg-risk-high"
              />
            )}
            {tile.label}
          </div>
          <div className="mt-1 font-mono text-2xl">{tile.value}</div>
          <div className="text-xs text-muted">{tile.detail}</div>
        </li>
      ))}
    </ul>
  );
}
