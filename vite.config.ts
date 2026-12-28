import { configDefaults, defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";
import { voidPlugin } from "void";
import { voidReact } from "@void/react/plugin";

export default defineConfig({
  plugins: [voidPlugin(), voidReact({ react: { compiler: true } }), tailwindcss()],
  // Google に登録したリダイレクト URI（src/env.ts）と合うよう、5173 番が使えなければ別の番号にせず止める。
  // `--port` を付けて別の番号で動かすこともできる（そのときはログインできない）
  server: { port: 5173, strictPort: true },
  // direnv が作る .direnv/ には nix の入力（他のリポジトリのテストを含む）が入るので探さない
  test: { exclude: [...configDefaults.exclude, ".direnv/**"] },
});
