import { useRouter } from "@void/react";
import { useEffect } from "react";
import { fetch } from "void/client";
import type { Href } from "void/routes";
import { isStandaloneApp, LAST_SENT_SEEN_KEY, lastSentJump } from "../pwa/last-sent";

function readSeen(): string | null {
  try {
    return localStorage.getItem(LAST_SENT_SEEN_KEY);
  } catch {
    return null;
  }
}

function writeSeen(value: string) {
  try {
    localStorage.setItem(LAST_SENT_SEEN_KEY, value);
  } catch {
    // 覚えられなければ、次に開いたときもう一度移る（5 分のうちだけ）
  }
}

/**
 * ホーム画面のアプリを開いたとき・前に戻したときに、ショートカットで送ったばかりの対局へ移る。
 * ショートカットはホーム画面のアプリでページを開けないため（docs/shortcut.md の「ホーム画面のアプリ」）。
 * Safari のタブで見ているときは何もしない。ログインしているときだけ置く。
 */
export function LastSentJump() {
  const router = useRouter();

  useEffect(() => {
    if (!isStandaloneApp()) return;
    let checking = false;
    const check = async () => {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const { lastSent } = await fetch("/api/last-sent");
        const jump = lastSentJump(lastSent, readSeen(), window.location.pathname);
        if (!jump) return;
        writeSeen(jump.seen);
        if (jump.path) await router.visit(jump.path as Href);
      } catch {
        // 読めなくても、いまのページをそのまま使う
      } finally {
        checking = false;
      }
    };
    void check();
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return null;
}
