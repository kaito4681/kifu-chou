/**
 * 指し手の文字の「同」のあとの空白を取る（tsshogi や KIF は「同」と駒の名前の間に全角の空白を入れる）。
 * 半角・全角どちらの空白でも、続けていくつあっても取る。
 */
export function compactMoveText(text: string): string {
  return text.replace(/同[\s\u3000]+/g, "同");
}
