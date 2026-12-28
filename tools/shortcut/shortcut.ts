import { build, buildBinary, type PlistValue } from "plist";

/**
 * iPhone のショートカット「棋譜帳に送る」を、ショートカット App のファイルの形（WFWorkflow の plist）で作る。
 * 中身は docs/shortcut.md の「ショートカットの中身」と同じ。手順は README.md。
 *
 * アプリの URL とトークンはファイルに入れず、読み込むときに聞く（WFWorkflowImportQuestions）。
 * ショートカット App の形は公開されていないので、キーの名前は既存のオープンソースの生成ツール
 * （shortcuts-js、Cherri、Jellycuts）にそろえている。
 */

export const SHORTCUT_NAME = "棋譜帳に送る";

/**
 * クリップボードが KIF かを安く見分ける言葉。すべて含むときだけ送る。
 * 将棋ウォーズの KIF には必ずあり、アプリの読み込み（src/shogi/kif.ts）も開始日時がないと断る。
 */
export const KIF_MARKERS = ["開始日時", "手数"] as const;

/** 送り先のパス。アプリの URL のあとにつなげる */
export const API_PATH = "/api/games";

/** 読み込むときの質問の文 */
export const QUESTIONS = {
  origin: "棋譜帳の URL を入れてください（https:// から。最後の / はつけない）",
  token: "マイページで作った API トークン（kc_ から始まる）を入れてください",
} as const;

/** 通知の題と、本文に message がなかったとき（つながらない・サーバーのエラー）の文 */
export const NOTIFICATION_TITLE = "棋譜帳";
export const FALLBACK_MESSAGE = "送れませんでした。URL と通信を確かめてください";

/** 文の中で変数を置く場所の印（U+FFFC）。ショートカット App の決まり */
const PLACEHOLDER = "\uFFFC";

/** 変数ごとの UUID。毎回同じファイルになるよう固定する */
const ID = {
  origin: "5A0C1F3E-6B1D-4C8A-9E21-000000000001",
  token: "5A0C1F3E-6B1D-4C8A-9E21-000000000002",
  clipboard: "5A0C1F3E-6B1D-4C8A-9E21-000000000003",
  response: "5A0C1F3E-6B1D-4C8A-9E21-000000000004",
  message: "5A0C1F3E-6B1D-4C8A-9E21-000000000005",
} as const;

/** if のまとまりを見分ける ID */
const GROUP = {
  kifStart: "5A0C1F3E-6B1D-4C8A-9E21-0000000000A1",
  kifMoves: "5A0C1F3E-6B1D-4C8A-9E21-0000000000A2",
  hasMessage: "5A0C1F3E-6B1D-4C8A-9E21-0000000000A3",
} as const;

type Dict = { [key: string]: PlistValue };

type Output = { uuid: string; name: string };

const OUTPUT = {
  origin: { uuid: ID.origin, name: "アプリの URL" },
  token: { uuid: ID.token, name: "トークン" },
  clipboard: { uuid: ID.clipboard, name: "Clipboard" },
  response: { uuid: ID.response, name: "Contents of URL" },
  message: { uuid: ID.message, name: "Dictionary Value" },
} as const satisfies Record<string, Output>;

/** if の比べ方（WFCondition）。shortcuts-js の値 */
const CONDITION = {
  contains: 99,
  hasAnyValue: 100,
} as const;

/** if の部分（WFControlFlowMode） */
const FLOW = { start: 0, otherwise: 1, end: 2 } as const;

function action(identifier: string, parameters: Dict): Dict {
  return { WFWorkflowActionIdentifier: identifier, WFWorkflowActionParameters: parameters };
}

function attachment(output: Output): Dict {
  return { Type: "ActionOutput", OutputUUID: output.uuid, OutputName: output.name };
}

/** 変数をそのまま渡す値 */
function variable(output: Output): Dict {
  return { Value: attachment(output), WFSerializationType: "WFTextTokenAttachment" };
}

/**
 * 文と変数を混ぜた値。parts の文字列はそのまま、Output は変数になる。
 * 変数の位置は UTF-16 で数える（ショートカット App は NSRange を使う）。
 */
function text(...parts: (string | Output)[]): Dict {
  let string = "";
  const attachmentsByRange: Dict = {};
  for (const part of parts) {
    if (typeof part === "string") {
      string += part;
    } else {
      attachmentsByRange[`{${string.length}, 1}`] = attachment(part);
      string += PLACEHOLDER;
    }
  }
  return { Value: { string, attachmentsByRange }, WFSerializationType: "WFTextTokenString" };
}

