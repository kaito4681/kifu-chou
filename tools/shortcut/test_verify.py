"""
verify.py のテスト。署名したファイルと同じ並びのファイルを組み立てて確かめる（署名と MAC は中身を見ないので 0 で埋める）。

    python3 -m unittest discover tools/shortcut
"""

import copy
import hashlib
import plistlib
import shutil
import struct
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import verify  # noqa: E402

SEGMENTS_PER_CLUSTER = 256
SHORTCUT = {
    "WFWorkflowActions": [
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.text.match",
            "WFWorkflowActionParameters": {"WFMatchTextPattern": "手数"},
        }
    ],
    "WFWorkflowClientVersion": "5114.0.6.204",
    "WFWorkflowImportQuestions": [],
}


def archive_entry(path: str, data: bytes) -> bytes:
    """Apple Archive の 1 件（ファイル）。"""
    encoded = path.encode()
    fields = (
        b"TYP1F"
        + b"PATP"
        + struct.pack("<H", len(encoded))
        + encoded
        + b"MOD2"
        + struct.pack("<H", 0o644)
        + b"MTMT"
        + bytes(12)
        + b"DATA"
        + struct.pack("<H", len(data))
    )
    return b"AA01" + struct.pack("<H", 6 + len(fields)) + fields + data


def directory_entry() -> bytes:
    fields = b"TYP1D" + b"PATP" + struct.pack("<H", 0) + b"MOD2" + struct.pack("<H", 0o755)
    return b"AA01" + struct.pack("<H", 6 + len(fields)) + fields


def build_aea(archive: bytes, compress: bool = False) -> bytes:
    stored = archive
    if compress:
        stored = subprocess.run(
            ["lzfse", "-encode"], input=archive, capture_output=True, check=True
        ).stdout
    auth = plistlib.dumps({"SigningCertificateChain": [b"cert"]}, fmt=plistlib.FMT_BINARY)
    entry = struct.pack("<II", len(archive), len(stored)) + hashlib.sha256(archive).digest()
    cluster_header = entry + bytes((SEGMENTS_PER_CLUSTER - 1) * verify.SEGMENT_ENTRY_SIZE)
    body_after_root = (
        bytes(verify.MAC_SIZE)
        + cluster_header
        + bytes(verify.MAC_SIZE)
        + bytes(SEGMENTS_PER_CLUSTER * verify.MAC_SIZE)
        + stored
    )
    head = (
        b"AEA1"
        + struct.pack("<II", 0, len(auth))
        + auth
        + bytes(verify.SIGNATURE_SIZE)
        + bytes(verify.KEY_DATA_SIZE)
    )
    container_size = len(head) + verify.ROOT_HEADER_SIZE + len(body_after_root)
    root = struct.pack(
        "<QQIIBB",
        len(archive),
        container_size,
        0x100000,
        SEGMENTS_PER_CLUSTER,
        verify.LZFSE if compress else verify.NO_COMPRESSION,
        verify.SHA256,
    )
    root += bytes(verify.ROOT_HEADER_SIZE - len(root))
    return head + root + body_after_root


def signed_file(shortcut: dict, compress: bool = False) -> bytes:
    wflow = plistlib.dumps(shortcut, fmt=plistlib.FMT_BINARY)
    return build_aea(directory_entry() + archive_entry("Shortcut.wflow", wflow), compress)


class VerifyTest(unittest.TestCase):
    def test_reads_the_shortcut_back(self):
        self.assertEqual(verify.shortcut_from_signed(signed_file(SHORTCUT)), SHORTCUT)

    @unittest.skipUnless(shutil.which("lzfse"), "lzfse is not installed")
    def test_reads_an_lzfse_compressed_segment(self):
        self.assertEqual(verify.shortcut_from_signed(signed_file(SHORTCUT, compress=True)), SHORTCUT)

    def test_reports_no_difference_for_the_same_shortcut(self):
        self.assertEqual(verify.differences(copy.deepcopy(SHORTCUT), SHORTCUT), [])

    def test_reports_a_changed_action(self):
        changed = copy.deepcopy(SHORTCUT)
        changed["WFWorkflowActions"][0]["WFWorkflowActionParameters"]["WFMatchTextPattern"] = "x"
        self.assertEqual(verify.differences(changed, SHORTCUT), ["WFWorkflowActions"])

    def test_reports_an_added_key(self):
        changed = copy.deepcopy(SHORTCUT)
        changed["WFWorkflowInputContentItemClasses"] = ["WFURLContentItem"]
        self.assertEqual(verify.differences(changed, SHORTCUT), ["WFWorkflowInputContentItemClasses"])

    def test_allows_what_signing_rewrites(self):
        signed = copy.deepcopy(SHORTCUT)
        signed["WFWorkflowClientVersion"] = "5037.0.17"
        signed["WFWorkflowHasOutputFallback"] = False
        signed["WFQuickActionSurfaces"] = []
        expected = copy.deepcopy(SHORTCUT)
        expected["WFWorkflowName"] = "棋譜帳に送る"
        expected["WFWorkflowHasOutputAction"] = True
        self.assertEqual(verify.differences(signed, expected), [])

    def test_does_not_allow_new_quick_action_surfaces(self):
        signed = copy.deepcopy(SHORTCUT)
        signed["WFQuickActionSurfaces"] = ["ActionExtension"]
        self.assertEqual(verify.differences(signed, SHORTCUT), ["WFQuickActionSurfaces"])

    def test_rejects_a_segment_whose_checksum_does_not_match(self):
        data = bytearray(signed_file(SHORTCUT))
        data[-10] ^= 1
        with self.assertRaisesRegex(verify.VerifyError, "SHA-256"):
            verify.shortcut_from_signed(bytes(data))

    def test_rejects_a_file_that_is_not_aea(self):
        with self.assertRaisesRegex(verify.VerifyError, "AEA1"):
            verify.shortcut_from_signed(b"bplist00")

    def test_rejects_an_encrypted_profile(self):
        data = bytearray(signed_file(SHORTCUT))
        data[4] = 1
        with self.assertRaisesRegex(verify.VerifyError, "profile"):
            verify.shortcut_from_signed(bytes(data))

    def test_rejects_an_archive_without_the_shortcut(self):
        data = build_aea(archive_entry("Other.plist", b"x"))
        with self.assertRaisesRegex(verify.VerifyError, "Shortcut.wflow"):
            verify.shortcut_from_signed(data)


if __name__ == "__main__":
    unittest.main()
