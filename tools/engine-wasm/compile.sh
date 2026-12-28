#!/usr/bin/env bash
# Compiles the single-threaded YaneuraOu WebAssembly engine (yaneuraou.js + yaneuraou.wasm).
# Runs inside the image from ./Dockerfile (build.sh does this), or with a local emsdk of the same version.
#
#   compile.sh <repo root> <output dir>
#
# Environment: JOBS (parallel make jobs, default: number of CPUs)
set -euo pipefail

repo="$(cd "$1" && pwd)"
out="$2"
here="$repo/tools/engine-wasm"

# Keep in sync with tools/engine-wasm/eval.json ("arch").
edition="YANEURAOU_ENGINE_SFNN_ka2_2048_8_64_progress8"
emsdk_version="$(sed -nE 's/^FROM emscripten\/emsdk:([0-9.]+).*/\1/p' "$here/Dockerfile")"

if ! em++ --version | grep -qF "$emsdk_version"; then
  echo "error: expected Emscripten $emsdk_version (from tools/engine-wasm/Dockerfile)" >&2
  em++ --version | head -n 1 >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Copy the submodule so the checkout stays clean, then apply our patch.
mkdir -p "$work/yaneuraou"
cp -R "$repo/vendor/YaneuraOu/source" "$repo/vendor/YaneuraOu/tools" "$work/yaneuraou/"
(cd "$work/yaneuraou" && patch -p1 --forward --quiet < "$here/single-thread.patch")

cd "$work/yaneuraou/source"
make -j"${JOBS:-$(nproc)}" normal \
  COMPILER=em++ \
  PYTHON=python3 \
  TARGET_CPU=WASM \
  YANEURAOU_EDITION="$edition" \
  EVAL_EMBEDDING=OFF \
  WASM_SINGLE_THREAD=1 \
  EM_INITIAL_MEMORY_SIZE=67108864 \
  EM_STACK_SIZE=16777216 \
  OBJDIR="$work/obj" > "$work/make.log" 2>&1 || {
  tail -n 80 "$work/make.log" >&2
  exit 1
}

mkdir -p "$out"
cp yaneuraou.js yaneuraou.wasm "$out/"
