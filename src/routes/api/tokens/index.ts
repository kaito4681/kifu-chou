import { defineHandler } from "void";
import { created } from "../../../api/created";
import { throwApiError } from "../../../api/errors";
import { API_TOKEN_ERROR_STATUS, createTokenBody, sessionUserId } from "../../../api/tokens";
import { createApiToken, listApiTokens } from "../../../tokens/store";

/** 自分の API トークンの一覧（作った順）。トークンそのものは返さない。docs/api.md */
export const GET = defineHandler(async (c) => {
  return { tokens: await listApiTokens(sessionUserId(c)) };
});

/** API トークンを作る。トークンそのものは、このレスポンスでしか返さない */
export const POST = defineHandler.withValidator({ body: createTokenBody })(async (c, { body }) => {
  const result = await createApiToken(sessionUserId(c), body.name, body.scopes);
  if (!result.ok) throwApiError(c, API_TOKEN_ERROR_STATUS[result.error], result.error);
  return created({ token: result.token, apiToken: result.apiToken });
});
