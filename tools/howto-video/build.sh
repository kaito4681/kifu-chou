#!/usr/bin/env bash
# iPhone の画面収録から、トップページと README に載せる使い方の動画を作る。
#
#   nix shell nixpkgs#ffmpeg -c tools/howto-video/build.sh <画面収録.mp4>
#
# - public/howto/howto.mp4: トップページの動画（幅 600px、音なし）
# - public/howto/howto-poster.webp: 動画を読み込むまでに出す画像
# - docs/images/howto.gif: README に載せる GIF（GitHub の README は、リポジトリに置いた MP4 を再生しないため）
#
# 場面ごとの切り出し（秒）は、2026-12-29 の画面収録に合わせてある。撮り直したら合わせ直す。
set -euo pipefail

SRC=${1:?usage: tools/howto-video/build.sh <screen-recording.mp4>}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# 画面の大きさ（縦横の比）は画面収録のまま変えず、見出しは下の帯に重ねる。
# 見出しのフォント。BIZ UDPGothic Bold がなければ FONT で渡す
FONT=${FONT:-$(fc-match -f '%{file}' 'BIZ UDPGothic:bold')}
WIDTH=600
BAND=145 # 下の帯（見出しと説明）の高さ。将棋ウォーズの再生ボタンと Safari のアドレスバーの上に重ねる

# 場面: 名前 開始 終了 速さ 見出し 説明 [追加のフィルター]
scene() {
  local name=$1 start=$2 end=$3 speed=$4 title=$5 sub=$6 extra=${7:-}
  printf '%s' "$title" >"$WORK/$name.title"
  printf '%s' "$sub" >"$WORK/$name.sub"
  ffmpeg -v error -y -i "$SRC" -an -filter_complex "
    [0:v]trim=$start:$end,setpts=(PTS-STARTPTS)/$speed,fps=60,${extra}scale=$WIDTH:-2,
    drawbox=x=0:y=ih-$BAND:w=iw:h=$BAND:color=0x231d19@0.88:t=fill,
    drawtext=fontfile=$FONT:textfile=$WORK/$name.title:fontcolor=0xff7a45:fontsize=40:x=(w-tw)/2:y=h-$BAND+26,
    drawtext=fontfile=$FONT:textfile=$WORK/$name.sub:fontcolor=white:fontsize=24:x=(w-tw)/2:y=h-$BAND+86[out]" \
    -map "[out]" -c:v libx264 -crf 18 -preset medium -pix_fmt yuv420p "$WORK/$name.mp4"
}

# コピーのボタンを押すまで、ボタンを枠で囲む
scene a 0.8 4.0 1 "① 棋譜をコピー" "将棋ウォーズの棋譜解析で、コピーのボタンを押す" \
  "drawbox=x=690:y=305:w=120:h=115:color=0xff7a45:t=10:enable='lt(t,1.6)',"
scene b 5.3 6.62 1 "② 背面タップ（トリプルタップ）" "ショートカット「棋譜帳に送る」が動く"
scene c 6.62 7.6 0.6 "③ 保存できた" "「ページを開く」で棋譜帳を開く"
scene d 8.5 10.5 1 "④ 棋譜帳で見る" "保存した対局がすぐに開く"
scene e 12 17 1 "⑤ ブラウザの中で解析" "「解析する」で評価値のグラフと悪手・疑問手が出る"
scene f 40.5 48.5 1.5 "⑥ 読み筋を盤で見る" "最善手の読み筋を 1 手ずつ動かせる"

printf "file '%s'\n" "$WORK"/{a,b,c,d,e,f}.mp4 >"$WORK/list.txt"
mkdir -p "$ROOT/public/howto" "$ROOT/docs/images"
ffmpeg -v error -y -f concat -safe 0 -i "$WORK/list.txt" \
  -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart "$ROOT/public/howto/howto.mp4"
ffmpeg -v error -y -ss 0.3 -i "$ROOT/public/howto/howto.mp4" -frames:v 1 -c:v libwebp -quality 80 \
  "$ROOT/public/howto/howto-poster.webp"
ffmpeg -v error -y -i "$ROOT/public/howto/howto.mp4" -vf "fps=20,scale=320:-1:flags=lanczos,split[a][b];
  [a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  "$ROOT/docs/images/howto.gif"
ls -la "$ROOT/public/howto" "$ROOT/docs/images/howto.gif"
