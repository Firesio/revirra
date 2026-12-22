CREATE TABLE `sponsors` (
	`github_id` integer PRIMARY KEY NOT NULL,
	`sponsor_id` text NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sponsors_sponsor_id_unique` ON `sponsors` (`sponsor_id`);