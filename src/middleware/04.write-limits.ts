import { defineMiddleware } from "void";
import { limitWrites } from "../api/write-limits";

// API への書き込みの本文の大きさと、画面から保存する回数を確かめる（docs/api.md）。
// ログイン（02）と Origin（03）を確かめたあとに置き、ログインしていないリクエストの本文は読まない
export default defineMiddleware(limitWrites);
