"""
Phase B of the RAG backfill: reads award_history_embeddings.jsonl (produced
by embed_award_history.py) and writes embedding_text + embedding into
award_history. Pure DB writes, no external API calls — safe to re-run.
"""

import json
import logging
import os
from pathlib import Path

import psycopg2
from dotenv import load_dotenv
from tqdm import tqdm

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("upload_embeddings")

INPUT_PATH = Path(__file__).resolve().parents[2] / "data" / "embeddings" / "award_history_embeddings.jsonl"
BATCH_SIZE = 500


def get_db():
    return psycopg2.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ.get("DB_PORT", "5432")),
        dbname=os.environ["DB_NAME"],
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        sslmode=os.environ.get("DB_SSLMODE", "require"),
    )


def main():
    conn = get_db()
    cur = conn.cursor()

    with open(INPUT_PATH) as f:
        lines = f.readlines()
    log.info(f"{len(lines)} embeddings to upload")

    for i in tqdm(range(0, len(lines), BATCH_SIZE)):
        batch = lines[i:i + BATCH_SIZE]
        for line in batch:
            record = json.loads(line)
            cur.execute(
                "UPDATE award_history SET embedding_text = %s, embedding = %s WHERE award_id = %s",
                (record["embedding_text"], record["embedding"], record["award_id"]),
            )
        conn.commit()

    cur.close()
    conn.close()
    log.info("Upload complete")


if __name__ == "__main__":
    main()

    