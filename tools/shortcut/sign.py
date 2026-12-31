#!/usr/bin/env python3
"""
ショートカットの plist を署名サービス（Shortcuty）で署名し、中身が変わっていないかを確かめてから書き出す。

    python3 tools/shortcut/sign.py <plist> <書き出す .shortcut> <ショートカットの名前>

Shortcuty は scaxyz/shortcut-signing-server と同じ API（JSON の shortcutName と、XML の plist の shortcut）を受け、
署名した .shortcut（先頭が AEA1）を返す。誰でも入れられる形（anyone）でだけ署名する。
Cloudflare のチャレンジや混雑で失敗することがあるので、少し待って何回か送り直す。
Python の urllib から送ると Cloudflare に 403 で断られるので、送るのは curl に任せる。
"""

import json
import plistlib
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from verify import VerifyError, differences, shortcut_from_signed  # noqa: E402

SIGNING_URL = "https://sign.shortcuty.app/sign"
ATTEMPTS = 3
FIRST_BACKOFF_SECONDS = 5
TIMEOUT_SECONDS = 60


def post(body: bytes) -> tuple[str, bytes]:
    """curl で送り、HTTP のステータスと本文を返す。"""
    with tempfile.TemporaryDirectory() as tmp:
        request = Path(tmp) / "request.json"
        response = Path(tmp) / "response"
        request.write_bytes(body)
        result = subprocess.run(
            [
                "curl", "--silent", "--show-error", "--max-time", str(TIMEOUT_SECONDS),
                "--request", "POST", "--header", "Content-Type: application/json",
                "--user-agent", "kifu-chou-shortcut-sign",
                "--data-binary", f"@{request}", "--output", str(response),
                "--write-out", "%{http_code}", SIGNING_URL,
            ],
            capture_output=True, check=False,
        )
        if result.returncode != 0:
            return f"curl failed: {result.stderr.decode(errors='replace').strip()}", b""
        return result.stdout.decode(), response.read_bytes() if response.exists() else b""


def request_signature(xml: str, name: str) -> bytes:
    body = json.dumps({"shortcutName": name, "shortcut": xml}).encode()
    backoff = FIRST_BACKOFF_SECONDS
    for attempt in range(1, ATTEMPTS + 1):
        status, data = post(body)
        if status == "200" and data[:4] == b"AEA1":
            return data
        reason = f"HTTP {status}: {data[:200]!r}"
        if attempt == ATTEMPTS:
            raise SystemExit(f"signing failed after {ATTEMPTS} attempts: {reason}")
        print(f"signing failed ({reason}), retrying in {backoff}s", file=sys.stderr)
        time.sleep(backoff)
        backoff *= 2
    raise AssertionError("unreachable")


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__.strip().splitlines()[2].strip(), file=sys.stderr)
        return 2
    plist_path, out_path, name = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
    with open(plist_path, "rb") as f:
        expected = plistlib.load(f)
    # 送る前に XML にし直す（コメントや書き方の違いを持ち込まない）
    xml = plistlib.dumps(expected, fmt=plistlib.FMT_XML).decode()
    signed = request_signature(xml, name)
    try:
        diff = differences(shortcut_from_signed(signed), expected)
    except VerifyError as e:
        raise SystemExit(f"the signed shortcut could not be read: {e}")
    if diff:
        raise SystemExit(f"the signed shortcut differs from {plist_path}: {', '.join(diff)}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(signed)
    print(f"signed {plist_path} -> {out_path} ({len(signed)} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
