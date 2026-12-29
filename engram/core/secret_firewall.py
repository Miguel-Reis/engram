"""Zero-dependency Pre-Store Secret & PII Redaction Firewall for Engram v11.3+.

Scans and redacts API keys, OAuth/Bearer tokens, Telegram/Slack/GitHub/AWS/OpenAI/
Anthropic/Stripe/Google credentials, JWTs, PEM private keys, and URL credentials
before any fact, checkpoint, rule, or vault markdown is written to disk.
"""

from __future__ import annotations

import re
from typing import Dict, List, Tuple

REDACTED_TOKEN = "[REDACTED_SECRET]"

# Ordered from most specific / multi-line to narrower single-line token patterns
_TYPED_SECRET_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    (
        "PEM_PRIVATE_KEY",
        re.compile(
            r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----",
            re.MULTILINE,
        ),
    ),
    (
        "PEM_PRIVATE_KEY_HEADER",
        re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----"),
    ),
    ("GOOGLE_API_KEY", re.compile(r"\bAIza[0-9A-Za-z\-_]{20,}\b")),
    ("GOOGLE_OAUTH_TOKEN", re.compile(r"\bya29\.[0-9A-Za-z\-_]{20,}\b")),
    ("ANTHROPIC_API_KEY", re.compile(r"\bsk-ant-[0-9A-Za-z_\-]{16,}\b")),
    ("OPENAI_API_KEY", re.compile(r"\bsk-(?:proj-|svcacct-)?[0-9A-Za-z_\-]{16,}\b")),
    ("STRIPE_LIVE_KEY", re.compile(r"\b(?:sk|rk)_live_[0-9a-zA-Z]{20,}\b")),
    ("GITHUB_PAT", re.compile(r"\bgithub_pat_[0-9A-Za-z_]{25,}\b")),
    ("GITHUB_TOKEN", re.compile(r"\bgh[pousr]_[0-9A-Za-z]{20,}\b")),
    ("AWS_ACCESS_KEY", re.compile(r"\b(?:AKIA|ASIA|AROA)[0-9A-Z]{16}\b")),
    ("SLACK_TOKEN", re.compile(r"\bxox[baprs]-[0-9a-zA-Z\-]{10,}\b")),
    ("HUGGINGFACE_TOKEN", re.compile(r"\bhf_[0-9a-zA-Z]{20,}\b")),
    ("TELEGRAM_BOT_TOKEN", re.compile(r"\b\d{8,11}:[A-Za-z0-9_-]{30,55}\b")),
    ("BEARER_TOKEN", re.compile(r"\bBearer\s+[0-9A-Za-z\-._~+/]{20,}=*")),
    (
        "JWT_TOKEN",
        re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"),
    ),
    (
        "URL_CREDENTIALS",
        re.compile(
            r"\b(?:https?|postgres|postgresql|mysql|mongodb(?:\+srv)?|redis|amqp)://[^:\s/@]+:[^@\s/]+@",
            re.IGNORECASE,
        ),
    ),
)

_SECRET_KV_QUOTED_RE = re.compile(
    r"((?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|bot[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*['\"])([^'\"]{8,})(['\"])",
    re.IGNORECASE,
)
_SECRET_KV_BARE_RE = re.compile(
    r"((?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|bot[_-]?token|client[_-]?secret)\s*=\s*)([A-Za-z0-9_\-./+]{16,})(?=[\s,;]|$)",
    re.IGNORECASE,
)


def _safe_preview(raw: str) -> str:
    s = raw.strip()
    if len(s) <= 10:
        return "***"
    return f"{s[:4]}...{s[-3:]}"


def scan_secrets_typed(text: str) -> List[Dict[str, str]]:
    """Return structured, non-leaking secret detections (`type`, `preview`)."""
    if not text:
        return []
    s = str(text)
    findings: List[Dict[str, str]] = []
    seen_spans: List[Tuple[int, int]] = []

    def _overlaps(start: int, end: int) -> bool:
        return any(not (end <= a or start >= b) for a, b in seen_spans)

    for sec_type, pat in _TYPED_SECRET_PATTERNS:
        for m in pat.finditer(s):
            if _overlaps(m.start(), m.end()):
                continue
            seen_spans.append((m.start(), m.end()))
            findings.append({"type": sec_type, "preview": _safe_preview(m.group(0))})

    for pat in (_SECRET_KV_QUOTED_RE, _SECRET_KV_BARE_RE):
        for m in pat.finditer(s):
            val_start, val_end = m.start(2), m.end(2)
            if _overlaps(val_start, val_end):
                continue
            if m.group(2) == REDACTED_TOKEN:
                continue
            seen_spans.append((val_start, val_end))
            findings.append({"type": "SECRET_KV_ASSIGNMENT", "preview": _safe_preview(m.group(2))})

    return findings


def scan_secrets(text: str) -> List[str]:
    """Backward-compatible list of matched secret snippets (or typed tags)."""
    if not text:
        return []
    s = str(text)
    out: List[str] = []
    for _, pat in _TYPED_SECRET_PATTERNS:
        out.extend(m.group(0) for m in pat.finditer(s))
    for pat in (_SECRET_KV_QUOTED_RE, _SECRET_KV_BARE_RE):
        for m in pat.finditer(s):
            if m.group(2) != REDACTED_TOKEN:
                out.append(m.group(0))
    return out


def contains_secret(text: str) -> bool:
    """Fast check returning True if any secret or credential pattern is present."""
    return bool(scan_secrets_typed(text))


def redact_secrets(text: str) -> str:
    """Redact all detected secrets in `text` to `[REDACTED_SECRET]`."""
    if not text:
        return ""
    out = str(text)
    for sec_type, pat in _TYPED_SECRET_PATTERNS:
        if sec_type == "URL_CREDENTIALS":
            out = pat.sub(
                lambda m: f"{m.group(0).split('://', 1)[0]}://{REDACTED_TOKEN}@",
                out,
            )
        else:
            out = pat.sub(REDACTED_TOKEN, out)
    out = _SECRET_KV_QUOTED_RE.sub(rf"\1{REDACTED_TOKEN}\3", out)
    out = _SECRET_KV_BARE_RE.sub(rf"\1{REDACTED_TOKEN}", out)
    return out


__all__ = [
    "REDACTED_TOKEN",
    "contains_secret",
    "redact_secrets",
    "scan_secrets",
    "scan_secrets_typed",
]
