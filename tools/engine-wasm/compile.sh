#!/usr/bin/env bash
# Compiles the YaneuraOu WebAssembly engine in two variants:
#   yaneuraou.js + yaneuraou.wasm                  single-threaded (runs on any page)
#   yaneuraou-threads.js + yaneuraou-threads.wasm  threaded (-pthread; needs a cross-origin isolated page)
# Runs inside the image from ./Dockerfile (build.sh does this), or with a local emsdk of the same version.
#
#   compile.sh <repo root> <output dir>
#
# Environment: JOBS (parallel make jobs, default: number of CPUs),
#              MAX_THREADS (search threads the threaded build must support, default: 4)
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
(cd "$work/yaneuraou" && patch -p1 --forward --quiet < "$here/yaneuraou-wasm.patch")

max_threads="${MAX_THREADS:-4}"

cd "$work/yaneuraou/source"

# build <variant> <make args...>
build() {
  local variant="$1"
  shift
  rm -f yaneuraou.js yaneuraou.wasm yaneuraou.worker.js
  make -j"${JOBS:-$(nproc)}" normal \
    COMPILER=em++ \
    PYTHON=python3 \
    TARGET_CPU=WASM \
    YANEURAOU_EDITION="$edition" \
    EVAL_EMBEDDING=OFF \
    EM_STACK_SIZE=16777216 \
    EXTRA_CPPFLAGS="-DUSE_LAZY_EVALUATE=16 -DUSE_FINNY_TABLES -DUSE_FINNY_RESET" \
    OBJDIR="$work/obj-$variant" \
    "$@" > "$work/make-$variant.log" 2>&1 || {
    tail -n 80 "$work/make-$variant.log" >&2
    exit 1
  }
}

mkdir -p "$out"

# Single-threaded: no SharedArrayBuffer. Memory grows on demand up to the upstream 4 GiB.
build single \
  WASM_SINGLE_THREAD=1 \
  EM_INITIAL_MEMORY_SIZE=67108864
cp yaneuraou.js "$out/yaneuraou.js"
cp yaneuraou.wasm "$out/yaneuraou.wasm"

# Threaded: shared memory. Safari reserves the whole maximum of a shared memory when it is
# created and throws "Out of memory" when the maximum is large (4 GiB fails on iOS), so cap
# it at 512 MiB: enough for a 128 MB hash, MAX_THREADS search threads with 8 MiB stacks and
# the evaluation network. The pthread pool holds the search threads plus spare workers for
# the short-lived helper threads (keep-alive, NUMA setup); a thread created when the pool is
# empty would only start after the creating thread yields.
build threads \
  EM_INITIAL_MEMORY_SIZE=67108864 \
  EM_MAXIMUM_MEMORY=536870912 \
  EM_PTHREAD_POOL_SIZE=$((max_threads + 4))
cp yaneuraou.js "$out/yaneuraou-threads.js"
cp yaneuraou.wasm "$out/yaneuraou-threads.wasm"
if [[ -f yaneuraou.worker.js ]]; then
  echo "error: the threaded build wrote yaneuraou.worker.js; usi-worker.js expects one glue file" >&2
  exit 1
fi
