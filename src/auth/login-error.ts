// `?error=` は誰でも付けられるので、そのまま表示せず決まった文言にする
export function loginErrorMessage(code: string | null | undefined): string | null {
  return code ? "ログインできませんでした。もう一度お試しください。" : null;
}
