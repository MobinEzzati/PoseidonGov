"""
Phase A of the RAG backfill: reads award_history rows that still need an
embedding, builds the enriched embedding_text for each, calls Titan Text
Embeddings V2, and appends each result to a local JSONL file as it goes.

Deliberately sequential (no threading) and append-as-you-go: if this crashes
or is interrupted, everything completed so far is already saved to disk, and
re-running skips rows already in the output file.

Does NOT touch the database for writing — see upload_embeddings.py (Phase B)
for that. This separation means a crash here never leaves award_history in a
half-updated state, and a DB problem in Phase B never means re-running
Bedrock calls you already paid for.
"""

import json
import logging
import os
import time
from pathlib import Path

import boto3
import psycopg2
from botocore.exceptions import ClientError
from dotenv import load_dotenv
from tqdm import tqdm

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("embed_award_history")

BEDROCK_MODEL_ID = "amazon.titan-embed-text-v2:0"
EMBED_DIMENSIONS = 1024
MAX_RETRIES = 4

OUTPUT_PATH = Path(__file__).resolve().parents[2] / "data" / "embeddings" / "award_history_embeddings.jsonl"
ERROR_LOG_PATH = OUTPUT_PATH.with_name("failed_award_ids.txt")

bedrock = boto3.client("bedrock-runtime", region_name="us-east-1")


def get_db():
    return psycopg2.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ.get("DB_PORT", "5432")),
        dbname=os.environ["DB_NAME"],
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        sslmode=os.environ.get("DB_SSLMODE", "require"),
    )


def build_embedding_text(row: dict) -> str:
    value = f"${row['total_value']:,.0f}" if row["total_value"] else "unknown value"
    start = row["start_date"].isoformat() if row["start_date"] else "unknown start"
    end = row["end_date"].isoformat() if row["end_date"] else "unknown end"
    return (
        f"{row['vendor_name'] or 'Unknown vendor'} — "
        f"NAICS {row['naics_code'] or 'unknown'}/PSC {row['psc_code'] or 'unknown'} "
        f"contract with {row['awarding_agency'] or 'unknown agency'} "
        f"for {row['description'] or 'no description'}, "
        f"{value}, {start} to {end}"
    )


def embed_text(text: str) -> list[float]:
    body = json.dumps({
        "inputText": text[:50000],
        "dimensions": EMBED_DIMENSIONS,
        "normalize": True,
    })
    for attempt in range(MAX_RETRIES):
        try:
            response = bedrock.invoke_model(
                modelId=BEDROCK_MODEL_ID,
                body=body,
                accept="application/json",
                contentType="application/json",
            )
            return json.loads(response["body"].read())["embedding"]
        except ClientError as e:
            if e.response["Error"]["Code"] == "ThrottlingException" and attempt < MAX_RETRIES - 1:
                wait = 2 ** attempt
                log.warning(f"Throttled, retrying in {wait}s")
                time.sleep(wait)
            else:
                raise


def load_already_done(path: Path) -> set:
    if not path.exists():
        return set()
    done = set()
    with open(path) as f:
        for line in f:
            try:
                done.add(json.loads(line)["award_id"])
            except Exception:
                continue  # tolerate a truncated last line from a prior crash
    return done


def fetch_candidates(cur):
    cur.execute("""
        SELECT award_id, vendor_name, naics_code, psc_code, description,
               awarding_agency, total_value, start_date, end_date
        FROM award_history
        WHERE embedding IS NULL
    """)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, row)) for row in cur.fetchall()]


def main():
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    conn = get_db()
    with conn.cursor() as cur:
        rows = fetch_candidates(cur)
    conn.close()  # Phase A never needs the DB again after this read

    already_done = load_already_done(OUTPUT_PATH)
    todo = [r for r in rows if r["award_id"] not in already_done]
    log.info(f"{len(rows)} total candidates, {len(already_done)} already embedded, {len(todo)} remaining")

    with open(OUTPUT_PATH, "a") as out, open(ERROR_LOG_PATH, "a") as errlog:
        for row in tqdm(todo):
            try:
                text = build_embedding_text(row)
                vector = embed_text(text)
                out.write(json.dumps({
                    "award_id": row["award_id"],
                    "embedding_text": text,
                    "embedding": vector,
                }) + "\n")
                out.flush()  # survive a crash on the very next row
            except Exception:
                log.exception(f"Failed on award_id={row['award_id']}, logging and continuing")
                errlog.write(f"{row['award_id']}\n")
                errlog.flush()

    log.info(f"Done. Output at {OUTPUT_PATH}")


if __name__ == "__main__":
    main()