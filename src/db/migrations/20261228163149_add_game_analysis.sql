CREATE TABLE `game_analysis` (
	`gameId` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`engine` text NOT NULL,
	`settings` text NOT NULL,
	`plies` text NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`gameId`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
