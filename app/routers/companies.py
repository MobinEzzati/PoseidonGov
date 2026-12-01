from fastapi import APIRouter


from app.deps import db_cursor, require_company
from ml.risk_scoring import (
    compute_hhi,
    compute_recompete,
    get_agency_breakdown,
    interpret_hhi,
)

router = APIRouter(prefix="/companies")


@router.get("")
def list_companies():
    with db_cursor() as cur:
        cur.execute("""
            SELECT recipient_name, hhi_agency, recompete_risk
            FROM risk_score
        """)
        rows = cur.fetchall()

    return {
        name: {
            "hhi": float(hhi) if hhi else None,
            "recompete_risk": float(recompete) if recompete else None,
        }
        for name, hhi, recompete in rows
    }


@router.get("/{company_name}/risk")
def get_company_risk(company_name: str):

    with db_cursor() as cur:
        require_company(cur, company_name)
        hhi = compute_hhi(cur, company_name)
        recompete = compute_recompete(cur, company_name)
        breakdown = get_agency_breakdown(cur, company_name)

    return {
        "company": company_name,
        "hhi": round(hhi, 4),
        "hhi_label": interpret_hhi(hhi),
        "recompete_risk": round(recompete["score"], 4),
        "recompete_label": recompete["label"],
        "recompete_method": recompete["method"],
        "recompete_contracts_scored": recompete["contracts_scored"],
        "agency_breakdown": [
            {
                "agency": row[0],
                "total": float(row[1]),
                "pct": float(row[2]),
            }
            for row in breakdown
        ],
    }

GRAPH_TOP_N = 25  # keep the graph legible; limits it to the companies with the biggest exposure


@router.get("/graph")
@asynccontextmanager

def get_company_graph(limit: int = GRAPH_TOP_N):
    limit = min(limit, 50)

    # TEMP DEBUG: this endpoint returns null on Lambda with no visible error.
    # Wrapping the body so the real exception prints to CloudWatch instead of
    # being swallowed somewhere downstream. Remove once root cause is found.
    try:
        with db_cursor() as cur:
            cur.execute("""
                SELECT recipient_name, SUM(amount) AS total
                FROM award
                GROUP BY recipient_name
                ORDER BY total DESC
                LIMIT %s
            """, (limit,))
            top_companies = cur.fetchall()
            print(f"GRAPH DEBUG: fetched {len(top_companies)} companies", flush=True)

            nodes = []
            edges = []
            agencies_seen = set()

            for name, total in top_companies:
                print(f"GRAPH DEBUG: scoring {name!r}", flush=True)
                hhi = compute_hhi(cur, name)
                recompete = compute_recompete(cur, name)
                breakdown = get_agency_breakdown(cur, name)

                nodes.append({
                    "id": name,
                    "type": "company",
                    "total_value": float(total),
                    "hhi": round(hhi, 4),
                    "hhi_label": interpret_hhi(hhi),
                    "recompete_risk": round(recompete["score"], 4),
                    "recompete_label": recompete["label"],
                })

                for agency, amount, pct in breakdown:
                    if agency not in agencies_seen:
                        agencies_seen.add(agency)
                        nodes.append({"id": agency, "type": "agency"})
                    edges.append({
                        "source": name,
                        "target": agency,
                        "value": float(amount),
                        "pct": float(pct),
                    })

        print(f"GRAPH DEBUG: success, {len(nodes)} nodes, {len(edges)} edges", flush=True)
        return {"nodes": nodes, "edges": edges}
    except Exception as e:
        import traceback
        print(f"GRAPH ENDPOINT FAILED: {e!r}", flush=True)
        traceback.print_exc()
        raise



    
