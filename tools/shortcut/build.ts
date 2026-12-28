/**
 * ショートカットのファイルを作る。`bun run shortcut:build`
 *
 * - tools/shortcut/shortcut.plist: 読める XML。リポジトリに入れて、変えたときの差分を見る
 * - tools/shortcut/dist/棋譜帳に送る.shortcut: バイナリ。Mac で署名する元（Git に入れない）
 *
 * 署名していないファイルは iPhone で読み込めない。署名の手順は README.md。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SHORTCUT_NAME, shortcutBinary, shortcutXml } from "./shortcut";

const dir = import.meta.dirname;
const xmlPath = join(dir, "shortcut.plist");
const binaryPath = join(dir, "dist", `${SHORTCUT_NAME}.shortcut`);

writeFileSync(xmlPath, shortcutXml());
mkdirSync(join(dir, "dist"), { recursive: true });
writeFileSync(binaryPath, shortcutBinary());

console.log(`wrote ${xmlPath}`);
console.log(`wrote ${binaryPath}`);
