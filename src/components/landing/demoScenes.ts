import { SHORTCUT_NAME } from "../../shortcut/config";

/**
 * 使い方の動画（public/howto/howto.mp4）の場面。
 * end は場面の終わりの秒で、tools/howto-video/build.sh の切り出し（(終了 - 開始) / 速さ の積み上げ）に合わせてある。
 * 最後の場面だけは、できた動画の長さ（ffprobe で 18.38 秒。計算より少し短い）に合わせる。
 * 動画を作り直したら、ここも合わせる。
 */
export const DEMO_SCENES = [
  {
    end: 3.2,
    title: "棋譜をコピー",
    body: "将棋ウォーズの棋譜解析で、コピーのボタンを押します。",
  },
  {
    end: 4.52,
    title: "背面タップ（トリプルタップ）",
    body: `ショートカット「${SHORTCUT_NAME}」が動きます。`,
  },
  {
    end: 6.15,
    title: "もう保存できた",
    body: "「ページを開く」で、棋譜帳が開きます。",
  },
  {
    end: 8.15,
    title: "棋譜帳ですぐ開く",
    body: "保存した対局が、そのまま開きます。",
  },
  {
    end: 13.15,
    title: "ブラウザの中で解析",
    body: "「解析する」で、評価値のグラフと悪手・疑問手が出ます。",
  },
  {
    end: 18.38,
    title: "読み筋を盤で動かす",
    body: "最善手の読み筋を、盤で 1 手ずつ動かせます。",
  },
] as const;

/** 動画の長さ（秒）。小数は切り捨てる */
export const DEMO_SECONDS = Math.floor(DEMO_SCENES[DEMO_SCENES.length - 1]!.end);

function sceneStart(index: number): number {
  return index === 0 ? 0 : DEMO_SCENES[index - 1]!.end;
}

/** 場面の長さ（秒） */
export function sceneLength(index: number): number {
  return DEMO_SCENES[index]!.end - sceneStart(index);
}

/** 動画の time 秒のところが、何番目（0 始まり）の場面か。終わりを過ぎていたら最後の場面 */
export function sceneAt(time: number): number {
  const index = DEMO_SCENES.findIndex((s) => time < s.end);
  return index === -1 ? DEMO_SCENES.length - 1 : index;
}

/** index 番目の場面が、time 秒のところでどこまで進んだか（0〜1） */
export function sceneProgress(index: number, time: number): number {
  const ratio = (time - sceneStart(index)) / sceneLength(index);
  return Math.max(0, Math.min(1, ratio));
}
