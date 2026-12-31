#!/usr/bin/env python3
"""
署名したショートカット（.shortcut）の中身が、リポジトリの plist と同じかを確かめる。

    python3 tools/shortcut/verify.py <署名したファイル> <plist>

署名は外部のサービスに任せるので、返ってきたファイルの中身が書き換わっていないかをここで見る。
署名そのもの（Apple の証明書）は、iPhone が入れるときに確かめる。

署名したファイルは Apple Encrypted Archive（先頭が AEA1）で、ショートカットでは
profile 0（暗号化なし・ECDSA P-256 の署名）になっている。並びは次のとおり（数値はリトルエンディアン）。

    "AEA1" | profile と scrypt の強さ（4） | 認証データの長さ n（4） | 認証データ（n、証明書のチェーン）
    | 署名（128） | salt と MAC など（32 × 3、鍵がないと使えない） | ルートヘッダー（48）
    | クラスターごとに: クラスターヘッダーの MAC（32） | クラスターヘッダー（セグメントの数 × 40）
                     | 次のクラスターの MAC（32） | セグメントの MAC（セグメントの数 × 32） | セグメントのデータ

クラスターヘッダーの 1 件は、元の大きさ（4）・圧縮した大きさ（4）・元のデータの SHA-256（32）。
セグメントは LZFSE で圧縮されている（同じ大きさなら圧縮していない）。つなげた中身は Apple Archive（AA01）で、
ショートカットの本体は Shortcut.wflow（plist）に入っている。

MAC は鍵がないと確かめられないので見ない。代わりに、戻したセグメントの SHA-256 がヘッダーの値と合うかを見る。
LZFSE を戻すのに lzfse コマンドを使う（Ubuntu の lzfse パッケージ）。
"""

import hashlib
import plistlib
import struct
import subprocess
import sys

AUTH_OFFSET = 12
SIGNATURE_SIZE = 128
# 署名とルートヘッダーのあいだの salt と MAC など。鍵がないと使えないので読み飛ばす
KEY_DATA_SIZE = 32 * 3
MAC_SIZE = 32
ROOT_HEADER_SIZE = 48
SEGMENT_ENTRY_SIZE = 40
# ルートヘッダーの圧縮の方法。LZFSE は "e"、圧縮なしは "-"
LZFSE = ord("e")
NO_COMPRESSION = ord("-")
# ルートヘッダーのチェックサムの方法。SHA-256 は 2
SHA256 = 2
SHORTCUT_PATH = "Shortcut.wflow"


class VerifyError(Exception):
    pass


def u32(data: bytes, offset: int) -> int:
    return struct.unpack_from("<I", data, offset)[0]


def u64(data: bytes, offset: int) -> int:
    return struct.unpack_from("<Q", data, offset)[0]


def lzfse_decode(data: bytes) -> bytes:
    result = subprocess.run(
        ["lzfse", "-decode"], input=data, capture_output=True, check=False
    )
    if result.returncode != 0:
        raise VerifyError(f"lzfse failed: {result.stderr.decode(errors='replace')}")
    return result.stdout


def read_aea(data: bytes) -> bytes:
    """AEA（profile 0）の中身（Apple Archive）を取り出す。"""
    if data[:4] != b"AEA1":
        raise VerifyError("not an AEA1 file")
    profile = u32(data, 4) & 0xFFFFFF
    if profile != 0:
        raise VerifyError(f"unsupported AEA profile {profile} (expected 0)")
    auth_size = u32(data, 8)
    auth = plistlib.loads(data[AUTH_OFFSET : AUTH_OFFSET + auth_size])
    if "SigningCertificateChain" not in auth:
        raise VerifyError("no signing certificate chain in the auth data")

    pos = AUTH_OFFSET + auth_size + SIGNATURE_SIZE + KEY_DATA_SIZE
    root = data[pos : pos + ROOT_HEADER_SIZE]
    pos += ROOT_HEADER_SIZE
    raw_size = u64(root, 0)
    container_size = u64(root, 8)
    segments_per_cluster = u32(root, 20)
    compression = root[24]
    checksum = root[25]
    if container_size != len(data):
        raise VerifyError(f"container size {container_size} != file size {len(data)}")
    if checksum != SHA256:
        raise VerifyError(f"unsupported checksum algorithm {checksum}")
    if compression not in (LZFSE, NO_COMPRESSION):
        raise VerifyError(f"unsupported compression {chr(compression)!r}")

    out = bytearray()
    while len(out) < raw_size:
        pos += MAC_SIZE  # クラスターヘッダーの MAC
        header = data[pos : pos + segments_per_cluster * SEGMENT_ENTRY_SIZE]
        pos += segments_per_cluster * SEGMENT_ENTRY_SIZE
        pos += MAC_SIZE  # 次のクラスターの MAC
        pos += segments_per_cluster * MAC_SIZE  # セグメントの MAC
        for i in range(segments_per_cluster):
            entry = i * SEGMENT_ENTRY_SIZE
            size = u32(header, entry)
            stored = u32(header, entry + 4)
            digest = header[entry + 8 : entry + 40]
            if size == 0:
                break
            segment = data[pos : pos + stored]
            pos += stored
            plain = segment if stored == size else lzfse_decode(segment)
            if len(plain) != size:
                raise VerifyError(f"segment {i}: size {len(plain)} != {size}")
            if hashlib.sha256(plain).digest() != digest:
                raise VerifyError(f"segment {i}: SHA-256 does not match the header")
            out += plain
    if len(out) != raw_size:
        raise VerifyError(f"archive size {len(out)} != {raw_size}")
    return bytes(out)


