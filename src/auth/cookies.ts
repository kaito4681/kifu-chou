/**
 * HTTPS のとき、Better Auth の Cookie の名前に __Host- を付ける。
 *
 * workers.dev では、同じアカウントの別の Worker（kifu-chou-preview など）も同じサイトになる。
 * Domain=kaito4681.workers.dev を付けた Cookie を書けるので、ログインの Cookie を上書きされるおそれがある。
 * __Host- が付いた Cookie は、Secure・Path=/・Domain なしでないとブラウザが受け付けず、
 * 別のサブドメインからは書けない。
 *
 * Better Auth は HTTPS だと名前に __Secure- を付けるが、__Secure- では Domain 付きの Cookie を防げない。
 * そこで __Secure- を付けるのをやめ（useSecureCookies: false）、代わりに名前の先頭を __Host- にして、
 * Secure を自分で付ける。
 *
 * http://localhost の開発では Secure の Cookie を使えないので、何も変えない。
 */
export const HOST_COOKIE_PREFIX = "__Host-better-auth";

export type HostCookieOptions = {
  useSecureCookies?: boolean;
  cookiePrefix?: string;
  defaultCookieAttributes?: { secure: boolean; path: string };
};

export function hostCookieOptions(origin: string): HostCookieOptions {
  if (!origin.startsWith("https://")) return {};
  return {
    useSecureCookies: false,
    cookiePrefix: HOST_COOKIE_PREFIX,
    defaultCookieAttributes: { secure: true, path: "/" },
  };
}
