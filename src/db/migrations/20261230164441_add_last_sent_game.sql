CREATE TABLE `last_sent_game` (
	`userId` text PRIMARY KEY NOT NULL,
	`gameId` text NOT NULL,
	`sentAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`gameId`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE cascade
);
