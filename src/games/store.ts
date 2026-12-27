import { emptyMockStore, mockStore } from "../mock/games";
import type { GameStore } from "./types";

/**
 * 対局の保存先を返す。データベースができたら、ここで D1 の実装を返すようにする。
 * 開発サーバーでは `?mock=empty` で、対局がない利用者の画面を見られる。
 */
export function getGameStore(url: string): GameStore {
  if (import.meta.env.DEV && new URL(url).searchParams.get("mock") === "empty") {
    return emptyMockStore;
  }
  return mockStore;
}
