# tanuki- の NNUE 評価関数『Háo』（halfkp_256x2-32-32、GPL-3.0）。docs/analysis.md
# 展開すると $out/nn.bin（約 64MB）。やねうら王の EvalDir にこのディレクトリを渡す。
# 作者のおすすめは FV_SCALE = 20（eval-info.json に書き、tools/analyze がこの値を設定する）。
{
  lib,
  stdenvNoCC,
  fetchurl,
  _7zz,
}:

stdenvNoCC.mkDerivation {
  pname = "tanuki-eval-hao";
  version = "2023-05-08";

  src = fetchurl {
    url = "https://github.com/nodchip/tanuki-/releases/download/tanuki-.halfkp_256x2-32-32.2023-05-08/tanuki-.halfkp_256x2-32-32.2023-05-08.7z";
    hash = "sha256-8W3GbFKYV78I/OjO5PHlOmmTKXZEEAJnpszM1i5D27o=";
  };

  nativeBuildInputs = [ _7zz ];
  dontConfigure = true;
  dontBuild = true;

  unpackPhase = ''
    runHook preUnpack
    7zz x -o. "$src" >/dev/null
    runHook postUnpack
  '';

  installPhase = ''
    runHook preInstall
    install -Dm644 eval/nn.bin $out/nn.bin
    install -Dm644 gpl-3.0.txt $out/LICENSE
    # tools/analyze が読む、評価関数の名前とおすすめの USI の option
    cat > $out/eval-info.json <<'JSON'
    {"name":"Hao (tanuki- 2023-05-08)","options":{"FV_SCALE":20}}
    JSON
    runHook postInstall
  '';

  meta = {
    description = "Hao, an NNUE evaluation file for shogi engines by tanuki-";
    homepage = "https://github.com/nodchip/tanuki-";
    license = lib.licenses.gpl3Only;
    platforms = lib.platforms.all;
  };
}
