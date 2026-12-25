#!/usr/bin/env python3
"""Turn DevTools HAR or cURL into mautrix-gvoice JSON (stdout or -o). Never prints values on stderr."""
from __future__ import annotations

import argparse
import json
import re
import shlex
import sys
from pathlib import Path

EXPORT_KEYS = (
    "SID",
    "HSID",
    "SSID",
    "OSID",
    "APISID",
    "SAPISID",
    "__Secure-1PSIDTS",
    "COMPASS",
)


def parse_cookie_header(header: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for part in header.split(";"):
        part = part.strip()
        if not part or "=" not in part:
            continue
        name, value = part.split("=", 1)
        if name.strip():
            out[name.strip()] = value.strip()
    return out


def parse_curl_text(text: str) -> dict[str, str]:
    text = text.strip()
    if not text:
        return {}
    if text.lower().startswith("cookie:"):
        return parse_cookie_header(text.split(":", 1)[1])
    try:
        tokens = shlex.split(text, posix=True)
    except ValueError:
        tokens = text.split()
    cookies: dict[str, str] = {}
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok in ("-H", "--header") and i + 1 < len(tokens):
            header = tokens[i + 1]
            if header.lower().startswith("cookie:"):
                cookies.update(parse_cookie_header(header.split(":", 1)[1]))
            i += 2
            continue
        if tok in ("-b", "--cookie") and i + 1 < len(tokens):
            cookies.update(parse_cookie_header(tokens[i + 1]))
            i += 2
            continue
        i += 1
    if not cookies:
        match = re.search(r"(?i)-H\s+['\"]cookie:\s*([^'\"\\]+)['\"]", text)
        if match:
            cookies.update(parse_cookie_header(match.group(1)))
    return cookies


def parse_har(path: Path) -> dict[str, str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    by_name: dict[str, str] = {}
    voice_names: dict[str, str] = {}
    for entry in data.get("log", {}).get("entries", []):
        url = str(entry.get("request", {}).get("url") or "")
        is_voice = "voice.google.com" in url
        for block in ("request", "response"):
            for c in entry.get(block, {}).get("cookies", []) or []:
                domain = str(c.get("domain") or "")
                name = str(c.get("name") or "")
                value = str(c.get("value") or "")
                if not name or not value or "google" not in domain:
                    continue
                by_name[name] = value
                if is_voice or "voice.google.com" in domain:
                    voice_names[name] = value
        for h in entry.get("request", {}).get("headers", []) or []:
            if str(h.get("name", "")).lower() == "cookie" and is_voice:
                voice_names.update(parse_cookie_header(str(h.get("value") or "")))
    merged = dict(by_name)
    merged.update(voice_names)
    return merged


def slim_for_bridge(raw: dict[str, str]) -> dict[str, str]:
    required = {"SID", "HSID", "SSID", "OSID", "APISID", "SAPISID"}
    out = {k: raw[k] for k in EXPORT_KEYS if k in raw}
    missing = [k for k in required if k not in out]
    if missing:
        print("Missing after export: " + ", ".join(missing), file=sys.stderr)
        print("Sign in at voice.google.com in incognito, then re-export.", file=sys.stderr)
        sys.exit(1)
    return out


def main() -> None:
    p = argparse.ArgumentParser(description="Export Google Voice cookies as JSON for flip2 bridge.")
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--har", type=Path, help="DevTools HAR while logged into voice.google.com")
    g.add_argument("--curl", type=Path, help="File with one Copy as cURL request")
    g.add_argument("--curl-stdin", action="store_true", help="Read cURL from stdin")
    p.add_argument("-o", "--out", type=Path, help="Write JSON file (default stdout)")
    args = p.parse_args()

    if args.har:
        raw = parse_har(args.har)
    elif args.curl:
        raw = parse_curl_text(args.curl.read_text(encoding="utf-8", errors="replace"))
    else:
        raw = parse_curl_text(sys.stdin.read())

    payload = slim_for_bridge(raw)
    text = json.dumps(payload, indent=2)
    if args.out:
        args.out.write_text(text + "\n", encoding="utf-8")
        print(f"Wrote {len(payload)} cookies to {args.out}", file=sys.stderr)
    else:
        sys.stdout.write(text + "\n")


if __name__ == "__main__":
    main()
