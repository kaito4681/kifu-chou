import { defineHandler } from "void";
import { created } from "../../../api/created";
import { throwApiError } from "../../../api/errors";
import { API_TOKEN_ERROR_STATUS, sessionUserId } from "../../../api/tokens";
import { SHORTCUT_TOKEN_NAME } from "../../../shortcut/config";
import { replaceApiToken } from "../../../tokens/store";

/**
 * iPhone のショートカットのトークンを作る（`/shortcut` の「トークンを作る」）。docs/api.md
 * 名前は「iPhone のショートカット」、権限は games:write に決めてあり、名前と権限が同じ古いトークンは取り消す。
 */
export const POST = defineHandler(async (c) => {
  const result = await replaceApiToken(sessionUserId(c), SHORTCUT_TOKEN_NAME, ["games:write"]);
  if (!result.ok) throwApiError(c, API_TOKEN_ERROR_STATUS[result.error], result.error);
  return created({ token: result.token, apiToken: result.apiToken });
});
