-- なくした権限 analysis を、保存してあるトークンの権限（空白区切り）から消す。
-- 残すと、名前と権限の文字列で古いトークンを探す replaceApiToken が「games:write analysis」の
-- 古いショートカット用トークンを見つけられず、取り消されないまま残ってしまう。
-- analysis だけだったトークンは権限が空のまま残す（どの API も呼べず、マイページから取り消せる）。
-- 前後に空白を足して「 analysis 」を消すので、先頭・途中・末尾・単独のどれでも消える。
-- formatScopes が重複を除いて保存するので同じ権限が並ぶことはないが、念のため 2 回消す。
UPDATE `api_token`
SET `scopes` = trim(replace(replace(' ' || `scopes` || ' ', ' analysis ', ' '), ' analysis ', ' '))
WHERE ' ' || `scopes` || ' ' LIKE '% analysis %';
