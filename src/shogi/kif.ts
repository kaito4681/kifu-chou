import {
  Color,
  getBlackPlayerName,
  getWhitePlayerName,
  importKIF,
  InitialPositionSFEN,
  Move,
  RecordMetadataKey,
  type Record as KifRecord,
  type SpecialMove,
} from "tsshogi";
import { movesHash } from "./hash";
import { parseKifDateTime, timeControlKind } from "./header";
import { MAX_KIF_BYTES } from "./limits";
import { decideResult } from "./result";
import type { GameMeta, GameRule, Handicap, Side } from "./types";

export type { KifRecord };

/** 読み方を変えて保存済みの値が変わるときに上げる（GameMeta.parserVersion）。 */
export const PARSER_VERSION = 1;

// 画面からも使うので、tsshogi を読み込まない limits.ts に置く
export { MAX_KIF_BYTES };

export type KifParseErrorCode =
  | "too_large"
  | "invalid_kif"
  | "no_moves"
  | "illegal_move"
  | "missing_started_at"
  | "missing_player";

export type KifParseError = {
  code: KifParseErrorCode;
  /** 利用者向けの日本語のメッセージ */
  message: string;
  /** illegal_move と、途中の指し手が読めなかった invalid_kif のときの手数 */
  ply?: number;
};

export type ParseKifResult =
  | {
      ok: true;
      record: KifRecord;
      meta: GameMeta;
      /** 開始日時が棋譜に書いてあったか。なければ meta.startedAt は options.fallbackStartedAt */
      startedAtFromKif: boolean;
    }
  | { ok: false; error: KifParseError };

const HANDICAPS: Readonly<Record<string, Handicap>> = {
  [InitialPositionSFEN.STANDARD]: "平手",
  [InitialPositionSFEN.HANDICAP_LANCE]: "香落ち",
  [InitialPositionSFEN.HANDICAP_RIGHT_LANCE]: "右香落ち",
  [InitialPositionSFEN.HANDICAP_BISHOP]: "角落ち",
  [InitialPositionSFEN.HANDICAP_ROOK]: "飛車落ち",
  [InitialPositionSFEN.HANDICAP_ROOK_LANCE]: "飛香落ち",
  [InitialPositionSFEN.HANDICAP_2PIECES]: "二枚落ち",
  [InitialPositionSFEN.HANDICAP_4PIECES]: "四枚落ち",
  [InitialPositionSFEN.HANDICAP_6PIECES]: "六枚落ち",
  [InitialPositionSFEN.HANDICAP_8PIECES]: "八枚落ち",
  [InitialPositionSFEN.HANDICAP_10PIECES]: "十枚落ち",
};

/**
 * tsshogi 2.3.4 の importKIF が読めない書き方を、読める形に直す。
 * 読めない行は黙って特殊な手（anySpecialMove）になり、そこで棋譜が終わってしまうため。
 * - `２三角不成(34)`: `不成` を読めない（成らないのは `成` がないのと同じ）
 * - `同 銀(22)`: `同` のあとの半角スペースを読めない（全角スペースなら読める）
 * - `時間切れ`: 終局の語として知らない（同じ意味の `切れ負け` にする）
 * 先頭の BOM はヘッダーの名前の一部になってしまうので取り除く。
 */
function normalize(text: string): string {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/不成(?=\(\d\d\))/g, "")
    .replace(/^([ \u3000]*\d+[ \u3000]+)同 +/gm, "$1同\u3000")
    .replace(/^([ \u3000]*\d+[ \u3000]+)時間切れ(?=\s|$)/gm, "$1切れ負け");
}

const TIMEOUT_LINE = /^[ \u3000]*\d+[ \u3000]+時間切れ(?=\s|$)/m;

/**
 * 時間切れの終局を、元の KIF でどう書いていたか。
 * normalize が `時間切れ` を `切れ負け` に直して読むので、表示のときに元の語に戻すのに使う。
 */
export function timeoutWord(kif: string): "時間切れ" | "切れ負け" {
  return TIMEOUT_LINE.test(kif) ? "時間切れ" : "切れ負け";
}

/** 指し手として書かれたのに tsshogi が読めず特殊な手にした行か。 */
function looksLikeMove(move: SpecialMove): boolean {
  return move.type === "any" && /^[▲△]?(?:[１-９1-9][一二三四五六七八九]|同)/.test(move.name);
}

function fail(code: KifParseErrorCode, message: string, ply?: number): ParseKifResult {
  return { ok: false, error: ply === undefined ? { code, message } : { code, message, ply } };
}

