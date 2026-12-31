ALTER TABLE `game` ADD `rule` text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
-- すでに保存した対局は、KIF の「初期局面」の行からルールを埋める。
-- 将棋ウォーズは `初期局面：スプリント` の形で 1 行に書くので、その行そのもの（前後が改行）と一致するものだけを見る。
-- CRLF の KIF もあるので、CR を消してから比べる。前後に空白がある行など、parseKif が trim して読む形までは見ない
UPDATE `game` SET `rule` = 'sprint'
WHERE (char(10) || replace(`kif`, char(13), '') || char(10)) LIKE '%' || char(10) || '初期局面：スプリント' || char(10) || '%';--> statement-breakpoint
UPDATE `game` SET `rule` = 'tsume'
WHERE (char(10) || replace(`kif`, char(13), '') || char(10)) LIKE '%' || char(10) || '初期局面：詰めバト' || char(10) || '%';
