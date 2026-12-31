ALTER TABLE `game` ADD `rule` text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
-- すでに保存した対局は、KIF の「初期局面」の行からルールを埋める（parseKif の RULE_OF_INITIAL_POSITION と同じ）
UPDATE `game` SET `rule` = 'sprint' WHERE `kif` LIKE '%初期局面：スプリント%' OR `kif` LIKE '%初期局面:スプリント%';--> statement-breakpoint
UPDATE `game` SET `rule` = 'tsume' WHERE `kif` LIKE '%初期局面：詰めバト%' OR `kif` LIKE '%初期局面:詰めバト%';
