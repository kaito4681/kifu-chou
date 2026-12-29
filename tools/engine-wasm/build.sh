#!/usr/bin/env bash
# Builds the analysis engine (YaneuraOu WebAssembly + evaluation files) into public/engine/.
# See docs/analysis.md.
#
#   tools/engine-wasm/build.sh            # compile with Docker (tools/engine-wasm/Dockerfile)
#   tools/engine-wasm/build.sh --local    # compile with an emsdk already on PATH (same version)
#   tools/engine-wasm/build.sh --hash     # print the hash of the build inputs and exit
#
# Needs node and 7z on the host to fetch the evaluation files (finish.mjs).
# Environment: ENGINE_OUT (default: public/engine), JOBS (parallel make jobs).
#
# Output: a single-threaded build (any page) and a threaded build (cross-origin isolated pages
# only); the browser picks one at runtime (src/analysis/engine-config.ts).
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
here="$repo/tools/engine-wasm"
out="${ENGINE_OUT:-$repo/public/engine}"
# Search threads the threaded build supports (pthread pool size, manifest builds.threaded.maxThreads).
export MAX_THREADS=4

if [[ ! -f "$repo/vendor/YaneuraOu/source/Makefile" ]]; then
  echo "error: vendor/YaneuraOu is empty. Run: git submodule update --init" >&2
  exit 1
fi

yaneuraou_commit="$(git -C "$repo/vendor/YaneuraOu" rev-parse HEAD)"

# Everything that changes the output. CI uses the same value as its cache key.
build_hash="$(
  {
    echo "$yaneuraou_commit"
    cat "$here/Dockerfile" "$here/yaneuraou-wasm.patch" "$here/compile.sh" \
      "$here/finish.mjs" "$here/usi-worker.js" "$here/eval.json" "$here/build.sh"
  } | sha256sum | cut -c1-64
)"

mode="${1:-docker}"
case "$mode" in
  --hash)
    echo "$build_hash"
    exit 0
    ;;
  --local | docker) ;;
  *)
    echo "usage: $0 [--local | --hash]" >&2
    exit 2
    ;;
esac

if ! command -v 7z > /dev/null; then
  echo "error: 7z is needed to unpack the evaluation files (nix shell nixpkgs#p7zip)" >&2
  exit 1
fi

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

if [[ "$mode" == --local ]]; then
  bash "$here/compile.sh" "$repo" "$stage"
else
  image="kifu-engine-wasm:${build_hash:0:12}"
  docker build -q -t "$image" "$here" > /dev/null
  # Write the output as the calling user. Rootless Docker already maps root to the caller.
  user=(-u "$(id -u):$(id -g)")
  if docker info -f '{{.SecurityOptions}}' 2> /dev/null | grep -q rootless; then user=(); fi
  docker run --rm \
    "${user[@]}" \
    -e HOME=/tmp \
    -e JOBS="${JOBS:-}" \
    -e MAX_THREADS \
    -v "$repo:/repo:ro" \
    -v "$stage:/out" \
    "$image" \
    bash /repo/tools/engine-wasm/compile.sh /repo /out
fi

YANEURAOU_COMMIT="$yaneuraou_commit" BUILD_HASH="$build_hash" \
  REPO_COMMIT="${REPO_COMMIT:-$(git -C "$repo" rev-parse HEAD)}" \
  node "$here/finish.mjs" "$stage"

mkdir -p "$out"
find "$out" -mindepth 1 -delete
cp "$stage"/* "$out/"
