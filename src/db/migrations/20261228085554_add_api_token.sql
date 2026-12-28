CREATE TABLE `api_token` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`name` text NOT NULL,
	`tokenHash` text NOT NULL,
	`scopes` text NOT NULL,
	`createdAt` integer NOT NULL,
	`lastUsedAt` integer,
	`limitWindowStart` integer DEFAULT 0 NOT NULL,
	`limitWindowCount` integer DEFAULT 0 NOT NULL,
	`limitDayStart` integer DEFAULT 0 NOT NULL,
	`limitDayCount` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_token_tokenHash_unique` ON `api_token` (`tokenHash`);--> statement-breakpoint
CREATE INDEX `api_token_userId_idx` ON `api_token` (`userId`);