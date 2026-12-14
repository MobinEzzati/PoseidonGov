import io
import json
from unittest.mock import patch

import pytest

from ml import memo_agent

MEMO_TEXT = """<recommendation>
PASS — too concentrated.
</recommendation>
<executive_summary>
Summary.
</executive_summary>
<key_risks>
- Risk
</key_risks>
<advises>
- Advice
</advises>"""


def bedrock_response(text: str, stop_reason: str) -> dict:
    """Shape of a Bedrock invoke_model response for an Anthropic model."""
    body = {"content": [{"type": "text", "text": text}], "stop_reason": stop_reason}
    return {"body": io.BytesIO(json.dumps(body).encode())}


@pytest.fixture
def company_data():
    """Fake the DB-backed scoring so generate_memo goes straight to the model."""
    with patch.object(memo_agent, "compute_hhi", return_value=0.5), \
         patch.object(memo_agent, "compute_recompete",
                      return_value={"score": 0.9, "label": "HIGH", "method": "model"}), \
         patch.object(memo_agent, "get_agency_breakdown",
                      return_value=[("DEPT OF DEFENSE", 1_000_000.0, 100.0)]):
        yield


def test_generate_memo_returns_text_when_model_finishes(company_data):
    with patch.object(memo_agent, "client") as client:
        client.invoke_model.return_value = bedrock_response(MEMO_TEXT, "end_turn")

        assert memo_agent.generate_memo(None, "ACME") == MEMO_TEXT


def test_generate_memo_raises_when_cut_off_at_max_tokens(company_data):
    with patch.object(memo_agent, "client") as client:
        client.invoke_model.return_value = bedrock_response(
            "<recommendation>\nPASS", "max_tokens"
        )

        with pytest.raises(RuntimeError, match="cut off"):
            memo_agent.generate_memo(None, "ACME")


def test_generate_memo_skips_model_when_no_contract_data():
    with patch.object(memo_agent, "compute_hhi", return_value=0.0), \
         patch.object(memo_agent, "compute_recompete",
                      return_value={"score": 0.0, "label": "LOW", "method": "rule"}), \
         patch.object(memo_agent, "get_agency_breakdown", return_value=[]), \
         patch.object(memo_agent, "client") as client:

        memo = memo_agent.generate_memo(None, "ACME")

    client.invoke_model.assert_not_called()
    assert "INSUFFICIENT DATA" in memo_agent.parse_memo(memo)["recommendation"]


def test_parse_memo_finds_sections_regardless_of_order():
    parsed = memo_agent.parse_memo(MEMO_TEXT)

    assert parsed == {
        "executive_summary": "Summary.",
        "key_risks": "- Risk",
        "recommendation": "PASS — too concentrated.",
        "advises": "- Advice",
    }


def test_parse_memo_returns_empty_string_for_missing_section():
    assert memo_agent.parse_memo("<recommendation>PASS</recommendation>")["advises"] == ""
