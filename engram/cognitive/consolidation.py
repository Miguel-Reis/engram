"""Sleep-Time Memory Consolidation & Portable JSONL Export/Import (Engram v12.0).

Inspired by Letta/Mem0 sleep-time compute:
1. Consolidates repetitive `code_change` / file-edit boilerplate memories into
   concise, high-signal semantic architectural summaries (`tier='semantic'`),
   marking superseded zero-access clutter cleanly without deleting pinned,
   human-locked, or canonical rule/decision memories.
2. Provides zero-leak portable JSONL snapshot export & import (`engram.snapshot.v1`),
   passing all records through the Pre-Store Secret Redaction Firewall.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from engram.core.secret_firewall import redact_secrets
from engram.core.utils import utc_now_iso

SNAPSHOT_SCHEMA = "engram.snapshot.v1"

_PROTECTED_CATEGORIES = frozenset(
    {"rule", "learned_rule", "directive", "decision", "security", "preference"}
)


def _parse_iso_utc(raw: str) -> Optional[datetime]:
    s = (raw or "").strip()
    if not s:
        return None
    try:
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _is_boilerplate_edit(row: Dict[str, Any]) -> bool:
    cat = str(row.get("category") or "").strip().lower()
    topic = str(row.get("topic") or "").strip().lower()
    fact = str(row.get("fact") or "").strip().lower()
    if cat in ("code_change", "file_edit"):
        return True
    if topic.startswith("ficheiro ") and ("modificado via" in fact or "última edição:" in fact or "path:" in fact):
        return True
    return False


def run_sleep_time_consolidation(
    db: Any,
    workspace: str = "all",
    stale_days: int = 14,
    min_group_size: int = 3,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """
    Consolidate repetitive boilerplate file-edit rows into concise workspace
    semantic summaries and mark superseded zero-access clutter.
    """
    ws_norm = (workspace or "all").strip().lower() or "all"
    cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, int(stale_days)))
    min_grp = max(2, int(min_group_size))
    now_iso = utc_now_iso()

    with db._connect() as conn:
        if ws_norm == "all":
            rows = conn.execute(
                """
                SELECT id, workspace, topic, fact, category, tags, importance,
                       COALESCE(access_count, 0) AS access_count,
                       COALESCE(human_locked, 0) AS human_locked,
                       created_at, last_accessed
                FROM memories
                WHERE superseded_by IS NULL
                  AND (valid_to IS NULL OR valid_to = '')
                ORDER BY id ASC;
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, workspace, topic, fact, category, tags, importance,
                       COALESCE(access_count, 0) AS access_count,
                       COALESCE(human_locked, 0) AS human_locked,
                       created_at, last_accessed
                FROM memories
                WHERE LOWER(workspace) = ?
                  AND superseded_by IS NULL
                  AND (valid_to IS NULL OR valid_to = '')
                ORDER BY id ASC;
                """,
                (ws_norm,),
            ).fetchall()

    candidates_by_ws: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    stale_zero_access_ids: List[int] = []

    for r in rows:
        d = dict(r)
        if int(d.get("human_locked") or 0) == 1:
            continue
        cat = str(d.get("category") or "").lower()
        tags = str(d.get("tags") or "").lower()
        if cat in _PROTECTED_CATEGORIES or "pinned" in tags or "consolidated" in tags:
            continue
        if not _is_boilerplate_edit(d):
            continue

        acc = int(d.get("access_count") or 0)
        created_dt = _parse_iso_utc(str(d.get("created_at") or ""))
        is_stale_unused = bool(acc == 0 and created_dt is not None and created_dt < cutoff)
        if is_stale_unused:
            stale_zero_access_ids.append(int(d["id"]))
        candidates_by_ws[str(d.get("workspace") or "global").lower()].append(d)

    consolidated_groups: List[Dict[str, Any]] = []
    superseded_total = 0

    for ws_key, items in sorted(candidates_by_ws.items()):
        if len(items) < min_grp:
            continue
        # Summarize unique file basenames / topics into one dense semantic architectural dossier
        file_notes: List[str] = []
        seen_names: set[str] = set()
        source_ids: List[int] = []
        for it in items:
            source_ids.append(int(it["id"]))
            t_label = str(it.get("topic") or "").replace("Ficheiro ", "").strip()
            t_short = t_label.split("(")[0].strip() or t_label
            if t_short.lower() not in seen_names:
                seen_names.add(t_short.lower())
                file_notes.append(t_short)

        summary_topic = f"Consolidated Module Activity ({ws_key})"
        listed = ", ".join(file_notes[:18])
        extra = f" (+{len(file_notes) - 18} more)" if len(file_notes) > 18 else ""
        summary_fact = redact_secrets(
            f"Sleep-time consolidated summary of {len(source_ids)} routine code_change logs in {ws_key}. "
            f"Active touched files: {listed}{extra}."
        )

        new_summary_id: Optional[int] = None
        if not dry_run:
            new_summary_id, _ = db.store_fact(
                topic=summary_topic,
                fact=summary_fact,
                workspace=ws_key,
                category="architecture",
                tags=f"consolidated sleep_time {ws_key}",
                importance=4,
                tier="semantic",
                source_agent="sleep_consolidator",
            )
            ph = ",".join("?" for _ in source_ids)
            with db._connect() as conn:
                conn.execute(
                    f"""
                    UPDATE memories
                    SET superseded_by = ?, valid_to = ?
                    WHERE id IN ({ph}) AND id != ?;
                    """,
                    (new_summary_id, now_iso, *source_ids, new_summary_id),
                )
        superseded_total += len(source_ids)
        consolidated_groups.append(
            {
                "workspace": ws_key,
                "merged_count": len(source_ids),
                "unique_files": len(file_notes),
                "summary_memory_id": new_summary_id,
                "summary_topic": summary_topic,
            }
        )

    return {
        "ok": True,
        "workspace": ws_norm,
        "dry_run": bool(dry_run),
        "groups_consolidated": len(consolidated_groups),
        "memories_superseded": superseded_total,
        "stale_zero_access_detected": len(stale_zero_access_ids),
        "groups": consolidated_groups,
    }


def export_portable_snapshot(
    db: Any,
    workspace: str = "all",
    limit: int = 500,
    include_superseded: bool = False,
) -> Dict[str, Any]:
    """Export memories and checkpoints as a zero-leak portable JSONL snapshot."""
    ws_norm = (workspace or "all").strip().lower() or "all"
    lim = max(1, min(5000, int(limit or 500)))
    sup_clause = "" if include_superseded else "AND superseded_by IS NULL AND (valid_to IS NULL OR valid_to = '')"

    with db._connect() as conn:
        if ws_norm == "all":
            mem_rows = conn.execute(
                f"""
                SELECT id, workspace, topic, fact, category, tags, importance, tier,
                       COALESCE(git_branch, '') AS git_branch,
                       COALESCE(human_locked, 0) AS human_locked,
                       created_at
                FROM memories
                WHERE 1=1 {sup_clause}
                ORDER BY importance DESC, id DESC
                LIMIT ?;
                """,
                (lim,),
            ).fetchall()
            cp_rows = conn.execute("SELECT workspace, project, goal, status, key_files FROM checkpoints;").fetchall()
        else:
            mem_rows = conn.execute(
                f"""
                SELECT id, workspace, topic, fact, category, tags, importance, tier,
                       COALESCE(git_branch, '') AS git_branch,
                       COALESCE(human_locked, 0) AS human_locked,
                       created_at
                FROM memories
                WHERE LOWER(workspace) = ? {sup_clause}
                ORDER BY importance DESC, id DESC
                LIMIT ?;
                """,
                (ws_norm, lim),
            ).fetchall()
            cp_rows = conn.execute(
                "SELECT workspace, project, goal, status, key_files FROM checkpoints WHERE LOWER(workspace) = ?;",
                (ws_norm,),
            ).fetchall()

    records: List[Dict[str, Any]] = []
    for r in mem_rows:
        records.append(
            {
                "record_type": "memory",
                "workspace": str(r["workspace"] or "global"),
                "topic": redact_secrets(str(r["topic"] or "")),
                "fact": redact_secrets(str(r["fact"] or "")),
                "category": str(r["category"] or "general"),
                "tags": str(r["tags"] or ""),
                "importance": int(r["importance"] or 3),
                "tier": str(r["tier"] or "semantic"),
                "git_branch": str(r["git_branch"] or ""),
                "human_locked": int(r["human_locked"] or 0),
                "created_at": str(r["created_at"] or ""),
            }
        )
    for cp in cp_rows:
        records.append(
            {
                "record_type": "checkpoint",
                "workspace": str(cp["workspace"] or "global"),
                "project": redact_secrets(str(cp["project"] or "")),
                "goal": redact_secrets(str(cp["goal"] or "")),
                "status": redact_secrets(str(cp["status"] or "")),
                "key_files": redact_secrets(str(cp["key_files"] or "")),
            }
        )

    header = {
        "schema": SNAPSHOT_SCHEMA,
        "exported_at": utc_now_iso(),
        "workspace": ws_norm,
        "record_count": len(records),
    }
    jsonl_lines = [json.dumps(header, ensure_ascii=False)] + [
        json.dumps(rec, ensure_ascii=False) for rec in records
    ]
    return {
        "ok": True,
        "schema": SNAPSHOT_SCHEMA,
        "workspace": ws_norm,
        "record_count": len(records),
        "records": records,
        "jsonl": "\n".join(jsonl_lines),
    }


def import_portable_snapshot(
    db: Any,
    jsonl_text: str = "",
    records: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Import a portable JSONL snapshot safely through the Secret Redaction Firewall."""
    parsed_records: List[Dict[str, Any]] = []
    if isinstance(records, list):
        parsed_records.extend(r for r in records if isinstance(r, dict))
    if jsonl_text:
        for line in jsonl_text.splitlines():
            s = line.strip()
            if not s or not s.startswith("{"):
                continue
            try:
                obj = json.loads(s)
            except json.JSONDecodeError:
                continue
            if isinstance(obj, dict) and obj.get("record_type") in ("memory", "checkpoint"):
                parsed_records.append(obj)

    imported_memories = 0
    imported_checkpoints = 0
    skipped = 0

    for rec in parsed_records:
        rtype = rec.get("record_type")
        if rtype == "memory":
            topic = redact_secrets(str(rec.get("topic") or "").strip())
            fact = redact_secrets(str(rec.get("fact") or "").strip())
            if not topic or not fact:
                skipped += 1
                continue
            db.store_fact(
                topic=topic,
                fact=fact,
                workspace=str(rec.get("workspace") or "global"),
                category=str(rec.get("category") or "general"),
                tags=str(rec.get("tags") or ""),
                importance=int(rec.get("importance") or 3),
                tier=str(rec.get("tier") or "") or None,
                source_agent="snapshot_import",
                human_locked=int(rec.get("human_locked") or 0),
                git_branch=str(rec.get("git_branch") or ""),
            )
            imported_memories += 1
        elif rtype == "checkpoint":
            ws = str(rec.get("workspace") or "global").strip() or "global"
            db.save_checkpoint(
                workspace=ws,
                project=redact_secrets(str(rec.get("project") or ws)),
                goal=redact_secrets(str(rec.get("goal") or "")),
                status=redact_secrets(str(rec.get("status") or "")),
                key_files=redact_secrets(str(rec.get("key_files") or "")),
            )
            imported_checkpoints += 1
        else:
            skipped += 1

    return {
        "ok": True,
        "imported_memories": imported_memories,
        "imported_checkpoints": imported_checkpoints,
        "skipped": skipped,
    }


