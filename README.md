# PoseidonGov

AI-powered deal-intelligence platform for PE firms evaluating aviation and
GovCon assets. PoseidonGov automates due diligence and risk scoring, cutting the
manual research time and error rate that slow down analyst decision-making.

MVP scope: PE deals in government contracting, focused on aviation and
construction. The architecture is built to generalize; the long-term goal is a
diligence engine for PE more broadly, not just this niche.

<img width="628" height="673" alt="PoseidonGov dashboard" src="https://github.com/user-attachments/assets/16c2f72c-7ef6-4df6-b35e-067519eb823a" />

## What it does
- Ingests federal procurement data (USASpending, SAM.gov(SAM.gov opportunities: exploration script, not yet loaded) for future contracts d, FAA aircraft registry)
- ML risk scoring: HHI revenue concentration + XGBoost recompete risk
- AI-generated diligence memos via AWS Bedrock (Claude Sonnet 4.6)
- Interactive web app: a contract network graph of companies and agencies,
  with risk details and on-demand AI memos
- 160 companies scored, 4,730 contracts, 135K award-history records,
  316K aircraft records

## Stack
- **Backend:** Python 3.12, FastAPI, XGBoost, PostgreSQL
- **Frontend:** Next.js 16, React 19, TypeScript, D3, Tailwind CSS
  (legacy Streamlit dashboard in `frontend/`)
- **AI:** AWS Bedrock (Claude Sonnet 4.6 for memos, Titan Text Embeddings V2
  for RAG), LangSmith tracing AI usage
- **Data:** Neon Postgres for the public deployment, AWS RDS for development
- **Infra:** Docker, AWS Lambda (via Lambda Web Adapter), Amazon ECR,
  GitHub Actions
- **Testing:** pytest, Vitest

## Web app (`poseidon-web/`)
- **Contract network graph** (D3): companies and agencies as nodes, contract
  value as size, risk as color. Zoom, pan, drag to pin, hover highlight.
  Shows the top 25 companies by exposure, with an option to load 50.
- **KPI tiles:** companies shown, total awarded, high recompete risk, high
  customer concentration
- **Table view:** a sortable, accessible alternative to the graph
- **Company search** by name
- **Inspector panel:** company metrics and agency breakdown, or agency details
- **AI memo panel:** generate a diligence memo per company, with a
  recommendation (PROCEED or PASS), summary, key risks,
  and advisory ideas ("How we could add value")

## Run locally
**API** (Postgres from docker-compose, or point `DB_*` at the RDS dev database):
```bash
cp .env.example .env            # local values for the docker-compose database
docker-compose up -d            # Postgres on localhost:5432
pip install -r requirements.txt
python scripts/db_setup/apply_schema.py   # create tables
uvicorn app.main:app --reload             # API on http://localhost:8000
```

**Web app:**
```bash
cd poseidon-web
echo "NEXT_PUBLIC_API_URL=http://localhost:8000" > .env.local
npm ci
npm run dev                     # http://localhost:3000
```

**Legacy dashboard:** `streamlit run frontend/streamlit_app.py`

### Configuration
Read from environment variables (see `.env.example`):

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | API | Database connection (required) |
| `DB_PORT`, `DB_SSLMODE` | API | Optional; `DB_SSLMODE` defaults to `require` (use `disable` for local Docker) |
| `CORS_ORIGINS` | API | Comma-separated browser origins allowed to call the API (default `http://localhost:3000`) |
| `NEXT_PUBLIC_API_URL` | Web app | API base URL; inlined at build time, so rebuild after changing it |
| `API_URL` | Streamlit | API base URL for the legacy dashboard |
| `SAM_GOV_API` | Ingestion | SAM.gov API key |
| `LANGCHAIN_TRACING_V2`, `LANGCHAIN_API_KEY` | Memo agent | Optional LangSmith tracing (off by default) |

Memo generation needs AWS credentials with Bedrock access to Claude Sonnet 4.6.
Never commit `.env*` files other than `.env.example`.

