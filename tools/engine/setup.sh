#!/usr/bin/env bash
# 棋譜の解析に使う将棋エンジン（やねうら王 V9.00）と評価関数（tanuki- の Hao）を .engine/ に用意する。
# どちらも自分のパソコンだけで使う。Git には入れない（.gitignore）。Worker には入れない。docs/analysis.md
#
#   tools/engine/setup.sh            nix があれば nix でビルドする（版とハッシュは flake.nix と tools/engine/*.nix）
#   USE_NIX=0 tools/engine/setup.sh  nix を使わず、curl と clang++ と make と 7zz（または 7z）でビルドする
#   TARGET_CPU=SSE42 ...             AVX2 のない古い x86_64 の CPU のとき（nix を使わないとき）
#
# できあがり:
#   .engine/yaneuraou/bin/yaneuraou  エンジン（ENGINE_PATH の既定）
#   .engine/eval/nn.bin              評価関数（EVAL_DIR の既定）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="$ROOT/.engine"
mkdir -p "$DEST"

YANEURAOU_REV="a5ee2786c0030edc7d4a1cdfe94b04dffec55493" # タグ V9.00
YANEURAOU_URL="https://github.com/yaneurao/YaneuraOu/archive/$YANEURAOU_REV.tar.gz"
YANEURAOU_SHA256="e2b99ffc62b91e763c3f2f0f80d270fca4a6ea39a67f17a30b86787d8ca1dfc8"
EVAL_URL="https://github.com/nodchip/tanuki-/releases/download/tanuki-.halfkp_256x2-32-32.2023-05-08/tanuki-.halfkp_256x2-32-32.2023-05-08.7z"
EVAL_SHA256="f16dc66c529857bf08fce8cee4f1e53a6993297644100267a6ccccd62e43dbba"
NN_BIN_SHA256="1141d275bceec911156801f27303dc9ff5beb24f4f59144cc069306c59e80782"

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

verify() {
  local actual
  actual="$(sha256 "$1")"
  if [ "$actual" != "$2" ]; then
    echo "checksum mismatch for $1: expected $2, got $actual" >&2
    exit 1
  fi
}

default_target_cpu() {
  case "$(uname -s)/$(uname -m)" in
    Darwin/arm64) echo APPLEM1 ;;
    Darwin/x86_64) echo APPLEAVX2 ;;
    Linux/x86_64) if grep -qw avx2 /proc/cpuinfo; then echo AVX2; else echo SSE42; fi ;;
    *) echo OTHER ;;
  esac
}

with_nix() {
  local package=yaneuraou
  if [ "$(uname -s)/$(uname -m)" = Linux/x86_64 ] && ! grep -qw avx2 /proc/cpuinfo; then
    package=yaneuraou-sse42
  fi
  nix build "$ROOT#$package" -o "$DEST/yaneuraou"
  nix build "$ROOT#eval-hao" -o "$DEST/eval"
}

without_nix() {
  local target
  target="${TARGET_CPU:-$(default_target_cpu)}"
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT

  echo "downloading YaneuraOu V9.00 source"
  curl -fsSL --retry 3 -o "$work/yaneuraou.tar.gz" "$YANEURAOU_URL"
  verify "$work/yaneuraou.tar.gz" "$YANEURAOU_SHA256"
  mkdir -p "$work/src"
  tar -xzf "$work/yaneuraou.tar.gz" -C "$work/src" --strip-components=1
  echo "building YaneuraOu (TARGET_CPU=$target)"
  make -C "$work/src/source" -j"$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)" normal \
    COMPILER=clang++ TARGET_CPU="$target" YANEURAOU_EDITION=YANEURAOU_ENGINE_NNUE
  rm -rf "$DEST/yaneuraou"
  mkdir -p "$DEST/yaneuraou/bin"
  install -m 755 "$work/src/source/YaneuraOu-by-gcc" "$DEST/yaneuraou/bin/yaneuraou"
  cp "$work/src/Copying.txt" "$DEST/yaneuraou/Copying.txt"

  echo "downloading the Hao evaluation file"
  curl -fsSL --retry 3 -o "$work/eval.7z" "$EVAL_URL"
  verify "$work/eval.7z" "$EVAL_SHA256"
  mkdir -p "$work/eval"
  if command -v 7zz >/dev/null 2>&1; then
    7zz x -o"$work/eval" "$work/eval.7z" >/dev/null
  else
    7z x -o"$work/eval" "$work/eval.7z" >/dev/null
  fi
  verify "$work/eval/eval/nn.bin" "$NN_BIN_SHA256"
  rm -rf "$DEST/eval"
  mkdir -p "$DEST/eval"
  cp "$work/eval/eval/nn.bin" "$DEST/eval/nn.bin"
  cp "$work/eval/gpl-3.0.txt" "$DEST/eval/LICENSE"
  # tools/analyze が読む、評価関数の名前とおすすめの USI の option（eval-hao.nix と同じ）
  printf '%s\n' '{"name":"Hao (tanuki- 2023-05-08)","options":{"FV_SCALE":20}}' >"$DEST/eval/eval-info.json"
}

if [ "${USE_NIX:-1}" != 0 ] && command -v nix >/dev/null 2>&1; then
  with_nix
else
  without_nix
fi

echo
echo "ready:"
echo "  ENGINE_PATH=$DEST/yaneuraou/bin/yaneuraou"
echo "  EVAL_DIR=$DEST/eval"
echo "check with: bun tools/analyze/cli.ts check"
