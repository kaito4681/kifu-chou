import { defineHead } from "void";

// 使い方のページ。ログインしなくても読める（src/auth/access.ts の PUBLIC_PATHS）
export const head = defineHead(() => ({ title: "使い方" }));
