"use client";

import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import { fetchGraph, type GraphData, type GraphNode } from "@/lib/api";

// Step 2: prove that data flows from the API to the screen.
// Fixed sizes and no interaction yet; encodings and polish come later.

type SimNode = GraphNode & d3.SimulationNodeDatum;
type SimLink = d3.SimulationLinkDatum<SimNode>;

const WIDTH = 960;
const HEIGHT = 600;

function nodeFill(node: GraphNode): string {
  if (node.type === "agency") return "var(--color-agency)";
  if (node.recompete_label === "HIGH") return "var(--color-risk-high)";
  if (node.recompete_label === "MEDIUM") return "var(--color-risk-med)";
  if (node.recompete_label === "LOW") return "var(--color-risk-low)";
  return "var(--color-muted)"; // unknown label
}

function shortName(name: string): string {
  return name.length > 24 ? `${name.slice(0, 23)}…` : name;
}

export default function GraphView() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [data, setData] = useState<GraphData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 1. Fetch
  useEffect(() => {
    const controller = new AbortController();
    fetchGraph(25, controller.signal)
      .then(setData)
      .catch((e: unknown) => {
        if (controller.signal.aborted) return; // unmounted or re-run
        setError(e instanceof Error ? e.message : "Failed to load graph");
      });
    return () => controller.abort();
  }, []);

  // 2. Draw. React owns the <svg>; D3 draws inside it.
  useEffect(() => {
    if (!data || !svgRef.current) return;

    // D3 mutates the objects it is given, so work on copies.
    const nodes: SimNode[] = data.nodes.map((n) => ({ ...n }));
    const ids = new Set(nodes.map((n) => n.id));
    // d3.forceLink throws if an edge points at a node that doesn't exist.
    const links: SimLink[] = data.edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => ({ source: e.source, target: e.target }));

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const linkSel = svg
      .append("g")
      .attr("stroke", "var(--color-agency)")
      .attr("stroke-opacity", 0.5)
      .selectAll<SVGLineElement, SimLink>("line")
      .data(links)
      .join("line")
      .attr("stroke-width", 1);

    const nodeSel = svg
      .append("g")
      .selectAll<SVGCircleElement, SimNode>("circle")
      .data(nodes)
      .join("circle")
      .attr("r", (d) => (d.type === "company" ? 9 : 6))
      .attr("fill", nodeFill);
    nodeSel.append("title").text((d) => d.id);

    const labelSel = svg
      .append("g")
      .attr("fill", "var(--color-muted)")
      .attr("font-size", 10)
      .selectAll<SVGTextElement, SimNode>("text")
      .data(nodes.filter((n) => n.type === "company"))
      .join("text")
      .attr("dx", 12)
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
      .force("collide", d3.forceCollide(14));

    simulation.on("tick", () => {
      // After forceLink resolves ids, source/target are node objects.
      linkSel
        .attr("x1", (d) => (d.source as SimNode).x ?? 0)
        .attr("y1", (d) => (d.source as SimNode).y ?? 0)
        .attr("x2", (d) => (d.target as SimNode).x ?? 0)
        .attr("y2", (d) => (d.target as SimNode).y ?? 0);
      nodeSel.attr("cx", (d) => d.x ?? 0).attr("cy", (d) => d.y ?? 0);
      labelSel.attr("x", (d) => d.x ?? 0).attr("y", (d) => d.y ?? 0);
    });

    return () => {
      simulation.stop();
    };
  }, [data]);

  if (error) {
    return (
      <p role="alert" className="text-risk-high">
        Could not load graph: {error}
      </p>
    );
  }
  if (!data) {
    return <p className="text-muted">Loading graph…</p>;
  }

  const companies = data.nodes.filter((n) => n.type === "company").length;
  const agencies = data.nodes.length - companies;

  return (
    <div>
      <p className="mb-3 font-mono text-sm text-muted">
        {companies} companies · {agencies} agencies · {data.edges.length} edges
      </p>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full rounded-sm border border-border bg-surface"
        role="img"
        aria-label="Network graph of companies and the agencies that award them contracts"
      />
    </div>
  );
}
