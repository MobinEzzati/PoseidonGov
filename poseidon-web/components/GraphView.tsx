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
import DataTable from "@/components/DataTable";
import GraphLegend from "@/components/GraphLegend";
import Inspector from "@/components/Inspector";
import KpiTiles from "@/components/KpiTiles";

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
const LABEL_FONT_PX = 10;
const DIMMED_OPACITY = 0.12; // everything outside the hovered node's neighborhood
const ZOOM_EXTENT: [number, number] = [0.4, 6];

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

// Dragging a node pins it where you drop it (fx/fy stay set).
// Double-clicking a node releases it again.
function makeDrag<E extends Element, N extends SimNode>(
  simulation: d3.Simulation<SimNode, SimLink>,
) {
  return d3
    .drag<E, N>()
    .on("start", (event: d3.D3DragEvent<E, N, N>, d) => {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      d.fx = d.x;
      d.fy = d.y;
    })
    .on("drag", (event: d3.D3DragEvent<E, N, N>, d) => {
      d.fx = event.x;
      d.fy = event.y;
    })
    .on("end", (event: d3.D3DragEvent<E, N, N>) => {
      if (!event.active) simulation.alphaTarget(0);
    });
}

type Props = {
  // Top companies fetched on the server. Null if that fetch failed, in which
  // case this component fetches them itself.
  initialData: GraphData | null;
};