function nonEmpty(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

/**
 * 将棋ウォーズの KIF の「初期局面」の値と、ルール。値は KIF から来るので、
 * `constructor` などで Object のプロトタイプに当たらないよう Map で引く
 */
const RULE_OF_INITIAL_POSITION: ReadonlyMap<string, GameRule> = new Map([
  ["スプリント", "sprint"],
  ["詰めバト", "tsume"],
]);

/**
 * KIF を読む（将棋ウォーズ・棋桜などのアプリからコピーしたもの）。
 *
 * 読み込み・局面・指し手は tsshogi に任せ、ここでは保存に必要な対局情報を取り出す。
 * tsshogi は指し手の正しさを確かめないので、初期局面から並べ直して確かめる。
 * 失敗は例外ではなく { ok: false } で返す。
 *
 * 将棋ウォーズの詰めバトの棋譜には開始日時がない。fallbackStartedAt を渡すと、そのときは
 * それを開始日時の代わりにする（保存するときは保存した時刻、保存済みの棋譜を開くときは保存した値）。
 * 渡さなければ missing_started_at で失敗する。
 */
export async function parseKif(
  text: string,
  options: { fallbackStartedAt?: number } = {},
): Promise<ParseKifResult> {
  if (new TextEncoder().encode(text).length > MAX_KIF_BYTES) {
    return fail("too_large", `棋譜が大きすぎます（${MAX_KIF_BYTES / 1024}KB まで）`);
  }
  const record = importKIF(normalize(text));
  if (record instanceof Error) return fail("invalid_kif", "KIF として読めませんでした");

  const nodes = record.moves;
  const moves: Move[] = [];
  for (const node of nodes) if (node.move instanceof Move) moves.push(node.move);
  const last = nodes.at(-1)?.move;
  // 開始局面も特殊な手（start）として入っているので、それ以外の特殊な手を終局として扱う
  const ending = !last || last instanceof Move || last.type === "start" ? null : last;
  if (ending && looksLikeMove(ending)) {
    return fail("invalid_kif", `${nodes.length - 1}手目を読めませんでした`, nodes.length - 1);
  }
  if (moves.length === 0) {
    const isEmpty = [...record.metadata.standardMetadataKeys].length === 0;
    return isEmpty
      ? fail("invalid_kif", "KIF として読めませんでした")
      : fail("no_moves", "指し手がありません");
  }

  const pos = record.initialPosition.clone();
  // 反則で終わった対局では、最後の手が反則手のことがあるので見逃す
  const foulEnding = ending?.type === "foulWin" || ending?.type === "foulLose";
  for (let i = 0; i < moves.length; i++) {
    const isLast = i === moves.length - 1;
    if (!pos.isValidMove(moves[i]) && !(isLast && foulEnding)) {
      return fail("illegal_move", `${i + 1}手目は指せない手です`, i + 1);
    }
    pos.doMove(moves[i], { ignoreValidation: true });
  }
  const toMove: Side = pos.color === Color.BLACK ? "sente" : "gote";

  const md = record.metadata;
  const std = (key: RecordMetadataKey) => nonEmpty(md.getStandardMetadata(key));
  const startRaw = std(RecordMetadataKey.START_DATETIME);
  const startedAtInKif = startRaw === null ? null : parseKifDateTime(startRaw);
  const startedAt = startedAtInKif ?? options.fallbackStartedAt ?? null;
  if (startedAt === null) return fail("missing_started_at", "開始日時がありません");
  const senteName = nonEmpty(getBlackPlayerName(md));
  const goteName = nonEmpty(getWhitePlayerName(md));
  if (senteName === null || goteName === null) {
    return fail("missing_player", "先手または後手の名前がありません");
  }
  const endRaw = std(RecordMetadataKey.END_DATETIME);

  const trailer = /^まで.*$/m.exec(text)?.[0] ?? null;
  const { winner, reason } = decideResult(ending, toMove, trailer);

  const meta: GameMeta = {
    parserVersion: PARSER_VERSION,
    source: std(RecordMetadataKey.PLACE) === "将棋ウォーズ" ? "shogiwars" : "other",
    startedAt,
    endedAt: endRaw === null ? null : parseKifDateTime(endRaw),
    timeControl: timeControlKind(
      md.getStandardMetadata(RecordMetadataKey.TIME_LIMIT),
      md.getStandardMetadata(RecordMetadataKey.BYOYOMI),
    ),
    rule: RULE_OF_INITIAL_POSITION.get(md.getCustomMetadata("初期局面")?.trim() ?? "") ?? "normal",
    handicap: HANDICAPS[record.initialPosition.sfen] ?? "その他",
    senteName,
    senteRank: nonEmpty(md.getCustomMetadata("先手段級") ?? md.getCustomMetadata("下手段級")),
    goteName,
    goteRank: nonEmpty(md.getCustomMetadata("後手段級") ?? md.getCustomMetadata("上手段級")),
    winner,
    resultReason: reason,
    moveCount: moves.length,
    movesHash: await movesHash(record),
  };
  return { ok: true, record, meta, startedAtFromKif: startedAtInKif !== null };
}
