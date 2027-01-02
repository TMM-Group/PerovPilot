"""Short lived, read-only ShanHai 2.1 stdio MCP client.

Only the operator can choose the executable and library. Browser requests cannot
supply commands, paths, MCP methods or arbitrary tool arguments.
"""
import json
import os
import subprocess
import sys
import threading
from pathlib import Path

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

_WORKERS = threading.BoundedSemaphore(2)


class Query(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)
    query: str = Field(min_length=1, max_length=360, pattern=r"^[^\x00]+$")
    offset: int = Field(default=0, ge=0, le=1000000)


def _settings():
    script = Path(os.getenv("PEROVPILOT_SHANHAI", ""))
    library = Path(os.getenv("PEROVPILOT_LIBRARY", ""))
    if (script.is_absolute() and library.is_absolute() and script.name == "shanhai.py"
            and script.is_file() and library.is_dir()):
        return script, library
    return None


def configured():
    return _settings() is not None


def search(goal: Query):
    settings = _settings()
    if not settings:
        raise HTTPException(503, "Configure PEROVPILOT_SHANHAI and PEROVPILOT_LIBRARY first.")
    script, library = settings
    messages = [
        {"id": 1, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "PerovPilot", "version": "0.11.0"}}},
        {"method": "notifications/initialized"},
        {"id": 2, "method": "tools/call", "params": {"name": "shanhai_search", "arguments": {
            "query": goal.query, "limit": 25, "offset": goal.offset, "hit_limit": 5}}},
    ]
    data = "".join(json.dumps({"jsonrpc": "2.0", **m}) + "\n" for m in messages)
    keys = {"SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"}
    env = {key: value for key, value in os.environ.items() if key.upper() in keys}
    if not _WORKERS.acquire(blocking=False):
        raise HTTPException(429, "ShanHai is busy. Retry shortly.")
    try:
        process = subprocess.run(
            [sys.executable, "-I", "-B", "-X", "utf8", str(script), "mcp", "--library", str(library)],
            input=data.encode(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env=env, cwd=script.parent, timeout=18, check=True,
        )
        if len(process.stdout) > 2_000_000:
            raise ValueError()
        start, reply = [json.loads(line) for line in process.stdout.splitlines() if line.strip()]
        if (start["id"] != 1 or start["result"]["serverInfo"]["name"] != "shanhai-library"
                or reply["id"] != 2 or reply["result"].get("isError")):
            raise ValueError()
        payload = json.loads(reply["result"]["content"][0]["text"])
        records = []
        for p in payload["papers"][:25]:
            # Explicit allow-list. Do not pass paths, abstracts, notes or PDF text.
            record = {k: str(p.get(k) or "")[:1024] for k in (
                "id", "title_en", "title_zh", "doi", "year", "journal", "journal_abbr", "match")}
            record["hits"] = [{"page": int(hit["page"]), "si": bool(hit.get("si"))}
                              for hit in p.get("hits", [])[:5]]
            records.append(record)
        return {"count": int(payload["count"]), "papers": records}
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, KeyError,
            AttributeError, IndexError, RecursionError):
        raise HTTPException(502, "Check ShanHai 2.1, your query and the local index.") from None
    finally:
        _WORKERS.release()
