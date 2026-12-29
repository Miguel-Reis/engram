"""Comprehensive hermetic verification suite for Engram v11.3 -> v12.0 hardening."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path


def test_secret_firewall_redacts_all_major_credential_types(isolated_db) -> None:
    from engram.core.secret_firewall import contains_secret, redact_secrets, scan_secrets_typed

    sample = (
        "google=AIzaSyD1234567890abcdefABCDEF1234567890 "
        "openai=sk-proj-abcdefghijklmnopqrstuvwxyz123456 "
        "github=ghp_1234567890abcdefghijklmnopqrstuvwxyz "
        "tg=123456789:ABCDEFGHijklmnopQRSTUVwxyz0123456789 "
        "aws=AKIAIOSFODNN7EXAMPLE "
        "pg=postgresql://admin:supersecret@db.local:5432/app "
        "jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturetokenvalue123"
    )
    assert contains_secret(sample) is True
    findings = scan_secrets_typed(sample)
    found_types = {f["type"] for f in findings}
    assert {
        "GOOGLE_API_KEY",
        "OPENAI_API_KEY",
        "GITHUB_TOKEN",
        "TELEGRAM_BOT_TOKEN",
        "AWS_ACCESS_KEY",
        "URL_CREDENTIALS",
        "JWT_TOKEN",
    }.issubset(found_types)

    cleaned = redact_secrets(sample)
    for leaked in ("AIzaSyD123456", "sk-proj-abc", "ghp_123456", "supersecret", "AKIAIOSFODNN7EXAMPLE", "ABCDEFGHijklmnop"):
        assert leaked not in cleaned
    assert "[REDACTED_SECRET]" in cleaned

    # Verify save_checkpoint also applies redaction across fields
    isolated_db.save_checkpoint(
        workspace="sec_ws",
        project="sec_ws",
        goal="Deploy with AIzaSyD1234567890abcdefABCDEF1234567890",
        status="active",
        notes="tg=123456789:ABCDEFGHijklmnopQRSTUVwxyz0123456789",
    )
    cp = isolated_db.get_checkpoint("sec_ws")
    assert cp is not None
    assert "AIzaSyD" not in cp["goal"] and "[REDACTED_SECRET]" in cp["goal"]
    assert "ABCDEFGHijklmnop" not in cp["notes"] and "[REDACTED_SECRET]" in cp["notes"]


def test_mlp_leak_free_training_real_features_and_implicit_citation_rl(isolated_db, monkeypatch) -> None:
    monkeypatch.setenv("ENGRAM_NEURAL_OFFLINE", "1")
    from neural_cortex_engine import (
        evaluate_implicit_citations,
        get_memory_utilization_stats,
        get_neural_cortex_status,
        record_injection_trace,
        record_neural_feedback,
        train_personal_neural_ranker,
    )

    ids = []
    for idx in range(6):
        mid, _ = isolated_db.store_fact(
            topic=f"Module Alpha_{idx} Architecture",
            fact=f"Detailed design notes for Alpha_{idx} handler and SQLite WAL pipeline {idx}.",
            workspace="brain_mcp",
            category="architecture",
            importance=4,
        )
        ids.append(mid)

    # Record injection trace with real query-time scores
    injected = [
        {"id": ids[0], "bm25_norm": 0.82, "neural_cosine": 0.76, "cross_score": 0.81, "ppr_score": 0.12},
        {"id": ids[1], "bm25_norm": 0.21, "neural_cosine": 0.19, "cross_score": 0.22, "ppr_score": 0.0},
    ]
    n_traced = record_injection_trace(isolated_db, "conv_rl_1", "brain_mcp", "Alpha_0 WAL", injected)
    assert n_traced == 2

    # Assistant cites Alpha_0 -> implicit positive citation RL
    rl_res = evaluate_implicit_citations(
        isolated_db,
        conversation_id="conv_rl_1",
        workspace="brain_mcp",
        assistant_text="Updated Module Alpha_0 Architecture handler to tune SQLite WAL.",
        modified_files=[],
        is_user_correction=False,
    )
    assert rl_res["cited_count"] == 1
    assert ids[0] in rl_res["cited_ids"]

    util = get_memory_utilization_stats(isolated_db, workspace="brain_mcp")
    assert util["total_injections"] == 2
    assert util["cited_injections"] == 1
    assert util["utilization_pct"] == 50.0

    # Explicit feedback also stores real features
    fb = record_neural_feedback(isolated_db, memory_id=ids[1], useful=False, query="Alpha_0 WAL", source="ui")
    assert fb["ok"] is True and fb["has_real_features"] is True

    # Verify stored feedback rows persisted real non-null features
    with isolated_db._connect() as conn:
        fb_rows = conn.execute(
            "SELECT has_real_features, bm25_norm, neural_cosine, cross_score FROM neural_feedback_log;"
        ).fetchall()
    assert len(fb_rows) >= 2
    assert all(int(r["has_real_features"]) == 1 and r["neural_cosine"] is not None for r in fb_rows)

    # Train MLP: verify honest hold-out validation & calibrated prior gating (<30 real feedback -> contrastive_prior)
    tr = train_personal_neural_ranker(isolated_db, epochs=25, lr=0.015, hebbian_sync=True)
    assert tr["ok"] is True
    assert tr["synthetic_leakage_removed"] is True
    assert tr["calibration_mode"] == "contrastive_prior"
    assert tr["mlp_blend_weight"] == 0.15
    assert tr["val_samples"] >= 2
    assert 0.0 <= tr["val_auc"] <= 1.0
    assert tr["final_loss"] < tr["initial_loss"]

    st = get_neural_cortex_status(isolated_db, workspace="brain_mcp")
    assert st["personal_mlp"]["calibration_mode"] == "contrastive_prior"
    assert st["memory_utilization"]["utilization_pct"] == 50.0


def test_rule_distiller_precision_gate_rejects_casual_chat_and_accepts_rules(isolated_db) -> None:
    from rule_distiller_engine import detect_correction_signal, passes_rule_precision_gate, record_correction

    garbage_prompts = [
        "sim faz o que achares que vai ser melhor",
        "sim faz isso e verifica tambem o codigo está correto la",
        "o que posso fazer com isso de util",
        "se der compact a conversa tudo o que fica para tras vai ser perdido?",
        "nao precisas atualizar pdf basta meter sugestões de melhoria",
        "quanto espaço iria utilizar?",
        "ok avança",
        "podes avançar",
    ]
    for gp in garbage_prompts:
        ok, _ = passes_rule_precision_gate(gp, source="harvest_hook")
        assert ok is False, f"Garbage prompt slipped past precision gate: {gp}"
        assert detect_correction_signal(gp) is None
        res = record_correction(isolated_db, gp, workspace="brain_mcp", source="harvest_hook")
        assert res["ok"] is False and res.get("rejected") is True

    valid_rules = [
        "usa sempre escapeHtml nos onclick do dashboard para evitar XSS",
        "never commit raw API keys to git repositories, always use environment variables",
        "evita usar except pass silencioso sem registar erro no logger",
    ]
    for vr in valid_rules:
        ok, reason = passes_rule_precision_gate(vr, source="harvest_hook")
        assert ok is True, f"Valid rule wrongly rejected ({reason}): {vr}"
        assert detect_correction_signal(vr) is not None


def test_voice_detector_zero_false_positives_on_typed_portuguese() -> None:
    from voice_brain_engine import analyze_voice_input

    typed_prompts = [
        "se der compact a conversa tudo o que fica para tras vai ser perdido?",
        "a dashboard do brain está a dar exaust a 1 core inteiro do cpu quando está aberta",
        "corre uma auditoria total ao projeto e mostra pontos fortes falhas e melhorias novas",
        "por favor verifica porque o servidor está lento ao arrancar no windows",
        "então o que achas desta arquitetura para o motor de pesquisa?",
        "basicamente quero melhorar o layout da página principal sem quebrar o resto",
    ]
    for tp in typed_prompts:
        res = analyze_voice_input(tp, has_audio_media=False)
        assert res["is_voice_likely"] is False, f"Typed prompt falsely detected as voice: {tp} -> {res}"

    genuine_voice = analyze_voice_input(
        "olha lá abre o web dashboard ponto py e vê lá se consegues otimizar",
        has_audio_media=False,
    )
    assert genuine_voice["is_voice_likely"] is True
    assert "web_dashboard.py" in genuine_voice["clean_query"]


def test_offline_retrieval_eval_harness_meets_quality_gates() -> None:
    from engram.cognitive.eval_harness import run_retrieval_eval

    res_h = run_retrieval_eval(mode="hybrid", top_k=5, offline=True)
    assert res_h["ok"] is True
    assert res_h["queries_count"] >= 15
    assert res_h["mrr_at_k"] >= 0.70, f"Hybrid MRR@5 below threshold: {res_h}"
    assert res_h["recall_at_k"] >= 0.80, f"Hybrid Recall@5 below threshold: {res_h}"
    assert res_h["gates_passed"] is True

    res_n = run_retrieval_eval(mode="neural", top_k=5, offline=True)
    assert res_n["ok"] is True
    assert res_n["mrr_at_k"] >= 0.70, f"Neural MRR@5 below threshold: {res_n}"
    assert res_n["recall_at_k"] >= 0.80, f"Neural Recall@5 below threshold: {res_n}"


def test_mcp_core_profile_cuts_schema_size_by_over_70_percent(isolated_db, monkeypatch) -> None:
    import server

    server.db = isolated_db
    full_tools = server.mcp.get_exposed_tool_schemas(profile="full")
    core_tools = server.mcp.get_exposed_tool_schemas(profile="core")
    full_chars = len(json.dumps(full_tools))
    core_chars = len(json.dumps(core_tools))
    assert len(core_tools) == 8
    assert core_chars < full_chars * 0.32, f"Core profile did not shrink schema enough: {core_chars} vs {full_chars}"

    # Verify progressive disclosure: tools/list respects ENGRAM_MCP_PROFILE=core while tools/call still invokes any tool
    monkeypatch.setenv("ENGRAM_MCP_PROFILE", "core")
    listed = server.mcp.handle_request({"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}})
    assert len(listed["result"]["tools"]) == 8
    called_hidden = server.mcp.handle_request(
        {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "brain_stats", "arguments": {}}}
    )
    assert called_hidden["result"]["isError"] is False

    admin_eval = server.brain_admin(action="utilization", workspace="all")
    parsed = json.loads(admin_eval)
    assert parsed["ok"] is True and "utilization_pct" in parsed


def test_prompt_cache_safe_prefix_and_no_hardcoded_vanity_iq(isolated_db) -> None:
    import brain_inject

    isolated_db.store_fact(
        topic="Pinned Rule",
        fact="Always validate inputs.",
        workspace="brain_mcp",
        category="directive",
        tags="pinned",
        importance=5,
    )
    mems = isolated_db.search_memories("validate inputs", workspace="brain_mcp", n_results=4)
    delta_turn_2 = {
        "is_delta_turn": True,
        "turn_number": 2,
        "cached_count": 3,
        "delta_saved_tokens": 250,
        "scout_unchanged": True,
        "delta_memories": mems,
    }
    delta_turn_9 = {
        "is_delta_turn": True,
        "turn_number": 9,
        "cached_count": 14,
        "delta_saved_tokens": 1100,
        "scout_unchanged": True,
        "delta_memories": mems,
    }
    out2 = brain_inject.build_ephemeral_context(
        mems, {"project": "brain_mcp", "goal": "Ship v12", "status": "Ativo", "key_files": "server.py"},
        "brain_mcp", delta_info=delta_turn_2, user_query="validate inputs", db=isolated_db,
    )
    out9 = brain_inject.build_ephemeral_context(
        mems, {"project": "brain_mcp", "goal": "Ship v12", "status": "Ativo", "key_files": "server.py"},
        "brain_mcp", delta_info=delta_turn_9, user_query="validate inputs", db=isolated_db,
    )
    assert "iq=99.8%" not in out2
    assert "turn=#" not in out2 and "saved=~" not in out2
    # Byte-identical static prefix across turns 2 and 9 for KV-Cache stability
    static2 = out2.split("[BRAIN_DYNAMIC]")[0]
    static9 = out9.split("[BRAIN_DYNAMIC]")[0]
    assert static2 == static9


def test_git_root_branch_scoping_and_sleep_time_consolidation_and_portable_snapshot(isolated_db, tmp_path) -> None:
    from engram.cognitive.consolidation import (
        export_portable_snapshot,
        import_portable_snapshot,
        run_sleep_time_consolidation,
    )
    from engram.core.git_scope import detect_git_branch, resolve_git_workspace

    # 1. Fake nested git repo under container folder 'antigravity-projects/my_tool'
    repo_root = tmp_path / "antigravity-projects" / "my_tool"
    (repo_root / ".git").mkdir(parents=True)
    (repo_root / ".git" / "HEAD").write_text("ref: refs/heads/feature/auth-v2\n", encoding="utf-8")
    nested_src = repo_root / "src" / "handlers"
    nested_src.mkdir(parents=True)

    ws_name, br = resolve_git_workspace(str(nested_src))
    assert ws_name == "my_tool"
    assert br == "feature/auth-v2"
    assert detect_git_branch(str(nested_src)) == "feature/auth-v2"
    assert isolated_db.normalize_workspace(str(nested_src)) == "my_tool"

    # 2. Branch-aware boost in search_memories
    isolated_db.store_fact(
        topic="Auth Token Strategy",
        fact="Use rotating OAuth2 PKCE tokens for feature auth v2.",
        workspace="my_tool",
        category="architecture",
        git_branch="feature/auth-v2",
        importance=4,
    )
    isolated_db.store_fact(
        topic="Legacy Session Strategy",
        fact="Use rotating OAuth2 PKCE tokens on old branch.",
        workspace="my_tool",
        category="architecture",
        git_branch="legacy-v1",
        importance=4,
    )
    hits = isolated_db.search_memories(
        "rotating OAuth2 PKCE tokens", workspace="my_tool", n_results=2, git_branch="feature/auth-v2"
    )
    assert hits and hits[0]["git_branch"] == "feature/auth-v2"

    # 3. Sleep-time consolidation merges repetitive code_change boilerplate into semantic dossier
    for fname in ("app.py", "router.py", "utils.py", "models.py"):
        isolated_db.store_fact(
            topic=f"Ficheiro {fname} (my_tool)",
            fact=f"Path: /repo/{fname} — Última edição: Atualização de código",
            workspace="my_tool",
            category="code_change",
            importance=3,
        )
    cons = run_sleep_time_consolidation(isolated_db, workspace="my_tool", min_group_size=3, dry_run=False)
    assert cons["ok"] is True and cons["groups_consolidated"] == 1 and cons["memories_superseded"] == 4

    # 4. Portable JSONL snapshot roundtrip (with secret redaction)
    snap = export_portable_snapshot(isolated_db, workspace="my_tool", limit=50)
    assert snap["ok"] is True and snap["record_count"] >= 2
    assert "engram.snapshot.v1" in snap["jsonl"]

    from db_engine import BrainDB

    dest_db = BrainDB(db_path=str(tmp_path / "imported.db"))
    imp = import_portable_snapshot(dest_db, jsonl_text=snap["jsonl"])
    assert imp["ok"] is True and imp["imported_memories"] >= 2


def test_dynamic_plan_model_routing_blocks_argon_and_builds_native_swarm_bridge(isolated_db) -> None:
    from runtime_detector import get_plan_available_models, recommend_agent_model, set_plan_available_models
    from swarm_engine import SwarmEngine

    # 1. Plan allowlist blocks deprecated Argon & respects available plan models
    res_set = set_plan_available_models(isolated_db, ["inherit", "flash_lite", "Gemini 4 Argon"])
    assert res_set["ok"] is True
    assert all("argon" not in m.lower() for m in res_set["available_models"])
    plan_cfg = get_plan_available_models(isolated_db, platform_id="antigravity")
    assert plan_cfg["available_models"] == ["inherit", "flash_lite"]

    # When 'flash' isn't in the configured plan, router falls back strictly inside available models
    rec = recommend_agent_model(task="update UI component", role="ui", db=isolated_db, platform_id="antigravity")
    assert rec["recommended_model"] in ("inherit", "flash_lite")
    assert "argon" not in rec["recommended_model"].lower()

    # 2. SwarmEngine initializes & migrates zero 'Argon' references and builds native /swarm bridge
    set_plan_available_models(isolated_db, [])  # restore default dynamic plan tiers
    sw = SwarmEngine(isolated_db)
    pm = sw._resolve_plan_models(goal="Refactor API and UI cleanly")
    assert "argon" not in pm["architect_model"].lower()
    assert "argon" not in pm["dispatcher_model"].lower()

    bridge = sw.build_native_antigravity_swarm_bridge(goal="Refactor API and UI cleanly")
    assert bridge["ok"] is True
    assert bridge["native_swarm_prompt"].startswith("/swarm ")
    assert "argon" not in bridge["native_swarm_prompt"].lower()
    by_name = {w["name"]: w for w in bridge["workers_plan"]}
    assert by_name["ui"]["workspace"] == "share"
    assert by_name["api"]["workspace"] == "share"
    assert by_name["scout"]["workspace"] == "inherit"
    assert by_name["verifier"]["workspace"] == "inherit"


def test_live_memory_snapshot_detects_new_insertions(isolated_db) -> None:
    from web_dashboard import _read_live_memory_snapshot

    snap0 = _read_live_memory_snapshot(isolated_db)
    assert snap0["total_memories"] == 0
    assert snap0["latest_memory_id"] == 0

    mid, created = isolated_db.store_fact(
        topic="SSE Live Star Birth",
        fact="Novas memórias aparecem ao vivo no Brain 3D sem refresh.",
        workspace="brain_mcp",
        category="architecture",
        importance=8,
    )
    assert created is True and mid > 0

    snap1 = _read_live_memory_snapshot(isolated_db, since_id=0)
    assert snap1["total_memories"] == 1
    assert snap1["latest_memory_id"] == mid
    assert snap1["memory_sig"] != snap0["memory_sig"]
    assert snap1["latest_memory"]["topic"] == "SSE Live Star Birth"

    mid2, _ = isolated_db.store_fact(
        topic="Cursor Zoom 3D",
        fact="Scroll do rato aproxima exatamente para onde o ponteiro aponta.",
        workspace="brain_mcp",
        category="ui",
        importance=7,
    )
    snap2 = _read_live_memory_snapshot(isolated_db, since_id=mid)
    assert snap2["total_memories"] == 2
    assert snap2["latest_memory_id"] == mid2
    assert any(m["id"] == mid2 for m in snap2["added_memories"])
    assert "swarm_office_sig" in snap2



