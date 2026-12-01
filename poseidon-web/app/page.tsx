import GraphView from "@/components/GraphView";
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
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <h1 className="mb-4 text-lg font-semibold">PoseidonGov</h1>
      <GraphView initialData={initialData} />
    </main>
  );
}
