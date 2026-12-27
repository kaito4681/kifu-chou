CREATE TABLE `game` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`source` text NOT NULL,
	`startedAt` integer NOT NULL,
	`endedAt` integer,
	`timeControl` text NOT NULL,
	`handicap` text NOT NULL,
	`senteName` text NOT NULL,
	`senteRank` text,
	`goteName` text NOT NULL,
	`goteRank` text,
	`mySide` text,
	`mySideManual` integer DEFAULT false NOT NULL,
	`winner` text,
	`resultReason` text NOT NULL,
	`moveCount` integer NOT NULL,
	`movesHash` text NOT NULL,
	`parserVersion` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`kif` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "game_mySide_check" CHECK("mySide" IN ('sente', 'gote', 'none')),
	CONSTRAINT "game_winner_check" CHECK("winner" IN ('sente', 'gote', 'draw'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `game_userId_startedAt_movesHash_unique` ON `game` (`userId`,`startedAt`,`movesHash`);--> statement-breakpoint
CREATE TABLE `player_name` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`name` text NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_name_userId_name_unique` ON `player_name` (`userId`,`name`);