import { configDefaults, defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";
import { voidPlugin } from "void";
import { voidReact } from "@void/react/plugin";

export default defineConfig({
  plugins: [voidPlugin(), voidReact({ react: { compiler: true } }), tailwindcss()],
  // direnv が作る .direnv/ には nix の入力（他のリポジトリのテストを含む）が入るので探さない
  test: { exclude: [...configDefaults.exclude, ".direnv/**"] },
});
