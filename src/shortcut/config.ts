/**
 * ショートカットの名前。`/shortcut` の「ショートカットに登録」のリンクは、この名前でショートカットを起動する。
 * 共有したショートカットの名前と同じにしておく
 */
export const SHORTCUT_NAME = "棋譜帳に送る";

/**
 * 署名したショートカットのファイル。デプロイのときに shortcut/kifu-chou.plist を署名して
 * public/downloads/ に置く（.github/actions/shortcut-sign、docs/shortcut.md）。
 * Void は ASCII だけの名前のファイルしか Worker を通さずに配らない（日本語の名前だとログインの確認に回る）ので、
 * ファイルの名前は ASCII にする。iPhone ではダウンロードしたファイルの名前がショートカットの名前になるので、
 * void.config.ts で Content-Disposition の名前を SHORTCUT_DOWNLOAD_NAME にする
 */
export const SHORTCUT_FILE_PATH = "/downloads/kifu-chou.shortcut";

/** 署名したショートカットをダウンロードしたときのファイルの名前 */
export const SHORTCUT_DOWNLOAD_NAME = `${SHORTCUT_NAME}.shortcut`;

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
