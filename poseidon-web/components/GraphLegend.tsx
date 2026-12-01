// Explains the graph's visual encoding. Every color has a text label next to
// it, so the legend does not rely on color alone.

const RISK_TIERS = [
  { label: "High", swatch: "bg-risk-high" },
  { label: "Medium", swatch: "bg-risk-med" },
  { label: "Low", swatch: "bg-risk-low" },
] as const;

export default function GraphLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border px-4 py-3 text-xs text-muted">
      <div className="flex items-center gap-2">
        <span>Size = total awarded value</span>
        <span
          aria-hidden
          className="inline-block size-2 rounded-full border border-muted"
        />
        <span
          aria-hidden
          className="inline-block size-4 rounded-full border border-muted"
        />
      </div>

      <div className="flex items-center gap-3">
        <span>Color = recompete risk</span>
        {RISK_TIERS.map((tier) => (
          <span key={tier.label} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={`inline-block size-2.5 rounded-full ${tier.swatch}`}
            />
            <span className="text-text">{tier.label}</span>
          </span>
        ))}
      </div>

      <div className="flex items-center gap-1.5">
        <span
          aria-hidden
          className="inline-block size-2.5 bg-agency"
        />
        <span>Square = agency</span>
      </div>

      <div className="flex items-center gap-2">
        <span>Line width = awarded value</span>
        <span aria-hidden className="inline-block h-px w-6 bg-agency" />
        <span aria-hidden className="inline-block h-1 w-6 bg-agency" />
      </div>

      <p className="lg:ml-auto">
        Scroll to zoom · drag to pan · drag a node to pin it, double-click to release
      </p>
    </div>
  );
}
