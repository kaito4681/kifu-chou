# Toolchain for the YaneuraOu WebAssembly build (see docs/analysis.md).
# Dependabot (docker ecosystem) proposes new emsdk tags. Upstream YaneuraOu documents
# 3.1.43 for its WASM target; 7.x needs the INCOMING_MODULE_JS_API list in
# yaneuraou-wasm.patch (upstream links with -s STRICT=1).
# Pinned by the digest of the multi-platform index; Dependabot updates the tag and digest together.
FROM emscripten/emsdk:7.0.5@sha256:b65cf3fb6a6737d45401458342164e1e5a1f20b5917bc4dc6c445bae6a0f10c1
