export interface AppUser {
  id: string;
}

export interface SharedData {
  auth: {
    user: AppUser | null;
  };
}

/** API トークンで認証したリクエストの、トークンの ID と当たった `"メソッド パス"`（src/tokens/scopes.ts） */
export interface TokenRequest {
  tokenId: string;
  route: string;
}

declare module "void" {
  interface CloudContextVariables {
    shared: SharedData;
    /** API トークンで認証したときだけ入る。Cookie のときは null。ページには渡さない */
    tokenRequest: TokenRequest | null;
  }
}
