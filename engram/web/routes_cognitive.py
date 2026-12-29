"""Declarative HTTP route handlers for Cognitive v10.0 & Local Neural Cortex v11.0."""

from __future__ import annotations

from typing import Any, Callable, Dict

from engram.core.logging import log_error
from engram.core.utils import safe_int
from engram.web.router import RouteRegistry


def _safe_bool(val: Any, default: bool = False) -> bool:
    if isinstance(val, bool):
        return val
    if val is None:
        return default
    s = str(val).strip().lower()
    if s in ("1", "true", "yes", "on"):
        return True
    if s in ("0", "false", "no", "off"):
        return False
    return default


def _safe_float(val: Any, default: float = 0.0, min_v: float | None = None, max_v: float | None = None) -> float:
    try:
        parsed = float(val)
    except (TypeError, ValueError):
        parsed = float(default)
    if min_v is not None and parsed < min_v:
        parsed = min_v
    if max_v is not None and parsed > max_v:
        parsed = max_v
    return parsed


def register_cognitive_routes(
    router: RouteRegistry,
    db_factory: Callable[[], Any],
    invalidate_cache: Callable[[], None],
) -> None:
    """Register all /api/v10/* and /api/v11/* endpoints cleanly on RouteRegistry."""

    @router.get("/api/v10/status")
    def _v10_status(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        ws = qs.get("workspace", ["all"])[0] or "all"
        try:
            from cognitive_v10_engine import get_v10_cognitive_status

            handler._send_json(get_v10_cognitive_status(db_factory(), workspace=ws))
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v10/status", exc)
            handler._send_json({"ok": False, "error": str(exc), "workspace": ws, "fallback": True}, 500)

    @router.get("/api/v10/hipporag")
    def _v10_hipporag(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        q = qs.get("q", [""])[0]
        ws = qs.get("workspace", ["all"])[0] or "all"
        top_k = safe_int(qs.get("top_k", ["8"])[0], default=8, min_v=1, max_v=50)
        hops = safe_int(qs.get("hops", ["2"])[0], default=2, min_v=1, max_v=4)
        as_of = qs.get("as_of", [""])[0]
        try:
            from cognitive_v10_engine import hipporag_ppr_retrieve

            handler._send_json(
                hipporag_ppr_retrieve(db_factory(), query=q, workspace=ws, top_k=top_k, hops=hops, as_of=as_of)
            )
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v10/hipporag", exc)
            handler._send_json({"ok": False, "error": str(exc), "query": q, "workspace": ws, "fallback": True}, 500)

    @router.get("/api/v10/temporal")
    def _v10_temporal(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        q = qs.get("q", [""])[0]
        ws = qs.get("workspace", ["all"])[0] or "all"
        as_of = qs.get("as_of", [""])[0]
        inc_sup = _safe_bool(qs.get("include_superseded", ["0"])[0], default=False)
        limit = safe_int(qs.get("limit", ["12"])[0], default=12, min_v=1, max_v=100)
        try:
            from cognitive_v10_engine import query_temporal_as_of

            handler._send_json(
                query_temporal_as_of(
                    db_factory(),
                    query=q,
                    workspace=ws,
                    as_of=as_of,
                    include_superseded=inc_sup,
                    limit=limit,
                )
            )
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v10/temporal", exc)
            handler._send_json({"ok": False, "error": str(exc), "query": q, "workspace": ws, "fallback": True}, 500)

    @router.get("/api/v11/neural/status")
    def _v11_status(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        ws = qs.get("workspace", ["all"])[0] or "all"
        try:
            from neural_cortex_engine import get_neural_cortex_status

            handler._send_json(get_neural_cortex_status(db_factory(), workspace=ws))
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v11/neural/status", exc)
            handler._send_json({"ok": False, "error": str(exc), "workspace": ws, "fallback": True}, 500)

    @router.get("/api/v11/neural/search")
    def _v11_search(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        q = qs.get("q", [""])[0]
        ws = qs.get("workspace", ["all"])[0] or "all"
        top_k = safe_int(qs.get("top_k", ["6"])[0], default=6, min_v=1, max_v=50)
        rerank = _safe_bool(qs.get("rerank", ["1"])[0], default=True)
        mlp = _safe_bool(qs.get("mlp", ["1"])[0], default=True)
        as_of = qs.get("as_of", [""])[0]
        try:
            from neural_cortex_engine import neural_retrieve_and_rerank

            handler._send_json(
                neural_retrieve_and_rerank(
                    db_factory(),
                    query=q,
                    workspace=ws,
                    top_k=top_k,
                    use_cross_encoder=rerank,
                    use_mlp=mlp,
                    as_of=as_of,
                )
            )
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v11/neural/search", exc)
            handler._send_json({"ok": False, "error": str(exc), "query": q, "workspace": ws, "fallback": True}, 500)

    @router.get("/api/v11/neural/eval")
    def _v11_eval(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        mode = (qs.get("mode", ["hybrid"])[0] or "hybrid").strip().lower()
        top_k = safe_int(qs.get("top_k", ["5"])[0], default=5, min_v=1, max_v=20)
        try:
            from engram.cognitive.eval_harness import run_retrieval_eval

            handler._send_json(run_retrieval_eval(mode=mode, top_k=top_k, offline=True))
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v11/neural/eval", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)

    @router.get("/api/swarm/native-bridge")
    def _swarm_native_bridge_get(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        goal = qs.get("goal", [""])[0]
        ws_path = qs.get("workspace_path", [""])[0]
        policy = qs.get("policy", [""])[0]
        try:
            from swarm_engine import SwarmEngine

            handler._send_json(
                SwarmEngine(db_factory()).build_native_antigravity_swarm_bridge(
                    goal=goal, workspace_path=ws_path, policy=policy
                )
            )
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/swarm/native-bridge", exc)
            handler._send_json({"ok": False, "error": str(exc)}, 500)

    @router.post("/api/swarm/native-bridge")
    def _swarm_native_bridge_post(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        goal = str(data.get("goal", "") or "").strip()
        ws_path = str(data.get("workspace_path", "") or "").strip()
        policy = str(data.get("policy", "") or "").strip()
        try:
            from swarm_engine import SwarmEngine

            handler._send_json(
                SwarmEngine(db).build_native_antigravity_swarm_bridge(
                    goal=goal, workspace_path=ws_path, policy=policy
                )
            )
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/swarm/native-bridge", exc)
            handler._send_json({"ok": False, "error": str(exc)}, 500)

    @router.get("/api/runtime/plan-models")
    def _runtime_plan_models_get(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        plat = qs.get("platform_id", ["antigravity"])[0] or "antigravity"
        try:
            from runtime_detector import get_plan_available_models

            handler._send_json({"ok": True, **get_plan_available_models(db=db_factory(), platform_id=plat)})
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/runtime/plan-models", exc)
            handler._send_json({"ok": False, "error": str(exc)}, 500)

    @router.post("/api/runtime/plan-models")
    def _runtime_plan_models_post(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        models = data.get("models") if isinstance(data.get("models"), list) else []
        try:
            from runtime_detector import set_plan_available_models

            handler._send_json(set_plan_available_models(db=db, models=models))
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/runtime/plan-models", exc)
            handler._send_json({"ok": False, "error": str(exc)}, 500)

    @router.get("/api/v12/utilization")
    def _v12_utilization(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        ws = qs.get("workspace", ["all"])[0] or "all"
        try:
            from neural_cortex_engine import get_memory_utilization_stats

            handler._send_json({"ok": True, "workspace": ws, **get_memory_utilization_stats(db_factory(), workspace=ws)})
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v12/utilization", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)

    @router.post("/api/v12/consolidate")
    def _v12_consolidate(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        ws = str(data.get("workspace", "all") or "all").strip()
        dry_run = _safe_bool(data.get("dry_run", False), default=False)
        stale_days = safe_int(data.get("stale_days", 14), default=14, min_v=1, max_v=365)
        try:
            from engram.cognitive.consolidation import run_sleep_time_consolidation

            res = run_sleep_time_consolidation(db, workspace=ws, dry_run=dry_run, stale_days=stale_days)
            if not dry_run:
                invalidate_cache()
            handler._send_json(res)
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/v12/consolidate", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)

    @router.get("/api/v12/export")
    def _v12_export(handler: Any, qs: Dict[str, Any], **_kw: Any) -> None:
        ws = qs.get("workspace", ["all"])[0] or "all"
        limit = safe_int(qs.get("limit", ["500"])[0], default=500, min_v=1, max_v=5000)
        try:
            from engram.cognitive.consolidation import export_portable_snapshot

            handler._send_json(export_portable_snapshot(db_factory(), workspace=ws, limit=limit))
        except Exception as exc:
            log_error("routes_cognitive", "GET /api/v12/export", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)

    @router.post("/api/v12/import")
    def _v12_import(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        jsonl_text = str(data.get("jsonl", "") or "")
        records = data.get("records") if isinstance(data.get("records"), list) else None
        try:
            from engram.cognitive.consolidation import import_portable_snapshot

            res = import_portable_snapshot(db, jsonl_text=jsonl_text, records=records)
            invalidate_cache()
            handler._send_json(res)
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/v12/import", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)

    @router.post("/api/v10/temporal/store")
    def _v10_temporal_store(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        topic = str(data.get("topic", "")).strip()
        fact = str(data.get("fact", "")).strip()
        if not topic or not fact:
            handler._send_json({"ok": False, "error": "topic and fact are required"}, 400)
            return
        ws = str(data.get("workspace", "brain_mcp")).strip() or "brain_mcp"
        category = str(data.get("category", "decision")).strip() or "decision"
        tags = str(data.get("tags", "")).strip()
        importance = safe_int(data.get("importance", 8), default=8, min_v=1, max_v=10)
        valid_from = str(data.get("valid_from", "")).strip()
        auto_supersede = bool(data.get("auto_supersede", True))
        try:
            from cognitive_v10_engine import get_v10_cognitive_status, store_temporal_fact

            res = store_temporal_fact(
                db,
                topic=topic,
                fact=fact,
                workspace=ws,
                category=category,
                tags=tags,
                importance=importance,
                valid_from=valid_from,
                auto_supersede=auto_supersede,
            )
            invalidate_cache()
            status = get_v10_cognitive_status(db, workspace=ws)
            out = dict(res) if isinstance(res, dict) else {"result": res}
            out["ok"] = bool(out.get("ok", True))
            out["result"] = res
            out["status"] = status
            handler._send_json(out)
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/v10/temporal/store", exc)
            handler._send_json({"ok": False, "error": str(exc), "workspace": ws, "fallback": True}, 500)

    @router.post("/api/v10/embeddings/index")
    def _v10_embed_index(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        ws = str(data.get("workspace", "all")).strip() or "all"
        limit = safe_int(data.get("limit", 200), default=200, min_v=1, max_v=5000)
        force = bool(data.get("force", False))
        try:
            from cognitive_v10_engine import get_v10_cognitive_status, index_neural_embeddings

            res = index_neural_embeddings(db, workspace=ws, limit=limit, force=force)
            invalidate_cache()
            status = get_v10_cognitive_status(db, workspace=ws)
            out = dict(res) if isinstance(res, dict) else {"result": res}
            out["ok"] = bool(out.get("ok", True))
            out["result"] = res
            out["status"] = status
            handler._send_json(out)
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/v10/embeddings/index", exc)
            handler._send_json({"ok": False, "error": str(exc), "workspace": ws, "fallback": True}, 500)

    @router.post("/api/v11/neural/train")
    def _v11_train(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        epochs = safe_int(data.get("epochs", 40), default=40, min_v=1, max_v=500)
        lr = _safe_float(data.get("lr", 0.015), default=0.015, min_v=1e-5, max_v=1.0)
        hebbian_sync = _safe_bool(data.get("hebbian_sync", True), default=True)
        try:
            from neural_cortex_engine import get_neural_cortex_status, train_personal_neural_ranker

            res = train_personal_neural_ranker(db, epochs=epochs, lr=lr, hebbian_sync=hebbian_sync)
            invalidate_cache()
            status = get_neural_cortex_status(db)
            handler._send_json({"ok": True, "training": res, "status": status})
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/v11/neural/train", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)

    @router.post("/api/v11/neural/feedback")
    def _v11_feedback(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        memory_id = safe_int(data.get("memory_id"), default=0, min_v=0)
        if memory_id <= 0:
            handler._send_json({"ok": False, "error": "memory_id is required"}, 400)
            return
        useful = _safe_bool(data.get("useful", True), default=True)
        query = str(data.get("query", "") or "").strip()
        source = str(data.get("source", "ui") or "ui").strip() or "ui"
        try:
            from neural_cortex_engine import get_neural_cortex_status, record_neural_feedback

            res = record_neural_feedback(db, memory_id=memory_id, useful=useful, query=query, source=source)
            status = get_neural_cortex_status(db)
            handler._send_json({"ok": True, "feedback": res, "status": status})
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/v11/neural/feedback", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)

    @router.post("/api/v11/neural/warmup")
    def _v11_warmup(handler: Any, body: Any, db: Any, **_kw: Any) -> None:
        data = body if isinstance(body, dict) else {}
        load_reranker = _safe_bool(data.get("load_reranker", True), default=True)
        index_limit = safe_int(data.get("index_limit", 2000), default=2000, min_v=0, max_v=20000)
        try:
            from neural_cortex_engine import get_neural_cortex_status, warmup_neural_models

            res = warmup_neural_models(db=db, load_reranker=load_reranker, index_limit=index_limit)
            invalidate_cache()
            status = get_neural_cortex_status(db)
            handler._send_json({"ok": True, "warmup": res, "status": status})
        except Exception as exc:
            log_error("routes_cognitive", "POST /api/v11/neural/warmup", exc)
            handler._send_json({"ok": False, "error": str(exc), "fallback": True}, 500)
