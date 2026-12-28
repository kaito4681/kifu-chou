import { defineHead } from "void";

// 解析エンジンのライセンス。ログインしなくても読める（src/auth/access.ts の PUBLIC_PATHS）
export const head = defineHead(() => ({ title: "ライセンス" }));
