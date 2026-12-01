import GraphView from "@/components/GraphView";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <h1 className="mb-4 text-lg font-semibold">PoseidonGov</h1>
      <GraphView />
    </main>
  );
}
