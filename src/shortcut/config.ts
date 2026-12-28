/**
 * iCloud で共有したショートカットのリンク（https://www.icloud.com/shortcuts/…）。
 * 空ならショートカットのページに「ショートカットを追加」のボタンを出さない。作り方は docs/shortcut.md
 */
export const SHORTCUT_SHARE_URL = "";

/** ショートカットが KIF かどうかを見る言葉。どちらも含むときだけ送る（送る回数の上限を使い切らないため） */
export const KIF_MARKERS = ["開始日時", "手数"] as const;
