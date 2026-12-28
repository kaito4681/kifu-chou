CREATE TABLE `web_save_rate_limit` (
	`userId` text PRIMARY KEY NOT NULL,
	`windowStart` integer NOT NULL,
	`windowCount` integer NOT NULL,
	`dayStart` integer NOT NULL,
	`dayCount` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
