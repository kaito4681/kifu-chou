# やねうら王（USI の将棋エンジン、GPL-3.0）を手元でビルドする。docs/analysis.md
# 解析は自分のパソコンだけで動かす。Worker には入れない。
{
  lib,
  stdenv,
  llvmPackages,
  fetchFromGitHub,
  python3,
  # CPU の拡張命令。古い x86_64 の CPU（AVX2 がない）なら "SSE42" にする
  targetCpu ?
    if stdenv.hostPlatform.isDarwin then
      (if stdenv.hostPlatform.isAarch64 then "APPLEM1" else "APPLEAVX2")
    else if stdenv.hostPlatform.isx86_64 then
      "AVX2"
    else
      "OTHER",
}:

llvmPackages.stdenv.mkDerivation {
  pname = "yaneuraou";
  version = "9.00";

  src = fetchFromGitHub {
    owner = "yaneurao";
    repo = "YaneuraOu";
    rev = "a5ee2786c0030edc7d4a1cdfe94b04dffec55493"; # タグ V9.00
    hash = "sha256-F2Rc/EF/S1nAyFaPgztpZ0JVq9jCRg42CNMzlpxfYIk=";
  };

  sourceRoot = "source/source";
  # Makefile はひとつ上の ../obj に中間ファイルを置く
  postUnpack = ''
    chmod u+w "$sourceRoot/.."
  '';

  # -fuse-ld=lld で、nix のラッパーを通した ld.lld を使う（ライブラリの場所を実行ファイルに書き込むため）
  nativeBuildInputs = [ python3 ] ++ lib.optional stdenv.hostPlatform.isLinux llvmPackages.bintools;

  makeFlags = [
    "COMPILER=clang++"
    "TARGET_CPU=${targetCpu}"
    # 標準の NNUE（halfKP 256x2-32-32）。評価関数ファイルは eval-hao.nix
    "YANEURAOU_EDITION=YANEURAOU_ENGINE_NNUE"
  ];
  buildFlags = [ "normal" ];
  enableParallelBuilding = true;

  installPhase = ''
    runHook preInstall
    install -Dm755 YaneuraOu-by-gcc $out/bin/yaneuraou
    install -Dm644 ../Copying.txt $out/share/licenses/yaneuraou/Copying.txt
    runHook postInstall
  '';

  meta = {
    description = "YaneuraOu, a USI shogi engine (NNUE edition)";
    homepage = "https://github.com/yaneurao/YaneuraOu";
    license = lib.licenses.gpl3Only;
    mainProgram = "yaneuraou";
    platforms = lib.platforms.unix;
  };
}