def _cli_main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Engram v12.0 Consolidation & Portable Snapshot CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_cons = sub.add_parser("consolidate", help="Run sleep-time boilerplate consolidation")
    p_cons.add_argument("--workspace", default="all")
    p_cons.add_argument("--stale-days", type=int, default=14)
    p_cons.add_argument("--dry-run", action="store_true")

    p_exp = sub.add_parser("export", help="Export portable JSONL snapshot")
    p_exp.add_argument("--workspace", default="all")
    p_exp.add_argument("--limit", type=int, default=500)
    p_exp.add_argument("--out", default="")

    p_imp = sub.add_parser("import", help="Import portable JSONL snapshot")
    p_imp.add_argument("--file", required=True)

    args = parser.parse_args(argv)
    from db_engine import BrainDB

    db = BrainDB()
    if args.cmd == "consolidate":
        res = run_sleep_time_consolidation(db, workspace=args.workspace, stale_days=args.stale_days, dry_run=args.dry_run)
        print(json.dumps(res, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == "export":
        res = export_portable_snapshot(db, workspace=args.workspace, limit=args.limit)
        if args.out:
            with open(args.out, "w", encoding="utf-8") as f:
                f.write(res["jsonl"] + "\n")
            print(json.dumps({k: v for k, v in res.items() if k not in ("jsonl", "records")}, indent=2))
        else:
            print(res["jsonl"])
        return 0
    if args.cmd == "import":
        with open(args.file, "r", encoding="utf-8") as f:
            txt = f.read()
        res = import_portable_snapshot(db, jsonl_text=txt)
        print(json.dumps(res, indent=2, ensure_ascii=False))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(_cli_main(sys.argv[1:]))


__all__ = [
    "SNAPSHOT_SCHEMA",
    "export_portable_snapshot",
    "import_portable_snapshot",
    "run_sleep_time_consolidation",
]
