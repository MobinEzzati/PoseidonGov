// Types and fetch wrapper for the PoseidonGov API (FastAPI on AWS Lambda).

export type CompanyNode = {
  id: string; // company name
  type: "company";
  total_value: number; // USD, total awarded
  hhi: number; // customer-concentration index, 0..1
  hhi_label: string;
  recompete_risk: number; // contract-renewal risk score
  recompete_label: string; // "HIGH" | "MEDIUM" | "LOW"
};

export type AgencyNode = {
  id: string; // agency name
  type: "agency";
};

export type GraphNode = CompanyNode | AgencyNode;

export type GraphEdge = {
  source: string; // company id
  target: string; // agency id
  value: number; // USD awarded by that agency to that company
  pct: number; // share of the company's total, 0..100
};

export type GraphData = {
  nodes: GraphNode[];
  edges: GraphEdge[];
};

// Companies shown by default, and the sizes a user can switch to. The backend
// caps `limit` at 50, so keep MAX in step with app/routers/companies.py.
export const DEFAULT_LIMIT = 25;
export const LIMIT_OPTIONS = [25, 50] as const;

// Must be written literally: Next.js inlines NEXT_PUBLIC_* at build time and
// does not inline dynamic lookups like process.env[name].
const API_URL = process.env.NEXT_PUBLIC_API_URL;

function apiBase(): string {
  if (!API_URL) {
    throw new Error("NEXT_PUBLIC_API_URL is not set (see poseidon-web/.env.local)");
  }
  return API_URL.replace(/\/+$/, "");
}

// The endpoint once returned `null` on Lambda, so check the shape instead of
// trusting the cast.
function isGraphData(body: unknown): body is GraphData {
  if (typeof body !== "object" || body === null) return false;
  const { nodes, edges } = body as Record<string, unknown>;
  return Array.isArray(nodes) && Array.isArray(edges);
}

type FetchGraphOptions = {
  signal?: AbortSignal;
  // Server-side only: cache the response in Next.js for this many seconds.
  // Ignored by the browser's fetch.
  revalidate?: number;
};

export async function fetchGraph(
  limit: number = DEFAULT_LIMIT,
  { signal, revalidate }: FetchGraphOptions = {},
): Promise<GraphData> {
  const res = await fetch(`${apiBase()}/companies/graph?limit=${limit}`, {
    signal,
    ...(revalidate !== undefined && { next: { revalidate } }),
  });
  if (!res.ok) {
    throw new Error(`API error ${res.status} from /companies/graph`);
  }
  const body: unknown = await res.json();
  if (!isGraphData(body)) {
    throw new Error("Unexpected response shape from /companies/graph");
  }
  return body;
}

// AI diligence memo written by the LLM from the company's contract data.
export type Memo = {
  executive_summary: string;
  key_risks: string; // "- " bullets, may contain **bold**
  recommendation: string; // starts with PASS or PROCEED, then a reason
  advises: string; // "- " bullets; empty when the model left it out
};

function toMemo(body: unknown): Memo | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const text = (key: string) => (typeof b[key] === "string" ? (b[key] as string) : "");
  if (typeof b.executive_summary !== "string") return null;
  return {
    executive_summary: text("executive_summary"),
    key_risks: text("key_risks"),
    recommendation: text("recommendation"),
    // Older API versions do not send this field.
    advises: text("advises"),
  };
}

// Each call asks the LLM for a new memo, which costs money and takes about
// ten seconds, so call it only when the user asks for one.
export async function fetchMemo(
  company: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<Memo> {
  const res = await fetch(
    `${apiBase()}/companies/${encodeURIComponent(company)}/memo`,
    { signal, cache: "no-store" },
  );
  if (res.status === 404) {
    throw new Error("The API has no contract data for this company.");
  }
  if (res.status === 502) {
    throw new Error("The AI model could not write a memo. Try again.");
  }
  if (!res.ok) {
    throw new Error(`API error ${res.status} from the memo endpoint.`);
  }
  const memo = toMemo(await res.json());
  if (!memo) {
    throw new Error("Unexpected response shape from the memo endpoint.");
  }
  return memo;
}
