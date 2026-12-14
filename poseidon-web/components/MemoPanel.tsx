"use client";

import { useEffect, useRef, useState } from "react";
import { fetchMemo, type Memo } from "@/lib/api";
import {
  parseBullets,
  parseRecommendation,
  splitBold,
  type Verdict,
} from "@/lib/memo";

const MEMO_TIMEOUT_MS = 60_000;

// Memos already generated while this page is open, by company name, so going
// back to a company shows its memo again without paying for a new one. Only
// written in the browser, after a click, so server renders never share it.
const memoCache = new Map<string, Memo>();

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; memo: Memo }
  | { status: "error"; message: string };

const VERDICT_CLASS: Record<Verdict, string> = {
  PROCEED: "bg-risk-low/15 text-risk-low",
  "PROCEED WITH CAUTION": "bg-risk-med/15 text-risk-med",
  PASS: "bg-risk-high/15 text-risk-high",
};

function RichText({ text }: { text: string }) {
  return (
    <>
      {splitBold(text).map((part, i) =>
        part.bold ? (
          <strong key={i} className="font-semibold text-text">
            {part.text}
          </strong>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h4 className="mb-1 mt-4 text-xs uppercase tracking-wide text-muted">
      {children}
    </h4>
  );
}

function BulletList({ text }: { text: string }) {
  return (
    <ul className="list-disc space-y-1.5 pl-4 text-sm leading-relaxed text-text/90">
      {parseBullets(text).map((item, i) => (
        <li key={i}>
          <RichText text={item} />
        </li>
      ))}
    </ul>
  );
}

function MemoBody({ memo }: { memo: Memo }) {
  const { verdict, reason } = parseRecommendation(memo.recommendation);
  return (
    <div>
      <SectionTitle>Recommendation</SectionTitle>
      {verdict && (
        <span
          className={`inline-block rounded-sm px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${VERDICT_CLASS[verdict]}`}
        >
          {verdict}
        </span>
      )}
      <p className="mt-1.5 text-sm leading-relaxed text-text/90">
        <RichText text={reason} />
      </p>

      <SectionTitle>Summary</SectionTitle>
      <p className="text-sm leading-relaxed text-text/90">
        <RichText text={memo.executive_summary} />
      </p>

      {memo.key_risks.trim() && (
        <>
          <SectionTitle>Key risks</SectionTitle>
          <BulletList text={memo.key_risks} />
        </>
      )}

    <SectionTitle>How we could add value</SectionTitle>
      {memo.advises.trim() ? (
        <BulletList text={memo.advises} />
      ) : (
        <p className="text-sm italic text-text/60">
          No specific advice was generated for this company.
        </p>
      )}
    </div>
  );
}

// Generates and shows the AI diligence memo for one company. Render it with
// key={company} so selecting another company starts a fresh panel; leaving
// the panel cancels a request that is still running.
export default function MemoPanel({ company }: { company: string }) {
  const [state, setState] = useState<State>(() => {
    const cached = memoCache.get(company);
    return cached ? { status: "done", memo: cached } : { status: "idle" };
  });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function generate() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, MEMO_TIMEOUT_MS);

    setState({ status: "loading" });
    try {
      const memo = await fetchMemo(company, { signal: controller.signal });
      memoCache.set(company, memo);
      setState({ status: "done", memo });
    } catch (err) {
      // Cancelled because the user moved on: nothing to show.
      if (controller.signal.aborted && !timedOut) return;
      setState({
        status: "error",
        message: timedOut
          ? "The memo took more than a minute. Try again."
          : err instanceof Error
            ? err.message
            : "Could not generate the memo.",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  const loading = state.status === "loading";

  return (
    <section
      aria-labelledby="memo-heading"
      className="border-t border-border pb-1 pt-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3
          id="memo-heading"
          className="text-xs uppercase tracking-wide text-muted"
        >
          AI diligence memo
        </h3>
        {state.status === "done" && (
          <button
            type="button"
            onClick={generate}
            className="rounded-sm px-1.5 py-0.5 text-xs text-muted hover:bg-surface-2 hover:text-text"
          >
            Regenerate
          </button>
        )}
      </div>

      <div aria-live="polite">
        {state.status === "idle" && (
          <>
            <p className="mt-1 text-xs text-muted">
              Claude writes a short investment memo from this company&apos;s
              contract data. Takes about 10 seconds.
            </p>
            <button
              type="button"
              onClick={generate}
              className="mt-2 w-full rounded-sm bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent/85"
            >
              Generate memo
            </button>
          </>
        )}

        {loading && (
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <span
              aria-hidden="true"
              className="inline-block size-3 shrink-0 animate-spin rounded-full border-2 border-border border-t-accent"
            />
            Writing memo, about 10 seconds…
          </p>
        )}

        {state.status === "error" && (
          <div className="mt-2">
            <p role="alert" className="text-sm text-risk-high">
              {state.message}
            </p>
            <button
              type="button"
              onClick={generate}
              className="mt-2 rounded-sm border border-border px-3 py-1.5 text-sm hover:bg-surface-2"
            >
              Try again
            </button>
          </div>
        )}

        {state.status === "done" && (
          <>
            <MemoBody memo={state.memo} />
            <p className="mt-4 text-xs text-muted">
              AI-generated. Verify before relying on it.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
