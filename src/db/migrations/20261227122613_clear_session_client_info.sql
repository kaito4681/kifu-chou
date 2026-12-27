-- void:allow-destructive
-- セッションに IP アドレスと User-Agent を保存しないようにする前に作られた行から、値を消す
UPDATE `session` SET `ipAddress` = NULL, `userAgent` = NULL;
