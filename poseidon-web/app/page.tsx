import GraphView from "@/components/GraphView";
import TopBar from "@/components/TopBar";
import { DEFAULT_LIMIT, fetchGraph, type GraphData } from "@/lib/api";

// The graph only changes when the batch load is re-run, so an hour is plenty.
const REVALIDATE_SECONDS = 3600;

export default async function Home() {
  // The top companies are fetched on the server and cached, so visitors don't
  // wait for the slow API. If this fails, the page still renders and the
  // browser fetches the data itself.
  let initialData: GraphData | null = null;
  try {
    initialData = await fetchGraph(DEFAULT_LIMIT, {
      revalidate: REVALIDATE_SECONDS,
    });
  } catch (error) {
    console.error("Initial graph fetch failed; the client will retry:", error);
  }

  return (
    <>
      <TopBar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-6">
        <h1 className="sr-only">PoseidonGov deal-intelligence graph</h1>
        <GraphView initialData={initialData} />
      </main>
      <footer className="border-t border-border px-6 py-3 text-xs text-muted">
        Data sources: USASpending.gov contracts, 2023–2025 (as of{" "}
        <time dateTime="2026-09-11">Sep 11, 2026</time>) · FAA Aircraft Registry
        (as of <time dateTime="2026-08-31">Aug 31, 2026</time>)
      </footer>
    </>
  );
}
