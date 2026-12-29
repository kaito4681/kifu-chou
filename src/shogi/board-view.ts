/**
 * 盤に何を見せているか（本譜・分岐・読み筋）と、その移り方。React の状態にそのまま入れる素のデータ。
 *
 * - 本譜: 棋譜の手順。mainPly 手指したあとの局面を見せる
 * - 分岐: 本譜のある手数から（または編集した局面から）自分で指した手順。分岐は 1 つだけ覚えておき、
 *   本譜に戻っても消さない（別の分岐を始めたときに置き換える）
 * - 読み筋: エンジンの読み筋を、本譜か分岐の今の局面から 1 手ずつ見る。閉じると元の局面に戻る
 */
import { validateEdit } from "./editor";
import { commonPrefixLength, isPrefix, playLine, type Line } from "./line";
import { isLegalUsi } from "./play";

export type Variation = {
  /** 分岐した本譜の手数（編集した局面なら、編集を始めたときの本譜の手数） */
  branchPly: number;
  /** 編集した局面から始まる分岐か */
  edited: boolean;
  /** 最初の局面の SFEN（本譜からの分岐なら本譜の開始局面、編集なら編集した局面） */
  rootSfen: string;
  /** 最初の局面から分岐の手前までの手（本譜からの分岐なら本譜の branchPly 手。編集なら空） */
  base: readonly string[];
  /** 分岐の指し手（USI） */
  moves: readonly string[];
  /** 分岐の何手目まで指した局面を見ているか（0 は分岐の手前の局面） */
  index: number;
};

export type PvView = {
  /** 読み筋の指し手（USI）。開いたときの読み筋を覚えておく（読み直しても変わらない） */
  moves: readonly string[];
  /** 読み筋の何手目まで指した局面を見ているか（0 は読んだ局面） */
  index: number;
};

export type BoardView = {
  /** 本譜で見ている手数 */
  mainPly: number;
  /** 覚えている分岐（なければ null） */
  variation: Variation | null;
  /** 分岐を見ているか（false なら本譜） */
  inVariation: boolean;
  /** 読み筋を見ているか。見ていれば、上の本譜・分岐の局面から読み筋を指した局面を見せる */
  pv: PvView | null;
};

export const INITIAL_VIEW: BoardView = {
  mainPly: 0,
  variation: null,
  inVariation: false,
  pv: null,
};

function clamp(n: number, max: number): number {
  return Math.max(0, Math.min(max, n));
}

/** 分岐の手順（最初の局面から分岐の最後の手まで） */
export function variationLine(v: Variation): Line {
  return { rootSfen: v.rootSfen, moves: [...v.base, ...v.moves] };
}

/**
 * 盤に見せている局面を、手順と手数で表す（読み筋を見ていなければ、読み筋の手は含まない）。
 * - line.moves の最初の ply 手を指した局面を見せる
 * - origin は、読み筋を見ていないときに見せる局面の手数（解析する局面。読み筋の手を除いた手数）
 */
export function shownLine(
  view: BoardView,
  main: Line,
): { line: Line; ply: number; origin: number } {
  const v = view.inVariation ? view.variation : null;
  const base: Line = v
    ? { rootSfen: v.rootSfen, moves: [...v.base, ...v.moves.slice(0, v.index)] }
    : { rootSfen: main.rootSfen, moves: main.moves.slice(0, view.mainPly) };
  const origin = base.moves.length;
  if (!view.pv) {
    // 分岐の続き（今の手より後ろ）も line に入れておく（次の手を見るのに使う）
    const line = v ? variationLine(v) : main;
    return { line, ply: origin, origin };
  }
  return {
    line: { rootSfen: base.rootSfen, moves: [...base.moves, ...view.pv.moves] },
    ply: origin + view.pv.index,
    origin,
  };
}

/** 本譜の手数に移る（分岐と読み筋を閉じる。分岐は覚えたまま） */
export function goToMainPly(view: BoardView, main: Line, ply: number): BoardView {
  return { ...view, mainPly: clamp(ply, main.moves.length), inVariation: false, pv: null };
}

/** 分岐の index 手目に移る（読み筋は閉じる） */
export function goToVariationIndex(view: BoardView, index: number): BoardView {
  const v = view.variation;
  if (!v) return view;
  return {
    ...view,
    variation: { ...v, index: clamp(index, v.moves.length) },
    inVariation: true,
    pv: null,
  };
}

