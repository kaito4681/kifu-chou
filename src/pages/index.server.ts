import { defineHead } from "void";

export const head = defineHead(() => ({
  title: "棋譜帳",
  titleTemplate: "",
  meta: [
    {
      name: "description",
      content: "棋譜を保存し、あとから見返すためのアプリです。",
    },
  ],
}));
