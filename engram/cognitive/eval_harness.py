"""Offline Golden Retrieval Evaluation Harness (MRR@K, NDCG@K, Recall@K, Latency).

Runs hermetic, deterministic retrieval benchmarks against a curated bilingual
PT-PT/EN fixture (`tests/eval_retrieval.json`) using an isolated temporary SQLite DB,
producing scientifically auditable ranking metrics without mutating production data.
"""

from __future__ import annotations

import json
import math
import os
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional


DEFAULT_FIXTURE_PATH = Path(__file__).resolve().parents[2] / "tests" / "eval_retrieval.json"


def _dcg(relevances: List[int]) -> float:
    return sum((rel / math.log2(idx + 2)) for idx, rel in enumerate(relevances) if rel > 0)


def _compute_query_metrics(retrieved_topics: List[str], expected_topics: set[str], k: int) -> Dict[str, float]:
    top_slice = retrieved_topics[:k]
    rels = [1 if t in expected_topics else 0 for t in top_slice]

    # MRR@K
    mrr = 0.0
    for idx, rel in enumerate(rels):
        if rel == 1:
            mrr = 1.0 / float(idx + 1)
            break

    # Recall@K
    hits = sum(rels)
    recall = hits / float(max(1, len(expected_topics)))

    # NDCG@K
    ideal_rels = [1] * min(k, len(expected_topics))
    idcg = _dcg(ideal_rels)
    ndcg = (_dcg(rels) / idcg) if idcg > 0 else 0.0

    return {
        "mrr": round(mrr, 4),
        "ndcg": round(ndcg, 4),
        "recall": round(recall, 4),
        "hit": 1.0 if hits > 0 else 0.0,
    }


def _percentile(values: List[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, int(math.ceil((pct / 100.0) * len(ordered))) - 1))
    return round(float(ordered[idx]), 2)


def run_retrieval_eval(
    fixture_path: Optional[str | Path] = None,
    mode: str = "hybrid",
    top_k: int = 5,
    offline: bool = True,
) -> Dict[str, Any]:
    """
    Execute the hermetic golden retrieval evaluation harness.

    Args:
        fixture_path: Path to JSON eval fixture (defaults to `tests/eval_retrieval.json`).
        mode: `'hybrid'` (BrainDB FTS5+vector) or `'neural'` (4-layer Local Neural Cortex).
        top_k: Cutoff K for MRR@K, NDCG@K, Recall@K (default 5).
        offline: Force `ENGRAM_NEURAL_OFFLINE=1` during eval to keep benchmarks deterministic.
    """
    fpath = Path(fixture_path) if fixture_path else DEFAULT_FIXTURE_PATH
    if not fpath.is_file():
        return {"ok": False, "error": f"Eval fixture not found: {fpath}"}

    fixture = json.loads(fpath.read_text(encoding="utf-8"))
    ws = str(fixture.get("workspace") or "_eval_golden_ws")
    memories = fixture.get("memories") or []
    queries = fixture.get("queries") or []
    k = max(1, int(top_k))
    eval_mode = (mode or "hybrid").strip().lower()

    prev_offline = os.environ.get("ENGRAM_NEURAL_OFFLINE")
    if offline:
        os.environ["ENGRAM_NEURAL_OFFLINE"] = "1"

    tmp_dir = tempfile.mkdtemp(prefix="engram_eval_harness_")
    try:
        from db_engine import BrainDB

        eval_db = BrainDB(db_path=os.path.join(tmp_dir, "eval.db"))
        id_to_topic: Dict[str, str] = {}
        for m in memories:
            topic = str(m["topic"]).strip()
            id_to_topic[str(m["id"])] = topic.lower()
            eval_db.store_fact(
                topic=topic,
                fact=str(m["fact"]).strip(),
                workspace=ws,
                category=str(m.get("category") or "general"),
                tags=str(m.get("tags") or ""),
                importance=int(m.get("importance") or 4),
            )

        if eval_mode == "neural":
            from neural_cortex_engine import index_onnx_vectors, neural_retrieve_and_rerank

            index_onnx_vectors(eval_db, workspace=ws, limit=len(memories) + 10, force=True)

        per_query: List[Dict[str, Any]] = []
        latencies: List[float] = []

        for q_item in queries:
            q_text = str(q_item["query"]).strip()
            exp_ids = list(q_item.get("expected") or [])
            exp_topics = {id_to_topic[eid] for eid in exp_ids if eid in id_to_topic}

            t0 = time.perf_counter()
            if eval_mode == "neural":
                res = neural_retrieve_and_rerank(
                    eval_db,
                    query=q_text,
                    workspace=ws,
                    top_k=k,
                    use_cross_encoder=True,
                    use_mlp=True,
                )
                rows = res.get("results") or []
            else:
                rows = eval_db.search_memories(
                    query=q_text,
                    workspace=ws,
                    n_results=k,
                    update_stats=False,
                )
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            latencies.append(elapsed_ms)

            retrieved_topics = [str(r.get("topic") or "").strip().lower() for r in rows]
            qm = _compute_query_metrics(retrieved_topics, exp_topics, k)
            per_query.append(
                {
                    "query": q_text,
                    "expected_ids": exp_ids,
                    "top1_topic": rows[0].get("topic") if rows else "",
                    "latency_ms": elapsed_ms,
                    **qm,
                }
            )

        n_q = max(1, len(per_query))
        mrr_k = round(sum(x["mrr"] for x in per_query) / n_q, 4)
        ndcg_k = round(sum(x["ndcg"] for x in per_query) / n_q, 4)
        recall_k = round(sum(x["recall"] for x in per_query) / n_q, 4)
        hit_rate = round(sum(x["hit"] for x in per_query) / n_q, 4)

        return {
            "ok": True,
            "mode": eval_mode,
            "top_k": k,
            "corpus_size": len(memories),
            "queries_count": len(per_query),
            f"mrr@{k}": mrr_k,
            f"ndcg@{k}": ndcg_k,
            f"recall@{k}": recall_k,
            "mrr_at_k": mrr_k,
            "ndcg_at_k": ndcg_k,
            "recall_at_k": recall_k,
            "hit_rate": hit_rate,
            "latency_p50_ms": _percentile(latencies, 50),
            "latency_p95_ms": _percentile(latencies, 95),
            "latency_mean_ms": round(sum(latencies) / n_q, 2),
            "gates_passed": bool(mrr_k >= 0.65 and recall_k >= 0.75),
            "details": per_query,
        }
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        if offline:
            if prev_offline is None:
                os.environ.pop("ENGRAM_NEURAL_OFFLINE", None)
            else:
                os.environ["ENGRAM_NEURAL_OFFLINE"] = prev_offline


__all__ = ["DEFAULT_FIXTURE_PATH", "run_retrieval_eval"]