/** 今の手順の中で 1 手進む・戻る（読み筋 → 分岐 → 本譜の順に、見ているものの中で動かす） */
export function step(view: BoardView, main: Line, delta: number): BoardView {
  if (view.pv) return goToPvIndex(view, view.pv.index + delta);
  if (view.inVariation && view.variation)
    return goToVariationIndex(view, view.variation.index + delta);
  return goToMainPly(view, main, view.mainPly + delta);
}

/** 今の手順の最初・最後に移る */
export function stepToEnd(view: BoardView, main: Line, end: "first" | "last"): BoardView {
  if (view.pv) return goToPvIndex(view, end === "first" ? 0 : view.pv.moves.length);
  if (view.inVariation && view.variation)
    return goToVariationIndex(view, end === "first" ? 0 : view.variation.moves.length);
  return goToMainPly(view, main, end === "first" ? 0 : main.moves.length);
}

/** 本譜に戻る（分岐した手数へ。分岐は覚えたまま） */
export function returnToMain(view: BoardView): BoardView {
  if (view.pv && !view.inVariation) return { ...view, pv: null };
  const ply = view.inVariation && view.variation ? view.variation.branchPly : view.mainPly;
  return { ...view, mainPly: ply, inVariation: false, pv: null };
}

/** 覚えている分岐に戻る（最後に見ていた手へ） */
export function resumeVariation(view: BoardView): BoardView {
  if (!view.variation) return view;
  return { ...view, inVariation: true, pv: null };
}

/** 覚えている分岐を消す（分岐を見ていたら、分岐した手数の本譜に戻る） */
export function discardVariation(view: BoardView): BoardView {
  const back = returnToMain(view);
  return { ...back, variation: null };
}

/** 読み筋を開く（読み筋の 1 手目を指した局面から見せる） */
export function openPv(view: BoardView, moves: readonly string[], index = 1): BoardView {
  if (moves.length === 0) return view;
  return { ...view, pv: { moves: [...moves], index: clamp(index, moves.length) } };
}

/** 読み筋の index 手目に移る */
export function goToPvIndex(view: BoardView, index: number): BoardView {
  if (!view.pv) return view;
  return { ...view, pv: { ...view.pv, index: clamp(index, view.pv.moves.length) } };
}

/** 読み筋を閉じる（読んだ局面に戻る） */
export function closePv(view: BoardView): BoardView {
  return view.pv ? { ...view, pv: null } : view;
}

/**
 * 最初の局面から full の手順を指した局面に移る。
 * - 本譜の手順の途中なら、本譜のその手数に移る（覚えている分岐は消さない）
 * - 覚えている分岐の手順の途中なら、その分岐のその手に移る（続きは消さない）
 * - どちらでもなければ、本譜と分かれる手から新しい分岐を作る（前の分岐は置き換える）
 */
function goToSequence(view: BoardView, main: Line, full: readonly string[]): BoardView {
  if (isPrefix(full, main.moves)) {
    return { ...view, mainPly: full.length, inVariation: false, pv: null };
  }
  const v = view.variation;
  if (v && !v.edited && isPrefix(full, variationLine(v).moves) && full.length > v.base.length) {
    return {
      ...view,
      variation: { ...v, index: full.length - v.base.length },
      inVariation: true,
      pv: null,
    };
  }
  const branch = commonPrefixLength(full, main.moves);
  return {
    ...view,
    variation: {
      branchPly: branch,
      edited: false,
      rootSfen: main.rootSfen,
      base: full.slice(0, branch),
      moves: full.slice(branch),
      index: full.length - branch,
    },
    inVariation: true,
    pv: null,
  };
}

/**
 * 見ている局面で手を指す（USI）。指せない手なら null を返し、何も変えない。
 * - 本譜の次の手と同じなら、本譜を 1 手進める
 * - 分岐の次の手と同じなら、分岐を 1 手進める（続きは残す）
 * - 違う手なら、新しい分岐を作る（分岐の途中なら、そこから後ろを指した手に置き換える）
 * - 読み筋を見ているときは、読み筋のその手までを指したものとして扱う
 */
export function playMove(view: BoardView, main: Line, usi: string): BoardView | null {
  const shown = shownLine(view, main);
  const { position, played } = playLine(shown.line, shown.ply);
  if (played.length < shown.ply || !isLegalUsi(position, usi)) return null;
  return goToFull(view, main, [...shown.line.moves.slice(0, shown.ply), usi]);
}

/**
 * 見ている読み筋の局面を、そのまま分岐にする（読み筋を閉じ、読み筋のその手までを指したものとして扱う）。
 * 読み筋を見ていなければ何もしない。読み筋の最後で、その先を最善手で続けて読むのに使う
 */
