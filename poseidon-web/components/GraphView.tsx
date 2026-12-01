"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import {
  DEFAULT_LIMIT,
  LIMIT_OPTIONS,
  fetchGraph,
  type AgencyNode,
  type CompanyNode,
  type GraphData,
} from "@/lib/api";
import { formatUsd } from "@/lib/format";
import GraphLegend from "@/components/GraphLegend";

// Encoding: company radius ~ total_value, company color ~ recompete tier,
// agencies are small squares, edge width ~ awarded value.
// No graph interaction yet; that comes in the next step.

type SimCompany = CompanyNode & d3.SimulationNodeDatum;
type SimAgency = AgencyNode & d3.SimulationNodeDatum;
type SimNode = SimCompany | SimAgency;
type SimLink = d3.SimulationLinkDatum<SimNode> & { value: number };

const WIDTH = 960;
const HEIGHT = 600;
const REQUEST_TIMEOUT_MS = 60_000; // larger graphs and Lambda cold starts are slow

const COMPANY_RADIUS: [number, number] = [6, 26]; // px, smallest to largest
const AGENCY_HALF_SIDE = 5; // agencies are 10px squares
const EDGE_WIDTH: [number, number] = [0.75, 6]; // px
const LABELED_COMPANIES = 12; // only the biggest get a permanent label

function companyFill(company: CompanyNode): string {
  if (company.recompete_label === "HIGH") return "var(--color-risk-high)";
  if (company.recompete_label === "MEDIUM") return "var(--color-risk-med)";
  if (company.recompete_label === "LOW") return "var(--color-risk-low)";
  return "var(--color-muted)"; // unknown label
}

function companyTooltip(c: CompanyNode): string {
  return [
    c.id,
    `Total awarded: ${formatUsd(c.total_value)}`,
    `Customer concentration (HHI): ${c.hhi.toFixed(2)} · ${c.hhi_label}`,
    `Recompete risk: ${c.recompete_risk.toFixed(3)} · ${c.recompete_label}`,
  ].join("\n");
}

function shortName(name: string): string {
  return name.length > 24 ? `${name.slice(0, 23)}…` : name;
}

type Props = {
  // Top companies fetched on the server. Null if that fetch failed, in which
  // case this component fetches them itself.
  initialData: GraphData | null;
};

