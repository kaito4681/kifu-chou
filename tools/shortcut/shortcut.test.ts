import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, parseBinary, type PlistValue } from "plist";
import { describe, expect, it } from "vitest";
import { parseKif } from "../../src/shogi/kif";
import { FORMAT_A_KIF, FORMAT_B_KIF } from "../../src/shogi/test-fixtures";
import {
  API_PATH,
  buildShortcut,
  KIF_MARKERS,
  QUESTIONS,
  shortcutBinary,
  shortcutXml,
} from "./shortcut";

type Dict = { [key: string]: PlistValue };

function dict(value: PlistValue | undefined): Dict {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`not a dictionary: ${JSON.stringify(value)}`);
  }
  return value as Dict;
}

function list(value: PlistValue | undefined): PlistValue[] {
  if (!Array.isArray(value)) throw new Error(`not an array: ${JSON.stringify(value)}`);
  return value;
}

const workflow = dict(parse(shortcutXml()));
const actions = list(workflow.WFWorkflowActions).map(dict);
const params = (index: number) => dict(actions[index]?.WFWorkflowActionParameters);
const identifiers = actions.map((a) => a.WFWorkflowActionIdentifier);

/** WFTextTokenString の文と、変数の位置ごとの出力 UUID */
function tokenString(value: PlistValue | undefined) {
  const inner = dict(dict(value).Value);
  const ranges = dict(inner.attachmentsByRange);
  return {
    string: inner.string as string,
    outputs: Object.fromEntries(
      Object.entries(ranges).map(([range, a]) => [range, dict(a).OutputUUID]),
    ),
  };
}

/** WFDictionaryFieldValue のキーと値 */
function fieldItems(value: PlistValue | undefined) {
  return list(dict(dict(value).Value).WFDictionaryFieldValueItems).map((item) => {
    const d = dict(item);
    return { type: d.WFItemType, key: tokenString(d.WFKey).string, value: tokenString(d.WFValue) };
  });
}

