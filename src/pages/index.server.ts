import { defineHandler, defineHead, type InferProps } from "void";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  return { user: c.get("shared").auth.user };
});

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