# Apple Archive のフィールドの型ごとの、値の大きさ（P と A・B・C は別に読む）
FIXED_FIELD_SIZE = {"1": 1, "2": 2, "4": 4, "8": 8, "T": 12, "S": 8}
BLOB_SIZE_BYTES = {"A": 2, "B": 4, "C": 8}


def read_archive(data: bytes) -> dict[str, bytes]:
    """Apple Archive（AA01）から、ファイルの名前と中身を取り出す。"""
    files: dict[str, bytes] = {}
    pos = 0
    while pos < len(data):
        if data[pos : pos + 4] != b"AA01":
            raise VerifyError(f"bad Apple Archive header at {pos}")
        header_size = struct.unpack_from("<H", data, pos + 4)[0]
        fields = data[pos + 6 : pos + header_size]
        path = ""
        kind = ""
        blobs: list[tuple[str, int]] = []
        i = 0
        while i < len(fields):
            key = fields[i : i + 3].decode("ascii")
            subtype = chr(fields[i + 3])
            i += 4
            if subtype == "P":
                length = struct.unpack_from("<H", fields, i)[0]
                value = fields[i + 2 : i + 2 + length]
                i += 2 + length
                if key == "PAT":
                    path = value.decode("utf-8")
            elif subtype in BLOB_SIZE_BYTES:
                n = BLOB_SIZE_BYTES[subtype]
                blobs.append((key, int.from_bytes(fields[i : i + n], "little")))
                i += n
            elif subtype in FIXED_FIELD_SIZE:
                if key == "TYP":
                    kind = chr(fields[i])
                i += FIXED_FIELD_SIZE[subtype]
            else:
                raise VerifyError(f"unknown Apple Archive field {key}{subtype}")
        pos += header_size
        for key, size in blobs:
            if key == "DAT" and kind == "F":
                files[path] = data[pos : pos + size]
            pos += size
    return files


# 署名するとき（Apple の shortcuts sign）に書き換わる、動作に関わらないキー。
# 見本の署名前と署名後を比べて確かめた。キーごとに、署名したほうで許す値を決める（何でもよいものは None）
SIGNING_REWRITES: dict[str, object] = {
    # 署名した Mac のショートカットの版になる
    "WFWorkflowClientVersion": None,
    "WFWorkflowClientRelease": None,
    # 名前はファイルの名前で決まるので、中からは消える
    "WFWorkflowName": "absent",
    # 出力の有無の印。署名すると付け直される
    "WFWorkflowHasOutputAction": "absent",
    "WFWorkflowHasOutputFallback": {False, "absent"},
    # クイックアクション（共有シートなど）に出す場所。空でなければ違いとして扱う
    "WFQuickActionSurfaces": {"empty", "absent"},
}


def allowed_rewrite(key: str, value: object) -> bool:
    if key not in SIGNING_REWRITES:
        return False
    rule = SIGNING_REWRITES[key]
    if rule is None:
        return True
    kinds = rule if isinstance(rule, set) else {rule}
    if value is None:
        return "absent" in kinds
    if value == [] and "empty" in kinds:
        return True
    # 値はリストや辞書のこともあるので、集合に入れずに 1 つずつ比べる（True == 1 にならないよう型も見る）
    return any(type(k) is type(value) and k == value for k in kinds if not isinstance(k, str))


def differences(signed: dict, expected: dict) -> list[str]:
    """違うキーの一覧。署名で書き換わるキーは、許した値なら違いにしない"""
    keys = sorted(set(signed) | set(expected))
    return [
        k
        for k in keys
        if signed.get(k) != expected.get(k) and not allowed_rewrite(k, signed.get(k))
    ]


def shortcut_from_signed(data: bytes) -> dict:
    files = read_archive(read_aea(data))
    if SHORTCUT_PATH not in files:
        raise VerifyError(f"{SHORTCUT_PATH} not found (files: {sorted(files)})")
    return plistlib.loads(files[SHORTCUT_PATH])


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__.strip().splitlines()[2].strip(), file=sys.stderr)
        return 2
    signed_path, plist_path = sys.argv[1], sys.argv[2]
    try:
        with open(signed_path, "rb") as f:
            signed = shortcut_from_signed(f.read())
    except VerifyError as e:
        print(f"{signed_path}: {e}", file=sys.stderr)
        return 1
    with open(plist_path, "rb") as f:
        expected = plistlib.load(f)
    diff = differences(signed, expected)
    if diff:
        print(f"{signed_path}: the signed shortcut differs from {plist_path}", file=sys.stderr)
        for key in diff:
            print(f"  differs: {key}", file=sys.stderr)
        return 1
    print(f"{signed_path}: matches {plist_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