export function adoptPv(view: BoardView, main: Line): BoardView {
  if (!view.pv) return view;
  const shown = shownLine(view, main);
  const { played } = playLine(shown.line, shown.ply);
  if (played.length < shown.ply) return view;
  return goToFull(view, main, shown.line.moves.slice(0, shown.ply));
}

/**
 * 今の局面から読み筋を指した手順を、そのまま分岐にして、読み筋の index 手目まで進んだ局面を見せる
 * （分岐には読み筋の手を全部入れるので、そのまま先へ進める）。
 * 読み筋が本譜と同じ手順なら、本譜のその手数に移る。指せない手があれば、そこまでを使う
 */
export function branchPv(
  view: BoardView,
  main: Line,
  moves: readonly string[],
  index: number,
): BoardView {
  const base = closePv(view);
  const shown = shownLine(base, main);
  const before = shown.line.moves.slice(0, shown.ply);
  const line = { rootSfen: shown.line.rootSfen, moves: [...before, ...moves] };
  const playable = playLine(line, line.moves.length).played.length - before.length;
  if (playable <= 0) return base;
  const full = line.moves.slice(0, before.length + playable);
  const at = before.length + Math.max(1, Math.min(index, playable));
  const next = goToFull(base, main, full);
  if (next.inVariation && next.variation) {
    const v = next.variation;
    const start = v.base.length;
    // 見せたい手が、本譜と同じ手順の部分にあるなら、分岐は覚えたまま本譜のその手数を見せる
    if (at <= start) return { ...next, mainPly: at, inVariation: false };
    return { ...next, variation: { ...v, index: at - start } };
  }
  return { ...next, mainPly: at };
}

/** 最初の局面から full の手順を指した局面に移る（編集した局面から始まる分岐の中なら、その分岐を書き換える） */
function goToFull(view: BoardView, main: Line, full: readonly string[]): BoardView {
  const v = view.inVariation ? view.variation : null;
  if (v?.edited) {
    const moves = full.slice(v.base.length);
    const keep = isPrefix(moves, v.moves);
    return {
      ...view,
      variation: { ...v, moves: keep ? v.moves : moves, index: moves.length },
      pv: null,
    };
  }
  return goToSequence(view, main, full);
}

/** 編集した局面を、新しい分岐の最初の局面にする（前の分岐は置き換える） */
export function startEditedVariation(view: BoardView, sfen: string, branchPly: number): BoardView {
  return {
    ...view,
    mainPly: branchPly,
    variation: { branchPly, edited: true, rootSfen: sfen, base: [], moves: [], index: 0 },
    inVariation: true,
    pv: null,
  };
}

/**
 * 本譜の ply 手目までを決まりどおりに指せるか。
 * 反則で終わった対局は最後の手が反則手のことがあり（kif.ts はそれを読み込む）、その手のあとの局面は
 * 決まりどおりには作れない。そこでは盤で指すこと・編集・解析をしない（表示は本譜の再生のまま）。
 */
export function isPlayableMainPly(main: Line, ply: number): boolean {
  return playLine(main, ply).played.length === ply;
}

/**
 * 今の局面の解析で読む局面。
 * - main: 本譜の ply 手目の局面（結果は全体の解析と共有する）
 * - line: 分岐・編集した局面（line の n 手目まで指した局面）
 * - unavailable: 読まない（illegal は反則手のあとの局面、no-kings は玉がそろっていない編集した局面）
 */
export type AnalysisSpot =
  | { kind: "main"; ply: number }
  | { kind: "line"; line: Line; n: number }
  | { kind: "unavailable"; reason: "illegal" | "no-kings" };

/** 見ている局面（読み筋を見ているときは、読んだ局面）のうち、解析で読む局面 */
export function analysisSpot(view: BoardView, main: Line): AnalysisSpot {
  const v = view.inVariation ? view.variation : null;
  if (!v) {
    return isPlayableMainPly(main, view.mainPly)
      ? { kind: "main", ply: view.mainPly }
      : { kind: "unavailable", reason: "illegal" };
  }
  // 本譜から分けた分岐の手前の局面は本譜の局面と同じなので、本譜の結果を使う
  if (!v.edited && v.index === 0) return { kind: "main", ply: v.branchPly };
  if (v.edited) {
    const check = validateEdit(v.rootSfen);
    if (!check.ok || !check.analyzable) return { kind: "unavailable", reason: "no-kings" };
  }
  return { kind: "line", line: variationLine(v), n: v.base.length + v.index };
}
