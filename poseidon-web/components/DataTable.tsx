"use client";

import { useMemo, useState } from "react";
import type { CompanyNode, GraphData } from "@/lib/api";
import { formatUsd } from "@/lib/format";
import RiskBadge from "@/components/RiskBadge";

type Props = {
  data: GraphData;
  selectedId: string | null;
  // Selecting a company here selects it in the graph and the inspector too.
  onSelect: (id: string) => void;
};

type SortKey = "name" | "total" | "hhi" | "recompete";
type SortDir = "asc" | "desc";

type Row = CompanyNode & {
  topAgency: { name: string; pct: number } | null;
};

const COMPARE: Record<SortKey, (a: Row, b: Row) => number> = {
  name: (a, b) => a.id.localeCompare(b.id),
  total: (a, b) => a.total_value - b.total_value,
  hhi: (a, b) => a.hhi - b.hhi,
  recompete: (a, b) => a.recompete_risk - b.recompete_risk,
};

// Text sorts A to Z first; numbers sort biggest first.
const FIRST_DIRECTION: Record<SortKey, SortDir> = {
  name: "asc",
  total: "desc",
  hhi: "desc",
  recompete: "desc",
};

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: "name", label: "Company", numeric: false },
  { key: "total", label: "Total awarded", numeric: true },
  { key: "hhi", label: "Concentration (HHI)", numeric: true },
  { key: "recompete", label: "Recompete risk", numeric: true },
];

function buildRows(data: GraphData): Row[] {
  // The agency that pays each company the most.
  const topAgency = new Map<string, { name: string; value: number; pct: number }>();
  for (const e of data.edges) {
    const best = topAgency.get(e.source);
    if (!best || e.value > best.value) {
      topAgency.set(e.source, { name: e.target, value: e.value, pct: e.pct });
    }
  }
  return data.nodes
    .filter((n): n is CompanyNode => n.type === "company")
    .map((c) => {
      const top = topAgency.get(c.id);
      return { ...c, topAgency: top ? { name: top.name, pct: top.pct } : null };
    });
}

export default function DataTable({ data, selectedId, onSelect }: Props) {
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: "total",
    dir: "desc",
  });

  const rows = useMemo(() => buildRows(data), [data]);
  const sorted = useMemo(() => {
    const compare = COMPARE[sort.key];
    const sign = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => sign * compare(a, b));
  }, [rows, sort]);

  const toggleSort = (key: SortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: FIRST_DIRECTION[key] },
    );

  return (
    <div className="max-h-[36rem] overflow-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          Companies with their total awarded value and risk indicators. Choose a
          column heading to sort. Choose a company name to see its details.
        </caption>
        <thead>
          <tr className="sticky top-0 z-10 bg-surface text-xs uppercase tracking-wide text-muted shadow-[0_1px_0_var(--color-border)]">
            {COLUMNS.map((col) => {
              const active = sort.key === col.key;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={
                    active
                      ? sort.dir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className={`px-4 py-2 font-medium ${col.numeric ? "text-right" : "text-left"}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(col.key)}
                    className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-text"
                  >
                    {col.label}
                    <span aria-hidden className={active ? "text-text" : "opacity-30"}>
                      {active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                </th>
              );
            })}
            <th scope="col" className="px-4 py-2 text-left font-medium">
              Top agency
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const selected = row.id === selectedId;
            return (
              <tr
                key={row.id}
                aria-current={selected ? "true" : undefined}
                onClick={() => onSelect(row.id)}
                className={`cursor-pointer border-t border-border hover:bg-surface-2 ${
                  selected ? "bg-surface-2 shadow-[inset_3px_0_0_var(--color-accent)]" : ""
                }`}
              >
                <th scope="row" className="max-w-64 px-4 py-2 text-left font-normal">
                  <button
                    type="button"
                    onClick={() => onSelect(row.id)}
                    title={row.id}
                    className="block max-w-full truncate text-left hover:underline"
                  >
                    {row.id}
                  </button>
                </th>
                <td className="px-4 py-2 text-right font-mono">
                  {formatUsd(row.total_value)}
                </td>
                <td className="px-4 py-2">
                  <span className="flex items-center justify-end gap-2">
                    <span className="font-mono">{row.hhi.toFixed(3)}</span>
                    <RiskBadge label={row.hhi_label} />
                  </span>
                </td>
                <td className="px-4 py-2">
                  <span className="flex items-center justify-end gap-2">
                    <span className="font-mono">
                      {row.recompete_risk.toFixed(3)}
                    </span>
                    <RiskBadge label={row.recompete_label} />
                  </span>
                </td>
                <td className="max-w-64 px-4 py-2 text-muted">
                  {row.topAgency ? (
                    // The name shortens if it must; the percentage never does.
                    <span className="flex gap-1" title={row.topAgency.name}>
                      <span className="truncate">{row.topAgency.name}</span>
                      <span className="shrink-0">
                        · {row.topAgency.pct.toFixed(0)}%
                      </span>
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
