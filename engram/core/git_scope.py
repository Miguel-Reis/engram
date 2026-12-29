"""Zero-subprocess Git-Root & Branch-Aware Workspace Resolver (<0.2ms).

Walks up from any filesystem path to the nearest `.git` directory or worktree
pointer file to determine the true repository root name and active branch
without spawning a `git` subprocess (safe inside <40ms PreInvocation hooks).
"""

from __future__ import annotations

import os
from typing import Dict, Tuple

_GIT_SCOPE_CACHE: Dict[str, Tuple[str, str]] = {}
_MAX_CACHE_ENTRIES = 512


def find_git_root(path: str) -> str:
    """Return the normalized path of the nearest enclosing git repository root, or ''."""
    if not path:
        return ""
    raw = str(path).strip().strip('"').strip("'")
    if not raw or ("://" in raw and not raw.startswith("file://")):
        return ""
    try:
        cur = os.path.abspath(raw)
    except Exception:
        return ""
    if os.path.isfile(cur):
        cur = os.path.dirname(cur)
    if not os.path.isdir(cur):
        # Walk up non-existent tail up to 4 levels until an existing dir is found
        probe = cur
        for _ in range(4):
            parent = os.path.dirname(probe)
            if not parent or parent == probe:
                break
            probe = parent
            if os.path.isdir(probe):
                cur = probe
                break
        if not os.path.isdir(cur):
            return ""

    for _ in range(16):
        dot_git = os.path.join(cur, ".git")
        if os.path.isdir(dot_git) or os.path.isfile(dot_git):
            return cur.replace("\\", "/")
        parent = os.path.dirname(cur)
        if not parent or parent == cur:
            break
        cur = parent
    return ""


def _resolve_git_dir(repo_root: str) -> str:
    """Resolve `.git` directory path, handling git worktrees (`.git` file with `gitdir:`)."""
    dot_git = os.path.join(repo_root, ".git")
    if os.path.isdir(dot_git):
        return dot_git
    if os.path.isfile(dot_git):
        try:
            with open(dot_git, "r", encoding="utf-8", errors="ignore") as f:
                first_line = f.readline().strip()
            if first_line.lower().startswith("gitdir:"):
                target = first_line.split(":", 1)[1].strip()
                if not os.path.isabs(target):
                    target = os.path.normpath(os.path.join(repo_root, target))
                if os.path.isdir(target):
                    return target
        except Exception:
            return ""
    return ""


def detect_git_branch(path: str) -> str:
    """Read active branch name directly from `.git/HEAD` in <0.2ms (zero subprocess)."""
    repo_root = find_git_root(path)
    if not repo_root:
        return ""
    git_dir = _resolve_git_dir(repo_root)
    if not git_dir:
        return ""
    head_file = os.path.join(git_dir, "HEAD")
    if not os.path.isfile(head_file):
        return ""
    try:
        with open(head_file, "r", encoding="utf-8", errors="ignore") as f:
            raw = f.readline().strip()
        if raw.startswith("ref:"):
            ref = raw[4:].strip()
            if ref.startswith("refs/heads/"):
                return ref[len("refs/heads/") :]
            return ref.split("/")[-1]
        if len(raw) >= 7:
            return f"detached:{raw[:8]}"
    except Exception:
        return ""
    return ""


def resolve_git_workspace(path: str) -> Tuple[str, str]:
    """Return `(workspace_name_lower, branch_name)` for `path`, or `('', '')` if not in a git repo."""
    if not path:
        return "", ""
    key = str(path).strip().replace("\\", "/")
    cached = _GIT_SCOPE_CACHE.get(key)
    if cached is not None:
        return cached

    repo_root = find_git_root(path)
    if not repo_root:
        res = ("", "")
    else:
        ws_name = os.path.basename(repo_root.rstrip("/")).strip().lower()
        branch = detect_git_branch(repo_root)
        res = (ws_name, branch)

    if len(_GIT_SCOPE_CACHE) >= _MAX_CACHE_ENTRIES:
        _GIT_SCOPE_CACHE.clear()
    _GIT_SCOPE_CACHE[key] = res
    return res


def clear_git_scope_cache() -> None:
    _GIT_SCOPE_CACHE.clear()


__all__ = [
    "clear_git_scope_cache",
    "detect_git_branch",
    "find_git_root",
    "resolve_git_workspace",
]