export default function GraphView({ initialData }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  // Lets React tell the D3 code to restyle when the selection changes.
  const restyleRef = useRef<(() => void) | null>(null);

  const [data, setData] = useState<GraphData | null>(initialData);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The graph stays mounted (just hidden) while the table is shown, so zoom,
  // pinned nodes and the layout are still there when you switch back.
  const [view, setView] = useState<"graph" | "table">("graph");
  // The D3 event handlers are created once per graph, so they read the
  // selection from a ref that always holds the latest value.
  const selectedRef = useRef<string | null>(null);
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
      setSelectedId(null);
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
        setSelectedId(null);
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

  // Draw. React owns the <svg>; D3 draws inside it. This runs only when the
  // data changes: hover and zoom change styles and transforms directly, so
  // they never re-render React or restart the layout.
  useEffect(() => {
    if (!data || !svgRef.current) return;

    // D3 mutates the objects it is given, so work on copies.
    const nodes: SimNode[] = data.nodes.map((n) => ({ ...n }));
    const ids = new Set(nodes.map((n) => n.id));
    // d3.forceLink throws if an edge points at a node that doesn't exist.
    const validEdges = data.edges.filter(
      (e) => ids.has(e.source) && ids.has(e.target),
    );
    const links: SimLink[] = validEdges.map((e) => ({
      source: e.source,
      target: e.target,
      value: e.value,
    }));

    // Who is connected to whom, for hover highlighting.
    const neighbors = new Map<string, Set<string>>();
    for (const e of validEdges) {
      if (!neighbors.has(e.source)) neighbors.set(e.source, new Set());
      if (!neighbors.has(e.target)) neighbors.set(e.target, new Set());
      neighbors.get(e.source)!.add(e.target);
      neighbors.get(e.target)!.add(e.source);
    }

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

    const alwaysLabeled = new Set(
      [...companyNodes]
        .sort((a, b) => b.total_value - a.total_value)
        .slice(0, LABELED_COMPANIES)
        .map((c) => c.id),
    );

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();
    // Everything lives in one group, which is what zooming and panning move.
    const viewport = svg.append("g");

    const linkSel = viewport
      .append("g")
      .attr("stroke", "var(--color-agency)")
      .selectAll<SVGLineElement, SimLink>("line")
      .data(links)
      .join("line")
      .attr("stroke-width", (d) => edgeWidth(d.value));

    const agencySel = viewport
      .append("g")
      .attr("fill", "var(--color-agency)")
      .selectAll<SVGRectElement, SimAgency>("rect")
      .data(agencyNodes)
      .join("rect")
      .attr("width", AGENCY_HALF_SIDE * 2)
      .attr("height", AGENCY_HALF_SIDE * 2);
    agencySel.append("title").text((d) => d.id);

    const companySel = viewport
      .append("g")
      .selectAll<SVGCircleElement, SimCompany>("circle")
      .data(companyNodes)
      .join("circle")
      .attr("r", (d) => radius(d.total_value))
      .attr("fill", companyFill)
      .attr("stroke", "var(--color-bg)")
      .attr("stroke-width", 1.5);
    companySel.append("title").text(companyTooltip);

    // Every node has a label; most are hidden until their neighborhood is hovered.
    const labelSel = viewport
      .append("g")
      .attr("fill", "var(--color-muted)")
      .attr("font-size", LABEL_FONT_PX)
      .attr("pointer-events", "none")
      .selectAll<SVGTextElement, SimNode>("text")
      .data(nodes)
      .join("text")
      .attr("dx", (d) => nodeRadius(d) + 4)
      .attr("dy", 3)
      .text((d) => shortName(d.id));

    // What is emphasized: the hovered node if any, otherwise the selected one.
    let hoveredId: string | null = null;
    const selectedNow = () =>
      selectedRef.current && ids.has(selectedRef.current)
        ? selectedRef.current
        : null;

    // Restyle only; never touches the layout or React state.
    const restyle = () => {
      const selected = selectedNow();
      const activeId = hoveredId ?? selected;
      const near = activeId ? (neighbors.get(activeId) ?? new Set<string>()) : null;
      const isNear = (id: string) =>
        activeId === null || id === activeId || near!.has(id);

      companySel
        .attr("opacity", (d) => (isNear(d.id) ? 1 : DIMMED_OPACITY))
        .attr("stroke", (d) =>
          d.id === selected ? "var(--color-accent)" : "var(--color-bg)",
        )
        .attr("stroke-width", (d) => (d.id === selected ? 3 : 1.5));
      agencySel
        .attr("opacity", (d) => (isNear(d.id) ? 1 : DIMMED_OPACITY))
        .attr("stroke", (d) => (d.id === selected ? "var(--color-accent)" : "none"))
        .attr("stroke-width", 2.5);
      linkSel.attr("stroke-opacity", (l) => {
        if (activeId === null) return 0.5;
        const touches =
          (l.source as SimNode).id === activeId ||
          (l.target as SimNode).id === activeId;
        return touches ? 0.9 : 0.05;
      });
      labelSel.attr("opacity", (d) => {
        if (activeId === null) return alwaysLabeled.has(d.id) ? 1 : 0;
        return isNear(d.id) ? 1 : 0;
      });
    };
    restyleRef.current = restyle;
    restyle();

    const hover = (id: string | null) => {
      hoveredId = id;
      restyle();
    };
    companySel
      .on("mouseenter", (_event, d) => hover(d.id))
      .on("mouseleave", () => hover(null));
    agencySel
      .on("mouseenter", (_event, d) => hover(d.id))
      .on("mouseleave", () => hover(null));
    svg.on("mouseleave", () => hover(null));

    // Click a node to select it; click the empty background to clear.
    // (d3-drag and d3-zoom swallow the click that ends a drag or a pan.)
    companySel.on("click", (event: MouseEvent, d) => {
      event.stopPropagation();
      setSelectedId(d.id);
    });
    agencySel.on("click", (event: MouseEvent, d) => {
      event.stopPropagation();
      setSelectedId(d.id);
    });
    svg.on("click", () => setSelectedId(null));

    // Zoom with the wheel or a pinch, pan by dragging the background.
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent(ZOOM_EXTENT)
      .on("zoom", (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        viewport.attr("transform", event.transform.toString());
        // Keep labels the same size on screen however far we zoom in.
        labelSel.attr("font-size", LABEL_FONT_PX / event.transform.k);
      });
    svg.call(zoom).on("dblclick.zoom", null);
    // A rebuilt graph starts from the default view. (The svg element remembers
    // its last transform, which would no longer match the new viewport group.)
    svg.call(zoom.transform, d3.zoomIdentity);
    resetViewRef.current = () =>
      svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity);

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

    companySel.call(makeDrag<SVGCircleElement, SimCompany>(simulation));
    agencySel.call(makeDrag<SVGRectElement, SimAgency>(simulation));
    const release = (_event: MouseEvent, d: SimNode) => {
      d.fx = null;
      d.fy = null;
      simulation.alpha(0.3).restart();
    };
    companySel.on("dblclick", release);
    agencySel.on("dblclick", release);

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
      svg.interrupt();
      svg.on(".zoom", null).on("mouseleave", null).on("click", null);
      resetViewRef.current = null;
      restyleRef.current = null;
    };
  }, [data]);

  // Selection changed: update the ring and highlight (no redraw).
  useEffect(() => {
    selectedRef.current = selectedId;
    restyleRef.current?.();
  }, [selectedId]);

  // Escape clears the selection.
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  const companies = data?.nodes.filter((n) => n.type === "company").length ?? 0;
  const agencies = data ? data.nodes.length - companies : 0;
  const busy = loadingLimit !== null;

  // What the inspector shows: the selected node and the edges that touch it.
  const selectedNode =
    data && selectedId
      ? (data.nodes.find((n) => n.id === selectedId) ?? null)
      : null;
  const selectedEdges =
    data && selectedId
      ? data.edges.filter((e) => e.source === selectedId || e.target === selectedId)
      : [];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <KpiTiles data={data} className="lg:col-span-2" />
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
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="group" aria-label="View" className="flex items-center gap-1">
              {(["graph", "table"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={`rounded-sm border px-3 py-1 text-sm capitalize ${
                    view === v
                      ? "border-accent bg-surface-2 text-text"
                      : "border-border text-muted hover:text-text"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            {view === "graph" && (
              <button
                type="button"
                disabled={!data}
                onClick={() => resetViewRef.current?.()}
                className="rounded-sm border border-border px-3 py-1 text-sm text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
              >
                Reset view
              </button>
            )}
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
          </div>
        </header>

        {data && (
          <div
            aria-live="polite"
            className="flex h-10 items-center gap-2 border-b border-border px-4 text-xs text-muted"
          >
            {selectedId ? (
              <>
                <span>Selected</span>
                <span className="inline-flex min-w-0 items-center gap-1 rounded-sm border border-accent bg-surface-2 py-0.5 pl-2 pr-1 text-text">
                  <span className="truncate">{selectedId}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label={`Clear selection: ${selectedId}`}
                    className="rounded-sm px-1.5 hover:bg-border"
                  >
                    ✕
                  </button>
                </span>
                <span className="hidden shrink-0 sm:inline">Esc to clear</span>
              </>
            ) : (
              <span>
                {view === "graph"
                  ? "Click a company or agency to select it"
                  : "Choose a company to see its details"}
              </span>
            )}
          </div>
        )}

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
          <>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              className={`block h-auto w-full cursor-grab active:cursor-grabbing ${
                view === "graph" ? "" : "hidden"
              }`}
              role="img"
              aria-label="Network graph of companies and the agencies that award them contracts"
            />
            {view === "table" && (
              <DataTable
                data={data}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            )}
          </>
        ) : (
          // Same shape as the graph, so the page doesn't jump when data arrives.
          <div
            className="w-full"
            style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
          />
        )}

        {data && view === "graph" && <GraphLegend />}
      </section>
      <Inspector
        node={selectedNode}
        edges={selectedEdges}
        onSelect={setSelectedId}
      />
    </div>
  );
}
