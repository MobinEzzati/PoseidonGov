import psycopg2
import os
from dotenv import load_dotenv
load_dotenv()


conn = psycopg2.connect(
    host=os.environ["DB_HOST"],
    port=int(os.environ.get("DB_PORT", "5432")),
    dbname=os.environ["DB_NAME"],
    user=os.environ["DB_USER"],
    password=os.environ.get("DB_PASSWORD"),
    sslmode=os.environ.get("DB_SSLMODE", "require"),
)

cur = conn.cursor()


schema = """
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE award_history ADD COLUMN IF NOT EXISTS embedding_text text;
ALTER TABLE award_history ADD COLUMN IF NOT EXISTS embedding vector(1536);
"""


try:
    cur.execute(schema)
    conn.commit()
    print("✅ Schema applied!")
except Exception as e:
    conn.rollback()
    print(f"❌ Failed: {e}")
    raise
finally:
    cur.close()
    conn.close()