-- void:allow-destructive
-- Google のトークンを保存しないようにする前に作られた行から、トークンと有効期限を消す
UPDATE `account`
SET `accessToken` = NULL, `refreshToken` = NULL, `idToken` = NULL,
  `accessTokenExpiresAt` = NULL, `refreshTokenExpiresAt` = NULL;
