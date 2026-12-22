CREATE TABLE IF NOT EXISTS `world_charted` (
	`node_id` text NOT NULL,
	`h3` text NOT NULL,
	PRIMARY KEY(`node_id`, `h3`)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `world_ground` (
	`h3` text PRIMARY KEY NOT NULL,
	`alive` integer NOT NULL,
	`value` text NOT NULL
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `world_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
) WITHOUT ROWID;