describe("shortcut plist", () => {
  it("parses as XML and binary to the same value", () => {
    expect(parseBinary(shortcutBinary())).toEqual(buildShortcut());
    expect(workflow).toEqual(buildShortcut());
  });

  it("matches the committed shortcut.plist", () => {
    const committed = readFileSync(join(import.meta.dirname, "shortcut.plist"), "utf8");
    expect(committed).toBe(shortcutXml());
  });

  it("has the expected actions in order", () => {
    expect(identifiers).toEqual([
      "is.workflow.actions.gettext",
      "is.workflow.actions.gettext",
      "is.workflow.actions.getclipboard",
      "is.workflow.actions.conditional",
      "is.workflow.actions.conditional",
      "is.workflow.actions.downloadurl",
      "is.workflow.actions.getvalueforkey",
      "is.workflow.actions.conditional",
      "is.workflow.actions.notification",
      "is.workflow.actions.conditional",
      "is.workflow.actions.notification",
      "is.workflow.actions.conditional",
      "is.workflow.actions.conditional",
      "is.workflow.actions.conditional",
    ]);
  });

  it("closes every if block it opens", () => {
    const open: string[] = [];
    for (const [i, id] of identifiers.entries()) {
      if (id !== "is.workflow.actions.conditional") continue;
      const p = params(i);
      const group = p.GroupingIdentifier as string;
      if (p.WFControlFlowMode === 0) open.push(group);
      if (p.WFControlFlowMode === 1) expect(open.at(-1)).toBe(group);
      if (p.WFControlFlowMode === 2) expect(open.pop()).toBe(group);
    }
    expect(open).toEqual([]);
  });

  it("only refers to outputs of earlier actions", () => {
    const uuids = actions.map((_, i) => params(i).UUID);
    const xml = shortcutXml();
    for (const [, uuid] of xml.matchAll(/<key>OutputUUID<\/key>\s*<string>([^<]+)<\/string>/g)) {
      expect(uuids).toContain(uuid);
    }
    const used = (i: number) => JSON.stringify(params(i)).match(/"OutputUUID":"([^"]+)"/g) ?? [];
    for (const [i] of actions.entries()) {
      for (const ref of used(i)) {
        const uuid = ref.split('"')[3];
        expect(uuids.indexOf(uuid)).toBeLessThan(i);
      }
    }
  });

  it("asks for the app URL and the token when importing", () => {
    const questions = list(workflow.WFWorkflowImportQuestions).map(dict);
    expect(questions).toHaveLength(2);
    expect(questions.map((q) => q.Text)).toEqual([QUESTIONS.origin, QUESTIONS.token]);
    for (const q of questions) {
      expect(q.Category).toBe("Parameter");
      const index = q.ActionIndex as number;
      expect(actions[index]?.WFWorkflowActionIdentifier).toBe("is.workflow.actions.gettext");
      expect(params(index)).toHaveProperty(q.ParameterKey as string, "");
      expect(q.DefaultValue).toBe("");
    }
  });

  it("posts the clipboard as JSON with the token as a Bearer header", () => {
    const p = params(5);
    expect(p.WFHTTPMethod).toBe("POST");
    expect(p.WFHTTPBodyType).toBe("JSON");
    expect(tokenString(p.WFURL)).toEqual({
      string: `\uFFFC${API_PATH}`,
      outputs: { "{0, 1}": params(0).UUID },
    });
    expect(fieldItems(p.WFHTTPHeaders)).toEqual([
      {
        type: 0,
        key: "Authorization",
        value: { string: "Bearer \uFFFC", outputs: { "{7, 1}": params(1).UUID } },
      },
    ]);
    expect(fieldItems(p.WFJSONValues)).toEqual([
      { type: 0, key: "kif", value: { string: "\uFFFC", outputs: { "{0, 1}": params(2).UUID } } },
    ]);
  });

  it("shows the message from the response", () => {
    expect(params(6).WFDictionaryKey).toBe("message");
    expect(dict(dict(params(6).WFInput).Value).OutputUUID).toBe(params(5).UUID);
    expect(tokenString(params(8).WFNotificationActionBody).outputs).toEqual({
      "{0, 1}": params(6).UUID,
    });
  });

  it("contains no real URL or token", () => {
    // DOCTYPE の apple.com の DTD は除いて見る
    const xml = shortcutXml().replace(/<!DOCTYPE[^>]*>/, "");
    expect(xml).not.toMatch(/https?:\/\/[^\s<"）)]/);
    expect(xml).not.toMatch(/workers\.dev/);
    expect(xml).not.toMatch(/kc_[A-Za-z0-9_-]/);
  });
});

describe("KIF check in the shortcut", () => {
  it("checks that the clipboard contains every marker", () => {
    expect([3, 4].map((i) => params(i).WFConditionalActionString)).toEqual([...KIF_MARKERS]);
    for (const i of [3, 4]) {
      expect(params(i).WFCondition).toBe(99);
      expect(dict(dict(params(i).WFInput).Variable)).toEqual({
        Value: { Type: "ActionOutput", OutputUUID: params(2).UUID, OutputName: "Clipboard" },
        WFSerializationType: "WFTextTokenAttachment",
      });
    }
  });

  it("lets through KIF from Shogi Wars that the app can read", async () => {
    for (const kif of [FORMAT_A_KIF, FORMAT_B_KIF]) {
      expect((await parseKif(kif)).ok).toBe(true);
      for (const marker of KIF_MARKERS) expect(kif).toContain(marker);
    }
  });

  it("only drops text the app would reject anyway when the start time is missing", async () => {
    const withoutStart = FORMAT_A_KIF.split("\n")
      .filter((line) => !line.startsWith("開始日時"))
      .join("\n");
    const result = await parseKif(withoutStart);
    expect(result.ok).toBe(false);
  });
});
