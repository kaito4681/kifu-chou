/**
 * iCloud で共有したショートカット「棋譜帳に送る」のリンク。
 * 作り直したら、新しいリンクに差し替える。ショートカットの中身は docs/shortcut.md
 */
export const SHORTCUT_SHARE_URL =
  "https://www.icloud.com/shortcuts/f6fe619aa88e43a49d7ecc99950e96ec";

/**
 * ショートカットの名前。`/shortcut` の「ショートカットに登録」のリンクは、この名前でショートカットを起動する。
 * 共有したショートカットの名前と同じにしておく
 */
export const SHORTCUT_NAME = "棋譜帳に送る";

/** ショートカットが動く iOS のいちばん古い版（ストレージの動作が iOS 27 から） */
export const SHORTCUT_MIN_IOS = 27;

/** `/shortcut` で作るトークンの名前。作り直すと、名前と権限が同じ古いトークンを取り消す */
export const SHORTCUT_TOKEN_NAME = "iPhone のショートカット";

/** ショートカットが棋譜を送る先。ショートカットの中に書いてあるので、プレビューのサイトから登録しても送り先はここになる */
export const SHORTCUT_SERVER_ORIGIN = "https://kifu-chou.kaito4681.workers.dev";

/**
 * ショートカットが KIF かどうかを見る言葉。どちらも含むときだけ送る（送る回数の上限を使い切らないため）。
 * どちらも指し手の見出しの行（`手数----指手---------消費時間--`）にある。詰めバトの棋譜には開始日時がないので、開始日時では見ない
 */
export const KIF_MARKERS = ["手数", "指手"] as const;

/** ショートカットにトークンを登録するリンク（ショートカットを、トークンを入力にして起動する） */
export function shortcutRegisterUrl(token: string): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(token)}`;
}