/** 「URL の内容を取得」のヘッダーと JSON の本文に使う辞書。値はどれもテキスト（WFItemType 0） */
function dictionary(entries: [key: string, value: Dict][]): Dict {
  return {
    Value: {
      WFDictionaryFieldValueItems: entries.map(([key, value]) => ({
        WFItemType: 0,
        WFKey: text(key),
        WFValue: value,
      })),
    },
    WFSerializationType: "WFDictionaryFieldValue",
  };
}

function textAction(output: Output): Dict {
  return action("is.workflow.actions.gettext", {
    UUID: output.uuid,
    CustomOutputName: output.name,
    WFTextActionText: "",
  });
}

function ifStart(group: string, input: Output, condition: number, operand?: string): Dict {
  return action("is.workflow.actions.conditional", {
    GroupingIdentifier: group,
    WFControlFlowMode: FLOW.start,
    WFCondition: condition,
    WFInput: { Type: "Variable", Variable: variable(input) },
    ...(operand === undefined ? {} : { WFConditionalActionString: operand }),
  });
}

function ifPart(group: string, mode: number): Dict {
  return action("is.workflow.actions.conditional", {
    GroupingIdentifier: group,
    WFControlFlowMode: mode,
  });
}

function notification(body: Dict): Dict {
  return action("is.workflow.actions.notification", {
    WFNotificationActionTitle: NOTIFICATION_TITLE,
    WFNotificationActionBody: body,
    WFNotificationActionSound: true,
  });
}

/** ショートカットの中身（plist の一番上の辞書） */
export function buildShortcut(): Dict {
  const [startMarker, movesMarker] = KIF_MARKERS;
  const actions: Dict[] = [
    // 0, 1: 読み込むときの質問の答えを入れておくテキスト
    textAction(OUTPUT.origin),
    textAction(OUTPUT.token),
    // 2
    action("is.workflow.actions.getclipboard", { UUID: ID.clipboard }),
    // 3, 4: KIF らしいときだけ送る
    ifStart(GROUP.kifStart, OUTPUT.clipboard, CONDITION.contains, startMarker),
    ifStart(GROUP.kifMoves, OUTPUT.clipboard, CONDITION.contains, movesMarker),
    // 5
    action("is.workflow.actions.downloadurl", {
      UUID: ID.response,
      WFURL: text(OUTPUT.origin, API_PATH),
      Advanced: true,
      WFHTTPMethod: "POST",
      ShowHeaders: true,
      WFHTTPHeaders: dictionary([["Authorization", text("Bearer ", OUTPUT.token)]]),
      WFHTTPBodyType: "JSON",
      WFJSONValues: dictionary([["kif", text(OUTPUT.clipboard)]]),
    }),
    // 6: 4xx でも本文が返り、トークンで呼ぶとどの答えにも message がある（docs/shortcut.md）
    action("is.workflow.actions.getvalueforkey", {
      UUID: ID.message,
      WFGetDictionaryValueType: "Value",
      WFDictionaryKey: "message",
      WFInput: variable(OUTPUT.response),
    }),
    // 7〜11
    ifStart(GROUP.hasMessage, OUTPUT.message, CONDITION.hasAnyValue),
    notification(text(OUTPUT.message)),
    ifPart(GROUP.hasMessage, FLOW.otherwise),
    notification(text(FALLBACK_MESSAGE)),
    ifPart(GROUP.hasMessage, FLOW.end),
    // 12, 13
    ifPart(GROUP.kifMoves, FLOW.end),
    ifPart(GROUP.kifStart, FLOW.end),
  ];

  const questions: Dict[] = [
    {
      ActionIndex: 0,
      Category: "Parameter",
      ParameterKey: "WFTextActionText",
      Text: QUESTIONS.origin,
      DefaultValue: "",
    },
    {
      ActionIndex: 1,
      Category: "Parameter",
      ParameterKey: "WFTextActionText",
      Text: QUESTIONS.token,
      DefaultValue: "",
    },
  ];

  return {
    WFWorkflowClientVersion: "2302.0.4",
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: "900",
    WFWorkflowIcon: { WFWorkflowIconStartColor: 463140863, WFWorkflowIconGlyphNumber: 59511 },
    WFWorkflowTypes: [],
    WFWorkflowInputContentItemClasses: [],
    WFWorkflowOutputContentItemClasses: [],
    WFWorkflowHasShortcutInputVariables: false,
    WFWorkflowHasOutputFallback: false,
    WFQuickActionSurfaces: [],
    WFWorkflowImportQuestions: questions,
    WFWorkflowActions: actions,
  };
}

/** 読める XML の plist（リポジトリに入れて差分を見る用） */
export function shortcutXml(): string {
  return `${build(buildShortcut())}\n`;
}

/** バイナリの plist（Mac で署名する元のファイル） */
export function shortcutBinary(): Uint8Array {
  return buildBinary(buildShortcut());
}
