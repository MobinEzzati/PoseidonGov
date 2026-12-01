import type { CompanyNode, GraphEdge, GraphNode } from "@/lib/api";
import { formatUsd } from "@/lib/format";

type Props = {
  // The selected node, or null when nothing is selected.
  node: GraphNode | null;
  // The edges that touch the selected node.
  edges: GraphEdge[];
  // Selecting a row selects that node in the graph.
  onSelect: (id: string) => void;
};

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

function Badge({ label }: { label: string }) {
  return (
    <span
      className={`rounded-sm px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${BADGE_CLASS[riskTone(label)]}`}
    >
      {label}
    </span>
  );
}

function Metric({
  title,
  value,
  badge,
  help,
}: {
  title: string;
  value: string;
  badge: string;
  help: string;
}) {
  return (
    <div className="border-t border-border py-3">
      <div className="text-xs uppercase tracking-wide text-muted">{title}</div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="font-mono text-xl">{value}</span>
        <Badge label={badge} />
      </div>
      <p className="mt-1 text-xs text-muted">{help}</p>
    </div>
  );
}

type Row = { id: string; value: number; pct: number };

function BreakdownList({
  title,
  rows,
  onSelect,
}: {
  title: string;
  rows: Row[];
  onSelect: (id: string) => void;
}) {
  return (
    <div className="border-t border-border pt-3">
      <h3 className="mb-1 text-xs uppercase tracking-wide text-muted">
        {title}
      </h3>
      <ul className="-mx-2">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => onSelect(row.id)}
              title={row.id}
              className="block w-full rounded-sm px-2 py-1.5 text-left hover:bg-surface-2"
            >
              <span className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate text-text">{row.id}</span>
                <span className="shrink-0 font-mono text-muted">
                  {row.pct.toFixed(1)}% · {formatUsd(row.value)}
                </span>
              </span>
              <span className="mt-1 block h-1.5 rounded-sm bg-border">
                <span
                  className="block h-full rounded-sm bg-agency"
                  style={{ width: `${Math.min(100, Math.max(0, row.pct))}%` }}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tag({ children }: { children: string }) {
  return (
    <span className="rounded-sm border border-border px-1.5 py-0.5 text-xs uppercase tracking-wide text-muted">
      {children}
    </span>
  );
}

function CompanyDetails({
  company,
  edges,
  onSelect,
}: {
  company: CompanyNode;
  edges: GraphEdge[];
  onSelect: (id: string) => void;
}) {
  const rows: Row[] = edges
    .filter((e) => e.source === company.id)
    .map((e) => ({ id: e.target, value: e.value, pct: e.pct }))
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <Tag>Company</Tag>
      <h2 className="mt-2 break-words text-base font-semibold leading-snug">
        {company.id}
      </h2>
      <div className="mt-3">
        <div className="text-xs uppercase tracking-wide text-muted">
          Total awarded
        </div>
        <div className="font-mono text-2xl">{formatUsd(company.total_value)}</div>
      </div>
      <div className="mt-3">
        <Metric
          title="Customer concentration (HHI)"
          value={company.hhi.toFixed(3)}
          badge={company.hhi_label}
          help="Closer to 1 means revenue depends on fewer agencies."
        />
        <Metric
          title="Recompete risk"
          value={company.recompete_risk.toFixed(3)}
          badge={company.recompete_label}
          help="Higher is riskier. A relative ranking, not a probability."
        />
      </div>
      <BreakdownList title="Revenue by agency" rows={rows} onSelect={onSelect} />
    </>
  );
}

function AgencyDetails({
  agency,
  edges,
  onSelect,
}: {
  agency: string;
  edges: GraphEdge[];
  onSelect: (id: string) => void;
}) {
  const own = edges.filter((e) => e.target === agency);
  const total = own.reduce((sum, e) => sum + e.value, 0);
  const rows: Row[] = own
    .map((e) => ({
      id: e.source,
      value: e.value,
      pct: total > 0 ? (e.value / total) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <Tag>Agency</Tag>
      <h2 className="mt-2 break-words text-base font-semibold leading-snug">
        {agency}
      </h2>
      <div className="mt-3">
        <div className="text-xs uppercase tracking-wide text-muted">
          Awarded to the {rows.length} companies shown
        </div>
        <div className="font-mono text-2xl">{formatUsd(total)}</div>
      </div>
      <div className="mt-3">
        <BreakdownList
          title="Share of that, by company"
          rows={rows}
          onSelect={onSelect}
        />
      </div>
    </>
  );
}

export default function Inspector({ node, edges, onSelect }: Props) {
  return (
    <aside
      aria-label="Details of the selected node"
      className="relative min-h-64 rounded-sm border border-border bg-surface"
    >
      {/* On wide screens the content scrolls inside a box as tall as the graph,
          so a long list never stretches the page. */}
      <div className="p-4 lg:absolute lg:inset-0 lg:overflow-y-auto">
        {node === null ? (
          <p className="text-sm text-muted">
            Select a company or agency to see its details.
          </p>
        ) : node.type === "company" ? (
          <CompanyDetails company={node} edges={edges} onSelect={onSelect} />
        ) : (
          <AgencyDetails agency={node.id} edges={edges} onSelect={onSelect} />
        )}
      </div>
    </aside>
  );
}
