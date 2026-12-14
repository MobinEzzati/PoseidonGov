import boto3
import json
import psycopg2
import re
import os
from dotenv import load_dotenv
from langsmith import traceable
from ml.risk_scoring import (
    compute_hhi, interpret_hhi,
    compute_recompete,
    get_agency_breakdown
)


load_dotenv()

os.environ["LANGCHAIN_TRACING_V2"] = os.environ.get("LANGCHAIN_TRACING_V2", "false")
os.environ["LANGSMITH_API_KEY"] = os.environ.get("LANGCHAIN_API_KEY", "")
os.environ["LANGCHAIN_PROJECT"] = os.environ.get("LANGCHAIN_PROJECT", "poseidongov")
os.environ["LANGSMITH_ENDPOINT"] = os.environ.get("LANGSMITH_ENDPOINT","https://eu.api.smith.langchain.com")

client = boto3.client("bedrock-runtime", region_name="us-east-1")
MODEL = "us.anthropic.claude-sonnet-4-6"

# Below this many agencies in the breakdown, there's too little contract
# history to write a confident memo — the LLM would still try, and could
# sound just as authoritative on 1 contract as on 100. Refuse instead.
MIN_BREAKDOWN_ROWS = 1


def _insufficient_data_memo(company_name: str) -> str:
    """Same tag format as a real memo, so parse_memo() and downstream code
    don't need to handle a different shape — just honest, thin content
    instead of the LLM improvising confidence it doesn't have."""

    return f"""<executive_summary>
Insufficient contract history for {company_name} to generate a reliable diligence memo. No agency award data was found for this company in our database.
</executive_summary>
<key_risks>
- No data available to assess concentration or recompete risk.
</key_risks>
<recommendation>
INSUFFICIENT DATA — do not rely on this memo for a decision. Verify the company name or expand data sources before evaluating.
</recommendation>
<advises>
- Confirm the company name matches official contracting records (recipient name variations are common).
- Check whether this company's awards fall outside our currently ingested NAICS codes or date range.
- Consider manual research before including this company in diligence.
</advises>
"""


@traceable(name="generate_memo")
def generate_memo(cur, company_name: str) -> str:

    # Gather all data first
    hhi = compute_hhi(cur, company_name)
    recompete = compute_recompete(cur, company_name)
    breakdown = get_agency_breakdown(cur, company_name)

    if len(breakdown) < MIN_BREAKDOWN_ROWS:
        return _insufficient_data_memo(company_name)

    # Build the context
    agency_text = "\n".join([
        f"  - {row[0]}: ${row[1]:,.0f} ({row[2]}%)"
        for row in breakdown
    ])

    # The recommendation comes first so that, if the output is ever cut off,
    # the verdict survives. parse_memo() finds sections by tag, not position.
    prompt = f"""Write a concise investment diligence memo.

COMPANY: {company_name}

RISK SCORES:
- HHI Concentration: {hhi:.4f} ({interpret_hhi(hhi)})
- Recompete Risk: {recompete['score']:.4f} ({recompete['label']}, {recompete['method']} estimate)

AGENCY BREAKDOWN:
{agency_text}

Respond in EXACTLY this format:
<recommendation>
PASS or PROCEED — one sentence reason
</recommendation>
<executive_summary>
2-3 sentences
</executive_summary>
<key_risks>
At most 3 bullets, one line each, with specific numbers:
- Risk
</key_risks>
<advises>
Exactly 3 bullets, one line each: advice our business consulting team can give this company to make it more valuable.
- Advice
</advises>
"""

    response = client.invoke_model(
        modelId=MODEL,
        body=json.dumps({
            "anthropic_version": "bedrock-2023-05-31",
            "max_tokens": 1500,
            "system":"You are a helpful PE Analyst assistant specializing in aviation and government contracts.",
            "messages": [{"role": "user", "content": prompt}]
        })
    )

    result = json.loads(response["body"].read())
    # A cut-off memo is missing sections; fail loudly so the API returns 502
    # instead of a memo that silently has no verdict.
    if result.get("stop_reason") == "max_tokens":
        raise RuntimeError(f"Memo for {company_name} was cut off at max_tokens")
    return result["content"][0]["text"]


def parse_memo(memo_text: str) -> dict:
    def extract(tag, text):
        match = re.search(f"<{tag}>(.*?)</{tag}>", text, re.DOTALL)
        return match.group(1).strip() if match else ""

    return {
        "executive_summary": extract("executive_summary", memo_text),
        "key_risks": extract("key_risks", memo_text),
        "recommendation": extract("recommendation", memo_text),
        "advises": extract("advises", memo_text),
    }

if __name__ == "__main__":
    from app.db import get_db

    conn = get_db()
    cur = conn.cursor()

    memo = generate_memo(cur, "CONCUR TECHNOLOGIES, INC.")

    result = parse_memo(memo_text=memo)
    print(result)

    cur.close()
    conn.close()