## Tests
```bash
python -m pytest -q tests               # API, recompete model, memo agent
cd poseidon-web && npm test             # frontend logic (Vitest)
```

## API
| Endpoint | Description |
| --- | --- |
| `GET /health` | Liveness check |
| `GET /companies` | Precomputed risk scores |
| `GET /companies/graph?limit=25` | Company–agency network for the graph (max 50) |
| `GET /companies/{name}/risk` | HHI, recompete risk, agency breakdown (404 if unknown) |
| `GET /companies/{name}/fleet` | Registered aircraft owned by the company |
| `GET /companies/{name}/memo` | AI diligence memo (404 if unknown, 502 if generation fails) |

## AI diligence memo
`GET /companies/{name}/memo` sends the company's HHI, recompete score and
agency breakdown to Claude Sonnet 4.6 on AWS Bedrock, which returns four
sections: `recommendation`, `executive_summary`, `key_risks` and `advises`.
- **Thin-data guard:** companies with no agency award data get an
  "INSUFFICIENT DATA" memo instead of a confident-sounding guess, without
  calling the model.
- **No silent truncation:** if the model's output is cut off at its token
  limit, the API returns 502 instead of a memo with missing sections.
- The recommendation is requested first, so it is the last thing to be lost.

## Recompete risk model
`/risk` and the memo use an XGBoost model (`models/recompete_xgb_v1.json`) that
predicts whether an incumbent keeps a contract at recompete (risk = 1 - chance
kept, value-weighted over contracts ending within 24 months). It is trained on
about 1,000 labeled recompetes with hold-out AUC ~0.71 (0.59-0.78 across
time-ordered folds), so treat it as a relative ranking, not a probability.
It only knows 4 aircraft/defense NAICS codes and 47 contracting offices; when
under 70% of a company's contract value is familiar to it (or it has no
contract history), the API falls back to the rule-based score and says so in
`recompete_method`. Retrain with `python -m ml.train_recompete_xgb`.

## Project structure
```
app/           FastAPI service (main.py wires routers/, deps.py, db.py, cors.py)
ml/            risk scoring, memo agent, recompete XGBoost training and backtest
ingestion/     pull USASpending / SAM.gov / FAA data into data/raw/
scripts/       db_setup/ (schema, DB creation), data_loads/ (load into Postgres),
               adhoc/ (one-off checks), RAG embedding backfill
poseidon-web/  Next.js web app (app/ pages, components/, lib/ API client and logic)
frontend/      legacy Streamlit dashboard
tests/         pytest suite
db/            schema.sql
docs/          ARCHITECTURE.md (target design; the MVP is a subset)
models/        trained model artifacts
data/          local raw downloads and logs (git-ignored)
```
Run Python modules from the repo root, e.g. `python -m ml.memo_agent`.

## Deployment
- **API:** a Docker image (Python 3.12 slim + AWS Lambda Web Adapter) running
  on the `poseidongov-api` Lambda function, backed by Neon Postgres.
- **AI access:** the Lambda's IAM role may only invoke Claude Sonnet 4.6 on
  Bedrock (least privilege). Changing `MODEL` in `ml/memo_agent.py` also
  requires updating that role.

## CI/CD
`.github/workflows/continuous-integration.yml` runs the Python tests
(`pytest tests`) and the frontend tests (`npm test` in `poseidon-web/`) on every
pull request and every push to `main`. Only on `main`, and only if the tests
pass, it then builds the Docker image, pushes it to Amazon ECR, and deploys it
to the `poseidongov-api` Lambda function. Every merge to `main` redeploys the API.

## Roadmap
- **RAG over award history:** the embedding pipeline (Titan Text Embeddings V2,
  `scripts/embed_award_history.py` → `scripts/upload_embeddings.py`) is built
  but not yet backfilled. Next step: retrieve similar past awards to ground
  the memos.

## Built by
Mobin Ezzati | MS Computer Science (AI/ML)