export default function GraphView({ initialData }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);

  const [data, setData] = useState<GraphData | null>(initialData);
  const [shownLimit, setShownLimit] = useState<number>(DEFAULT_LIMIT);
  const [loadingLimit, setLoadingLimit] = useState<number | null>(
    initialData ? null : DEFAULT_LIMIT,
  );
  const [error, setError] = useState<{ limit: number; message: string } | null>(
    null,
  );

  const cache = useRef(new Map<number, GraphData>());
  const inFlight = useRef<AbortController | null>(null);

  // Show `limit` companies. Switching back to a size we already have is
  // instant; otherwise fetch it while the current graph stays on screen.
  const load = useCallback((limit: number) => {
    const cached = cache.current.get(limit);
    if (cached) {
      setData(cached);
      setShownLimit(limit);
      setError(null);
      return;
    }

    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    setLoadingLimit(limit);
    setError(null);

    fetchGraph(limit, { signal: controller.signal })
      .then((result) => {
        cache.current.set(limit, result);
        setData(result);
        setShownLimit(limit);
      })
      .catch((e: unknown) => {
        if (inFlight.current !== controller) return; // superseded or unmounted
        setError({
          limit,
          message: timedOut
            ? "The request timed out."
            : e instanceof Error
              ? e.message
              : "Failed to load graph",
        });
      })
      .finally(() => {
        clearTimeout(timer);
        if (inFlight.current === controller) {
          inFlight.current = null;
          setLoadingLimit(null);
        }
      });
  }, []);

  // On mount: remember the server-fetched data, or fetch it if the server failed.
  useEffect(() => {
    if (initialData) cache.current.set(DEFAULT_LIMIT, initialData);
    else load(DEFAULT_LIMIT);
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [initialData, load]);

  // Draw. React owns the <svg>; D3 draws inside it.
  useEffect(() => {
    if (!data || !svgRef.current) return;

    // D3 mutates the objects it is given, so work on copies.
    const nodes: SimNode[] = data.nodes.map((n) => ({ ...n }));
    const ids = new Set(nodes.map((n) => n.id));
    // d3.forceLink throws if an edge points at a node that doesn't exist.
    const links: SimLink[] = data.edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => ({ source: e.source, target: e.target, value: e.value }));

    const companyNodes = nodes.filter(
      (n): n is SimCompany => n.type === "company",
    );
    const agencyNodes = nodes.filter(
      (n): n is SimAgency => n.type === "agency",
    );

    // Square-root scales: area (not width) tracks value, and the huge range
    // between the biggest and smallest company stays readable.
    const radius = d3
      .scaleSqrt()
      .domain(d3.extent(companyNodes, (c) => c.total_value) as [number, number])
      .range(COMPANY_RADIUS);
    const edgeWidth = d3
      .scaleSqrt()
      .domain(d3.extent(links, (l) => l.value) as [number, number])
      .range(EDGE_WIDTH);
    const nodeRadius = (n: SimNode) =>
      n.type === "company" ? radius(n.total_value) : AGENCY_HALF_SIDE;

    const labeled = new Set(
      [...companyNodes]
        .sort((a, b) => b.total_value - a.total_value)
        .slice(0, LABELED_COMPANIES)
        .map((c) => c.id),
    );

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const linkSel = svg
      .append("g")
      .attr("stroke", "var(--color-agency)")
      .attr("stroke-opacity", 0.5)
      .selectAll<SVGLineElement, SimLink>("line")
      .data(links)
      .join("line")
      .attr("stroke-width", (d) => edgeWidth(d.value));

    const agencySel = svg
      .append("g")
      .attr("fill", "var(--color-agency)")
      .selectAll<SVGRectElement, SimAgency>("rect")
      .data(agencyNodes)
      .join("rect")
      .attr("width", AGENCY_HALF_SIDE * 2)
      .attr("height", AGENCY_HALF_SIDE * 2);
    agencySel.append("title").text((d) => d.id);

    const companySel = svg
      .append("g")
      .selectAll<SVGCircleElement, SimCompany>("circle")
      .data(companyNodes)
      .join("circle")
      .attr("r", (d) => radius(d.total_value))
      .attr("fill", companyFill)
      .attr("stroke", "var(--color-bg)")
      .attr("stroke-width", 1.5);
    companySel.append("title").text(companyTooltip);

    const labelSel = svg
      .append("g")
      .attr("fill", "var(--color-muted)")
      .attr("font-size", 10)
      .selectAll<SVGTextElement, SimCompany>("text")
      .data(companyNodes.filter((c) => labeled.has(c.id)))
      .join("text")
      .attr("dx", (d) => radius(d.total_value) + 4)
      .attr("dy", 3)
      .text((d) => shortName(d.id));

    const simulation = d3
      .forceSimulation<SimNode>(nodes)
      .force(
        "link",
        d3.forceLink<SimNode, SimLink>(links).id((d) => d.id).distance(90),
      )
      .force("charge", d3.forceManyBody().strength(-220))
      .force("center", d3.forceCenter(WIDTH / 2, HEIGHT / 2))
      // Gentle pull toward the middle, so groups with no link to the main
      // cluster don't drift out of the drawing area.
      .force("x", d3.forceX(WIDTH / 2).strength(0.06))
      .force("y", d3.forceY(HEIGHT / 2).strength(0.1))
      .force("collide", d3.forceCollide<SimNode>((d) => nodeRadius(d) + 3));

    simulation.on("tick", () => {
      // After forceLink resolves ids, source/target are node objects.
      linkSel
        .attr("x1", (d) => (d.source as SimNode).x ?? 0)
        .attr("y1", (d) => (d.source as SimNode).y ?? 0)
        .attr("x2", (d) => (d.target as SimNode).x ?? 0)
        .attr("y2", (d) => (d.target as SimNode).y ?? 0);
      agencySel
        .attr("x", (d) => (d.x ?? 0) - AGENCY_HALF_SIDE)
        .attr("y", (d) => (d.y ?? 0) - AGENCY_HALF_SIDE);
      companySel.attr("cx", (d) => d.x ?? 0).attr("cy", (d) => d.y ?? 0);
      labelSel.attr("x", (d) => d.x ?? 0).attr("y", (d) => d.y ?? 0);
    });

    return () => {
      simulation.stop();
    };
  }, [data]);

  const companies = data?.nodes.filter((n) => n.type === "company").length ?? 0;
  const agencies = data ? data.nodes.length - companies : 0;
  const busy = loadingLimit !== null;

  return (
    <section
      aria-labelledby="graph-heading"
      className="overflow-hidden rounded-sm border border-border bg-surface"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 id="graph-heading" className="text-sm font-semibold">
            Contract network
          </h2>
          <p className="font-mono text-xs text-muted">
            {data
              ? `${companies} companies · ${agencies} agencies · ${data.edges.length} edges`
              : "\u00a0"}
          </p>
        </div>
        <div
          role="group"
          aria-label="Number of companies shown"
          className="flex items-center gap-2"
        >
          <span className="text-xs uppercase tracking-wide text-muted">
            Top
          </span>
          {LIMIT_OPTIONS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={data !== null && shownLimit === n}
              disabled={busy}
              onClick={() => load(n)}
              className={`rounded-sm border px-3 py-1 font-mono text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                data !== null && shownLimit === n
                  ? "border-accent bg-surface-2 text-text"
                  : "border-border text-muted hover:text-text"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </header>

      {busy && (
        <p
          role="status"
          className="flex items-center gap-2 border-b border-border px-4 py-2 text-sm text-muted"
        >
          <span
            aria-hidden
            className="inline-block size-3 shrink-0 animate-spin rounded-full border-2 border-border border-t-accent"
          />
          Loading the top {loadingLimit} companies… this can take 10–20
          seconds.
          {data && " The current graph stays visible."}
        </p>
      )}

      {error && !busy && (
        <p
          role="alert"
          className="border-b border-border px-4 py-2 text-sm text-risk-high"
        >
          Could not load the top {error.limit}: {error.message}{" "}
          <button
            type="button"
            onClick={() => load(error.limit)}
            className="underline"
          >
            Retry
          </button>
        </p>
      )}

      {data ? (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="block h-auto w-full"
          role="img"
          aria-label="Network graph of companies and the agencies that award them contracts"
        />
      ) : (
        // Same shape as the graph, so the page doesn't jump when data arrives.
        <div
          className="w-full"
          style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
        />
      )}

      {data && <GraphLegend />}
    </section>
  );
}
